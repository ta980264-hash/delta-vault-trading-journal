export const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export type GeminiErrorCode =
  "not_configured" | "timeout" | "rate_limited" | "unavailable" | "invalid_output";

export class GeminiError extends Error {
  code: GeminiErrorCode;
  status: number | null;

  constructor(message: string, code: GeminiErrorCode, status: number | null = null) {
    super(message);
    this.name = "GeminiError";
    this.code = code;
    this.status = status;
  }
}

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

type GeminiPayload = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
};

/**
 * Calls the Gemini API directly from the server with a JSON response schema.
 * The API key travels only in the x-goog-api-key header and is never logged or returned.
 */
export async function generateGeminiJson<T>(input: {
  system: string;
  parts: GeminiPart[];
  responseSchema: Record<string, unknown>;
  signal: AbortSignal;
  maxOutputTokens?: number;
}): Promise<T> {
  const apiKey = process.env["GEMINI_API_KEY"];
  if (!apiKey) {
    throw new GeminiError("Gemini API key is not configured on the server.", "not_configured");
  }

  const body = {
    systemInstruction: { parts: [{ text: input.system }] },
    contents: [{ role: "user", parts: input.parts }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: input.responseSchema,
      temperature: 0,
      maxOutputTokens: input.maxOutputTokens ?? 2048,
      thinkingConfig: { thinkingLevel: "low" },
    },
  };

  const send = async (): Promise<Response> => {
    try {
      return await fetch(GEMINI_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: input.signal,
      });
    } catch (error) {
      const detail =
        error && typeof error === "object"
          ? `${(error as { name?: unknown }).name ?? ""} ${(error as { message?: unknown }).message ?? ""}`
          : String(error);
      if (input.signal.aborted || /abort|timeout/i.test(detail)) {
        throw new GeminiError("Gemini request timed out.", "timeout");
      }
      throw new GeminiError("Gemini request could not be sent.", "unavailable");
    }
  };

  let response = await send();
  // Gemini occasionally answers 503 "high demand"; a single short retry is safe for reads.
  if (response.status === 503 && !input.signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    if (input.signal.aborted) throw new GeminiError("Gemini request timed out.", "timeout");
    response = await send();
  }

  const raw = await response.text().catch(() => "");
  if (!response.ok) {
    if (response.status === 429) {
      throw new GeminiError("Gemini rate limit reached.", "rate_limited", 429);
    }
    // Never log request headers; the API key is only in x-goog-api-key.
    console.error(
      `[gemini] request failed status=${response.status} body=${raw.slice(0, 240).replace(/\s+/g, " ")}`,
    );
    if (response.status === 408 || response.status === 504) {
      throw new GeminiError("Gemini request timed out.", "timeout", response.status);
    }
    throw new GeminiError("Gemini request was rejected.", "unavailable", response.status);
  }

  let payload: GeminiPayload;
  try {
    payload = JSON.parse(raw) as GeminiPayload;
  } catch {
    throw new GeminiError("Gemini returned an unreadable response.", "invalid_output");
  }
  if (payload.promptFeedback?.blockReason) {
    throw new GeminiError("Gemini blocked the request.", "invalid_output");
  }
  const candidate = payload.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => part.thought !== true && typeof part.text === "string")
    .map((part) => part.text)
    .join("")
    .trim();
  if (!text) {
    throw new GeminiError(
      candidate?.finishReason === "MAX_TOKENS"
        ? "Gemini output was truncated."
        : "Gemini returned no content.",
      "invalid_output",
    );
  }
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new GeminiError("Gemini returned invalid JSON.", "invalid_output");
  }
}
