import {
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eraser,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { formatBytes, formatDateTime, formatMegapixel, shortHash } from '../lib/format';
import { placeholderDataUrl } from '../lib/placeholder';
import { resolvePhotoBlob } from '../media/viewerSource';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';
import { Modal } from './Modal';

const ZOOM_MIN = 1;
const ZOOM_MAX = 4;
const clampNum = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const clampOffset = (x: number, y: number, zoom: number) => {
  const lim = 260 * Math.max(0, zoom - 1);
  return { x: clampNum(x, -lim, lim), y: clampNum(y, -lim, lim) };
};

interface Resolved {
  url: string | null;
  error: string | null;
}

/** 读取照片的展示版并转成对象 URL（卸载时释放） */
function useResolvedUrl(photo: Photo | undefined): Resolved {
  const [state, setState] = useState<Resolved>({ url: null, error: null });
  const key = photo ? `${photo.id}|${photo.previewKey || ''}|${photo.status}` : '';
  useEffect(() => {
    if (!photo) {
      setState({ url: null, error: null });
      return;
    }
    let alive = true;
    let obj: string | null = null;
    setState({ url: null, error: null });
    resolvePhotoBlob(photo)
      .then((blob) => {
        if (!alive) return;
        obj = URL.createObjectURL(blob);
        setState({ url: obj, error: null });
      })
      .catch((e: any) => {
        if (alive) setState({ url: null, error: e?.message || '无法读取这张照片' });
      });
    return () => {
      alive = false;
      if (obj) URL.revokeObjectURL(obj);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

function ZoomLayer({
  photo,
  res,
  zoom,
  offset,
}: {
  photo: Photo;
  res: Resolved;
  zoom: number;
  offset: { x: number; y: number };
}) {
  const ph = placeholderDataUrl(photo.placeholder);
  return (
    <div
      className="cmp-img-wrap"
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})` }}
    >
      {!res.url && ph && <img className="cmp-ph" src={ph} alt="" aria-hidden draggable={false} />}
      {res.url && <img className="cmp-img" src={res.url} alt={photo.fileName} draggable={false} />}
      {!res.url && !res.error && <span className="spinner cmp-spin" aria-hidden />}
      {res.error && <div className="cmp-err">{res.error}</div>}
    </div>
  );
}

interface DupCompareProps {
  group: Photo[];
  keepId: string;
  suggestedId?: string;
  initialBId?: string | null;
  onSetKeep: (id: string) => void;
  onClose: () => void;
  onOpenViewer: (index: number) => void;
}

/**
 * 重复照片对比弹窗：
 * 并排 / 滑动擦除两种模式，A = 当前保留版本，B = 对比版本（多张时可选），
 * 放大同步作用于两侧，支持滚轮 / 按钮 / 双击放大、拖拽平移、擦除模式下 ← → 微调分割线。
 */
export function DupCompareDialog({
  group,
  keepId,
  suggestedId,
  initialBId,
  onSetKeep,
  onClose,
  onOpenViewer,
}: DupCompareProps) {
  const mobile = useApp((s) => s.caps.mode) === 'mobile';
  const a = group.find((p) => p.id === keepId) || group[0];
  const others = group.filter((p) => p.id !== a.id);

  const [bId, setBId] = useState<string>(() => {
    if (initialBId && initialBId !== a.id && group.some((p) => p.id === initialBId)) return initialBId;
    return others[0]?.id || '';
  });
  const b = others.find((p) => p.id === bId) || others[0];

  const [mode, setMode] = useState<'side' | 'wipe'>(() => (mobile ? 'wipe' : 'side'));
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [pos, setPos] = useState(50);
  const [dragging, setDragging] = useState(false);

  const aRes = useResolvedUrl(a);
  const bRes = useResolvedUrl(b);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const stageRef = useRef<HTMLDivElement>(null);

  const applyZoom = (raw: number) => {
    const nz = clampNum(Math.round(raw * 100) / 100, ZOOM_MIN, ZOOM_MAX);
    zoomRef.current = nz;
    setZoom(nz);
    if (nz <= 1) setOffset({ x: 0, y: 0 });
    else setOffset((o) => clampOffset(o.x, o.y, nz));
  };
  const applyZoomRef = useRef(applyZoom);
  applyZoomRef.current = applyZoom;

  const resetZoom = useCallback(() => {
    zoomRef.current = 1;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, []);
  const resetZoomRef = useRef(resetZoom);
  resetZoomRef.current = resetZoom;

  // 在弹窗渲染后挂载非被动滚轮监听（阻止页面滚动）
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const cur = zoomRef.current;
      applyZoomRef.current(cur * (e.deltaY < 0 ? 1.14 : 1 / 1.14));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // 切换照片或模式时复位视图
  useEffect(() => {
    resetZoom();
    setPos(50);
  }, [a.id, b?.id, mode, resetZoom]);

  // 键盘微调：+ / - / 0 缩放，擦除模式下 ← → 移动分割线
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && t.closest('input, textarea, select')) return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        applyZoomRef.current(zoomRef.current + 0.5);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        applyZoomRef.current(zoomRef.current - 0.5);
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoomRef.current();
        setPos(50);
      } else if (mode === 'wipe' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        setPos((p) => clampNum(p + (e.key === 'ArrowLeft' ? -4 : 4), 4, 96));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  const beginWipeDrag = (clientX: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const setFromX = (x: number) => setPos(clampNum(((x - rect.left) / rect.width) * 100, 4, 96));
    setFromX(clientX);
    setDragging(true);
    const move = (ev: PointerEvent) => setFromX(ev.clientX);
    const up = () => {
      setDragging(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const onStageDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.cmp-divider')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const z = zoomRef.current;
    if (mode === 'wipe' && z <= 1.001) {
      beginWipeDrag(e.clientX);
      return;
    }
    if (z <= 1.001) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const start = offsetRef.current;
    setDragging(true);
    const move = (ev: PointerEvent) =>
      setOffset(clampOffset(start.x + ev.clientX - startX, start.y + ev.clientY - startY, zoomRef.current));
    const up = () => {
      setDragging(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const onDividerDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    beginWipeDrag(e.clientX);
  };

  const swapKeep = () => {
    if (!b) return;
    // 交换 A / B：新的保留版本为 B，对比对象变为原来的 A
    onSetKeep(b.id);
    setBId(a.id);
  };

  const resRows = [
    {
      k: '文件名',
      a: a.fileName,
      b: b?.fileName || '',
    },
    {
      k: '位置',
      a: a.relPath || '相册导入',
      b: b ? b.relPath || '相册导入' : '',
    },
    {
      k: '分辨率',
      a: `${a.width} × ${a.height}${a.width > 0 ? `（${formatMegapixel(a.width, a.height)}）` : ''}`,
      b: b ? `${b.width} × ${b.height}${b.width > 0 ? `（${formatMegapixel(b.width, b.height)}）` : ''}` : '',
    },
    { k: '大小', a: formatBytes(a.size), b: b ? formatBytes(b.size) : '' },
    { k: '拍摄时间', a: formatDateTime(a.dateTaken), b: b ? formatDateTime(b.dateTaken) : '' },
    { k: '加入图库', a: formatDateTime(a.dateAdded), b: b ? formatDateTime(b.dateAdded) : '' },
    { k: '指纹', a: shortHash(a.hash, 14), b: b ? shortHash(b.hash, 14) : '' },
  ];

  const zoomed = zoom > 1.001;
  const aIsSuggested = a.id === suggestedId;

  return (
    <Modal
      title="重复照片对比"
      onClose={onClose}
      panelClass="cmp-modal"
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginRight: 'auto' }}
            onClick={() => onOpenViewer(group.findIndex((p) => p.id === a.id))}
          >
            <Maximize2 size={14} /> 在查看器中打开
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
          {b && (
            <button type="button" className="btn btn-primary" onClick={swapKeep}>
              <Check size={15} /> 改为保留 B
            </button>
          )}
        </>
      }
    >
      <div className="cmp">
        <div className="cmp-pick">
          <div className="cmp-who">
            <span className="cmp-tag a">A · 保留</span>
            <span className="cmp-who-name" title={a.fileName}>
              {a.fileName}
            </span>
            {aIsSuggested && (
              <span className="cmp-suggest">
                <Sparkles size={11} /> 建议保留
              </span>
            )}
          </div>
          {others.length > 1 ? (
            <div className="cmp-choose" role="group" aria-label="选择对比照片 B">
              <span className="cmp-choose-label">B · 对比对象：</span>
              {others.map((p) => {
                const on = b?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`cmp-chip ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    title={p.relPath || p.fileName}
                    onClick={() => setBId(p.id)}
                  >
                    {p.fileName}
                  </button>
                );
              })}
            </div>
          ) : (
            b && (
              <div className="cmp-who">
                <span className="cmp-tag b">B · 对比</span>
                <span className="cmp-who-name" title={b.fileName}>
                  {b.fileName}
                </span>
              </div>
            )
          )}
        </div>

        <div className="cmp-bar">
          <div className="seg cmp-seg" role="group" aria-label="对比方式">
            <button type="button" className={mode === 'side' ? 'on' : ''} aria-pressed={mode === 'side'} onClick={() => setMode('side')}>
              <Columns2 size={14} /> 并排
            </button>
            <button type="button" className={mode === 'wipe' ? 'on' : ''} aria-pressed={mode === 'wipe'} onClick={() => setMode('wipe')}>
              <Eraser size={14} /> 滑动擦除
            </button>
          </div>
          <div className="cmp-zoom">
            <button
              type="button"
              className="icon-btn"
              onClick={() => applyZoom(zoom - 0.5)}
              disabled={zoom <= ZOOM_MIN}
              aria-label="缩小"
              title="缩小（-）"
            >
              <Minus size={16} />
            </button>
            <span className="cmp-zoom-val" aria-live="polite">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => applyZoom(zoom + 0.5)}
              disabled={zoom >= ZOOM_MAX}
              aria-label="放大"
              title="放大（+）"
            >
              <Plus size={16} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                resetZoom();
                setPos(50);
              }}
              disabled={!zoomed && offset.x === 0 && offset.y === 0}
            >
              <RotateCcw size={14} /> 重置
            </button>
          </div>
        </div>

        <div
          ref={stageRef}
          className={`cmp-stage ${mode} ${zoomed ? 'zoomed' : ''} ${dragging ? 'dragging' : ''}`}
          onPointerDown={onStageDown}
          onDoubleClick={() => (zoomed ? resetZoom() : applyZoom(2))}
          aria-label={mode === 'side' ? '并排对比 A 与 B' : '滑动擦除对比 A 与 B'}
        >
          {mode === 'side' ? (
            <div className="cmp-pair">
              <div className="cmp-pane">
                <ZoomLayer photo={a} res={aRes} zoom={zoom} offset={offset} />
                <span className="cmp-float a">A · 保留</span>
              </div>
              <div className="cmp-pane">
                {b && <ZoomLayer photo={b} res={bRes} zoom={zoom} offset={offset} />}
                <span className="cmp-float b">B · 对比</span>
              </div>
            </div>
          ) : (
            <div className="cmp-wipe">
              <div className="cmp-layer">
                <ZoomLayer photo={a} res={aRes} zoom={zoom} offset={offset} />
              </div>
              {b && (
                <div className="cmp-layer top" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
                  <ZoomLayer photo={b} res={bRes} zoom={zoom} offset={offset} />
                </div>
              )}
              <span className="cmp-float a">A · 保留</span>
              <span className="cmp-float b right">B · 对比</span>
              <div
                className="cmp-divider"
                style={{ left: `${pos}%` }}
                role="slider"
                tabIndex={0}
                aria-label="滑动分割线位置"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pos)}
                onPointerDown={onDividerDown}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    e.preventDefault();
                    e.stopPropagation();
                    setPos((p) => clampNum(p + (e.key === 'ArrowLeft' ? -4 : 4), 4, 96));
                  }
                }}
              >
                <span className="cmp-handle" aria-hidden>
                  <ChevronLeft size={14} />
                  <ChevronRight size={14} />
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="cmp-hint">
          {mode === 'side'
            ? zoomed
              ? '拖拽平移 · 双击或按 0 重置缩放'
              : '双击放大两侧 · 滚轮放大 · 可拖动平移'
            : zoomed
              ? '拖动白色分割线或拖拽画面平移 · 双击重置'
              : '拖动白色分割线（或直接按住画面左右滑）对照细节 · ← → 微调 · 双击放大'}
        </div>

        <div className="cmp-facts" aria-label="两张照片的信息对比">
          <div className="cmp-fact-row head">
            <span className="cmp-fact-k">信息对照</span>
            <span className="cmp-fact-v">A · 保留</span>
            <span className="cmp-fact-v">B · 对比</span>
          </div>
          {resRows.map((r) => {
            const same = r.a === r.b;
            return (
              <div key={r.k} className="cmp-fact-row">
                <span className="cmp-fact-k">{r.k}</span>
                <span className={`cmp-fact-v ${same ? 'same' : 'diff'}`} title={r.a}>
                  {r.a}
                </span>
                <span className={`cmp-fact-v ${same ? 'same' : 'diff'}`} title={r.b}>
                  {r.b}
                </span>
              </div>
            );
          })}
        </div>
        <p className="cmp-note">
          重复组内文件字节完全一致（指纹相同），分辨率、大小与拍摄时间必然相同；不同的通常只有文件名、所在位置与加入图库的时间。
        </p>
      </div>
    </Modal>
  );
}
