"use client";
import { useEffect, useState } from "react";

export function useAdminData<T>(url: string) {
  const [state, setState] = useState<{ url: string; data?: T; error?: string }>({ url });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController;
    let accessDenied = false;
    async function load() {
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (!response.ok) {
          accessDenied = response.status === 401 || response.status === 403;
          const body = await response.json().catch(() => ({}));
          throw new Error(body.message || "Unable to load admin activity. Please try again.");
        }
        const data = await response.json() as T;
        if (!disposed) setState({ url, data });
      } catch (cause) {
        if (!disposed) setState(previous => ({ url, data: !accessDenied && previous.url === url ? previous.data : undefined, error: cause instanceof Error && cause.name !== "AbortError" ? cause.message : "The request timed out. Please try again." }));
      } finally {
        clearTimeout(timeout);
        if (!disposed && !accessDenied) timer = setTimeout(poll, 30000);
      }
    }
    function poll() {
      if (document.hidden) { timer = setTimeout(poll, 30000); return; }
      void load();
    }
    void load();
    return () => { disposed = true; clearTimeout(timer); controller?.abort(); };
  }, [url, attempt]);
  const current = state.url === url ? state : { url };
  return { ...current, loading: !current.data && !current.error, refresh: () => setAttempt(value => value + 1) };
}
