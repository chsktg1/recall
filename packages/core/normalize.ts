import he from "he";
import type { Entry, Source } from "./types";
const clean = (x: unknown) =>
  typeof x === "string" ? he.decode(x).trim() : "";
const count = (x: unknown) =>
  Number.isSafeInteger(Number(x)) && Number(x) > 0 ? Number(x) : 0;
function iso(value: string | number) {
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date.toISOString();
}
function link(raw: string) {
  const u = new URL(raw);
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
    throw Error("Expected a public-format HTTP(S) URL");
  return u;
}
export function normalizeUrl(raw: string) {
  const u = link(raw);
  u.hash = "";
  for (const k of [...u.searchParams.keys()])
    if (/^(utm_|fbclid$|gclid$)/i.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  return u.href;
}
export function normalize(row: unknown, source: Source): Entry | null {
  if (!row || typeof row !== "object" || Array.isArray(row))
    throw Error("Expected an object");
  const r = row as Record<string, unknown>;
  if (source === "chrome_history") {
    if (
      typeof r.url !== "string" ||
      !("last_visit_time" in r || "visit_count" in r || "title" in r) ||
      "full_text" in r
    )
      throw Error("Expected Chrome url and title or visit data");
    const url = normalizeUrl(r.url),
      handle = new URL(url).hostname,
      title = clean(r.title);
    const time = Number(r.last_visit_time);
    return {
      source,
      url,
      handle,
      external_id: url,
      title,
      text: title || url,
      embed_text: [title, handle].join(" ").trim(),
      created_at: time > 0 ? iso((time - 11644473600000000) / 1000) : null,
      author: "",
      media_types: [],
      likes: 0,
      views: count(r.visit_count),
    };
  }
  if (
    r.deleted === true ||
    r.tombstone ||
    r.__typename === "TweetTombstone" ||
    /^(\[deleted\]|this (tweet|post) (was|has been) deleted)/i.test(
      clean(r.full_text),
    )
  )
    return null;
  const id =
    typeof r.id === "string"
      ? r.id.trim()
      : Number.isSafeInteger(r.id)
        ? String(r.id)
        : "";
  if (!id || !("full_text" in r || r.metadata || r.media || r.quoted_status))
    throw Error("Expected X id (string) and full_text, media or article");
  const article = (
    r.metadata as {
      article?: {
        article_results?: {
          result?: { title?: string; preview_text?: string };
        };
      };
    }
  )?.article?.article_results?.result;
  const title = clean(article?.title),
    preview = clean(article?.preview_text);
  const quote = clean((r.quoted_status as { full_text?: string })?.full_text);
  const author = clean(r.name),
    user = clean(r.screen_name).replace(/^@/, "");
  const handle = user ? "@" + user : "";
  const media_types = Array.isArray(r.media)
    ? [...new Set(r.media.map((m) => clean(m?.type)).filter(Boolean))]
    : [];
  const body = [preview, clean(r.full_text)].filter(Boolean).join("\n");
  if (!body && !quote && !title && !media_types.length) return null;
  const text = body + (quote ? "\n\nQuoted:\n" + quote : "");
  const embed_text = [title, body, quote, author, handle]
    .join(" ")
    .replace(/https?:\/\/t\.co\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return {
    source,
    external_id: id,
    title,
    text,
    embed_text,
    author,
    handle,
    url: link(
      clean(r.url) ||
        "https://x.com/" +
          (encodeURIComponent(user) || "i") +
          "/status/" +
          encodeURIComponent(id),
    ).href,
    created_at: iso(clean(r.created_at)),
    media_types,
    likes: count(r.favorite_count),
    views: count(r.views_count),
  };
}
