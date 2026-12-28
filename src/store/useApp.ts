import { create } from 'zustand';
import { db, getMeta, loadPrefs, savePrefs, setMeta, uuid } from '../db/db';
import { detectCapabilities, type Caps } from '../lib/capabilities';
import { DEMO_META_REPLACED, DEMO_META_SEEDED, seedDemoLibrary } from '../lib/demo';
import { purgeExpired, purgePhotos } from '../lib/gc';
import { acquireWriterLock } from '../lib/locks';
import type { ImportPlan } from '../lib/metadata';
import { applyPrefsToDom } from '../lib/theme';
import { TIP_DEFS } from '../lib/tips';
import { viewerUrls } from '../media/urlCache';
import { queryHandlePermission, requestHandlePermission } from '../source/dirFs';
import { importFiles } from '../source/importSource';
import { scanDirectory, type ScanControl } from '../source/scan';
import type { Album, DirRecord, GlassPref, JobState, Photo, Prefs, ThemePref, ToastItem, ViewerState } from '../types';

export type DirPerm = 'granted' | 'prompt' | 'denied' | 'unknown';

interface JobCtrl {
  paused: boolean;
  cancelled: boolean;
}

let activeJob: JobCtrl | null = null;
let jobTimer: ReturnType<typeof setTimeout> | null = null;
let toastSeq = 0;
let listenersBound = false;
let lastAutoScan = 0;
let initStarted = false;

const ctrlView = (c: JobCtrl): ScanControl => ({
  isPaused: () => c.paused,
  isCancelled: () => c.cancelled,
});

const isJobActive = (job: JobState | null | undefined) => !!job && (job.status === 'running' || job.status === 'paused');

function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 20);
}

export function normalizeTags(raw: string[]): string[] {
  const out: string[] = [];
  for (const r of raw) {
    for (const part of String(r).split(/[,，]/)) {
      const t = normalizeTag(part);
      if (t && !out.includes(t)) out.push(t);
    }
  }
  return out;
}

const EMPTY_VIEWER: ViewerState = { open: false, list: [], index: 0, organize: false, info: false, more: false };

export interface AppStore {
  inited: boolean;
  ready: boolean;
  bootError: string | null;
  caps: Caps;
  readOnly: boolean;
  prefs: Prefs;

  photos: Photo[];
  photoMap: Record<string, Photo>;
  dirs: DirRecord[];
  dirPerms: Record<string, DirPerm>;
  albums: Album[];

  job: JobState | null;
  toasts: ToastItem[];
  tipId: string | null;
  tipQueue: string[];
  viewer: ViewerState;
  selecting: boolean;
  selection: string[];
  dailyTipDismissed: string;

  init(): Promise<void>;
  refresh(): Promise<void>;
  setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): Promise<void>;
  setTheme(theme: ThemePref): Promise<void>;
  setGlass(glass: GlassPref): Promise<void>;

  toast(text: string, opts?: { kind?: 'info' | 'error'; actionLabel?: string; onAction?: () => void; duration?: number }): number;
  dismissToast(id: number): void;

  showTip(id: string): void;
  closeTip(disableAll: boolean): void;
  resetTips(): Promise<void>;
  setTipsDisabled(disabled: boolean): Promise<void>;

  setViewer(v: Partial<ViewerState>): void;
  openViewer(ids: string[], index: number, opts?: { organize?: boolean; transitionId?: string; more?: boolean }): void;
  closeViewer(): void;
  viewerGo(delta: number): void;
  viewerSetIndex(i: number): void;
  viewerToggleInfo(): void;
  viewerToggleMore(): void;
  viewerToggleOrganize(): void;
  viewerOpenMore(v: boolean): void;

  setSelecting(on: boolean): void;
  toggleSelect(id: string): void;
  selectIds(ids: string[]): void;
  clearSelection(): void;

  toggleFavorite(id: string): Promise<void>;
  /** 批量收藏 / 取消收藏（多选栏与右键菜单使用） */
  setFavorite(ids: string[], favorite: boolean): Promise<void>;
  patchPhoto(id: string, patch: Partial<Photo>): Promise<void>;
  /** 应用元数据导入计划（相册与照片整理信息合并写库后刷新） */
  importMetadata(plan: ImportPlan): Promise<void>;

  createAlbum(name: string): Promise<string | null>;
  renameAlbum(id: string, name: string): Promise<boolean>;
  deleteAlbum(id: string): Promise<void>;
  setAlbumCover(albumId: string, photoId: string | null): Promise<void>;
  addToAlbum(photoIds: string[], albumId: string): Promise<void>;
  removeFromAlbum(photoIds: string[], albumId: string): Promise<void>;

  addTags(photoIds: string[], rawTags: string[]): Promise<void>;
  removeTagFromPhoto(photoId: string, tag: string): Promise<void>;
  renameTag(oldTag: string, newTag: string): Promise<void>;
  deleteTag(tag: string): Promise<void>;

  /** silentToast：不弹「已移入回收站」的撤销 toast（整理模式使用自己的撤销按钮） */
  softDelete(ids: string[], opts?: { silentTip?: boolean; silentToast?: boolean }): Promise<void>;
  restorePhotos(ids: string[]): Promise<void>;
  purgeForever(ids: string[]): Promise<void>;
  emptyTrash(): Promise<void>;
  cleanupExpired(silent?: boolean): Promise<number>;
  simulateTrashExpire(): Promise<void>;

  recordView(id: string): void;

  addFolder(): Promise<void>;
  addFolderHandle(handle: FileSystemDirectoryHandle): Promise<void>;
  grantDir(dirId: string): Promise<void>;
  relinkDir(dirId: string): Promise<void>;
  removeDir(dirId: string): Promise<void>;
  rescanAll(silent?: boolean): Promise<void>;
  runScan(dirId: string): Promise<void>;

  importFromFiles(files: FileList | File[]): Promise<void>;
  /** 主动清空内置示例照片与示例相册（之后不再自动写入） */
  clearDemoPhotos(): Promise<void>;

  pauseJob(): void;
  resumeJob(): void;
  cancelJob(): void;
  dismissJob(): void;

  startMaintenance(label: string, run: (ctrl: ScanControl, setJob: (patch: Partial<JobState>) => void) => Promise<{ summary: string; error?: boolean }>): Promise<void>;
}

