# Recall v1

Search saved X bookmarks and Chrome visits on one machine. The demo contains **75 invented bookmarks and 54 invented history entries**. All names, text, counts, dates and example.org destinations are fixtures, not anyone's browsing history. No owner exports are included or required.

## Start here

Use Node.js 22 (22.16 recommended), npm 10 and curl on a platform with native binaries for sqlite-vec, Sharp and ONNX Runtime. Tested on Linux x86-64. Run commands from the extracted recall/ directory. Install all dependencies, including dev dependencies: the scripts use a pinned local Node binary and tsx. Allow normal npm install scripts.

```sh
npm ci --no-audit --no-fund
npm run setup
npm run build
npm run demo
```

Open **http://127.0.0.1:3210** and let the two sample imports finish. Stop with Ctrl+C. Use **npm start** instead of npm run demo for a separate, initially empty library. Run only one server at a time. Rebuild after editing the UI. No separate Vite dev server is required.

Installation needs internet for npm packages. Setup uses curl to fetch four pinned files (about 24 MB total) from https://huggingface.co/Xenova/all-MiniLM-L6-v2 into data/models/, verifies SHA-256, and skips matching files on repeat. Neither dependencies nor model weights are bundled. Once installed and built, disconnect before starting if you like. Model loading is local-only and fails rather than contacting a remote provider if files are missing. Rerun setup to repair the cache.

## Two-minute demo

1. Start the demo. Library shows 129 items after seeding. Show More loads the remaining 29 after the first 100. Click a category, search within it, or Reset to return home.
2. Search **agent benchmarks**, **Telugu OCR**, then **remote job boards**. Open Details for the scanner post to see the original Telugu text. Try **that thing about checking agent pull requests** for a cross-source match. Search with Enter or the arrow button; / focuses the search box from the page.
3. Try Filters: switch source, choose dates or require media. Change sort order. Clear restrictive filters before the next search.
4. Turn off Wi-Fi and repeat a search. Import → X bookmarks → drop samples/x_bookmark.json. Expect 75 total, 0 new, 0 updated, 75 skipped and 0 embedded. Repeat with Chrome history and samples/chrome_history.json for 54 skipped.
5. For a first-import walkthrough, stop the demo, run npm start and import both sample files manually. The history table includes the final counts and any error. Very short runs can finish between progress polls.

## Privacy and storage

Fastify binds only to 127.0.0.1:3210. It serves the local production UI and same-origin API, restricts host/origin and uses no tracking, remote fonts, media previews or cloud inference. No account, API key, sync or external runtime requests. **Open original** is a deliberate browser navigation outside Recall; the destination may receive a normal visit. Demo links are placeholders.

Files are buffered in memory for queued imports, not saved as files. Normalized text, URLs (including remaining query parameters), vectors, dates, counts and run metadata including filenames are persisted. This is not encrypted storage. Protect the machine and its backups. There is no authentication against other local processes. Do not expose the service through a tunnel or reverse proxy.

Stop the server before deleting data/recall.db (normal) or data/demo.db (demo) and their matching -wal and -shm sidecars. Removing the demo database causes sample reseeding next demo start. The separate model cache contains no library records.

## Design and scope

- **apps/api**: TypeScript Fastify, multipart, Node's SQLite driver, FTS5 and sqlite-vec 0.1.9. A local file avoids installing and managing a database server. The store initializes schema version 1, enables WAL and disables extension loading after registering vec0. Source is a text column, not a closed SQL enum.
- **packages/core**: shared types, HTML entity decoding, URL/date normalization, weighted phrase rules, author bonuses in priors.ts, embedding interface and reciprocal rank fusion. Rules in classify.ts cover 18 topics plus Media Posts — Little / No Text and Misc. Distinct strong terms score 3, supporting terms 1; Telugu script adds 2 and secondary scores of 3 or more become tags. Link-only bookmarks bypass author priors.
- **Local model**: @xenova/transformers 2.17.2 runs quantized all-MiniLM-L6-v2 via ONNX on CPU, mean pooling and L2 normalization, 384 floats. One embedder serves documents and queries. Sharp is overridden to 0.33.5 for its packaged native binaries. No hashing, external API or in-process cosine fallback was used.
- **apps/web**: React + Vite, system fonts, Lucide SVG icons and hand-written dark CSS. No component library. The API runs TypeScript via tsx; build type-checks the entire monorepo and produces browser assets in apps/web/dist.
- **Writes**: one in-process queue serializes jobs. The entire array is parsed and normalized before writes. Last occurrence wins within a file; earlier duplicates and tombstones count as skipped. Identity is (source, external_id), backed by a UNIQUE constraint. Unchanged items keep IDs, timestamps and vectors. Each batch of up to 32 commits items, FTS changes, vectors and write counters together. Separate runs are always recorded. A failure in a later batch leaves prior committed batches searchable; retry the file. A restart marks unfinished jobs failed, not silently successful.
- **Reads**: Unicode FTS terms are quoted and ORed, with combining marks retained for Telugu. BM25 and vec0 cosine each provide up to 50 candidates. RRF sums 1/(60 + one-based rank) per list. Filters and sorting run after fusion. Consequently a nonempty query has at most 100 candidates before filtering and can include weak semantic neighbors. A category filter can hide relevant items outside that pool. Empty-query browsing pages through the entire filtered library, newest first by default.

## Input contract

