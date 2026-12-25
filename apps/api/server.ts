import Fastify from "fastify";
import multipart from "@fastify/multipart";
import files from "@fastify/static";
import { resolve } from "node:path";
import type { Store } from "./store";
export function server(store: Store) {
  const app = Fastify();
  app.addHook("onRequest", async (req, reply) => {
    const host = req.headers.host || "";
    if (
      !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      (req.headers.origin && req.headers.origin !== "http://" + host) ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      return reply.code(403).send({ message: "Local requests only" });
    reply
      .header(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      )
      .header("Referrer-Policy", "no-referrer")
      .header("Cache-Control", "no-store");
  });
  app.register(files, { root: resolve("apps/web/dist") });
  app.register(multipart, {
    limits: { fileSize: 64 * 1024 * 1024, files: 1, fields: 2 },
  });
  app.post("/api/ingest", async (req, reply) => {
    let source = (req.query as { source?: string }).source,
      buffer: Buffer | undefined,
      name = "";
    for await (const part of req.parts()) {
      if (part.type === "file") {
        buffer = await part.toBuffer();
        name = part.filename;
      } else if (part.fieldname === "source") source = String(part.value);
    }
    if (!buffer || !(source === "x_bookmark" || source === "chrome_history"))
      return reply
        .code(400)
        .send({
          message:
            "Provide a JSON file and source x_bookmark or chrome_history.",
        });
    return reply.code(202).send({ id: store.enqueue(source, name, buffer) });
  });
  app.get("/api/ingest", () =>
    store.db.prepare("SELECT * FROM ingest_runs ORDER BY id DESC").all(),
  );
  for (const path of ["ingest", "items"])
    app.get<{ Params: { id: string } }>(
      "/api/" + path + "/:id",
      (req, reply) => {
        const id = Number(req.params.id);
        return (
          (path === "items" ? store.item(id) : store.run(id)) ??
          reply.code(404).send({ message: "Not found" })
        );
      },
    );
  app.get("/api/categories", () => store.categories());
  app.get("/api/stats", () => store.stats());
  const media = { type: "string", enum: ["true", "false", "0", "1", ""] };
  app.get<{ Querystring: Record<string, string> }>(
    "/api/search",
    {
      schema: {
        querystring: {
          type: "object",
          properties: {
            q: { type: "string", maxLength: 1024 },
            source: { enum: ["x_bookmark", "chrome_history", ""] },
            category: { type: "string" },
            from: { type: "string", format: "date" },
            to: { type: "string", format: "date" },
            has_media: media,
            "has-media": media,
            hasMedia: media,
            sort: { enum: ["relevance", "new", "old", "likes", "views"] },
            limit: { type: "integer", minimum: 1, maximum: 100 },
            offset: { type: "integer", minimum: 0, maximum: 2147483647 },
          },
        },
      },
    },
    (req) => store.search(req.query),
  );
  return app;
}
