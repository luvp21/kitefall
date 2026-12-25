/** Calls one of our own API routes and turns failures into a message people can read. */
export async function post<T>(path: string, body: object): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? "Bhai ka network atak gaya. Dobara try karo.");
  return data as T;
}
