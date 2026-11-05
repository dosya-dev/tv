import { useCallback, useEffect, useRef, useState } from "react";
import { mediaKind, type FileItem } from "@/core";
import { useNav } from "./nav";

export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/** Run an async loader when deps change; keeps the last data while reloading. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let live = true;
    setLoading(true);
    fnRef
      .current()
      .then((d) => {
        if (!live) return;
        setData(d);
        setError(null);
      })
      .catch((e) => {
        if (live) setError(e);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload };
}

/** Open a tile: photos go to the viewer (with their neighbours), videos to the resume check. */
export function useOpenFile() {
  const nav = useNav();
  return useCallback(
    (file: FileItem, list: FileItem[], title: string, folderPath: string | null = null) => {
      if (mediaKind(file) === "video") {
        nav.push({ name: "video", file, folderPath });
        return;
      }
      const photos = list.filter((f) => mediaKind(f) === "photo");
      nav.push({ name: "photo", items: photos, index: Math.max(0, photos.findIndex((f) => f.id === file.id)), title });
    },
    [nav],
  );
}
