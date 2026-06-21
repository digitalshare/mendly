// HydraDB v2 raw-HTTP wrapper. Server-only.
// Memory store for the agent: distilled, per-user summaries the agent should
// recall on later turns. Postgres remains the system of record; HydraDB is
// the curated subset.

const BASE = "https://api.hydradb.com";
const TENANT_ID = "mendly";

function key(): string {
  const k = process.env.HYDRA_API_KEY;
  if (!k) throw new Error("HYDRA_API_KEY missing");
  return k;
}

async function call(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
  bodyType: "json" | "form" = "json",
): Promise<any> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key()}`,
    "API-Version": "2",
  };
  if (bodyType === "json") headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? (bodyType === "form" ? (body as BodyInit) : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  let parsed: any = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* keep raw */ }
  if (!res.ok) {
    const reqId = parsed?.meta?.request_id ?? "unknown";
    throw new Error(`HydraDB ${method} ${path} failed (${res.status}, req ${reqId}): ${text.slice(0, 400)}`);
  }
  return parsed;
}

let tenantReadyPromise: Promise<void> | null = null;

export async function ensureTenant(): Promise<void> {
  if (tenantReadyPromise) return tenantReadyPromise;
  tenantReadyPromise = (async () => {
    try {
      await call("POST", "/tenants", { tenant_id: TENANT_ID });
    } catch (e) {
      const msg = (e as Error).message;
      if (!/already|exists|409|conflict/i.test(msg)) throw e;
    }
    for (let i = 0; i < 15; i++) {
      try {
        const status = await call(
          "GET",
          `/tenants/status?tenant_id=${encodeURIComponent(TENANT_ID)}`,
        );
        if (status?.data?.infra?.ready_for_ingestion) return;
      } catch { /* keep polling */ }
      await new Promise((r) => setTimeout(r, 2000));
    }
  })();
  return tenantReadyPromise;
}

export type CuratorMeta = {
  tier: "working" | "durable";
  importance: "high" | "medium" | "low";
  topic: "medication" | "exercise" | "symptom" | "restriction" | "appointment" | "other";
  related_to?: string;
  source_event_id?: string;
  supersedes?: string;
};

// Render meta as a compact tag prefix that the LLM sees in retrieved context.
// We embed it in the text because HydraDB hybrid search uses the text body;
// keeping meta in-band guarantees it survives retrieval and supports filtering
// after the fact in the application layer.
function renderMeta(meta?: CuratorMeta): string {
  if (!meta) return "";
  const parts: string[] = [
    `tier=${meta.tier}`,
    `importance=${meta.importance}`,
    `topic=${meta.topic}`,
  ];
  if (meta.related_to) parts.push(`related_to=${meta.related_to}`);
  if (meta.source_event_id) parts.push(`source=${meta.source_event_id}`);
  return `[MEM ${parts.join(" ")}] `;
}

// Store a short summary under a user (sub_tenant).
export async function ingestMemory(opts: {
  userId: string;
  id: string;
  text: string;
  infer?: boolean;
  meta?: CuratorMeta;
}): Promise<{ id: string } | null> {
  try {
    await ensureTenant();
    const body = `${renderMeta(opts.meta)}${opts.text}`;
    const form = new FormData();
    form.append("type", "memory");
    form.append("tenant_id", TENANT_ID);
    form.append("sub_tenant_id", opts.userId);
    form.append("memories", JSON.stringify([
      { id: opts.id, title: opts.id, text: body, infer: opts.infer ?? true },
    ]));
    const res = await call("POST", "/context/ingest", form, "form");
    const first = res?.data?.results?.[0];
    return first ? { id: first.id } : null;
  } catch (e) {
    console.error("[hydra] ingestMemory failed:", (e as Error).message);
    return null;
  }
}

// Best-effort delete (used by the Curator on supersede / decay).
export async function deleteMemory(opts: { userId: string; id: string }): Promise<boolean> {
  try {
    await ensureTenant();
    await call("POST", "/context/delete", {
      type: "memory",
      tenant_id: TENANT_ID,
      sub_tenant_id: opts.userId,
      ids: [opts.id],
    });
    return true;
  } catch (e) {
    console.warn("[hydra] deleteMemory soft-failed:", (e as Error).message);
    return false;
  }
}

export type MemoryQueryOpts = {
  userId: string;
  query: string;
  alpha?: number;           // 0..1 — higher = more semantic, lower = more lexical
  recencyBias?: number;     // 0..1 — emphasis on recently-ingested memories
  limit?: number;
};

export async function queryMemories(
  opts: MemoryQueryOpts,
): Promise<Array<{ text: string; score?: number }>> {
  try {
    await ensureTenant();
    const body: Record<string, unknown> = {
      tenant_id: TENANT_ID,
      sub_tenant_id: opts.userId,
      query: opts.query,
      type: "memory",
      query_by: "hybrid",
      mode: "fast",
    };
    if (typeof opts.alpha === "number") body.alpha = opts.alpha;
    if (typeof opts.recencyBias === "number") body.recency_bias = opts.recencyBias;
    if (typeof opts.limit === "number") body.limit = opts.limit;

    const res = await call("POST", "/query", body);
    const chunks = res?.data?.chunks ?? [];
    return chunks
      .map((c: any) => ({ text: c?.text ?? c?.content ?? "", score: c?.score }))
      .filter((c: { text: string }) => c.text);
  } catch (e) {
    console.error("[hydra] queryMemories failed:", (e as Error).message);
    return [];
  }
}

// Run multiple adaptive queries (formulated by the Curator) and dedupe.
export async function queryMemoriesAdaptive(opts: {
  userId: string;
  queries: Array<{ query: string; alpha?: number; recencyBias?: number; limit?: number }>;
}): Promise<Array<{ text: string; score?: number }>> {
  const all = await Promise.all(
    opts.queries.map((q) => queryMemories({ userId: opts.userId, ...q })),
  );
  const seen = new Set<string>();
  const out: Array<{ text: string; score?: number }> = [];
  for (const list of all) {
    for (const m of list) {
      if (seen.has(m.text)) continue;
      seen.add(m.text);
      out.push(m);
    }
  }
  return out.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 10);
}
