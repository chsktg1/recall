import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  Search,
  LockKeyhole,
  Upload,
  LibraryBig,
  ChevronDown,
  ChevronUp,
  Heart,
  ChartNoAxesColumn,
  Globe,
  Bookmark,
  SlidersHorizontal,
  X,
  FileJson,
  Image,
  Layers,
  Code2,
  BrainCircuit,
  Clapperboard,
  GraduationCap,
  BriefcaseBusiness,
  Landmark,
  Palette,
  ChartSpline,
  Plane,
  Atom,
  Activity,
  Trophy,
  Newspaper,
  Lightbulb,
  Smile,
  Calculator,
  Building,
  Monitor,
  Folder,
  Check,
} from "lucide-react";
import type { Item, Page, Stats, Run, Group } from "@recall/core";
import "./style.css";
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch("/api/" + path, init);
  const body = await res.json();
  if (!res.ok) throw Error(body.message || "Request failed");
  return body;
}
const date = (v: string | null) =>
  v
    ? new Date(v).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "Undated";
const source = (s: string) =>
  s === "x_bookmark" ? "X bookmarks" : "Chrome history";
const glyphs: Record<string, typeof Search> = {
  AI: BrainCircuit,
  Software: Code2,
  Data: Calculator,
  Jobs: BriefcaseBusiness,
  Startups: Building,
  Finance: ChartSpline,
  India: Landmark,
  Telugu: Clapperboard,
  Entertainment: Smile,
  Health: Activity,
  Science: Atom,
  Education: GraduationCap,
  Productivity: Monitor,
  Design: Palette,
  Sports: Trophy,
  Travel: Plane,
  "Self-Improvement": Lightbulb,
  News: Newspaper,
  Media: Image,
};
function Categories({
  groups,
  choose,
}: {
  groups: Group[];
  choose: (c: string) => void;
}) {
  const [all, expand] = useState(false);
  return (
    <section className="categories">
      <div className="row">
        <h2>Browse by category</h2>
        {groups.length > 6 && (
          <button className="link" onClick={() => expand(!all)}>
            {all ? "Show fewer" : "View all " + groups.length}
            {all ? <ChevronUp /> : <ChevronDown />}
          </button>
        )}
      </div>
      <div className="chips">
        {groups.slice(0, all ? undefined : 6).map((g) => {
          const Icon = glyphs[g.category.split(/[ ,]/)[0]] || Folder;
          return (
            <button key={g.category} onClick={() => choose(g.category)}>
              <Icon />
              <span>{g.category}</span>
              <small>{g.count}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}
function Card({
  item,
  detail,
  open,
  choose,
}: {
  item: Item;
  detail?: boolean;
  open: (id: number) => void;
  choose: (c: string) => void;
}) {
  const [body, quote] = item.text.split("\n\nQuoted:\n"),
    x = item.source === "x_bookmark";
  return (
    <article>
      <div className="byline">
        <span className="source">{x ? <Bookmark /> : <Globe />}</span>
        <div className="who">
          <strong>{item.author || item.handle || source(item.source)}</strong>
          {item.author && <span>{item.handle}</span>}
          <span>·</span>
          <time>{date(item.created_at)}</time>
        </div>
        <button className="tag" onClick={() => choose(item.category)}>
          {item.category}
        </button>
      </div>
      {item.title && <h3>{item.title}</h3>}
      {body && body !== item.title && <p>{body}</p>}
      {quote && <blockquote>{quote}</blockquote>}
      {detail && (
        <div className="meta">
          <p>
            {source(item.source)} · Imported {date(item.ingested_at)}
          </p>
          <p>{item.url}</p>
          {item.tags.map((t) => (
            <span className="tag" key={t}>
              {t}
            </span>
          ))}
        </div>
      )}
      <footer>
        {x && (
          <span>
            <Heart />
            {item.likes.toLocaleString()}
          </span>
        )}
        <span>
          <ChartNoAxesColumn />
          {item.views.toLocaleString()} {x ? "views" : "visits"}
        </span>
        {item.media_types.map((m) => (
          <span key={m}>
            <Image />
            {m}
          </span>
        ))}
        <div className="spacer" />
        {!detail && <button onClick={() => open(item.id)}>Details</button>}
        <a href={item.url} target="_blank" rel="noreferrer">
          Open original
          <ArrowUpRight />
        </a>
      </footer>
    </article>
  );
}
function Imports({ refresh }: { refresh: () => void }) {
  const [runs, set] = useState<Run[]>([]),
    [src, change] = useState("x_bookmark"),
    [busy, uploading] = useState(false),
    [error, fail] = useState(""),
    [drag, hover] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [revision, bump] = useState(0);
  useEffect(() => {
    let active = true,
      timer: number;
    async function poll() {
      try {
        const data = await api<Run[]>("ingest");
        if (!active) return;
        set(data);
        if (data.some((r) => !r.finished_at))
          timer = window.setTimeout(poll, 450);
        else refresh();
      } catch (e) {
        if (active) fail(String(e));
      }
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [revision]);
  async function upload(f?: File) {
    if (!f || busy) return;
    uploading(true);
    fail("");
    try {
      const form = new FormData();
      form.append("source", src);
      form.append("file", f);
      await api("ingest", { method: "POST", body: form });
      bump((n) => n + 1);
    } catch (e) {
      fail(String(e));
    } finally {
      uploading(false);
    }
  }
  return (
    <main className="import">
      <h1>Import data</h1>
      <p>
        Choose the source, then add a JSON export. Existing items are updated
        only when they change.
      </p>
      <div className="tabs">
        {["x_bookmark", "chrome_history"].map((s) => (
          <button
            className={src === s ? "on" : ""}
            key={s}
            onClick={() => change(s)}
          >
            {s === "x_bookmark" ? <Bookmark /> : <Globe />}
            {source(s)}
            {s === src && <Check />}
          </button>
        ))}
      </div>
      <input
        type="file"
        hidden
        accept=".json"
        ref={file}
        onChange={(e) => {
          upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <button
        className={"drop " + (drag ? "over" : "")}
        disabled={busy}
        onDragOver={(e) => {
          e.preventDefault();
          hover(true);
        }}
        onDragLeave={() => hover(false)}
        onDrop={(e) => {
          e.preventDefault();
          hover(false);
          upload(e.dataTransfer.files[0]);
        }}
        onClick={() => file.current?.click()}
      >
        <FileJson />
        <strong>
          {busy ? "Uploading…" : "Drop your " + source(src) + " file here"}
        </strong>
        <span>
          or <u>choose a file</u> · JSON up to 64 MB
        </span>
      </button>
      {error && <p role="alert">{error}</p>}
      {runs
        .filter((r) => !r.finished_at)
        .map((r) => (
          <section key={r.id} aria-live="polite">
            {r.file_name} · {r.status}
            <progress max={r.total || 1} value={r.embedded + r.skipped} />
            {r.parsed} parsed · {r.classified} classified · {r.embedded}{" "}
            embedded
          </section>
        ))}
      <div className="row">
        <h2>Import history</h2>
        <small>{runs.length} runs</small>
      </div>
      {!runs.length ? (
        <p>No imports yet. Try a file from the samples folder.</p>
      ) : (
        <div className="table">
          <table>
            <thead>
              <tr>
                {[
                  "File / Source",
                  "Status",
                  "Total",
                  "New",
                  "Updated",
                  "Skipped",
                  "Embedded",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.file_name}
                    <small>
                      {source(r.source)} ·{" "}
                      {new Date(r.started_at).toLocaleString()}
                    </small>
                  </td>
                  <td className={r.status}>
                    {r.status}
                    {r.error && <small role="alert">{r.error}</small>}
                  </td>
                  <td>{r.total}</td>
                  <td>{r.inserted}</td>
                  <td>{r.updated}</td>
                  <td>{r.skipped}</td>
                  <td>{r.embedded}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
const defaults = {
  category: "",
  source: "",
  from: "",
  to: "",
  has_media: "",
  sort: "relevance",
};
function App() {
  const [importing, navigate] = useState(location.hash === "#import"),
    [stats, setStats] = useState<Stats>(),
    [error, fail] = useState("");
  const [draft, type] = useState(""),
    [q, query] = useState(""),
    [filters, set] = useState(defaults),
    [advanced, show] = useState(false);
  const [page, result] = useState<Page>(),
    [loading, load] = useState(false),
    [detail, view] = useState<Item>();
  const input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    request = useRef(0);
  const home =
    !q &&
    Object.entries(filters).every(
      ([k, v]) => v === defaults[k as keyof typeof defaults],
    ) &&
    !advanced;
  function reset() {
    type("");
    query("");
    set(defaults);
    show(false);
    view(undefined);
    location.hash = "";
    window.scrollTo(0, 0);
  }
  function choose(category: string) {
    set((f) => ({ ...f, category }));
    view(undefined);
    window.scrollTo(0, 0);
  }
  function refresh() {
    api<Stats>("stats")
      .then(setStats)
      .catch((e) => fail(String(e)));
  }
  useEffect(() => {
    function hash() {
      navigate(location.hash === "#import");
      refresh();
      window.scrollTo(0, 0);
    }
    function shortcut(e: KeyboardEvent) {
      if (e.key === "/" && document.activeElement === document.body) {
        e.preventDefault();
        input.current?.focus();
      }
    }
    hash();
    window.addEventListener("hashchange", hash);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("hashchange", hash);
      window.removeEventListener("keydown", shortcut);
    };
  }, []);
  useEffect(() => {
    if (stats?.last_ingest && !stats.last_ingest.finished_at) {
      const t = setTimeout(refresh, 500);
      return () => clearTimeout(t);
    }
  }, [stats]);
  async function search(offset = 0) {
    const seq = ++request.current;
    load(true);
    fail("");
    if (!offset) result(undefined);
    try {
      const params = new URLSearchParams({
        q,
        ...filters,
        limit: "100",
        offset: String(offset),
      });
      for (const k of Object.keys({ ...filters, q }))
        if (!params.get(k)) params.delete(k);
      const data = await api<Page>("search?" + params);
      if (seq === request.current)
        result((prev) => ({
          ...data,
          items: offset && prev ? [...prev.items, ...data.items] : data.items,
        }));
    } catch (e) {
      if (seq === request.current) fail(String(e));
    } finally {
      if (seq === request.current) load(false);
    }
  }
  useEffect(() => {
    if (!importing) search();
  }, [q, filters, importing, stats?.total, stats?.last_ingest?.finished_at]);
  useEffect(() => {
    if (detail) dialog.current?.showModal();
    else dialog.current?.close();
  }, [detail]);
  function open(id: number) {
    api<Item>("items/" + id)
      .then(view)
      .catch((e) => fail(String(e)));
  }
  return (
    <>
      <header>
        <nav>
          <button className="logo" onClick={reset}>
            <Layers />
            Recall
          </button>
          <button className={!importing ? "active" : ""} onClick={reset}>
            <LibraryBig />
            Library
          </button>
          <a className={importing ? "active" : ""} href="#import">
            <Upload />
            Import
          </a>
          <span className="spacer" />
          <small>
            <LockKeyhole />
            100% local
          </small>
        </nav>
      </header>
      {importing ? (
        <Imports refresh={refresh} />
      ) : (
        <main>
          <section className={home ? "hero" : "compact"}>
            {home && (
              <>
                <h1>
                  Find what you saved<span>.</span>
                </h1>
                <div className="summary">
                  {stats?.total.toLocaleString() ?? "…"} items <b>·</b>{" "}
                  {stats?.categories.length ?? "…"} categories <b>·</b> 100%
                  local
                </div>
              </>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                query(draft.trim());
              }}
            >
              <Search />
              <input
                ref={input}
                aria-label="Search library"
                maxLength={1024}
                type="text"
                value={draft}
                onChange={(e) => type(e.target.value)}
                placeholder="Search bookmarks and history…"
              />
              {draft ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    query("");
                    type("");
                  }}
                >
                  <X />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
              <button className="submit" aria-label="Run search">
                <ArrowRight />
              </button>
            </form>
          </section>
          {home && !!stats?.categories.length && (
            <Categories groups={stats.categories} choose={choose} />
          )}
          <div className="row results">
            <h2>{home ? "All items" : (page?.total ?? "…") + " results"}</h2>
            {!home && (
              <button className="link" onClick={reset}>
                Reset
              </button>
            )}
            <div className="spacer" />
            <button
              className={advanced ? "link" : ""}
              onClick={() => show(!advanced)}
            >
              <SlidersHorizontal />
              Filters
            </button>
            <select
              aria-label="Sort"
              value={filters.sort}
              onChange={(e) => set({ ...filters, sort: e.target.value })}
            >
              {Object.entries({
                relevance: q ? "Relevance" : "Latest",
                new: "Newest first",
                old: "Oldest first",
                likes: "Most liked",
                views: "Most viewed",
              }).map(([v, l]) => (
                <option value={v} key={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {filters.category && (
            <button className="tag selected" onClick={() => choose("")}>
              {filters.category}
              <X />
            </button>
          )}
          {advanced && (
            <div className="filters">
              {Object.entries({
                category: "Category",
                source: "Source",
                has_media: "Media",
                from: "From",
                to: "To",
              }).map(([key, label]) => {
                const params = {
                  value: filters[key as keyof typeof filters],
                  onChange: (
                    e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>,
                  ) => set({ ...filters, [key]: e.target.value }),
                };
                return (
                  <label key={key}>
                    {label}
                    {key === "from" || key === "to" ? (
                      <input type="date" {...params} />
                    ) : (
                      <select {...params}>
                        <option value="">Any</option>
                        {key === "category" ? (
                          stats?.categories.map((g) => (
                            <option key={g.category}>{g.category}</option>
                          ))
                        ) : key === "source" ? (
                          <>
                            <option value="x_bookmark">X bookmarks</option>
                            <option value="chrome_history">
                              Chrome history
                            </option>
                          </>
                        ) : (
                          <>
                            <option value="true">With media</option>
                            <option value="false">Without media</option>
                          </>
                        )}
                      </select>
                    )}
                  </label>
                );
              })}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          {page?.items.map((item) => (
            <Card key={item.id} {...{ item, open, choose }} />
          ))}
          {loading ? (
            <p role="status">Searching…</p>
          ) : page?.total === 0 ? (
            <div className="empty">
              <Search />
              <h2>{stats?.total ? "No results" : "Your library is empty"}</h2>
              {stats?.total ? (
                <p>
                  Try fewer words or clear filters. Semantic search matches
                  meaning, too.
                </p>
              ) : (
                <a className="link" href="#import">
                  Import your first JSON file <ArrowRight />
                </a>
              )}
            </div>
          ) : (
            page &&
            page.total > page.items.length && (
              <button
                className="more"
                onClick={() => search(page.items.length)}
              >
                Show More <ChevronDown />
              </button>
            )
          )}
          <dialog ref={dialog} onClose={() => view(undefined)}>
            <div className="row">
              <h2>Item details</h2>
              <button aria-label="Close" onClick={() => view(undefined)}>
                <X />
              </button>
            </div>
            {detail && <Card item={detail} detail {...{ open, choose }} />}
          </dialog>
        </main>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
