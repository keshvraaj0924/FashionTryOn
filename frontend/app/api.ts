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
export function actionError(
  code: unknown,
  action: "draft" | "save" | "checkout" | "catalog",
) {
  if (code === 429) return "Too many requests. Wait a minute and try again.";
  if (
    code === 504 ||
    (code instanceof DOMException && code.name === "TimeoutError")
  )
    return "The request took too long. Please try again.";
  if (code === 401 || code === 403)
    return "Retailer access denied. Sign in with a valid retailer token.";
  if (code === 413)
    return "That upload is too large. Choose a smaller product photo.";
  if (code === 422)
    return "Check the product name, price, photo and variant ID.";
  if (action === "draft")
    return code === 503
      ? "NVIDIA access is unavailable. Ask the store owner to check the key or write a description manually."
      : "We couldn’t draft a description. Try again or enter your own.";
  if (action === "checkout")
    return code === 404 || code === 409
      ? "An item is unavailable. Refresh the shop and review your bag."
      : "Checkout is temporarily unavailable. Your bag is saved in this tab.";
  if (code === 404)
    return "This item is no longer available. Refresh the catalog.";
  if (action === "save")
    return "We couldn’t confirm your changes. Refresh the catalog before trying again.";
  return "We couldn’t load the catalog. Check your connection and try again.";
}
