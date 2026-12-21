"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { REFRESH_MINUTES } from "@/lib/config";
import { BIRDS_CHANGED, withChange } from "./birdsChanged";

/**
 * Fetch JSON now, then again every `everyMs` while the tab is in view. A hidden
 * tab asks nothing; coming back to it catches up if the last answer is older
 * than `everyMs`. So a forgotten tab never checks more often than that.
 */
export function usePolling<T>(url: string | null, everyMs = REFRESH_MINUTES * 60_000) {
  const [data, setData] = useState<T | null>(null);
  const [at, setAt] = useState(0); // when `data` arrived (this browser's clock)
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);
  const alive = useRef(true);
  const lastLoad = useRef(0);

  const load = useCallback(async () => {
    if (!url) return;
    lastLoad.current = Date.now();
    try {
      const r = await fetch(withChange(url), { cache: "no-store" });
      if (!r.ok) throw new Error(`${r.status}`);
      const j = (await r.json()) as T;
      if (alive.current) {
        setData(j);
        setAt(Date.now());
        setError(null);
      }
    } catch (e) {
      if (alive.current) setError(String((e as Error).message || e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    alive.current = true;
    const first = setTimeout(load, 0);
    const due = () => document.visibilityState === "visible" && Date.now() - lastLoad.current >= everyMs - 1000;
    const id = setInterval(() => due() && load(), everyMs);
    const onVis = () => due() && load();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener(BIRDS_CHANGED, load);
    return () => {
      alive.current = false;
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener(BIRDS_CHANGED, load);
    };
  }, [load, everyMs]);

  return { data, at, error, loading, reload: load };
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [q]);
  return m;
}
