/**
 * Thin fetch wrapper for the Django API.
 *
 * In development Vite proxies `/api` to Django; in production Vercel rewrites
 * `/api/*` to the Render backend. Either way the browser calls same-origin URLs.
 */

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, unknown>;

  constructor(status: number, message: string, code = "error", fields?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const BASE = import.meta.env.VITE_API_BASE ?? "/api";

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.", "network");
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      body?.detail ?? `Request failed (${response.status}).`,
      body?.code,
      body?.fields,
    );
  }
  if (body === null) {
    // A 2xx that isn't JSON means something other than the API answered,
    // such as a misrouted request returning the app's own HTML page.
    throw new ApiError(
      response.status,
      "The server sent an unexpected response. Please try again.",
      "bad_response",
    );
  }
  return body as T;
}
