import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEmbedder, fuse } from "@recall/core";
import { Store } from "../apps/api/store";
const dir = mkdtempSync(join(tmpdir(), "recall-bench-"));
const embed = await createEmbedder();
const store = new Store(join(dir, "bench.db"), embed);
try {
  const sample = JSON.parse(readFileSync("samples/x_bookmark.json", "utf8"));
  for (const [base, n] of [
    [0, 2000],
    [2000, 3000],
  ]) {
    const rows = Array.from({ length: n }, (_, j) => ({
      ...sample[j % sample.length],
      id: String(base + j),
      url: "https://example.org/" + (base + j),
    }));
    const start = performance.now();
    const id = store.enqueue(
      "x_bookmark",
      "synthetic.json",
      Buffer.from(JSON.stringify(rows)),
    );
    await store.idle();
    if (store.run(id)?.inserted !== n)
      throw Error(JSON.stringify(store.run(id)));
    console.log(
      n,
      "inserted in",
      ((performance.now() - start) / 1000).toFixed(2),
      "s",
    );
  }
  const queries = ["agent benchmarks", "remote job boards", "Telugu OCR"];
  const vectors = await embed(queries);
  const retrieval = [],
    whole = [];
  for (let i = 0; i < 30; i++) {
    const j = i % 3;
    let start = performance.now();
    fuse(store.arms(queries[j], vectors[j]));
    retrieval.push(performance.now() - start);
    start = performance.now();
    await store.search({ q: queries[j] });
    whole.push(performance.now() - start);
  }
  for (const values of [retrieval, whole]) {
    values.sort((a, b) => a - b);
    console.log("p50/p95 ms", values[14].toFixed(2), values[28].toFixed(2));
  }
} finally {
  store.db.close();
  rmSync(dir, { force: true, recursive: true });
}
