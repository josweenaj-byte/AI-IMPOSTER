import "server-only";

import type { z } from "zod";

/** A failure the client should see, with a stable machine-readable code. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const noStore = { "Cache-Control": "private, no-store" } as const;

export function json(data: unknown, init: ResponseInit = {}): Response {
  return Response.json(data, { ...init, headers: { ...noStore, ...(init.headers ?? {}) } });
}

/**
 * Wraps a route handler: HttpError becomes `{error:{code,message}}` with its status, anything else
 * becomes a 500 without leaking internals.
 */
export function handle<Args extends unknown[]>(fn: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ error: { code: err.code, message: err.message } }, { status: err.status });
      }
      console.error("[api] unhandled error", err);
      return json({ error: { code: "INTERNAL", message: "Something went wrong. Try again." } }, { status: 500 });
    }
  };
}

export async function parseJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "INVALID_JSON", "The request body must be JSON.");
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(400, "INVALID_INPUT", result.error.issues[0]?.message ?? "Invalid input.");
  }
  return result.data;
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}