function patchList(photos: Photo[], updated: Photo[]): { photos: Photo[]; photoMap: Record<string, Photo> } {
  const map = new Map(updated.map((p) => [p.id, p] as const));
  const next = photos.map((p) => map.get(p.id) ?? p);
  const photoMap: Record<string, Photo> = {};
  for (const p of next) photoMap[p.id] = p;
  return { photos: next, photoMap };
}

function rebuild(photos: Photo[]) {
  const photoMap: Record<string, Photo> = {};
  for (const p of photos) photoMap[p.id] = p;
  return { photos, photoMap };
}

export const useApp = create<AppStore>()((set, get) => {
  const persistPrefs = (prefs: Prefs) => {
    void savePrefs(prefs);
  };

  /** 只读模式（另一个标签页持有写入锁）下拦截所有写操作，避免两个标签页并发写同一份本地数据 */
  const denyReadOnly = (): boolean => {
    if (!get().readOnly) return false;
    get().toast('另一个标签页正在使用 Keepsake（只读模式）', { kind: 'error' });
    return true;
  };

  const finishJob = (status: JobState['status'], summary: string) => {
    const job = get().job;
    if (!job) return;
    set({ job: { ...job, status, summary, detail: undefined, indeterminate: false } });
    if (jobTimer) clearTimeout(jobTimer);
    jobTimer = setTimeout(() => {
      const cur = get().job;
      if (cur && !isJobActive(cur)) {
        set({ job: null });
        void get().refresh();
      }
      jobTimer = null;
    }, status === 'error' ? 10000 : 6500);
  };

  /**
   * 移除内置示例照片与示例相册；返回移除的示例照片数量。
   * 调用方负责随后 refresh()。用户的真实照片与自建相册不受影响。
   */
  const dropDemoLibrary = async (): Promise<number> => {
    const demoPhotos = await db.photos.filter((p) => !!p.demo).toArray();
    const demoAlbums = await db.albums.filter((a) => !!a.demo).toArray();
    const ids = demoPhotos.map((p) => p.id);
    if (ids.length) await purgePhotos(ids);
    if (demoAlbums.length) await db.albums.bulkDelete(demoAlbums.map((a) => a.id));
    if (ids.length || demoAlbums.length) await setMeta(DEMO_META_REPLACED, true);
    if (ids.length) {
      const setIds = new Set(ids);
      const v = get().viewer;
      if (v.open) {
        const list = v.list.filter((id) => !setIds.has(id));
        if (!list.length) set({ viewer: { ...EMPTY_VIEWER } });
        else set({ viewer: { ...v, list, index: Math.min(v.index, list.length - 1) } });
      }
      const sel = get().selection.filter((id) => !setIds.has(id));
      if (sel.length !== get().selection.length) set({ selection: sel });
    }
    return ids.length;
  };

  return {
    inited: false,
    ready: false,
    bootError: null,
    caps: detectCapabilities(),
    readOnly: false,
    prefs: {
      theme: 'system',
      glass: 'std',
      palette: 'obsidian',
      liquid: false,
      motion: true,
      gridDensity: 'comfy',
      slideshowSec: 5,
      saveSpace: false,
      tipsSeen: [],
      tipsDisabled: false,
    },

    photos: [],
    photoMap: {},
    dirs: [],
    dirPerms: {},
    albums: [],

    job: null,
    toasts: [],
    tipId: null,
    tipQueue: [],
    viewer: EMPTY_VIEWER,
    selecting: false,
    selection: [],
    dailyTipDismissed: '',

    async init() {
      if (initStarted) return;
      initStarted = true;
      const caps = detectCapabilities();
      set({ caps });
      try {
        if (caps.blocked) {
          // iPhone Safari 标签页：只展示安装引导，不初始化数据库，避免数据写入孤岛存储
          applyPrefsToDom({ theme: 'system', glass: 'std', palette: 'obsidian', liquid: false, motion: true });
          set({ ready: true });
          return;
        }
        const prefs = await loadPrefs();
        applyPrefsToDom(prefs);
        set({ prefs });
        try {
          const dismissed = localStorage.getItem('luma.dailyTipDismissed') || '';
          if (dismissed) set({ dailyTipDismissed: dismissed });
        } catch {
          /* ignore */
        }
        const hasLock = await acquireWriterLock();
        set({ readOnly: !hasLock });
        await get().refresh();

        // 首次打开（图库为空且从未写入过示例）：写入内置示例照片；之后导入 / 扫描到真实照片会自动替换
        if (hasLock && !(await getMeta(DEMO_META_SEEDED, false))) {
          if (get().photos.length > 0) {
            // 已有真实照片的老用户：不再写入示例
            await setMeta(DEMO_META_SEEDED, true);
            await setMeta(DEMO_META_REPLACED, true);
          } else {
            try {
              const seeded = await seedDemoLibrary();
              if (seeded > 0) await get().refresh();
            } catch {
              /* 示例写入失败不阻塞启动，下次启动会再尝试 */
            }
          }
        }

        const perms: Record<string, DirPerm> = {};
        for (const d of get().dirs) perms[d.id] = await queryHandlePermission(d.handle);
        set({ dirPerms: perms, ready: true });

        try {
          window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
            const p = get().prefs;
            if (p.theme === 'system') applyPrefsToDom(p);
          });
        } catch {
          /* ignore */
        }

        if (!listenersBound) {
          listenersBound = true;
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') void onForeground();
          });
          window.addEventListener('focus', () => {
            void onForeground();
          });
        }

        void get().cleanupExpired(true);

        const activeCount = get().photos.filter((p) => !p.deletedAt).length;
        if (caps.mode === 'pc') {
          if (activeCount === 0) get().showTip('firstRun');
          const anyGranted = get().dirs.some((d) => perms[d.id] === 'granted');
          if (anyGranted) void get().rescanAll(true);
        } else if (activeCount === 0) {
          get().showTip('importIntro');
        }
      } catch (e: any) {
        set({ bootError: e?.message || '初始化失败', ready: true });
      }
    },

    async refresh() {
      try {
        const [photos, dirs, albums] = await Promise.all([db.photos.toArray(), db.dirs.toArray(), db.albums.toArray()]);
        albums.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
        set({ ...rebuild(photos), dirs, albums });
      } catch (e: any) {
        set({ bootError: e?.message || '读取本地数据失败' });
      }
    },

    async setPref(key, value) {
      const prefs = { ...get().prefs, [key]: value } as Prefs;
      set({ prefs });
      if (key === 'theme' || key === 'glass' || key === 'motion' || key === 'palette' || key === 'liquid') {
        applyPrefsToDom(prefs);
      }
      persistPrefs(prefs);
    },

    async setTheme(theme) {
      await get().setPref('theme', theme);
    },
    async setGlass(glass) {
      await get().setPref('glass', glass);
    },

    toast(text, opts) {
      const id = ++toastSeq;
      const item: ToastItem = {
        id,
        text,
        kind: opts?.kind,
        actionLabel: opts?.actionLabel,
        onAction: opts?.onAction,
        duration: opts?.duration ?? (opts?.actionLabel ? 6000 : opts?.kind === 'error' ? 4800 : 3200),
      };
      set({ toasts: [...get().toasts.slice(-3), item] });
      setTimeout(() => get().dismissToast(id), item.duration);
      return id;
    },
    dismissToast(id) {
      set({ toasts: get().toasts.filter((t) => t.id !== id) });
    },

    showTip(id) {
      const { prefs, tipId, tipQueue } = get();
      if (!TIP_DEFS[id]) return;
      if (prefs.tipsDisabled || prefs.tipsSeen.includes(id)) return;
      if (tipId) {
        if (tipId !== id && !tipQueue.includes(id)) set({ tipQueue: [...tipQueue, id] });
        return;
      }
      set({ tipId: id });
    },

    closeTip(disableAll) {
      const { tipId, tipQueue, prefs } = get();
      const seen = tipId && !prefs.tipsSeen.includes(tipId) ? [...prefs.tipsSeen, tipId] : [...prefs.tipsSeen];
      const nextPrefs: Prefs = { ...prefs, tipsSeen: seen, tipsDisabled: disableAll ? true : prefs.tipsDisabled };
      set({ prefs: nextPrefs });
      persistPrefs(nextPrefs);
      if (disableAll) {
        set({ tipId: null, tipQueue: [] });
        return;
      }
      let nextId: string | null = null;
      const rest: string[] = [];
      for (const id of tipQueue) {
        if (!nextPrefs.tipsSeen.includes(id) && !nextPrefs.tipsDisabled && !nextId) nextId = id;
        else if (!nextPrefs.tipsSeen.includes(id) && !nextPrefs.tipsDisabled) rest.push(id);
      }
      set({ tipId: nextId, tipQueue: rest });
    },

    async resetTips() {
      const prefs: Prefs = { ...get().prefs, tipsSeen: [], tipsDisabled: false };
      set({ prefs });
      persistPrefs(prefs);
      get().toast('已重置情境提示，下次进入对应功能时会再次显示');
    },

    async setTipsDisabled(disabled) {
      const prefs: Prefs = { ...get().prefs, tipsDisabled: disabled };
      set({ prefs, ...(disabled ? { tipId: null, tipQueue: [] } : {}) });
      persistPrefs(prefs);
    },

    setViewer(v) {
      set({ viewer: { ...get().viewer, ...v } });
    },

    openViewer(ids, index, opts) {
      if (!ids.length) return;
      const idx = Math.min(Math.max(0, index), ids.length - 1);
      set({
        viewer: {
          open: true,
          list: ids,
          index: idx,
          organize: !!opts?.organize,
          info: false,
          more: !!opts?.more,
          transitionId: opts?.transitionId,
        },
      });
      if (!opts?.organize) get().showTip('viewer');
      else get().showTip('organize');
    },

    closeViewer() {
      const v = get().viewer;
      if (!v.open) return;
      set({ viewer: { ...EMPTY_VIEWER } });
    },

    viewerGo(delta) {
      const v = get().viewer;
      if (!v.open) return;
      const i = v.index + delta;
      if (i < 0 || i >= v.list.length) return;
      set({ viewer: { ...v, index: i, info: false, more: false } });
    },

    viewerSetIndex(i) {
      const v = get().viewer;
      if (i < 0 || i >= v.list.length) return;
      set({ viewer: { ...v, index: i, info: false, more: false } });
    },

    viewerToggleInfo() {
      const v = get().viewer;
      set({ viewer: { ...v, info: !v.info, more: false } });
    },
    viewerToggleMore() {
      const v = get().viewer;
      set({ viewer: { ...v, more: !v.more, info: false } });
    },
    viewerOpenMore(open) {
      const v = get().viewer;
      set({ viewer: { ...v, more: open } });
    },
    viewerToggleOrganize() {
      const v = get().viewer;
      const organize = !v.organize;
      set({ viewer: { ...v, organize, more: false } });
      if (organize) get().showTip('organize');
    },

    setSelecting(on) {
      set({ selecting: on, selection: on ? get().selection : [] });
    },
    toggleSelect(id) {
      const sel = get().selection;
      set({ selection: sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id] });
    },
    selectIds(ids) {
      set({ selection: ids });
    },
    clearSelection() {
      set({ selection: [] });
    },

    async toggleFavorite(id) {
      if (denyReadOnly()) return;
      const p = get().photoMap[id];
      if (!p) return;
      const favorite = !p.favorite;
      await db.photos.update(id, { favorite });
      const updated = { ...p, favorite };
      set(patchList(get().photos, [updated]));
    },

    async setFavorite(ids, favorite) {
      if (denyReadOnly()) return;
      const setIds = new Set(ids);
      const affected = get().photos.filter((p) => setIds.has(p.id) && !p.deletedAt && p.favorite !== favorite);
      if (!affected.length) {
        get().toast(favorite ? (ids.length ? '所选照片都已收藏' : '还没有选择照片') : '所选照片都未收藏');
        return;
      }
      const updated = affected.map((p) => ({ ...p, favorite }));
      await db.photos.bulkPut(updated);
      set(patchList(get().photos, updated));
      get().toast(favorite ? `已收藏 ${updated.length} 张照片` : `已取消收藏 ${updated.length} 张照片`);
    },

    async patchPhoto(id, patch) {
      if (denyReadOnly()) return;
      await db.photos.update(id, patch);
      const p = get().photoMap[id];
      if (!p) return;
      set(patchList(get().photos, [{ ...p, ...patch }]));
    },

    async importMetadata(plan) {
      if (denyReadOnly()) return;
      await db.transaction('rw', db.albums, db.photos, async () => {
        if (plan.albumsToPut.length) await db.albums.bulkPut(plan.albumsToPut);
        for (const { id, patch } of plan.photoPatches) await db.photos.update(id, { ...patch });
      });
      await get().refresh();
    },

    async createAlbum(name) {
      if (denyReadOnly()) return null;
      const n = name.trim().slice(0, 40);
      if (!n) return null;
      if (get().albums.some((a) => a.name === n)) {
        get().toast('已有同名相册', { kind: 'error' });
        return null;
      }
      const now = Date.now();
      const album: Album = {
        id: uuid(),
        name: n,
        createdAt: now,
        updatedAt: now,
        order: get().albums.reduce((m, a) => Math.max(m, a.order), 0) + 1,
      };
      await db.albums.put(album);
      set({ albums: [...get().albums, album] });
      return album.id;
    },

    async renameAlbum(id, name) {
      if (denyReadOnly()) return false;
      const n = name.trim().slice(0, 40);
      if (!n) return false;
      if (get().albums.some((a) => a.id !== id && a.name === n)) {
        get().toast('已有同名相册', { kind: 'error' });
        return false;
      }
      const album = get().albums.find((a) => a.id === id);
      if (!album) return false;
      const updated = { ...album, name: n, updatedAt: Date.now() };
      await db.albums.put(updated);
      set({ albums: get().albums.map((a) => (a.id === id ? updated : a)) });
      return true;
    },

    async deleteAlbum(id) {
      if (denyReadOnly()) return;
      const album = get().albums.find((a) => a.id === id);
      if (!album) return;
      await db.albums.delete(id);
      const affected = get().photos.filter((p) => p.albumIds.includes(id));
      if (affected.length) {
        const updated = affected.map((p) => ({ ...p, albumIds: p.albumIds.filter((a) => a !== id) }));
        await db.photos.bulkPut(updated);
        set(patchList(get().photos, updated));
      }
      set({ albums: get().albums.filter((a) => a.id !== id) });
      get().toast(`已删除相册「${album.name}」（照片仍保留在图库）`);
    },

    async setAlbumCover(albumId, photoId) {
      if (denyReadOnly()) return;
      const album = get().albums.find((a) => a.id === albumId);
      if (!album) return;
      const updated = { ...album, coverPhotoId: photoId ?? undefined, updatedAt: Date.now() };
      await db.albums.put(updated);
      set({ albums: get().albums.map((a) => (a.id === albumId ? updated : a)) });
    },

    async addToAlbum(photoIds, albumId) {
      if (denyReadOnly()) return;
      const album = get().albums.find((a) => a.id === albumId);
      if (!album) return;
      const setIds = new Set(photoIds);
      const affected = get().photos.filter((p) => setIds.has(p.id) && !p.albumIds.includes(albumId));
      if (!affected.length) {
        get().toast(`所选照片已在相册「${album.name}」中`);
        return;
      }
      const updated = affected.map((p) => ({ ...p, albumIds: [...p.albumIds, albumId] }));
      await db.photos.bulkPut(updated);
      // 不自动写入封面：未手动设置封面时由 albumCover() 实时取相册里拍摄时间最新的一张
      const nextAlbum: Album = { ...album, updatedAt: Date.now() };
      await db.albums.put(nextAlbum);
      set({
        ...patchList(get().photos, updated),
        albums: get().albums.map((a) => (a.id === albumId ? nextAlbum : a)),
      });
      get().toast(`已将 ${updated.length} 张照片加入「${album.name}」`);
    },

    async removeFromAlbum(photoIds, albumId) {
      if (denyReadOnly()) return;
      const album = get().albums.find((a) => a.id === albumId);
      if (!album) return;
      const setIds = new Set(photoIds);
      const affected = get().photos.filter((p) => setIds.has(p.id) && p.albumIds.includes(albumId));
      if (!affected.length) return;
      const updated = affected.map((p) => ({ ...p, albumIds: p.albumIds.filter((a) => a !== albumId) }));
      await db.photos.bulkPut(updated);
      const nextAlbum: Album = { ...album, updatedAt: Date.now() };
      if (album.coverPhotoId && photoIds.includes(album.coverPhotoId)) nextAlbum.coverPhotoId = undefined;
      await db.albums.put(nextAlbum);
      set({
        ...patchList(get().photos, updated),
        albums: get().albums.map((a) => (a.id === albumId ? nextAlbum : a)),
      });
      get().toast(`已从相册移除 ${updated.length} 张照片`);
    },

    async addTags(photoIds, rawTags) {
      if (denyReadOnly()) return;
      const tags = normalizeTags(rawTags);
      if (!tags.length) return;
      const setIds = new Set(photoIds);
      const affected = get().photos.filter((p) => setIds.has(p.id));
      const updated: Photo[] = [];
      for (const p of affected) {
        const merged = [...p.tags];
        for (const t of tags) if (!merged.includes(t)) merged.push(t);
        if (merged.length !== p.tags.length) updated.push({ ...p, tags: merged });
      }
      if (!updated.length) {
        get().toast('这些标签已存在');
        return;
      }
      await db.photos.bulkPut(updated);
      set(patchList(get().photos, updated));
      get().toast(`已为 ${updated.length} 张照片添加标签`);
    },

    async removeTagFromPhoto(photoId, tag) {
      if (denyReadOnly()) return;
      const p = get().photoMap[photoId];
      if (!p || !p.tags.includes(tag)) return;
      const updated = { ...p, tags: p.tags.filter((t) => t !== tag) };
      await db.photos.put(updated);
      set(patchList(get().photos, [updated]));
    },

    async renameTag(oldTag, newTag) {
      if (denyReadOnly()) return;
      const n = normalizeTag(newTag);
      if (!n || n === oldTag) return;
      const affected = get().photos.filter((p) => p.tags.includes(oldTag));
      if (!affected.length) return;
      const updated = affected.map((p) => {
        const tags: string[] = [];
        for (const t of p.tags) {
          const v = t === oldTag ? n : t;
          if (!tags.includes(v)) tags.push(v);
        }
        return { ...p, tags };
      });
      await db.photos.bulkPut(updated);
      set(patchList(get().photos, updated));
      get().toast(`标签「${oldTag}」已重命名为「${n}」`);
    },

    async deleteTag(tag) {
      if (denyReadOnly()) return;
      const affected = get().photos.filter((p) => p.tags.includes(tag));
      if (!affected.length) return;
      const updated = affected.map((p) => ({ ...p, tags: p.tags.filter((t) => t !== tag) }));
      await db.photos.bulkPut(updated);
      set(patchList(get().photos, updated));
      get().toast(`已删除标签「${tag}」`);
    },

    async softDelete(ids, opts) {
      if (denyReadOnly()) return;
      const setIds = new Set(ids);
      const now = Date.now();
      const affected = get().photos.filter((p) => setIds.has(p.id) && !p.deletedAt);
      if (!affected.length) return;
      const updated = affected.map((p) => ({ ...p, deletedAt: now }));
      await db.photos.bulkPut(updated);
      set(patchList(get().photos, updated));

      // 查看器同步：移出当前列表；记录被删照片在列表中的原位置，撤销时据此插回
      const v = get().viewer;
      const prevViewerList = v.open ? v.list : null;
      const removedPos = v.open
        ? affected.map((p) => ({ id: p.id, pos: v.list.indexOf(p.id) })).filter((e) => e.pos >= 0)
        : [];
      if (v.open) {
        const before = v.list.slice(0, v.index).filter((id) => setIds.has(id)).length;
        const list = v.list.filter((id) => !setIds.has(id) && !(get().photoMap[id]?.deletedAt));
        if (list.length) {
          const index = Math.min(Math.max(0, v.index - before), list.length - 1);
          set({ viewer: { ...v, list, index } });
        } else {
          set({ viewer: { ...EMPTY_VIEWER } });
        }
      }
      set({ selection: get().selection.filter((id) => !setIds.has(id)) });

      if (!opts?.silentToast) {
        get().toast(`已将 ${affected.length} 张照片移入回收站`, {
          actionLabel: '撤销',
          onAction: () => {
            void (async () => {
              await get().restorePhotos(affected.map((p) => p.id));
              // 查看器仍停留在同一列表上下文时，把还原的照片按原位置放回，当前浏览的照片保持不变
              const cur = get().viewer;
              if (!cur.open || cur.organize || !cur.list.length || !prevViewerList || !removedPos.length) return;
              if (!cur.list.every((id) => prevViewerList.includes(id))) return;
              const curId = cur.list[cur.index];
              const list = [...cur.list];
              for (const e of [...removedPos].sort((a, b) => a.pos - b.pos)) {
                if (list.includes(e.id)) continue;
                list.splice(Math.min(e.pos, list.length), 0, e.id);
              }
              const idx = curId ? list.indexOf(curId) : 0;
              set({ viewer: { ...cur, list, index: idx >= 0 ? idx : Math.min(cur.index, list.length - 1) } });
            })();
          },
        });
      }
      if (!opts?.silentTip) get().showTip('trash');
    },

    async restorePhotos(ids) {
      if (denyReadOnly()) return;
      const setIds = new Set(ids);
      const affected = get().photos.filter((p) => setIds.has(p.id) && p.deletedAt);
      if (!affected.length) return;
      const updated = affected.map((p) => ({ ...p, deletedAt: undefined }));
      await db.photos.bulkPut(updated);
      set(patchList(get().photos, updated));
      get().toast(`已还原 ${affected.length} 张照片`);
    },

    async purgeForever(ids) {
      if (denyReadOnly()) return;
      if (!ids.length) return;
      const n = await purgePhotos(ids);
      const setIds = new Set(ids);
      const v = get().viewer;
      if (v.open) {
        const list = v.list.filter((id) => !setIds.has(id));
        if (!list.length) set({ viewer: { ...EMPTY_VIEWER } });
        else set({ viewer: { ...v, list, index: Math.min(v.index, list.length - 1) } });
      }
      await get().refresh();
      get().toast(`已彻底删除 ${n} 张（硬盘原图与系统相册不受影响）`);
    },

    async emptyTrash() {
      const ids = get().photos.filter((p) => p.deletedAt).map((p) => p.id);
      if (!ids.length) return;
      await get().purgeForever(ids);
    },

    async cleanupExpired(silent) {
      if (get().readOnly) return 0;
      try {
        const n = await purgeExpired();
        if (n > 0) {
          await get().refresh();
          get().toast(`已自动清理 ${n} 张超过 30 天的回收站项目`);
        } else if (!silent) {
          get().toast('没有到期的回收站项目');
        }
        return n;
      } catch {
        return 0;
      }
    },

    async simulateTrashExpire() {
      if (denyReadOnly()) return;
      const now = Date.now();
      const deleted = get().photos.filter((p) => p.deletedAt);
      if (!deleted.length) {
        get().toast('回收站是空的');
        return;
      }
      const updated = deleted.map((p) => ({ ...p, deletedAt: now - 31 * 86400000 }));
      await db.photos.bulkPut(updated);
      set(patchList(get().photos, updated));
      get().toast('测试：已把回收站项目的删除时间调早 31 天');
      await get().cleanupExpired(true);
    },

    recordView(id) {
      if (get().readOnly) return;
      const p = get().photoMap[id];
      if (!p) return;
      const now = Date.now();
      const updated = { ...p, lastViewedAt: now, viewCount: (p.viewCount || 0) + 1 };
      set(patchList(get().photos, [updated]));
      void db.photos.update(id, { lastViewedAt: now, viewCount: updated.viewCount }).catch(() => {});
    },

    async addFolder() {
      if (get().readOnly) {
        get().toast('另一个标签页正在使用 Keepsake（只读模式）', { kind: 'error' });
        return;
      }
      const picker = (window as any).showDirectoryPicker;
      if (typeof picker !== 'function') {
        get().toast('当前浏览器不支持目录引用，请使用新版 Edge / Chrome', { kind: 'error' });
        return;
      }
      let handle: FileSystemDirectoryHandle;
      try {
        handle = await picker.call(window, { mode: 'read' });
      } catch (e: any) {
        if (e?.name !== 'AbortError') get().toast('无法访问该文件夹：' + (e?.message || '未知错误'), { kind: 'error' });
        return;
      }
      if (get().dirs.some((d) => d.name === handle.name)) {
        get().toast(`文件夹「${handle.name}」已在图库中，可直接重新扫描`);
        return;
      }
      const dir: DirRecord = { id: uuid(), name: handle.name, handle, addedAt: Date.now() };
      await db.dirs.put(dir);
      set({ dirs: [...get().dirs, dir], dirPerms: { ...get().dirPerms, [dir.id]: 'granted' } });
      await get().runScan(dir.id);
    },

    async addFolderHandle(handle) {
      if (get().readOnly) {
        get().toast('另一个标签页正在使用 Keepsake（只读模式）', { kind: 'error' });
        return;
      }
      if (!handle || handle.kind !== 'directory') return;
      if (get().dirs.some((d) => d.name === handle.name)) {
        get().toast(`文件夹「${handle.name}」已在图库中，可直接重新扫描`);
        return;
      }
      const dir: DirRecord = { id: uuid(), name: handle.name, handle, addedAt: Date.now() };
      await db.dirs.put(dir);
      set({ dirs: [...get().dirs, dir], dirPerms: { ...get().dirPerms, [dir.id]: 'granted' } });
      await get().runScan(dir.id);
    },

    async grantDir(dirId) {
      const dir = get().dirs.find((d) => d.id === dirId);
      if (!dir) return;
      const ok = await requestHandlePermission(dir.handle, 'read');
      set({ dirPerms: { ...get().dirPerms, [dirId]: ok ? 'granted' : 'prompt' } });
      if (ok) await get().runScan(dirId);
      else get().toast('未获得访问授权，请再试一次并在弹窗中选择“查看文件”', { kind: 'error' });
    },

    async relinkDir(dirId) {
      if (get().readOnly) {
        get().toast('另一个标签页正在使用 Keepsake（只读模式）', { kind: 'error' });
        return;
      }
      const dir = get().dirs.find((d) => d.id === dirId);
      if (!dir) return;
      const picker = (window as any).showDirectoryPicker;
      if (typeof picker !== 'function') return;
      let handle: FileSystemDirectoryHandle;
      try {
        handle = await picker.call(window, { mode: 'read' });
      } catch (e: any) {
        if (e?.name !== 'AbortError') get().toast('无法访问所选文件夹', { kind: 'error' });
        return;
      }
      const updated: DirRecord = { ...dir, name: handle.name, handle, invalid: false };
      await db.dirs.put(updated);
      set({
        dirs: get().dirs.map((d) => (d.id === dirId ? updated : d)),
        dirPerms: { ...get().dirPerms, [dirId]: 'granted' },
      });
      await get().runScan(dirId);
    },

    async removeDir(dirId) {
      const dir = get().dirs.find((d) => d.id === dirId);
      if (!dir) return;
      const ids = get().photos.filter((p) => p.dirId === dirId).map((p) => p.id);
      await purgePhotos(ids);
      await db.dirs.delete(dirId);
      const dirs = get().dirs.filter((d) => d.id !== dirId);
      const perms = { ...get().dirPerms };
      delete perms[dirId];
      set({ dirs, dirPerms: perms });
      await get().refresh();
      get().toast(`已从图库移除文件夹「${dir.name}」（硬盘文件与缩略图清理仅限应用内数据）`);
    },

    async rescanAll(silent) {
      if (get().readOnly) return;
      if (isJobActive(get().job)) {
        if (!silent) get().toast('已有任务正在进行中');
        return;
      }
      const dirs = get().dirs;
      if (!dirs.length) {
        if (!silent) get().toast('还没有添加文件夹');
        return;
      }
      let any = false;
      for (const d of dirs) {
        const perm = await queryHandlePermission(d.handle);
        set({ dirPerms: { ...get().dirPerms, [d.id]: perm } });
        if (perm === 'granted') {
          any = true;
          await get().runScan(d.id);
        }
      }
      if (!any && !silent) get().toast('需要先恢复文件夹访问权限', { kind: 'error' });
    },

    async runScan(dirId) {
      if (get().readOnly) {
        get().toast('另一个标签页正在使用 Keepsake（只读模式）', { kind: 'error' });
        return;
      }
      const dir = get().dirs.find((d) => d.id === dirId);
      if (!dir) return;
      if (isJobActive(get().job)) {
        if (get().job?.kind === 'scan' && get().job?.label.includes(dir.name) && activeJob) {
          get().toast('该文件夹正在扫描中');
        } else {
          get().toast('已有任务正在进行，请等待完成或取消');
        }
        return;
      }
      if (jobTimer) {
        clearTimeout(jobTimer);
        jobTimer = null;
      }
      const ctrl: JobCtrl = { paused: false, cancelled: false };
      activeJob = ctrl;
      const baseJob: JobState = {
        kind: 'scan',
        label: `扫描「${dir.name}」`,
        done: 0,
        total: 0,
        ok: 0,
        skipped: 0,
        failed: 0,
        status: 'running',
        indeterminate: true,
        detail: '准备中…',
      };
      set({ job: baseJob });
      let lastRefresh = 0;
      const summary = await scanDirectory(dir, ctrlView(ctrl), (p) => {
        const cur = get().job;
        if (!cur) return;
        set({
          job: {
            ...cur,
            done: p.done,
            total: p.total,
            ok: p.ok,
            skipped: p.skipped,
            failed: p.failed,
            status: ctrl.paused ? 'paused' : 'running',
            indeterminate: p.phase === 'walk',
            detail: p.phase === 'walk' ? '正在遍历文件夹…' : p.detail,
          },
        });
        const now = performance.now();
        if (now - lastRefresh > 900) {
          lastRefresh = now;
          void get().refresh();
        }
      });
      activeJob = null;
      // 扫描到真实照片后，自动移除内置示例照片与示例相册
      const removedDemo = summary.ok > 0 ? await dropDemoLibrary() : 0;
      await get().refresh();

      if (summary.fatal === 'PERMISSION') {
        set({ dirPerms: { ...get().dirPerms, [dirId]: 'prompt' } });
        set({
          job: {
            ...baseJob,
            status: 'error',
            indeterminate: false,
            summary: `需要重新授权「${dir.name}」才能扫描`,
          },
        });
        get().toast(`需要重新授权「${dir.name}」才能扫描`, { kind: 'error' });
        return;
      }
      if (summary.fatal) {
        await db.dirs.update(dirId, { invalid: true }).catch(() => {});
        finishJob('error', summary.fatal);
        get().toast(summary.fatal, { kind: 'error' });
        return;
      }
      const parts = [`新增 ${summary.ok}`, `跳过 ${summary.skipped}`, `失败 ${summary.failed}`];
      if (summary.moved) parts.push(`移动 ${summary.moved}`);
      if (summary.missing) parts.push(`失联 ${summary.missing}`);
      const label = `${summary.cancelled ? '扫描已取消' : '扫描完成'}：${parts.join('，')}`;
      finishJob(summary.cancelled ? 'cancelled' : 'done', label);
      get().toast(label, { kind: summary.failed > 0 && summary.ok === 0 ? 'error' : 'info' });
      if (removedDemo > 0) {
        get().toast(`已自动移除 ${removedDemo} 张示例照片，图库现在展示你的照片`, { duration: 4200 });
      }
      if (summary.errors.length) {
        get().toast(`部分文件失败：${summary.errors[0]}`, { kind: 'error' });
      }
    },

    async importFromFiles(files) {
      const arr = Array.from(files as ArrayLike<File>).filter(Boolean);
      if (!arr.length) return;
      if (get().readOnly) {
        get().toast('另一个标签页正在使用 Keepsake（只读模式）', { kind: 'error' });
        return;
      }
      if (isJobActive(get().job)) {
        get().toast('已有任务正在进行，请等待完成');
        return;
      }
      try {
        await navigator.storage?.persist?.();
      } catch {
        /* 忽略：部分浏览器需要用户手势或直接拒绝 */
      }
      if (jobTimer) {
        clearTimeout(jobTimer);
        jobTimer = null;
      }
      const ctrl: JobCtrl = { paused: false, cancelled: false };
      activeJob = ctrl;
      const baseJob: JobState = {
        kind: 'import',
        label: '从相册导入',
        done: 0,
        total: arr.length,
        ok: 0,
        skipped: 0,
        failed: 0,
        status: 'running',
        indeterminate: false,
        detail: '准备中…',
      };
      set({ job: baseJob });
      let lastRefresh = 0;
      const summary = await importFiles(
        arr,
        ctrlView(ctrl),
        (p) => {
          const cur = get().job;
          if (!cur) return;
          set({
            job: {
              ...cur,
              done: p.done,
              total: p.total,
              ok: p.ok,
              skipped: p.skipped,
              failed: p.failed,
              status: ctrl.paused ? 'paused' : 'running',
              detail: p.detail,
            },
          });
          const now = performance.now();
          if (now - lastRefresh > 900) {
            lastRefresh = now;
            void get().refresh();
          }
        },
        { saveSpace: get().prefs.saveSpace },
      );
      activeJob = null;
      // 导入到真实照片后，自动移除内置示例照片与示例相册
      const removedDemo = summary.ok > 0 ? await dropDemoLibrary() : 0;
      await get().refresh();
      const parts = [`成功 ${summary.ok}`, `重复跳过 ${summary.skipped}`, `失败 ${summary.failed}`];
      let label = `${summary.cancelled ? '导入已取消' : '导入完成'}：${parts.join('，')}`;
      if (summary.quotaExceeded) label = `空间不足，导入已停止：${parts.join('，')}`;
      finishJob(summary.quotaExceeded || (summary.failed > 0 && summary.ok === 0) ? 'error' : summary.cancelled ? 'cancelled' : 'done', label);
      get().toast(label, { kind: summary.quotaExceeded ? 'error' : 'info' });
      if (removedDemo > 0) {
        get().toast(`已自动移除 ${removedDemo} 张示例照片，图库现在展示你的照片`, { duration: 4200 });
      }
      if (summary.quotaExceeded) {
        get().toast('建议：在设置里开启“省空间”，或清空回收站后重试', { kind: 'error' });
      } else if (summary.errors.length) {
        get().toast(`部分照片失败：${summary.errors[0]}`, { kind: 'error' });
      }
    },

    async clearDemoPhotos() {
      if (denyReadOnly()) return;
      const n = await dropDemoLibrary();
      await get().refresh();
      get().toast(n ? '已清空示例照片，可以开始添加文件夹或从相册导入了' : '当前没有示例照片');
    },

    pauseJob() {
      if (!activeJob) return;
      activeJob.paused = true;
      const job = get().job;
      if (job && job.status === 'running') set({ job: { ...job, status: 'paused', detail: '已暂停' } });
    },
    resumeJob() {
      if (!activeJob) return;
      activeJob.paused = false;
      const job = get().job;
      if (job && job.status === 'paused') set({ job: { ...job, status: 'running' } });
    },
    cancelJob() {
      if (!activeJob) return;
      activeJob.cancelled = true;
      activeJob.paused = false;
      const job = get().job;
      if (job) set({ job: { ...job, status: 'running', detail: '正在取消…' } });
    },
    dismissJob() {
      if (isJobActive(get().job)) return;
      if (jobTimer) {
        clearTimeout(jobTimer);
        jobTimer = null;
      }
      set({ job: null });
      void get().refresh();
    },

    async startMaintenance(label, run) {
      if (get().readOnly) {
        get().toast('另一个标签页正在使用 Keepsake（只读模式）', { kind: 'error' });
        return;
      }
      if (isJobActive(get().job)) {
        get().toast('已有任务正在进行，请稍候');
        return;
      }
      if (jobTimer) {
        clearTimeout(jobTimer);
        jobTimer = null;
      }
      const ctrl: JobCtrl = { paused: false, cancelled: false };
      activeJob = ctrl;
      const baseJob: JobState = {
        kind: 'maintenance',
        label,
        done: 0,
        total: 0,
        ok: 0,
        skipped: 0,
        failed: 0,
        status: 'running',
        indeterminate: true,
      };
      set({ job: baseJob });
      try {
        const res = await run(ctrlView(ctrl), (patch) => {
          const cur = get().job;
          if (!cur) return;
          const paused = ctrl.paused;
          set({
            job: {
              ...cur,
              ...patch,
              status: paused ? 'paused' : cur.status === 'paused' || cur.status === 'running' ? 'running' : cur.status,
            },
          });
        });
        activeJob = null;
        await get().refresh();
        finishJob(res.error ? 'error' : 'done', res.summary);
        get().toast(res.summary, { kind: res.error ? 'error' : 'info' });
      } catch (e: any) {
        activeJob = null;
        await get().refresh();
        finishJob('error', `维护失败：${e?.message || '未知错误'}`);
        get().toast(`维护失败：${e?.message || '未知错误'}`, { kind: 'error' });
      }
    },
  };
});

async function onForeground(): Promise<void> {
  const st = useApp.getState();
  if (!st.ready || st.caps.blocked) return;
  void st.cleanupExpired(true);
  if (st.caps.mode !== 'pc' || !st.dirs.length) return;
  if (isJobActive(st.job)) return;
  const now = Date.now();
  if (now - lastAutoScan < 20000) return;
  lastAutoScan = now;
  // 仅当已有授权目录时自动增量扫描
  let any = false;
  for (const d of st.dirs) {
    const perm = await queryHandlePermission(d.handle);
    if (perm === 'granted') {
      any = true;
      break;
    }
  }
  if (any) void useApp.getState().rescanAll(true);
}

export function releaseViewerUrls(): void {
  viewerUrls.clear();
}
