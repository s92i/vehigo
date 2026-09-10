export async function rideApi<T>(url: string, body?: unknown, method = "PATCH", signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
    cache: "no-store", signal: signal ?? AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Unable to update trips. Please try again.");
  return data as T;
}
