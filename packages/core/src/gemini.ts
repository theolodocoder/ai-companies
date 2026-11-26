// Thin client for the Gemini REST API (free tier from Google AI Studio).
// Plain fetch, no SDK: we only need generateContent and embedContent.

const BASE = "https://generativelanguage.googleapis.com/v1beta";
export const CHAT_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
/** Used when the main model is overloaded, rate limited or too slow. Fast and on the free tier. */
export const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite";
// How long to wait for the main model before trying the fallback.
const PRIMARY_TIMEOUT_MS = 12_000;
export const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
export const EMBED_DIMS = 768;

/** Thrown when the model quota or the demo's own limits are used up. UI shows "busy, try again". */
export class BusyError extends Error {
  retryAfterSeconds: number;
  constructor(retryAfterSeconds = 30, message = "busy") {
    super(message);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export type Part =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { functionCall: { name: string; args: Record<string, unknown>; id?: string }; thoughtSignature?: string }
  | { functionResponse: { name: string; response: Record<string, unknown>; id?: string } };
export type Content = { role: "user" | "model"; parts: Part[] };
export type FunctionDeclaration = { name: string; description: string; parameters?: Record<string, unknown> };

type GenerateOptions = {
  system?: string;
  contents: Content[];
  tools?: FunctionDeclaration[];
  /** JSON schema (OpenAPI subset) for structured output. */
  responseSchema?: Record<string, unknown>;
  temperature?: number;
  model?: string;
};

function key() {
  const k = process.env.GEMINI_API_KEY;
  if (!k) throw new Error("GEMINI_API_KEY is not set");
  return k;
}

/** Overloaded, rate limited, slow or retired: worth trying the fallback model. */
class Unavailable extends Error {
  retryAfterSeconds: number;
  constructor(retryAfterSeconds: number, message: string) {
    super(message);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function call(path: string, body: unknown, timeoutMs = 55_000): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new Unavailable(30, "timeout");
    throw e;
  }
  if (res.status === 429 || res.status === 503 || res.status === 404) {
    const info = await res.text();
    const m = info.match(/retry in ([\d.]+)s/i) || info.match(/"retryDelay":\s*"(\d+)s"/);
    throw new Unavailable(m ? Math.ceil(Number(m[1])) : 30, `gemini ${res.status}`);
  }
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 500)}`);
  return res.json();
}

/** Tries the main model, then the fallback. Throws BusyError only when both are unavailable. */
async function callWithFallback(models: string[], method: string, body: unknown) {
  const list = [...new Set(models)];
  for (const [i, m] of list.entries()) {
    try {
      return { json: await call(`models/${m}:${method}`, body, i < list.length - 1 ? PRIMARY_TIMEOUT_MS : 55_000), model: m };
    } catch (e) {
      if (!(e instanceof Unavailable)) throw e;
      if (i === list.length - 1) throw new BusyError(e.retryAfterSeconds, e.message);
    }
  }
  throw new BusyError(30, "no model");
}

export async function generate(o: GenerateOptions) {
  const body: Record<string, unknown> = {
    contents: o.contents,
    generationConfig: {
      temperature: o.temperature ?? 0.2,
      ...(o.responseSchema && { responseMimeType: "application/json", responseSchema: o.responseSchema }),
    },
  };
  if (o.system) body.systemInstruction = { parts: [{ text: o.system }] };
  if (o.tools?.length) body.tools = [{ functionDeclarations: o.tools }];
  // A conversation that already fell back stays on that model (tool-call history is model specific).
  const { json, model } = await callWithFallback(o.model ? [o.model] : [CHAT_MODEL, FALLBACK_MODEL], "generateContent", body);
  const cand = json.candidates?.[0];
  const parts: Part[] = cand?.content?.parts ?? [];
  const text = parts.map((p) => ("text" in p ? p.text : "")).join("");
  const calls = parts.filter((p): p is Extract<Part, { functionCall: unknown }> => "functionCall" in p);
  return { parts, text, calls, model, finishReason: cand?.finishReason as string | undefined, usage: json.usageMetadata };
}

/** Structured output, parsed. Caller validates the shape with zod. */
export async function generateJson<T = unknown>(o: GenerateOptions & { responseSchema: Record<string, unknown> }) {
  return (await generateJsonWithModel<T>(o)).value;
}

/** Like generateJson, and says which model answered (for logs and evals). */
export async function generateJsonWithModel<T = unknown>(o: GenerateOptions & { responseSchema: Record<string, unknown> }) {
  const r = await generate(o);
  try {
    return { value: JSON.parse(r.text) as T, model: r.model };
  } catch {
    throw new Error(`Model returned invalid JSON (${r.finishReason})`);
  }
}

export async function embed(texts: string[], task: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY") {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);
    const { json } = await callWithFallback([EMBED_MODEL], "batchEmbedContents", {
      requests: batch.map((text) => ({
        model: `models/${EMBED_MODEL}`,
        content: { parts: [{ text }] },
        taskType: task,
        outputDimensionality: EMBED_DIMS,
      })),
    });
    // Truncated (non-3072) embeddings must be re-normalised before cosine search.
    for (const e of json.embeddings) {
      const v: number[] = e.values;
      const n = Math.hypot(...v) || 1;
      out.push(v.map((x) => x / n));
    }
  }
  return out;
}
