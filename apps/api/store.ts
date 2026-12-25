import { DatabaseSync } from "node:sqlite";
import * as vec from "sqlite-vec";
import {
  classify,
  normalize,
  fuse,
  type Entry,
  type Embed,
  type Source,
  type Run,
  type Item,
  type Page,
} from "@recall/core";
import { setImmediate as tick } from "node:timers/promises";

const schema = `
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS items(
 id INTEGER PRIMARY KEY, source TEXT NOT NULL, external_id TEXT NOT NULL,
 title TEXT,text TEXT NOT NULL,embed_text TEXT NOT NULL,author TEXT,handle TEXT,url TEXT,
 created_at TEXT,media_types TEXT,category TEXT NOT NULL,tags TEXT,likes INTEGER,views INTEGER,
 ingested_at TEXT NOT NULL, UNIQUE(source, external_id));
CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(title,text,author,handle,content='items',content_rowid='id',tokenize='unicode61 categories ''L* N* Co M*''');
CREATE VIRTUAL TABLE IF NOT EXISTS item_vectors USING vec0(item_id INTEGER PRIMARY KEY, embedding FLOAT[384] distance_metric=cosine);
CREATE TABLE IF NOT EXISTS ingest_runs(
 id INTEGER PRIMARY KEY,source TEXT,file_name TEXT,total INTEGER DEFAULT 0,
 parsed INTEGER DEFAULT 0,classified INTEGER DEFAULT 0,embedded INTEGER DEFAULT 0,
 inserted INTEGER DEFAULT 0,updated INTEGER DEFAULT 0,skipped INTEGER DEFAULT 0,
 started_at TEXT,finished_at TEXT,status TEXT,error TEXT);
PRAGMA user_version=1;`;
const now = () => new Date().toISOString();
const columns = [
  "source",
  "external_id",
  "title",
  "text",
  "embed_text",
  "author",
  "handle",
  "url",
  "created_at",
  "media_types",
  "category",
  "tags",
  "likes",
  "views",
] as const;
type Prepared = Entry & ReturnType<typeof classify>;
function fields(row: Prepared) {
  return columns.map((k) =>
    Array.isArray(row[k])
      ? JSON.stringify(row[k])
      : (row[k] as string | number | null),
  );
}
function unpack(row: Record<string, unknown>) {
  return {
    ...row,
    media_types: JSON.parse(String(row.media_types)),
    tags: JSON.parse(String(row.tags)),
  } as Item;
}
export class Store {
  db: DatabaseSync;
  private tail = Promise.resolve();
  constructor(
    path: string,
    private embed: Embed,
  ) {
    this.db = new DatabaseSync(path, { allowExtension: true });
    vec.load(this.db);
    this.db.enableLoadExtension(false);
    this.db.exec(schema);
    this.db
      .prepare(
        "UPDATE ingest_runs SET status='failed',error='Interrupted; re-import to resume',finished_at=? WHERE status IN ('queued','running')",
      )
      .run(now());
  }
  run(id: number) {
    return this.db
      .prepare("SELECT * FROM ingest_runs WHERE id=?")
      .get(id) as unknown as Run | undefined;
  }
  enqueue(source: Source, name: string, buffer: Buffer) {
    const id = Number(
      this.db
        .prepare(
          "INSERT INTO ingest_runs(source,file_name,started_at,status) VALUES(?,?,?,'queued')",
        )
        .run(source, name, now()).lastInsertRowid,
    );
    this.tail = this.tail.then(async () => {
      await tick();
      try {
        await this.importFile(id, source, buffer);
      } catch (e) {
        this.db
          .prepare(
            "UPDATE ingest_runs SET status='failed',error=?,finished_at=? WHERE id=?",
          )
          .run(e instanceof Error ? e.message : "Import failed", now(), id);
      }
    });
    return id;
  }
  idle() {
    return this.tail;
  }
  private async importFile(id: number, source: Source, buffer: Buffer) {
    const db = this.db;
    let raw: unknown;
    try {
      raw = JSON.parse(buffer.toString().replace(/^\uFEFF/, ""));
    } catch {
      throw Error(
        "Invalid JSON. Choose a JSON export, not a database or HTML file.",
      );
    }
    if (!Array.isArray(raw))
      throw Error("Expected a JSON array of exported records.");
    db.prepare(
      "UPDATE ingest_runs SET total=?,status='running' WHERE id=?",
    ).run(raw.length, id);
    const unique = new Map<string, Entry>();
    let skipped = 0,
      classified = 0,
      embedded = 0,
      inserted = 0,
      updated = 0;
    for (const [i, r] of raw.entries()) {
      let entry;
      try {
        entry = normalize(r, source);
      } catch (e) {
        throw Error(
          "Record " +
            (i + 1) +
            ": " +
            (e instanceof Error ? e.message : "invalid record"),
        );
      }
      if (!entry) {
        skipped++;
        continue;
      }
      if (unique.has(entry.external_id)) skipped++;
      unique.set(entry.external_id, entry);
    }
    db.prepare("UPDATE ingest_runs SET parsed=?,skipped=? WHERE id=?").run(
      raw.length,
      skipped,
      id,
    );
    await tick();
    const find = db.prepare(
      "SELECT * FROM items WHERE source=? AND external_id=?",
    );
    const insert = db.prepare(
      "INSERT INTO items(" +
        columns.join(",") +
        ",ingested_at) VALUES(" +
        columns.map(() => "?").join(",") +
        ",?)",
    );
    const update = db.prepare(
      "UPDATE items SET " +
        columns.map((k) => k + "=?").join(",") +
        ",ingested_at=? WHERE id=?",
    );
    const removeFTS = db.prepare(
      "INSERT INTO items_fts(items_fts,rowid,title,text,author,handle) VALUES('delete',?,?,?,?,?)",
    );
    const addFTS = db.prepare(
      "INSERT INTO items_fts(rowid,title,text,author,handle) VALUES(?,?,?,?,?)",
    );
    const removeVec = db.prepare("DELETE FROM item_vectors WHERE item_id=?");
    const addVec = db.prepare(
      "INSERT INTO item_vectors(item_id,embedding) VALUES(?,?)",
    );
    const entries = [...unique.values()];
    for (let i = 0; i < entries.length; i += 32) {
      const batch = entries
        .slice(i, i + 32)
        .map((entry) => ({ ...entry, ...classify(entry) }));
      classified += batch.length;
      const changed = batch.filter((entry) => {
        const old = find.get(source, entry.external_id);
        if (
          old &&
          fields(entry).every((value, j) => value === old[columns[j]])
        ) {
          skipped++;
          return false;
        }
        return true;
      });
      db.prepare(
        "UPDATE ingest_runs SET classified=?,skipped=? WHERE id=?",
      ).run(classified, skipped, id);
      const vectors = changed.length
        ? await this.embed(changed.map((e) => e.embed_text))
        : [];
      db.exec("BEGIN IMMEDIATE");
      try {
        changed.forEach((entry, j) => {
          const old = find.get(source, entry.external_id);
          let key: bigint;
          if (old) {
            key = BigInt(String(old.id));
            removeFTS.run(key, old.title, old.text, old.author, old.handle);
            removeVec.run(key);
            update.run(...fields(entry), now(), key);
            updated++;
          } else {
            key = BigInt(insert.run(...fields(entry), now()).lastInsertRowid);
            inserted++;
          }
          addFTS.run(key, entry.title, entry.text, entry.author, entry.handle);
          addVec.run(
            key,
            new Uint8Array(
              vectors[j].buffer,
              vectors[j].byteOffset,
              vectors[j].byteLength,
            ),
          );
          embedded++;
        });
        db.prepare(
          "UPDATE ingest_runs SET embedded=?,inserted=?,updated=? WHERE id=?",
        ).run(embedded, inserted, updated, id);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      await tick();
    }
    db.prepare(
      "UPDATE ingest_runs SET status='done',finished_at=? WHERE id=?",
    ).run(now(), id);
  }
  categories() {
    return this.db
      .prepare(
        "SELECT category,count(*) AS count FROM items GROUP BY category ORDER BY count DESC,category",
      )
      .all();
  }
  stats() {
    const rows = this.db
      .prepare("SELECT source,count(*) AS count FROM items GROUP BY source")
      .all();
    return {
      total: rows.reduce((n, r) => n + Number(r.count), 0),
      sources: Object.fromEntries(rows.map((r) => [r.source, r.count])),
      categories: this.categories(),
      last_ingest:
        this.db
          .prepare("SELECT * FROM ingest_runs ORDER BY id DESC LIMIT 1")
          .get() ?? null,
    };
  }
  item(id: number) {
    const r = this.db.prepare("SELECT * FROM items WHERE id=?").get(id);
    return r && unpack(r);
  }
  arms(q: string, vector: Float32Array) {
    const words = [
      ...new Set(q.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)),
    ].slice(0, 64);
    const match = words.map((w) => '"' + w + '"').join(" OR ");
    const lexical = match
      ? this.db
          .prepare(
            "SELECT rowid FROM items_fts WHERE items_fts MATCH ? ORDER BY bm25(items_fts),rowid LIMIT 50",
          )
          .all(match)
          .map((r) => Number(r.rowid))
      : [];
    const semantic = this.db
      .prepare(
        "SELECT item_id FROM item_vectors WHERE embedding MATCH ? AND k=50 ORDER BY distance",
      )
      .all(new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength))
      .map((r) => Number(r.item_id));
    return [lexical, semantic];
  }
  async search(p: Record<string, string>): Promise<Page> {
    const q = p.q?.trim(),
      limit = Number(p.limit ?? 100),
      offset = Number(p.offset ?? 0);
    const filters: string[] = [],
      args: string[] = [];
    if (q) {
      const [v] = await this.embed([q]);
      const ids = fuse(this.arms(q, v));
      filters.push("id IN (SELECT value FROM json_each(?))");
      args.push(JSON.stringify(ids));
    }
    for (const key of ["source", "category"])
      if (p[key]) {
        filters.push(key + "=?");
        args.push(p[key]);
      }
    if (p.from) {
      filters.push("created_at>=?");
      args.push(p.from);
    }
    if (p.to) {
      filters.push("created_at<=?");
      args.push(p.to + "T23:59:59.999Z");
    }
    const media = p.has_media || p["has-media"] || p.hasMedia;
    if (media)
      filters.push(
        ["true", "1"].includes(media)
          ? "media_types!='[]'"
          : "media_types='[]'",
      );
    const where = filters.length ? " WHERE " + filters.join(" AND ") : "";
    const order: Record<string, string> = {
      new: "created_at DESC",
      old: "created_at ASC NULLS LAST",
      likes: "likes DESC",
      views: "views DESC",
    };
    const by = Object.hasOwn(order, p.sort)
      ? order[p.sort]
      : q
        ? "(SELECT key FROM json_each(?) WHERE value=items.id)"
        : "created_at DESC";
    const total = Number(
      this.db.prepare("SELECT count(*) n FROM items" + where).get(...args)?.n,
    );
    if (by.includes("?")) args.push(args[0]);
    const items = this.db
      .prepare(
        "SELECT * FROM items" +
          where +
          " ORDER BY " +
          by +
          ",id DESC LIMIT ? OFFSET ?",
      )
      .all(...args, limit, offset)
      .map(unpack);
    return { items, total, limit, offset };
  }
}
