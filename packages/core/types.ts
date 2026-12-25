export type Source = "x_bookmark" | "chrome_history";
export interface Entry {
  source: Source;
  external_id: string;
  title: string;
  text: string;
  embed_text: string;
  author: string;
  handle: string;
  url: string;
  created_at: string | null;
  media_types: string[];
  likes: number;
  views: number;
}
export interface Item extends Entry {
  id: number;
  category: string;
  tags: string[];
  ingested_at: string;
}
export interface Run {
  id: number;
  source: Source;
  file_name: string;
  total: number;
  parsed: number;
  classified: number;
  embedded: number;
  inserted: number;
  updated: number;
  skipped: number;
  started_at: string;
  finished_at: string | null;
  status: "queued" | "running" | "done" | "failed";
  error: string | null;
}
export interface Group {
  category: string;
  count: number;
}
export interface Stats {
  total: number;
  categories: Group[];
  sources: Record<string, number>;
  last_ingest: Run | null;
}
export interface Page {
  items: Item[];
  total: number;
  limit: number;
  offset: number;
}
