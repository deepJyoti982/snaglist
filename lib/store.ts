import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Report } from "./types";

type NewReport = Omit<Report, "id" | "createdAt">;
type Row = { id: string; created_at: string; url: string; data: NewReport };

interface Store {
  save(url: string, report: NewReport): Promise<string>;
  get(id: string): Promise<Report | null>;
  findRecent(url: string, maxAgeMs: number): Promise<string | null>;
  countSince(ms: number): Promise<number>;
}

const toReport = (row: Row): Report => ({ ...row.data, id: row.id, createdAt: row.created_at });
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

function supabaseStore(url: string, key: string): Store {
  const reports = () =>
    createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).from("reports");
  return {
    async save(pageUrl, data) {
      const { data: row, error } = await reports().insert({ url: pageUrl, data }).select("id").single();
      if (error) throw error;
      return row.id as string;
    },
    async get(id) {
      const { data, error } = await reports().select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data ? toReport(data as Row) : null;
    },
    async findRecent(pageUrl, maxAgeMs) {
      const { data, error } = await reports()
        .select("id").eq("url", pageUrl).gte("created_at", ago(maxAgeMs))
        .order("created_at", { ascending: false }).limit(1);
      if (error) throw error;
      return (data?.[0]?.id as string | undefined) ?? null;
    },
    async countSince(ms) {
      const { count, error } = await reports()
        .select("id", { count: "exact", head: true }).gte("created_at", ago(ms));
      if (error) throw error;
      return count ?? 0;
    },
  };
}

/** For local development only. Everything is lost when the server restarts. */
function memoryStore(): Store {
  const shared = globalThis as typeof globalThis & { __reports?: Map<string, Row> };
  const rows = (shared.__reports ??= new Map());
  const since = (ms: number) => [...rows.values()].filter((r) => r.created_at >= ago(ms));
  return {
    async save(url, data) {
      const id = crypto.randomUUID();
      rows.set(id, { id, created_at: new Date().toISOString(), url, data });
      return id;
    },
    async get(id) {
      const row = rows.get(id);
      return row ? toReport(row) : null;
    },
    async findRecent(url, maxAgeMs) {
      return since(maxAgeMs).filter((r) => r.url === url).at(-1)?.id ?? null;
    },
    async countSince(ms) {
      return since(ms).length;
    },
  };
}

export function getStore(): Store {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, NODE_ENV } = process.env;
  if (SUPABASE_URL && SUPABASE_SECRET_KEY) return supabaseStore(SUPABASE_URL, SUPABASE_SECRET_KEY);
  if (NODE_ENV === "production") throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY.");
  return memoryStore();
}