Use a JSON array, one file per upload, up to 64 MiB. A wrong shape fails the job with an error; choose the correct source before uploading. Only HTTP(S) URLs without embedded credentials are accepted. Remove unsupported browser-internal addresses before importing. Sample files are executable examples.

- **X**: use an exporter JSON file with string id (avoid rounding large numbers), full_text, created_at, screen_name, name, url, media[].type, favorite_count and views_count. quoted_status.full_text is marked and separated. metadata.article.article_results.result.title and preview_text supply article content. Display keeps shortlinks; embedding input removes t.co links and includes title, text, quote and author. Deleted or empty tombstones are skipped. File ingest avoids live API pricing, credentials and reliance on an archive containing bookmarks.
- **Chrome**: url, title, visit_count, last_visit_time. Supply Chrome microseconds since 1601 as a decimal string when possible; Unix milliseconds = (value - 11644473600000000) / 1000. Visit counts use the views column. URL identity normalizes host and default ports, removes fragments and common tracking parameters, and sorts query keys. This may merge fragment-based pages. Matching X and Chrome records remain separate. Use a JSON export, not HTML or a live History database. If preparing JSON from Chrome's locked database yourself, close Chrome first and work from a copy, not the live file.

## API

All paths are relative to http://127.0.0.1:3210. Examples from the project root:

```sh
curl -F source=x_bookmark -F file=@samples/x_bookmark.json http://127.0.0.1:3210/api/ingest
curl http://127.0.0.1:3210/api/ingest/1
curl 'http://127.0.0.1:3210/api/search?q=agent%20benchmarks&limit=5'
```

- POST /api/ingest accepts multipart source=x_bookmark or chrome_history and file. Returns 202 with id. GET /api/ingest/:id reports queued/running/done/failed, error, timestamps, total, parsed, classified, embedded, inserted, updated and skipped. GET /api/ingest lists newest first.
- GET /api/search returns {items,total,limit,offset}. Parameters: q (up to 1024 characters, first 64 distinct keyword tokens), category (exact name), source, from and to (inclusive UTC YYYY-MM-DD), has_media=true|false, sort=relevance|new|old|likes|views, limit=1..100 (default 100), offset (default 0).
- GET /api/categories returns category/count pairs. GET /api/stats includes total, sources, categories and last_ingest. GET /api/items/:id uses the internal numeric ID.

## Verification

Executed on Linux x86-64 in a two-CPU sandbox. Initial npm install --no-audit --no-fund succeeded. The first npm test run passed 4/6: two fixture assertions failed because the golden set had 52 entries and a media-only fixture inherited a quote. Corrected the fixtures to 50 examples and three link-only media posts. These are the clean rerun results from an extracted source archive:

| Command | Observed result |
| --- | --- |
| npm ci --no-audit --no-fund | Exit 0; 154 packages added. Host Node 20.20.2 / npm 10.8.2 warned that cookie requires Node 22 and glob 11.1.0 is deprecated. Scripts ran under local Node 22.16.0. |
| npm run setup | Exit 0; all four pinned files downloaded and checked. Repeat verified the cache. |
| npm run build | Exit 0; strict TypeScript and Vite 6.4.6, 1,628 modules transformed. |
| npm test | 6 passed, 0 failed, 0 skipped, 1.73 s. Node prints an experimental node:sqlite warning. |
| npm run bench | 2,000 inserted in 7.46 s, next 3,000 in 12.68 s. At 5,000 rows, retrieval + fusion p50/p95 4.58/7.46 ms; full store search including embedding and row loading 8.20/11.05 ms. |
| npm run demo | Bound to loopback, seeded 129 items. Browser checks included search, details, file re-upload, history and Show More to 129. |

Tests use a temporary real SQLite file, real model and native extension. The classifier matched 50/50 deliberately small synthetic snippets, not a real-world accuracy estimate. Tests checked article/quote extraction, shortlinks, epoch conversion, script and author rules, RRF, 129 vectors and category totals, unchanged re-imports, changed-item FTS replacement, validation, filters and pagination. Twenty parallel multipart requests for the same four new bookmarks produced four inserts total, ending at 133 items and 133 vectors.

The three seeded queries each found the target in both arms' top five and ranked it **first** after fusion. Full injected API times on 129 items were 5.50 ms (agent benchmarks), 4.03 ms (Telugu OCR) and 3.99 ms (remote job boards). The benchmark uses repeated synthetic sample text with unique IDs and URLs and 30 warm queries; these times exclude browser/network overhead and are not guarantees for other hardware or longer text.

Additional offline smoke check from the extracted project (Linux shell): all six tests passed, zero blocked attempts. This guards Node fetch and TCP connect, not an OS-wide packet capture.

```sh
node_modules/.bin/node --import tsx --input-type=module -e "import net from 'node:net'; let calls=0; globalThis.fetch=net.Socket.prototype.connect=()=>{calls++;throw Error('network disabled')}; await import('./tests/recall.test.ts'); process.on('exit',()=>console.log('blocked network attempts:',calls))"
```

## Limits

English-first embeddings can be weaker for Telugu and Hindi. Keyword and category search preserve non-English text. Long model inputs can be truncated; articles use exported previews, not fetched pages. Media-only posts have author, date and metadata, not searchable image or video contents. Classification is heuristic, and an export cannot recover deleted content. This is a single-user, single-machine application, not a sync service. No accounts, live scraping, extensions, screenshots, OCR processing or PDFs are included.

