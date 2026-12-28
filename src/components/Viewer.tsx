import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileWarning,
  Heart,
  Info,
  Layers,
  MoreHorizontal,
  Pause,
  Play,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type MouseEvent as RMouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  formatBytes,
  formatDateTime,
  formatDayPrimary,
  formatDayWeekday,
  formatMegapixel,
  pad2,
  shortHash,
} from '../lib/format';
import { placeholderDataUrl } from '../lib/placeholder';
import { resolvePhotoBlob, SourceError } from '../media/viewerSource';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';
import { ViewerMoreDialog } from './ViewerMoreDialog';

interface Tf {
  scale: number;
  x: number;
  y: number;
}

interface Pt {
  x: number;
  y: number;
}

type GMode = 'none' | 'pending' | 'pan' | 'pinch' | 'swipeH' | 'swipeV';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function Viewer() {
  const open = useApp((s) => s.viewer.open);
  if (!open) return null;
  return <ViewerInner />;
}

function ViewerInner() {
  const viewer = useApp((s) => s.viewer);
  const photo = useApp((s) => s.photoMap[s.viewer.list[s.viewer.index]]);
  const caps = useApp((s) => s.caps);
  const dirPerms = useApp((s) => s.dirPerms);
  const closeViewer = useApp((s) => s.closeViewer);
  const viewerGo = useApp((s) => s.viewerGo);
  const setViewer = useApp((s) => s.setViewer);
  const toggleFavorite = useApp((s) => s.toggleFavorite);
  const softDelete = useApp((s) => s.softDelete);
  const restorePhotos = useApp((s) => s.restorePhotos);
  const recordView = useApp((s) => s.recordView);
  const grantDir = useApp((s) => s.grantDir);
  const showTip = useApp((s) => s.showTip);
  const toast = useApp((s) => s.toast);
  const navigate = useNavigate();

  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const urlRef = useRef<string | null>(null);
  const navigatingRef = useRef(false);
  const undoBusyRef = useRef(false);

  const [src, setSrc] = useState<{ url: string | null; loading: boolean; error: { code: string; message: string } | null }>({
    url: null,
    loading: true,
    error: null,
  });
  const [loaded, setLoaded] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [tf, setTfState] = useState<Tf>({ scale: 1, x: 0, y: 0 });
  const tfRef = useRef<Tf>(tf);
  const [animate, setAnimate] = useState(false);
  const [idle, setIdle] = useState(false);
  const idleRef = useRef(false);
  idleRef.current = idle;
  const idleTimer = useRef<number | null>(null);
  const slideshowSec = useApp((s) => s.prefs.slideshowSec);
  const [playing, setPlaying] = useState(false);
  const [org, setOrg] = useState<{ kept: number; removed: number; undo: { id: string; index: number } | null }>({
    kept: 0,
    removed: 0,
    undo: null,
  });

  const setTf = useCallback((next: Tf, anim: boolean) => {
    tfRef.current = next;
    setTfState(next);
    setAnimate(anim);
  }, []);

  // ---------- 环境光主色 → 根变量（600ms 过渡由 CSS 负责） ----------
  useEffect(() => {
    const root = document.documentElement;
    return () => {
      root.style.removeProperty('--amb-1');
      root.style.removeProperty('--amb-2');
      root.style.removeProperty('--amb-3');
      delete root.dataset.ambient;
    };
  }, []);
  useEffect(() => {
    if (!photo?.palette) return;
    const root = document.documentElement;
    root.style.setProperty('--amb-1', photo.palette[0]);
    root.style.setProperty('--amb-2', photo.palette[1]);
    root.style.setProperty('--amb-3', photo.palette[2]);
    root.dataset.ambient = 'photo';
  }, [photo?.id, photo?.palette]);

  // ---------- 加载当前照片（占位先显示，大图就绪后淡入） ----------
  useEffect(() => {
    if (!photo) return;
    const target = photo;
    let alive = true;
    navigatingRef.current = false;
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setLoaded(false);
    setSrc({ url: null, loading: true, error: null });
    setTf({ scale: 1, x: 0, y: 0 }, false);

    const viewTimer = window.setTimeout(() => recordView(target.id), 500);

    resolvePhotoBlob(target)
      .then((blob) => {
        if (!alive) return;
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        setSrc({ url, loading: false, error: null });
        // 若按需生成了 previewKey，同步到内存态
        const latest = useApp.getState().photoMap[target.id];
        if (latest && target.previewKey && latest.previewKey !== target.previewKey) {
          const next: Photo = { ...latest, previewKey: target.previewKey };
          useApp.setState((st) => ({
            photoMap: { ...st.photoMap, [target.id]: next },
            photos: st.photos.map((p) => (p.id === target.id ? next : p)),
          }));
        }
      })
      .catch((e: any) => {
        if (!alive) return;
        const code = e instanceof SourceError ? e.code : 'unknown';
        setSrc({ url: null, loading: false, error: { code, message: e?.message || '无法加载照片' } });
      });
    return () => {
      alive = false;
      window.clearTimeout(viewTimer);
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, [photo?.id, retryTick]);

  // 查看器关闭时（组件卸载）释放对象 URL 由上面的清理负责；切图/卸载时重置
  // 如果权限被恢复，自动重试加载
  useEffect(() => {
    if (src.error?.code === 'permission' && photo?.dirId && dirPerms[photo.dirId] === 'granted') {
      setRetryTick((t) => t + 1);
    }
  }, [dirPerms, photo?.dirId, src.error?.code]);

  // 共享元素转义名清理
  useEffect(() => {
    if (!viewer.transitionId) return;
    const t = window.setTimeout(() => setViewer({ transitionId: undefined }), 650);
    return () => window.clearTimeout(t);
  }, [viewer.transitionId, setViewer]);

  // 整理模式统计重置
  useEffect(() => {
    if (viewer.organize) setOrg({ kept: 0, removed: 0, undo: null });
    navigatingRef.current = false;
  }, [viewer.organize]);

  // 当前照片不存在（数据变动）时关闭，避免空白
  useEffect(() => {
    if (!photo) closeViewer();
  }, [photo, closeViewer]);

  // ---------- 工具条自动隐藏 ----------
  const focusInChrome = () => {
    const ae = document.activeElement as HTMLElement | null;
    return !!ae && !!ae.closest && !!ae.closest('.viewer-chrome');
  };
  const wake = useCallback(() => {
    setIdle(false);
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      if (focusInChrome()) {
        wake();
        return;
      }
      if (!document.querySelector('.scrim')) setIdle(true);
    }, 2500);
  }, []);
  const hideNow = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    if (!focusInChrome()) setIdle(true);
  }, []);
  useEffect(() => {
    wake();
    const onFocus = (e: FocusEvent) => {
      const t = e.target as Element | null;
      if (t && t.closest && t.closest('.viewer-chrome')) wake();
    };
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('focusin', onFocus);
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo?.id, viewer.organize, wake]);

  // ---------- 幻灯片放映 ----------
  const togglePlay = useCallback(() => {
    if (playing) {
      setPlaying(false);
      return;
    }
    const v = useApp.getState().viewer;
    if (v.organize) return;
    if (v.list.length < 2) {
      toast('当前列表只有一张照片，无法放映');
      return;
    }
    setViewer({ info: false, more: false });
    setPlaying(true);
  }, [playing, setViewer, toast]);

  // 自动切到下一张（循环播放）；每次切图后重新计时
  useEffect(() => {
    if (!playing) return;
    if (viewer.organize || viewer.more || viewer.list.length < 2) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => {
      const v = useApp.getState().viewer;
      if (!v.open) return;
      const next = (v.index + 1) % v.list.length;
      useApp.getState().viewerSetIndex(next);
    }, slideshowSec * 1000);
    return () => window.clearTimeout(t);
  }, [playing, viewer.index, viewer.list.length, viewer.organize, viewer.more, slideshowSec]);

  // 放映时保持沉浸：切图后自动隐藏工具条（移动鼠标或触摸可唤出），并移开焦点以便自动隐藏生效
  useEffect(() => {
    if (!playing) return;
    const ae = document.activeElement as HTMLElement | null;
    if (ae && ae.closest && ae.closest('.viewer-chrome')) ae.blur();
    hideNow();
  }, [playing, photo?.id, hideNow]);

  // ---------- 缩放与平移 ----------
  const clampPan = useCallback((s: number, x: number, y: number) => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img) return { x: 0, y: 0 };
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    const w = img.clientWidth * s;
    const h = img.clientHeight * s;
    const maxX = Math.max(0, (w - W) / 2);
    const maxY = Math.max(0, (h - H) / 2);
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  }, []);

  const zoomTo = useCallback(
    (s1: number, px?: number, py?: number, anim = false) => {
      const stage = stageRef.current;
      if (!stage) return;
      const cur = tfRef.current;
      const s = clamp(s1, 1, 6);
      if (s <= 1.001) {
        setTf({ scale: 1, x: 0, y: 0 }, anim);
        return;
      }
      const rect = stage.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const qx = px ?? cx;
      const qy = py ?? cy;
      const vx = (qx - cx - cur.x) / cur.scale;
      const vy = (qy - cy - cur.y) / cur.scale;
      const c = clampPan(s, qx - cx - s * vx, qy - cy - s * vy);
      setTf({ scale: s, x: c.x, y: c.y }, anim);
    },
    [clampPan, setTf],
  );

  const toggleZoomAt = useCallback(
    (px: number, py: number) => {
      if (tfRef.current.scale > 1.05) setTf({ scale: 1, x: 0, y: 0 }, true);
      else zoomTo(2.5, px, py, true);
    },
    [setTf, zoomTo],
  );

  // 滚轮缩放（PC，非 passive 监听）
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      if (!imgRef.current) return;
      e.preventDefault();
      const cur = tfRef.current;
      const factor = Math.exp(-e.deltaY * 0.0016);
      const s1 = clamp(cur.scale * factor, 1, 6);
      if (s1 <= 1.001) {
        if (cur.scale !== 1) setTf({ scale: 1, x: 0, y: 0 }, false);
        return;
      }
      setPlaying(false);
      const rect = stage.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const vx = (e.clientX - cx - cur.x) / cur.scale;
      const vy = (e.clientY - cy - cur.y) / cur.scale;
      const c = clampPan(s1, e.clientX - cx - s1 * vx, e.clientY - cy - s1 * vy);
      setTf({ scale: s1, x: c.x, y: c.y }, false);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [clampPan, setTf]);

  // ---------- 手势 ----------
  const gRef = useRef({
    pointers: new Map<number, Pt>(),
    mode: 'none' as GMode,
    startX: 0,
    startY: 0,
    startTf: { scale: 1, x: 0, y: 0 } as Tf,
    startDist: 1,
    startMidX: 0,
    startMidY: 0,
    lastTapT: 0,
    lastTapX: 0,
    lastTapY: 0,
    moved: false,
    wasIdle: false,
    lastTapPointer: '' ,
  });

  const onStagePointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as Element).closest('button')) return;
    if (!photo) return;
    const g = gRef.current;
    const stage = stageRef.current;
    if (!stage) return;
    if (g.pointers.size === 0) g.wasIdle = idleRef.current;
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.pointers.size === 1) {
      g.mode = 'pending';
      g.startX = e.clientX;
      g.startY = e.clientY;
      g.startTf = { ...tfRef.current };
      g.moved = false;
    } else if (g.pointers.size === 2) {
      const [a, b] = [...g.pointers.values()];
      g.mode = 'pinch';
      g.startDist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      g.startMidX = (a.x + b.x) / 2;
      g.startMidY = (a.y + b.y) / 2;
      g.startTf = { ...tfRef.current };
      g.moved = true;
    }
  };

  const onStagePointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const g = gRef.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.mode === 'none') return;
    if (g.mode === 'pinch' && g.pointers.size >= 2) {
      const [a, b] = [...g.pointers.values()];
      const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const s = clamp((g.startTf.scale * d) / g.startDist, 1, 6);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const c = clampPan(s, g.startTf.x + (mx - g.startMidX), g.startTf.y + (my - g.startMidY));
      setTf({ scale: s, x: c.x, y: c.y }, false);
      return;
    }
    if (g.pointers.size !== 1) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (g.mode === 'pending') {
      if (Math.hypot(dx, dy) <= 8) return;
      g.moved = true;
      if (g.startTf.scale > 1.02) g.mode = 'pan';
      else if (Math.abs(dx) > Math.abs(dy)) g.mode = 'swipeH';
      else g.mode = 'swipeV';
    }
    if (g.mode === 'pan') {
      const c = clampPan(g.startTf.scale, g.startTf.x + dx, g.startTf.y + dy);
      setTf({ scale: g.startTf.scale, x: c.x, y: c.y }, false);
    } else if (g.mode === 'swipeH') {
      const v = viewer;
      let tx = dx;
      if (!v.organize) {
        const atStart = v.index <= 0;
        const atEnd = v.index >= v.list.length - 1;
        if ((atStart && dx > 0) || (atEnd && dx < 0)) tx = dx * 0.3;
      }
      setTf({ scale: 1, x: tx, y: v.organize ? dy * 0.12 : 0 }, false);
    } else if (g.mode === 'swipeV') {
      const dyv = dy > 0 ? dy : dy * 0.15;
      setTf({ scale: 1, x: 0, y: dyv * 0.62 }, false);
    }
  };

  const slideOutThen = (dirX: 1 | -1, fn: () => void) => {
    if (navigatingRef.current) return;
    navigatingRef.current = true;
    const stage = stageRef.current;
    const w = stage?.clientWidth || window.innerWidth;
    const cur = tfRef.current;
    setTf({ scale: 1, x: cur.x + dirX * w, y: cur.y }, true);
    window.setTimeout(() => {
      navigatingRef.current = false;
      fn();
    }, 170);
  };

  const keepNext = () => {
    if (!photo) return;
    if (viewer.index >= viewer.list.length - 1) {
      toast('已看完当前列表');
      useApp.getState().viewerToggleOrganize();
      return;
    }
    setOrg((o) => ({ ...o, kept: o.kept + 1 }));
    viewerGo(1);
  };

  const doOrganizeDelete = () => {
    if (!photo || navigatingRef.current) return;
    const id = photo.id;
    const idx = viewer.index;
    setOrg((o) => ({ kept: o.kept, removed: o.removed + 1, undo: { id, index: idx } }));
    // 整理模式使用工具条自己的「撤销」，不再弹全局的撤销 toast，避免两个撤销入口状态不同步
    void softDelete([id], { silentTip: true, silentToast: true });
  };

  const onStagePointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    const g = gRef.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.delete(e.pointerId);
    try {
      stageRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (g.pointers.size === 1) {
      // 双指变单指：以剩余手指重新开始一次手势（不再触发点击）
      const [p] = [...g.pointers.values()];
      g.startX = p.x;
      g.startY = p.y;
      g.startTf = { ...tfRef.current };
      g.mode = 'pending';
      g.moved = true;
      return;
    }
    if (g.pointers.size > 1) return;
    const mode = g.mode;
    g.mode = 'none';
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const cur = tfRef.current;

    if (mode === 'pinch' || mode === 'pan') {
      if (cur.scale < 1.03) setTf({ scale: 1, x: 0, y: 0 }, true);
      else {
        const c = clampPan(cur.scale, cur.x, cur.y);
        if (c.x !== cur.x || c.y !== cur.y) setTf({ scale: cur.scale, x: c.x, y: c.y }, true);
      }
      return;
    }
    if (mode === 'swipeH') {
      if (viewer.organize) {
        if (dx <= -60) {
          slideOutThen(-1, doOrganizeDelete);
        } else if (dx >= 60) {
          slideOutThen(1, keepNext);
        } else setTf({ scale: 1, x: 0, y: 0 }, true);
      } else {
        if (dx <= -55 && viewer.index < viewer.list.length - 1) {
          setPlaying(false);
          slideOutThen(-1, () => viewerGo(1));
        } else if (dx >= 55 && viewer.index > 0) {
          setPlaying(false);
          slideOutThen(1, () => viewerGo(-1));
        } else setTf({ scale: 1, x: 0, y: 0 }, true);
      }
      return;
    }
    if (mode === 'swipeV') {
      if (dy > 110) {
        navigatingRef.current = true;
        const stage = stageRef.current;
        const h = stage?.clientHeight || window.innerHeight;
        setTf({ scale: 1, x: 0, y: h }, true);
        window.setTimeout(() => closeViewer(), 190);
      } else setTf({ scale: 1, x: 0, y: 0 }, true);
      return;
    }
    if (mode === 'pending' && !g.moved) {
      // 点击 / 双击
      if (e.pointerType === 'mouse') {
        wake();
        return;
      }
      const now = performance.now();
      if (g.lastTapPointer === e.pointerType && now - g.lastTapT < 320 && Math.hypot(e.clientX - g.lastTapX, e.clientY - g.lastTapY) < 32) {
        g.lastTapT = 0;
        if (src.url) {
          setPlaying(false);
          toggleZoomAt(e.clientX, e.clientY);
        }
        return;
      }
      g.lastTapT = now;
      g.lastTapX = e.clientX;
      g.lastTapY = e.clientY;
      g.lastTapPointer = e.pointerType;
      if (g.wasIdle) wake();
      else hideNow();
    }
  };

  const onStageDoubleClick = (e: RMouseEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return;
    if (!src.url) return;
    e.preventDefault();
    setPlaying(false);
    toggleZoomAt(e.clientX, e.clientY);
  };

  // ---------- 撤销（整理模式） ----------
  const undoLast = async () => {
    const u = org.undo;
    if (!u || undoBusyRef.current) return;
    undoBusyRef.current = true;
    try {
      await restorePhotos([u.id]);
      const st = useApp.getState();
      const v = st.viewer;
      if (v.open) {
        const list = [...v.list];
        const pos = Math.min(u.index, list.length);
        list.splice(pos, 0, u.id);
        st.setViewer({ list, index: pos, organize: true });
      } else {
        st.openViewer([u.id], 0, { organize: true });
      }
      setOrg((o) => ({ kept: o.kept, removed: Math.max(0, o.removed - 1), undo: null }));
    } finally {
      undoBusyRef.current = false;
    }
  };

  // ---------- 键盘 ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (viewer.more) {
        // 弹窗自行处理 Esc / Tab
        return;
      }
      const key = e.key;
      if (key === 'Escape') {
        e.preventDefault();
        if (viewer.info) setViewer({ info: false });
        else if (viewer.organize) useApp.getState().viewerToggleOrganize();
        else closeViewer();
        return;
      }
      if (key === 'ArrowLeft') {
        if (!viewer.organize && tfRef.current.scale < 1.02) {
          e.preventDefault();
          setPlaying(false);
          viewerGo(-1);
        }
        return;
      }
      if (key === 'ArrowRight') {
        if (!viewer.organize && tfRef.current.scale < 1.02) {
          e.preventDefault();
          setPlaying(false);
          viewerGo(1);
        }
        return;
      }
      if (key === 'p' || key === 'P') {
        e.preventDefault();
        togglePlay();
        return;
      }
      if (key === 'f' || key === 'F') {
        e.preventDefault();
        if (photo) void toggleFavorite(photo.id);
        return;
      }
      if (key === 'i' || key === 'I') {
        e.preventDefault();
        setViewer({ info: !viewer.info, more: false });
        return;
      }
      if (key === 'Delete' || key === 'Backspace') {
        e.preventDefault();
        if (!photo) return;
        if (viewer.organize) doOrganizeDelete();
        else void softDelete([photo.id]);
        return;
      }
      if (key === 'j' || key === 'J') {
        if (viewer.organize) {
          e.preventDefault();
          keepNext();
        }
        return;
      }
      if (key === 'k' || key === 'K') {
        if (viewer.organize) {
          e.preventDefault();
          doOrganizeDelete();
        }
        return;
      }
      if (key === '?' || key === '？') {
        e.preventDefault();
        closeViewer();
        navigate('/help');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewer, photo?.id, src.url, org.undo, playing, slideshowSec]);

  // 整理模式首次提示
  useEffect(() => {
    if (viewer.organize) showTip('organize');
  }, [viewer.organize, showTip]);

  const ph = useMemo(() => placeholderDataUrl(photo?.placeholder), [photo?.placeholder]);

  if (!photo) return null;

  const d = new Date(photo.dateTaken);
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const isLast = viewer.index >= viewer.list.length - 1;
  const isFirst = viewer.index <= 0;

  return (
    <div
      className={`viewer ${idle ? 'idle' : ''} ${viewer.organize ? 'organizing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`照片查看器：${photo.fileName}`}
      onMouseMove={wake}
      onPointerDown={wake}
    >
      <div className="viewer-amb" aria-hidden>
        <i />
        <i />
        <i />
      </div>

      <header className="viewer-chrome viewer-top">
        <button type="button" className="vbtn glass-thin" aria-label="关闭查看器 (Esc)" title="关闭 (Esc)" onClick={closeViewer}>
          <X size={20} />
        </button>
        <div className="viewer-heading">
          <div className="viewer-title">
            {formatDayPrimary(photo.dateTaken)} <span>{formatDayWeekday(photo.dateTaken)}</span>
          </div>
          <div className="viewer-sub">
            {time}
            {photo.width > 0 ? ` · ${photo.width} × ${photo.height}` : ''}
            {photo.favorite ? ' · 已收藏' : ''}
          </div>
        </div>
        <div className="viewer-right">
          {viewer.organize ? (
            <span className="viewer-counter glass-thin">
              保留 {org.kept} · 移除 {org.removed} · {viewer.index + 1}/{viewer.list.length}
            </span>
          ) : (
            <span className="viewer-counter glass-thin">
              {viewer.index + 1} / {viewer.list.length}
            </span>
          )}
        </div>
      </header>

      <div
        className="viewer-stage"
        ref={stageRef}
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerUp}
        onDoubleClick={onStageDoubleClick}
      >
        <div className="viewer-hero" style={viewer.transitionId ? { viewTransitionName: 'hero' } : undefined}>
          {ph && !src.url && (
            <div
              className="viewer-ph"
              style={{ backgroundImage: `url("${ph}")` }}
              aria-hidden
            />
          )}
          {src.url && (
            <img
              ref={imgRef}
              className={`viewer-img ${loaded ? 'on' : ''}`}
              src={src.url}
              alt={photo.fileName}
              draggable={false}
              style={{
                transform: `translate3d(${tf.x}px, ${tf.y}px, 0) scale(${tf.scale})`,
                transition: animate ? 'transform 0.24s var(--ease)' : 'none',
              }}
              onLoad={() => setLoaded(true)}
              onError={() => setSrc({ url: null, loading: false, error: { code: 'decode', message: '图片无法显示，可能已损坏' } })}
            />
          )}
          {!src.url && src.loading && <div className={`viewer-loading ${ph ? 'float' : ''}`}><span className="spinner" aria-hidden /></div>}
        </div>

        {src.error && (
          <div className="viewer-error glass-strong" role="alert">
            <FileWarning size={30} />
            <div className="viewer-error-title">
              {src.error.code === 'missing'
                ? '原文件不可用'
                : src.error.code === 'permission'
                  ? '需要重新授权文件夹'
                  : src.error.code === 'decode'
                    ? '无法解码这张照片'
                    : '无法加载'}
            </div>
            <div className="viewer-error-desc">{src.error.message}</div>
            <div className="viewer-error-path">{photo.source === 'import' ? `相册导入 · ${photo.fileName}` : photo.relPath || photo.fileName}</div>
            <div className="viewer-error-actions">
              {photo.source === 'dir' && photo.dirId && (src.error.code === 'permission' || src.error.code === 'missing') && (
                <button type="button" className="btn btn-primary" onClick={() => void grantDir(photo.dirId as string)}>
                  {src.error.code === 'permission' ? '恢复访问' : '重新扫描文件夹'}
                </button>
              )}
              <button type="button" className="btn btn-soft" onClick={() => setRetryTick((t) => t + 1)}>
                重试
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void softDelete([photo.id])}>
                移出图库
              </button>
              {!isLast && (
                <button type="button" className="btn btn-ghost" onClick={() => viewerGo(1)}>
                  下一张
                </button>
              )}
            </div>
          </div>
        )}

        {caps.mode === 'pc' && !viewer.organize && (
          <>
            <button
              type="button"
              className="viewer-nav prev glass-strong"
              aria-label="上一张 (←)"
              disabled={isFirst}
              onClick={() => {
                setPlaying(false);
                viewerGo(-1);
              }}
            >
              <ChevronLeft size={26} />
            </button>
            <button
              type="button"
              className="viewer-nav next glass-strong"
              aria-label="下一张 (→)"
              disabled={isLast}
              onClick={() => {
                setPlaying(false);
                viewerGo(1);
              }}
            >
              <ChevronRight size={26} />
            </button>
          </>
        )}
      </div>

      {viewer.organize && (
        <div className="organize-bar">
          <div className="organize-inner glass-strong">
            <button type="button" className="org-btn org-del" onClick={doOrganizeDelete} aria-label="移入回收站并看下一张 (K / 左滑)">
              <Trash2 size={20} />
              <span>删除</span>
              {caps.mode === 'pc' && <kbd>K</kbd>}
            </button>
            <button type="button" className="org-btn org-undo" onClick={() => void undoLast()} disabled={!org.undo} aria-label="撤销上一步删除">
              <Undo2 size={18} />
              <span>撤销</span>
            </button>
            <button type="button" className="org-btn org-keep" onClick={keepNext} aria-label="保留并看下一张 (J / 右滑)">
              <Check size={20} />
              <span>保留</span>
              {caps.mode === 'pc' && <kbd>J</kbd>}
            </button>
          </div>
          <div className="organize-hint">
            {caps.mode === 'pc' ? 'J 保留并下一张 · K 删除并下一张 · Esc 退出整理' : '右滑保留 · 左滑删除 · 每次删除可撤销'}
          </div>
        </div>
      )}

      {!viewer.organize && (
        <footer className="viewer-chrome viewer-bottom">
          <div className="viewer-toolbar glass-strong" role="toolbar" aria-label="照片操作">
            <button
              type="button"
              className={`vtool ${photo.favorite ? 'fav on' : ''}`}
              onClick={() => void toggleFavorite(photo.id)}
              aria-pressed={photo.favorite}
              aria-label={photo.favorite ? '取消收藏 (F)' : '收藏 (F)'}
              title={photo.favorite ? '取消收藏 (F)' : '收藏 (F)'}
            >
              <Heart size={20} fill={photo.favorite ? 'currentColor' : 'none'} />
              <span>收藏</span>
            </button>
            <button
              type="button"
              className={`vtool ${viewer.info ? 'on' : ''}`}
              onClick={() => setViewer({ info: !viewer.info, more: false })}
              aria-pressed={viewer.info}
              aria-label="信息 (I)"
              title="信息 (I)"
            >
              <Info size={20} />
              <span>信息</span>
            </button>
            <button
              type="button"
              className={`vtool ${playing ? 'on' : ''}`}
              onClick={togglePlay}
              aria-pressed={playing}
              aria-label={playing ? '暂停幻灯片放映 (P)' : '开始幻灯片放映 (P)'}
              title={playing ? `暂停放映 (P) · 每 ${slideshowSec} 秒` : `幻灯片放映 (P) · 每 ${slideshowSec} 秒`}
            >
              {playing ? <Pause size={20} /> : <Play size={20} />}
              <span>{playing ? '暂停' : '放映'}</span>
            </button>
            <button
              type="button"
              className="vtool"
              onClick={() => useApp.getState().viewerToggleOrganize()}
              aria-label="整理模式"
              title="整理模式"
            >
              <Layers size={20} />
              <span>整理</span>
            </button>
            <button
              type="button"
              className={`vtool ${viewer.more ? 'on' : ''}`}
              onClick={() => setViewer({ more: !viewer.more, info: false })}
              aria-label="更多操作"
              aria-expanded={viewer.more}
              title="更多"
            >
              <MoreHorizontal size={20} />
              <span>更多</span>
            </button>
          </div>
        </footer>
      )}

      {viewer.info && !viewer.more && <InfoPanel photo={photo} onClose={() => setViewer({ info: false })} />}
      {viewer.more && <ViewerMoreDialog photo={photo} onClose={() => setViewer({ more: false })} />}
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="info-row">
      <span className="info-k">{label}</span>
      <span className="info-v">{children}</span>
    </div>
  );
}

function InfoPanel({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const albums = useApp((s) => s.albums);
  const albumNames = albums.filter((a) => photo.albumIds.includes(a.id)).map((a) => a.name);
  const hasExposure = photo.fNumber || photo.exposureTime || photo.iso || photo.focalLength;
  return (
    <aside className="info-panel glass-strong" aria-label="照片信息">
      <div className="info-head">
        <div className="info-title">信息</div>
        <button type="button" className="icon-btn" style={{ width: 32, height: 32, minWidth: 32 }} aria-label="关闭信息" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="info-body">
        <div className="info-filename">{photo.fileName}</div>
        {photo.source === 'dir' ? (
          <div className="info-path">{photo.relPath || photo.fileName}</div>
        ) : (
          <div className="info-path">相册导入（应用内副本）</div>
        )}
        {photo.status !== 'ready' && (
          <div className="info-alert">{photo.status === 'missing' ? '原文件当前不可用，已标记为失联。' : `无法解码：${photo.error || '未知原因'}`}</div>
        )}
        <div className="info-grid">
          <InfoRow label="拍摄时间">{formatDateTime(photo.dateTaken)}</InfoRow>
          <InfoRow label="加入图库">{formatDateTime(photo.dateAdded)}</InfoRow>
          {photo.width > 0 && (
            <InfoRow label="尺寸">
              {photo.width} × {photo.height}
              <span className="info-dim"> · {formatMegapixel(photo.width, photo.height)}</span>
            </InfoRow>
          )}
          <InfoRow label="文件大小">{formatBytes(photo.size)}</InfoRow>
          {photo.camera && <InfoRow label="相机">{photo.camera}</InfoRow>}
          {photo.lens && <InfoRow label="镜头">{photo.lens}</InfoRow>}
          {hasExposure && (
            <InfoRow label="拍摄参数">
              {[photo.fNumber, photo.exposureTime, photo.iso ? `ISO ${photo.iso}` : null, photo.focalLength].filter(Boolean).join(' · ')}
            </InfoRow>
          )}
          {photo.gps && (
            <InfoRow label="GPS 位置">
              {photo.gps.lat.toFixed(4)}, {photo.gps.lng.toFixed(4)}
            </InfoRow>
          )}
          {albumNames.length > 0 && <InfoRow label="相册">{albumNames.join('、')}</InfoRow>}
          {photo.tags.length > 0 && <InfoRow label="标签">{photo.tags.map((t) => `#${t}`).join(' ')}</InfoRow>}
          {photo.viewCount ? (
            <InfoRow label="浏览记录">
              共 {photo.viewCount} 次{photo.lastViewedAt ? ` · 上次 ${formatDateTime(photo.lastViewedAt)}` : ''}
            </InfoRow>
          ) : null}
          <InfoRow label="指纹">{shortHash(photo.hash, 16)}</InfoRow>
        </div>
        <div className="info-foot">照片本体不做任何修改；信息来自 EXIF 与本地文件。</div>
      </div>
    </aside>
  );
}
