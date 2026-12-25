import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createEmbedder,
  classify,
  normalize,
  fuse,
  mediaCategory,
  rules,
} from "@recall/core";
import { Store } from "../apps/api/store";
import { server } from "../apps/api/server";
const bookmarks = JSON.parse(readFileSync("samples/x_bookmark.json", "utf8"));
const history = JSON.parse(readFileSync("samples/chrome_history.json", "utf8"));
test("X article preview, raw link, decoded quote and author embedding", () => {
  const a = normalize(bookmarks[4], "x_bookmark")!;
  assert.equal(a.title, "The offline database notebook");
  assert.match(a.text, /https:\/\/t.co/);
  assert.match(a.embed_text, /SQLite indexes/);
  assert.doesNotMatch(a.embed_text, /t\.co/);
  const b = normalize(bookmarks[2], "x_bookmark")!;
  assert.match(b.text, /Quoted:\nAsk one question at a time & wait/);
  assert.match(b.embed_text, /wait for an answer.*Demo Writer 3 @sample_3/);
  assert.equal(normalize({ deleted: true }, "x_bookmark"), null);
});
test("Chrome epoch and normalized URL identity", () => {
  const a = normalize(
    {
      url: "https://EXAMPLE.org?utm_id=1&b=2&a=1#abc",
      last_visit_time: "11644473601000000",
    },
    "chrome_history",
  )!;
  assert.equal(a.created_at, "1970-01-01T00:00:01.000Z");
  assert.equal(a.external_id, "https://example.org/?a=1&b=2");
  assert.throws(() =>
    normalize({ url: "javascript:alert(1)", title: "no" }, "chrome_history"),
  );
});
test("golden set: 50 independently labeled synthetic snippets", () => {
  const golden = [
    ["Agents calling agents", "RAG for manuals"],
    ["Rust by example", "Git stash tips"],
    ["Calculus proofs", "Probability puzzles", "Pandas dataframe tips"],
    ["Job alerts", "My first internship", "Salary interviews"],
    ["A business plan", "Startup runway", "Sales outreach"],
    ["Crypto winter", "Stock prices", "Personal finance"],
    ["India in maps", "Indian textiles", "Delhi metro"],
    ["తెలుగు కథలు", "Telugu poems", "Movies this week"],
    ["Office humor", "Monday memes", "A funny story"],
    ["Evening exercise", "Healthy sleep", "Fitness tips"],
    ["New smartphone", "NASA launch", "Space mission"],
    ["Free courses", "Education for all", "Book reviews"],
    ["Browser shortcuts", "Useful tools", "Notion templates"],
    ["Figma guide", "Icon design", "UI patterns"],
    ["Cricket nets", "Tennis lesson", "Sports report"],
    ["Slow travel", "Food tours", "Best restaurants"],
    ["Ancient philosophy", "Changing habits"],
    ["World news", "Climate treaty"],
  ];
  let total = 0,
    hits = 0;
  golden.forEach((set, i) =>
    set.forEach((text) => {
      total++;
      if (classify({ text, title: "", handle: "" }).category === rules[i][0])
        hits++;
    }),
  );
  console.log("golden", hits, total);
  assert.equal(total, 50);
  assert.ok(hits / total >= 0.8);
});
test("priors, tags, fallback and stronger signals", () => {
  const label = (text: string, handle = "") =>
    classify({ text, title: "", handle });
  assert.equal(
    label("https://t.co/abc", "@freeCodeCamp").category,
    mediaCategory,
  );
  assert.equal(label("a new thread", "@probnstat").category, rules[2][0]);
  assert.equal(label("తెలుగు Python coding").category, rules[1][0]);
  assert.ok(label("LLM agents for Python").tags.includes(rules[1][0]));
  assert.equal(label("A quiet night").category, "Misc");
});
test("one-based reciprocal ranks, stable ties and empty lists", () => {
  assert.deepEqual(
    fuse([
      [1, 2, 3],
      [3, 2, 4],
    ]),
    [3, 2, 1, 4],
  );
  assert.deepEqual(fuse([[], [2, 1]]), [2, 1]);
  assert.deepEqual(fuse([[9], [7]]), [9, 7]);
});
test("file-backed API, MiniLM, vec0, FTS5, imports and concurrency", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "recall-"));
  const embed = await createEmbedder();
  const store = new Store(join(dir, "test.db"), embed);
  const app = server(store);
  t.after(async () => {
    await store.idle();
    await app.close();
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const get = async (url: string) => {
    const res = await app.inject({ url });
    assert.equal(res.statusCode, 200, res.body.slice(0, 150));
    return res.json();
  };
  async function upload(rows: unknown, source = "x_bookmark") {
    const res = await app.inject({
      method: "POST",
      url: "/api/ingest?source=" + source,
      headers: { "content-type": "multipart/form-data; boundary=recallTest" },
      payload:
        '--recallTest\r\nContent-Disposition: form-data; name="file"; filename="demo.json"\r\nContent-Type: application/json\r\n\r\n' +
        JSON.stringify(rows) +
        "\r\n--recallTest--\r\n",
    });
    assert.equal(res.statusCode, 202, res.body);
    return res.json().id;
  }
  async function run(rows: unknown, source?: string) {
    const id = await upload(rows, source);
    await store.idle();
    return get("/api/ingest/" + id);
  }
  const first = await run(bookmarks);
  assert.equal(first.inserted, 75, JSON.stringify(first));
  const snapshot = store.db.prepare("SELECT * FROM items ORDER BY id").all();
  const repeat = await run(bookmarks);
  assert.deepEqual(
    [repeat.inserted, repeat.updated, repeat.embedded, repeat.skipped],
    [0, 0, 0, 75],
  );
  assert.deepEqual(
    store.db.prepare("SELECT * FROM items ORDER BY id").all(),
    snapshot,
  );
  assert.equal((await run(history, "chrome_history")).inserted, 54);
  assert.equal((await run(history, "chrome_history")).skipped, 54);
  const count = () =>
    store.db.prepare("SELECT count(*) n FROM item_vectors").get()!.n;
  assert.equal(count(), 129);
  assert.equal(
    (await get("/api/categories")).reduce(
      (a: number, b: { count: number }) => a + b.count,
      0,
    ),
    129,
  );
  for (const [q, id] of [
    ["agent benchmarks", "10001"],
    ["Telugu OCR", "10029"],
    ["remote job boards", "10013"],
  ]) {
    const arms = store.arms(q, (await embed([q]))[0]);
    for (const arm of arms)
      assert.ok(
        arm.slice(0, 5).includes(Number(id) - 10000),
        q + ": " + arm.slice(0, 5),
      );
    const start = performance.now();
    const page = await get(
      "/api/search?q=" + encodeURIComponent(q) + "&limit=5",
    );
    console.log(
      q,
      page.items.map((r: { external_id: string }) => r.external_id),
      (performance.now() - start).toFixed(2),
      "ms",
    );
    assert.ok(
      page.items.some((r: { external_id: string }) => r.external_id === id),
    );
  }
  assert.ok(store.arms("తెలుగు", (await embed(["తెలుగు"]))[0])[0].includes(29));
  const filtered = await get(
    "/api/search?q=agent&source=x_bookmark&has_media=true&sort=likes",
  );
  assert.ok(filtered.items.length > 0);
  for (const [i, r] of filtered.items.entries()) {
    assert.equal(r.source, "x_bookmark");
    assert.ok(r.media_types.length);
    if (i) assert.ok(filtered.items[i - 1].likes >= r.likes);
  }
  assert.equal(
    (await get("/api/search?sort=old&limit=1")).items[0].source,
    "chrome_history",
  );
  assert.equal((await get("/api/search?offset=100")).items.length, 29);
  assert.equal(
    (
      await get(
        "/api/search?source=x_bookmark&has_media=true&from=2026-11-30&to=2026-11-30&sort=likes",
      )
    ).total,
    2,
  );
  assert.equal(
    (await get("/api/search?category=" + encodeURIComponent(mediaCategory)))
      .total,
    3,
  );
  assert.equal((await get("/api/items/1")).external_id, "10001");
  assert.equal(
    (await app.inject({ url: "/api/search?limit=999" })).statusCode,
    400,
  );
  assert.equal(
    (
      await app.inject({
        url: "/api/stats",
        headers: { host: "invalid.example" },
      })
    ).statusCode,
    403,
  );
  assert.equal((await run([history[0]])).status, "failed");
  assert.equal((await run([{ deleted: true }])).skipped, 1);
  const changed = await run([
    { ...bookmarks[0], full_text: "Zebrawood furniture" },
  ]);
  assert.equal(changed.updated, 1, JSON.stringify(changed));
  assert.equal(count(), 129);
  assert.equal(
    store.db
      .prepare(
        "SELECT count(*) n FROM items_fts WHERE items_fts MATCH 'zebrawood'",
      )
      .get()!.n,
    1,
  );
  assert.equal(
    store.db
      .prepare(
        "SELECT count(*) n FROM items_fts WHERE items_fts MATCH 'benchmarks' AND rowid=1",
      )
      .get()!.n,
    0,
  );
  const fresh = bookmarks
    .slice(0, 4)
    .map((r: { id: string }) => ({ ...r, id: "new" + r.id }));
  const ids = await Promise.all(
    Array.from({ length: 20 }, () => upload(fresh)),
  );
  await store.idle();
  assert.ok(ids.every((i) => store.run(i)?.status === "done"));
  assert.equal(
    ids.reduce((n, i) => n + store.run(i)!.inserted, 0),
    4,
  );
  assert.equal((await get("/api/stats")).total, 133);
  assert.equal(count(), 133);
});
