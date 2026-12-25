import { createEmbedder } from "@recall/core";
import { Store } from "./store";
import { server } from "./server";
import { readFileSync, mkdirSync } from "node:fs";
mkdirSync("data", { recursive: true });
const demo = process.argv.includes("--demo");
const store = new Store(
  demo ? "data/demo.db" : "data/recall.db",
  await createEmbedder(),
);
const app = server(store);
const address = await app.listen({ host: "127.0.0.1", port: 3210 });
console.log("Recall:", address);
if (
  demo &&
  (!store.stats().total || store.stats().last_ingest?.status === "failed")
) {
  for (const source of ["x_bookmark", "chrome_history"] as const) {
    const file = source + ".json";
    store.enqueue(source, file, readFileSync("samples/" + file));
  }
  await store.idle();
  console.log("Demo items:", store.stats().total);
}
