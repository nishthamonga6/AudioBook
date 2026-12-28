/** Browser-side JSON call. Throws an Error with a message that can be shown as it is. */
export async function api<T = { ok: true }>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Error("No connection. Check your internet and try again.");
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && !location.pathname.startsWith("/auth")) location.assign("/auth");
  if (!res.ok) throw Object.assign(new Error(data?.error ?? "Something broke on our side. Try again in a moment."), { code: data?.code as string | undefined });
  return data as T;
}
