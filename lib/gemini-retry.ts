const RETRY_DELAYS_MS = [1500, 3000];

export class GeminiTransientError extends Error {
  readonly status: 503 | 429;

  constructor(status: 503 | 429, message: string) {
    super(message);
    this.name = "GeminiTransientError";
    this.status = status;
  }
}

function detectTransientStatus(err: unknown): 503 | 429 | null {
  if (err && typeof err === "object") {
    const obj = err as {
      status?: unknown;
      code?: unknown;
      statusCode?: unknown;
      error?: { code?: unknown; status?: unknown };
    };
    const numericCandidates = [
      obj.status,
      obj.code,
      obj.statusCode,
      obj.error?.code,
    ];
    for (const candidate of numericCandidates) {
      if (candidate === 503 || candidate === "503") return 503;
      if (candidate === 429 || candidate === "429") return 429;
    }
  }

  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (
    /\b503\b/.test(msg) ||
    /\bUNAVAILABLE\b/i.test(msg) ||
    /overloaded|high demand/i.test(msg)
  ) {
    return 503;
  }
  if (
    /\b429\b/.test(msg) ||
    /\bRESOURCE_EXHAUSTED\b/i.test(msg) ||
    /rate[- ]?limit|quota/i.test(msg)
  ) {
    return 429;
  }

  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retries a Gemini API call up to 3 attempts (initial + 1.5s + 3s exponential backoff)
 * ONLY on transient 503 (Service Unavailable / Overloaded) or 429 (Rate Limited) errors.
 */
export async function withGeminiRetry<T>(fn: () => Promise<T>): Promise<T> {
  const maxAttempts = RETRY_DELAYS_MS.length + 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      const transientStatus = detectTransientStatus(err);
      if (!transientStatus) {
        throw err;
      }

      if (attempt < maxAttempts) {
        await sleep(RETRY_DELAYS_MS[attempt - 1]);
        continue;
      }

      if (transientStatus === 503) {
        throw new GeminiTransientError(
          503,
          "Gemini AI is temporarily busy (503). Please wait a few seconds and try again.",
        );
      }

      throw new GeminiTransientError(
        429,
        "Gemini AI rate limit reached (429). Please wait a moment and try again.",
      );
    }
  }

  throw new GeminiTransientError(
    503,
    "Gemini AI is temporarily busy (503). Please wait a few seconds and try again.",
  );
}

/**
 * Formats route errors cleanly, preserving friendly 503/429 messages instead of raw SDK JSON.
 */
export function formatGeminiRouteError(
  err: unknown,
  fallbackMessage: string,
): { message: string; status: number } {
  if (err instanceof GeminiTransientError) {
    return { message: err.message, status: err.status };
  }
  const message = err instanceof Error ? err.message : fallbackMessage;
  return { message, status: 500 };
}
