import type { components } from "./schema";
export type Garment = components["schemas"]["Garment"];
export type Grant = components["schemas"]["SessionGrant"];
export type Stats = components["schemas"]["Stats"];
export async function request<T>(
  path: string,
  token = "",
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch("/api/v1/" + path, {
    method,
    cache: "no-store",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: JSON.stringify(body),
    signal: signal || AbortSignal.timeout(8000),
    keepalive: method === "DELETE",
  });
  if (!res.ok) throw res.status;
  return res.status === 204 ? (undefined as T) : res.json();
}
export function errorText(code: unknown) {
  if (
    (code instanceof DOMException && code.name === "TimeoutError") ||
    code === 504
  )
    return "Request timed out.";
  if (code === 503 || code === 429) return "Studio at capacity.";
  if (code === 404) return "Item no longer available.";
  if (code === 502) return "Simulation failed.";
  return "Studio unavailable.";
}
