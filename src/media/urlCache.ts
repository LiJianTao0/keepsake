import { useEffect, useState } from 'react';
import { blobstore } from '../lib/blobstore';

export interface UrlCache {
  get(key: string): string | null;
  peek(key: string): string | null;
  put(key: string, url: string): string;
  remove(key: string): void;
  clear(): void;
}

function createUrlCache(max: number): UrlCache {
  const map = new Map<string, string>();
  const remove = (key: string) => {
    const url = map.get(key);
    if (url) {
      map.delete(key);
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }
  };
  return {
    peek(key) {
      return map.get(key) ?? null;
    },
    get(key) {
      const url = map.get(key);
      if (url) {
        map.delete(key);
        map.set(key, url);
        return url;
      }
      return null;
    },
    put(key, url) {
      const existing = map.get(key);
      if (existing) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
        return existing;
      }
      map.set(key, url);
      while (map.size > max) {
        const first = map.keys().next().value as string | undefined;
        if (first === undefined || first === key) break;
        remove(first);
      }
      return url;
    },
    remove,
    clear() {
      for (const url of map.values()) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
      }
      map.clear();
    },
  };
}

/** 缩略图 URL 小缓存（虚拟列表反复滚动不重复读取） */
export const thumbUrls = createUrlCache(600);
/** 查看器大图 URL 缓存（同时只保留少量） */
export const viewerUrls = createUrlCache(5);

export async function urlForBlobKey(cache: UrlCache, key: string): Promise<string | null> {
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const blob = await blobstore.get(key);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    return cache.put(key, url);
  } catch {
    return null;
  }
}

export function useBlobUrl(cache: UrlCache, key: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (key ? cache.peek(key) : null));
  useEffect(() => {
    if (!key) {
      setUrl(null);
      return;
    }
    const hit = cache.get(key);
    if (hit) {
      setUrl(hit);
      return;
    }
    let alive = true;
    setUrl(null);
    urlForBlobKey(cache, key).then((u) => {
      if (alive) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [cache, key]);
  return url;
}
