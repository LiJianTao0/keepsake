import { db } from '../db/db';

export type BlobStoreKind = 'opfs' | 'idb';

let probed: BlobStoreKind | null = null;
let probePromise: Promise<BlobStoreKind> | null = null;

async function getOpfsRoot(): Promise<any> {
  return await (navigator.storage as any).getDirectory();
}

async function doProbe(): Promise<BlobStoreKind> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && (navigator.storage as any).getDirectory) {
      const root = await getOpfsRoot();
      // 唯一探测文件名：多个标签页 / 并发读取时互不干扰
      const probeName = `.luma-probe-${Math.random().toString(36).slice(2, 10)}`;
      const fh = await root.getFileHandle(probeName, { create: true });
      const w = await fh.createWritable();
      try {
        await w.write(new Blob(['ok']));
        await w.close();
      } catch (e) {
        try {
          await w.abort();
        } catch {
          /* ignore */
        }
        throw e;
      }
      try {
        await root.removeEntry(probeName);
      } catch {
        /* ignore */
      }
      probed = 'opfs';
      return probed;
    }
  } catch {
    /* 继续降级 */
  }
  if (!probed) probed = 'idb';
  return probed;
}

/** 并发安全：首次探测只执行一次，所有调用方等待同一个 Promise，避免并发写入探测文件互相踩踏 */
function probe(): Promise<BlobStoreKind> {
  if (probed) return Promise.resolve(probed);
  if (!probePromise) {
    probePromise = doProbe().finally(() => {
      probePromise = null;
    });
  }
  return probePromise;
}

export function resetBlobStoreProbe(): void {
  probed = null;
  probePromise = null;
}

/** parts 为目录层级（不含文件名） */
async function resolveParent(parts: string[], create: boolean): Promise<any> {
  let dir = await getOpfsRoot();
  for (let i = 0; i < parts.length; i++) {
    dir = await dir.getDirectoryHandle(parts[i], { create });
  }
  return dir;
}

async function opfsPut(key: string, blob: Blob): Promise<void> {
  const parts = key.split('/').filter(Boolean);
  const name = parts.pop()!;
  const dir = await resolveParent(parts, true);
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  try {
    await w.write(blob);
    await w.close();
  } catch (e) {
    try {
      await w.abort();
    } catch {
      /* ignore */
    }
    throw e;
  }
}

async function opfsGet(key: string): Promise<Blob | null> {
  try {
    const parts = key.split('/').filter(Boolean);
    const name = parts.pop()!;
    const dir = await resolveParent(parts, false);
    const fh = await dir.getFileHandle(name);
    return await fh.getFile();
  } catch (e: any) {
    if (e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError')) return null;
    throw e;
  }
}

async function opfsDelete(key: string): Promise<void> {
  try {
    const parts = key.split('/').filter(Boolean);
    const name = parts.pop()!;
    const dir = await resolveParent(parts, false);
    await dir.removeEntry(name);
  } catch (e: any) {
    if (e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError')) return;
    throw e;
  }
}

async function opfsWalk(dir: any, prefix: string, out: string[]): Promise<void> {
  for await (const handle of dir.values()) {
    const path = prefix ? `${prefix}/${handle.name}` : handle.name;
    if (handle.kind === 'directory') {
      if (handle.name.startsWith('.')) continue;
      await opfsWalk(handle, path, out);
    } else {
      out.push(path);
    }
  }
}

async function opfsList(prefix = ''): Promise<string[]> {
  const out: string[] = [];
  try {
    await opfsWalk(await getOpfsRoot(), '', out);
  } catch {
    /* OPFS 不可用或根目录不可读 */
  }
  return prefix ? out.filter((k) => k.startsWith(prefix)) : out;
}

async function opfsClear(): Promise<void> {
  try {
    const root = await getOpfsRoot();
    const names: string[] = [];
    for await (const handle of root.values()) names.push(handle.name);
    for (const n of names) {
      if (n.startsWith('.')) continue;
      try {
        await root.removeEntry(n, { recursive: true });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

/**
 * 二进制存储：OPFS 优先，不可用时降级到 IndexedDB Blob 表。
 * key 形如 thumbs/{hash}.webp、previews/{hash}.jpg、originals/{id}.jpg
 */
export const blobstore = {
  async kind(): Promise<BlobStoreKind> {
    return probe();
  },
  async put(key: string, blob: Blob): Promise<void> {
    const kind = await probe();
    if (kind === 'opfs') return opfsPut(key, blob);
    await db.blobs.put({ key, blob, size: blob.size });
  },
  async get(key: string): Promise<Blob | null> {
    const kind = await probe();
    if (kind === 'opfs') return opfsGet(key);
    const row = await db.blobs.get(key);
    return row?.blob ?? null;
  },
  async delete(key: string): Promise<void> {
    const kind = await probe();
    if (kind === 'opfs') return opfsDelete(key);
    await db.blobs.delete(key);
  },
  async exists(key: string): Promise<boolean> {
    const kind = await probe();
    if (kind === 'opfs') return (await opfsGet(key)) !== null;
    return (await db.blobs.get(key)) !== undefined;
  },
  async list(prefix = ''): Promise<string[]> {
    const kind = await probe();
    if (kind === 'opfs') return opfsList(prefix);
    const keys = (await db.blobs.toCollection().primaryKeys()) as string[];
    return prefix ? keys.filter((k) => k.startsWith(prefix)) : keys;
  },
  async clear(): Promise<void> {
    const kind = await probe();
    if (kind === 'opfs') return opfsClear();
    await db.blobs.clear();
  },
};
