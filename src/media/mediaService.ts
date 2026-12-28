import type { MediaRequest, MediaResponse, PreviewResult, ThumbResult } from './protocol';

type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;

interface Pending {
  resolve: (r: MediaResponse) => void;
  reject: (e: Error) => void;
  workerIndex: number;
}

/** 媒体 Worker 池：缩略图 / ThumbHash 占位 / 主色 / 2048 展示版 */
class MediaService {
  private workers: (Worker | undefined)[] = [];
  private rr = 0;
  private seq = 0;
  private pending = new Map<string, Pending>();

  private poolSize(): number {
    const hc = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    const touch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0 && typeof window !== 'undefined' && /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent);
    if (touch) return 2;
    return Math.max(2, Math.min(4, (hc || 4) - 2));
  }

  private worker(i: number): Worker {
    let w = this.workers[i];
    if (!w) {
      w = new Worker(new URL('./thumb.worker.ts', import.meta.url), { type: 'module', name: `luma-media-${i}` });
      w.onmessage = (ev: MessageEvent<MediaResponse>) => {
        const msg = ev.data;
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          p.resolve(msg);
        }
      };
      w.onerror = (ev) => {
        const err = new Error(ev.message || '媒体处理线程出错');
        for (const [id, p] of this.pending) {
          if (p.workerIndex === i) {
            this.pending.delete(id);
            p.reject(err);
          }
        }
        this.workers[i] = undefined;
        try {
          w?.terminate();
        } catch {
          /* ignore */
        }
      };
      this.workers[i] = w;
    }
    return w;
  }

  private send(req: DistributiveOmit<MediaRequest, 'id'>): Promise<MediaResponse> {
    return new Promise((resolve, reject) => {
      const id = `m${++this.seq}`;
      const idx = this.rr++ % this.poolSize();
      this.pending.set(id, { resolve, reject, workerIndex: idx });
      try {
        this.worker(idx).postMessage({ ...req, id });
      } catch (e) {
        this.pending.delete(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  async thumb(blob: Blob): Promise<ThumbResult> {
    const res = await this.send({ kind: 'thumb', blob });
    if (!res.ok) throw new Error(res.error || '缩略图生成失败');
    if (res.kind !== 'thumb') throw new Error('响应类型不匹配');
    return {
      thumb: res.thumb,
      mime: res.mime,
      width: res.width,
      height: res.height,
      placeholder: res.placeholder,
      palette: res.palette,
    };
  }

  async preview(blob: Blob, max = 2048): Promise<PreviewResult> {
    const res = await this.send({ kind: 'preview', blob, max });
    if (!res.ok) throw new Error(res.error || '展示版生成失败');
    if (res.kind !== 'preview') throw new Error('响应类型不匹配');
    return { blob: res.blob, width: res.width, height: res.height };
  }
}

export const mediaService = new MediaService();
