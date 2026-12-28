import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type MouseEvent as RMouseEvent } from 'react';
import {
  dayKey,
  formatDayPrimary,
  formatDayWeekday,
  formatMonthLabel,
  monthKey,
  relativeDayLabel,
} from '../lib/format';
import { registerJump, unregisterJump } from '../lib/gridNav';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';
import { PhotoContextMenu } from './PhotoContextMenu';
import { PhotoThumb } from './PhotoThumb';

interface TimelineProps {
  photos: Photo[];
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onOpen: (index: number, id: string) => void;
  selecting: boolean;
  selection: string[];
  onToggleSelect: (id: string, opts: { shiftKey?: boolean; index?: number }) => void;
  onEnterSelection: (id: string) => void;
  onActiveMonth?: (ym: string) => void;
}

type Row =
  | { type: 'header'; key: string; dayKey: string; ts: number; count: number }
  | { type: 'photos'; key: string; dayKey: string; ts: number; items: { photo: Photo; index: number }[] };

function buildRows(photos: Photo[], cols: number): Row[] {
  const rows: Row[] = [];
  const counts = new Map<string, number>();
  for (const p of photos) {
    const k = dayKey(p.dateTaken);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  let curDay = '';
  let group: { photo: Photo; index: number }[] = [];
  let dayTs = 0;
  const flush = () => {
    for (let i = 0; i < group.length; i += cols) {
      rows.push({ type: 'photos', key: `p-${curDay}-${i}`, dayKey: curDay, ts: dayTs, items: group.slice(i, i + cols) });
    }
    group = [];
  };
  photos.forEach((photo, index) => {
    const dk = dayKey(photo.dateTaken);
    if (dk !== curDay) {
      if (curDay) flush();
      curDay = dk;
      dayTs = photo.dateTaken;
      rows.push({ type: 'header', key: `h-${dk}`, dayKey: dk, ts: photo.dateTaken, count: counts.get(dk) || 0 });
    }
    group.push({ photo, index });
  });
  if (curDay) flush();
  return rows;
}

const TILE_GAP_MOBILE = 4;
const TILE_GAP_DESKTOP = 12;
const TILE_GAP_COMPACT = 8;
const HEADER_H_MOBILE = 50;
const HEADER_H_DESKTOP = 58;
const MIN_CELL = 210;
const MIN_CELL_COMPACT = 150;

/** 虚拟化时间线网格：按日分组、日期标题、ThumbHash 渐进占位、框选、长按、年月跳转 */
export function VirtualTimeline({
  photos,
  scrollRef,
  onOpen,
  selecting,
  selection,
  onToggleSelect,
  onEnterSelection,
  onActiveMonth,
}: TimelineProps) {
  const mode = useApp((s) => s.caps.mode);
  const density = useApp((s) => s.prefs.gridDensity);
  const selectIds = useApp((s) => s.selectIds);
  const rootRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [scrollMargin, setScrollMargin] = useState(0);
  const [sticky, setSticky] = useState<{ ts: number; count: number; show: boolean }>({ ts: 0, count: 0, show: false });
  const [bubble, setBubble] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; index: number; id: string } | null>(null);
  const marqueeRef = useRef<{ x: number; y: number; base: string[] } | null>(null);
  const bubbleTimer = useRef<number | null>(null);
  const activeMonthRef = useRef('');
  const selectionSet = useMemo(() => new Set(selection), [selection]);

  const compact = density === 'compact';
  const gap = mode === 'mobile' ? TILE_GAP_MOBILE : compact ? TILE_GAP_COMPACT : TILE_GAP_DESKTOP;
  const headerH = mode === 'mobile' ? HEADER_H_MOBILE : HEADER_H_DESKTOP;

  const cols = useMemo(() => {
    if (mode === 'mobile') return compact ? 4 : 3;
    if (!width) return compact ? 6 : 5;
    const minCell = compact ? MIN_CELL_COMPACT : MIN_CELL;
    return Math.max(3, Math.min(compact ? 10 : 8, Math.floor((width + gap) / (minCell + gap))));
  }, [width, mode, gap, compact]);

  const cell = width ? (width - gap * (cols - 1)) / cols : 160;
  const rowH = Math.round(cell + gap);

  const rows = useMemo(() => buildRows(photos, cols), [photos, cols]);
  const dayCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) if (r.type === 'header') m.set(r.dayKey, r.count);
    return m;
  }, [rows]);

  const { starts, heights } = useMemo(() => {
    const s: number[] = [];
    const h: number[] = [];
    let acc = 0;
    for (const r of rows) {
      const hh = r.type === 'header' ? headerH : rowH;
      s.push(acc);
      h.push(hh);
      acc += hh;
    }
    return { starts: s, heights: h };
  }, [rows, headerH, rowH]);

  // 测量容器宽度
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const apply = () => setWidth(Math.round(el.getBoundingClientRect().width));
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 测量相对滚动容器的偏移（scrollMargin）
  const measureMargin = () => {
    const el = rootRef.current;
    const sc = scrollRef.current;
    if (!el || !sc) return;
    const m = Math.round(el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop);
    setScrollMargin((prev) => (Math.abs(prev - m) > 1 ? m : prev));
  };
  useLayoutEffect(() => {
    measureMargin();
    const t1 = window.setTimeout(measureMargin, 120);
    const t2 = window.setTimeout(measureMargin, 500);
    const parent = rootRef.current?.parentElement;
    let ro: ResizeObserver | undefined;
    if (parent && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measureMargin());
      ro.observe(parent);
    }
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos, width, mode]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i]?.type === 'header' ? headerH : rowH),
    overscan: 4,
    scrollMargin,
  });

  useEffect(() => {
    virtualizer.measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cols, rowH, headerH, scrollMargin, mode]);

  // 滚动监听：吸顶日期 + 当前月份
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    let raf = 0;
    const compute = () => {
      raf = 0;
      const y = sc.scrollTop - scrollMargin;
      if (!rows.length) {
        setSticky({ ts: 0, count: 0, show: false });
        return;
      }
      // 二分查找当前行
      let lo = 0;
      let hi = rows.length - 1;
      let idx = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (starts[mid] <= Math.max(0, y)) {
          idx = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      const row = rows[idx];
      const rowCount = row.type === 'header' ? row.count : dayCounts.get(row.dayKey) || 0;
      const show = sc.scrollTop > scrollMargin + headerH * 0.6;
      setSticky((prev) => (prev.ts === row.ts && prev.count === rowCount && prev.show === show ? prev : { ts: row.ts, count: rowCount, show }));
      const ym = monthKey(row.ts);
      if (ym !== activeMonthRef.current) {
        activeMonthRef.current = ym;
        onActiveMonth?.(ym);
      }
    };
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(compute);
    };
    sc.addEventListener('scroll', onScroll, { passive: true });
    compute();
    return () => {
      sc.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [rows, starts, scrollMargin, headerH, onActiveMonth, scrollRef]);

  // 年月跳转
  const jump = (ym: string) => {
    const sc = scrollRef.current;
    if (!sc || !rows.length) return;
    const idx = rows.findIndex((r) => monthKey(r.ts) === ym);
    if (idx < 0) return;
    const top = Math.max(0, starts[idx] + scrollMargin - (mode === 'mobile' ? 2 : 4));
    sc.scrollTo({ top, behavior: 'auto' });
    if (mode !== 'mobile') {
      setBubble(formatMonthLabel(ym));
      if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
      bubbleTimer.current = window.setTimeout(() => setBubble(null), 1300);
    }
  };
  useEffect(() => {
    registerJump(jump);
    return () => {
      unregisterJump(jump);
      if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, starts, scrollMargin, mode]);

  const virtualItems = virtualizer.getVirtualItems();

  // 框选（PC，选择模式，从空白处拖动）
  const onCanvasPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!selecting || mode !== 'pc' || e.pointerType !== 'mouse' || e.button !== 0) return;
    if ((e.target as Element).closest('.tile')) return;
    marqueeRef.current = { x: e.clientX, y: e.clientY, base: [...selection] };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setMarquee({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
  };
  const onCanvasPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const s = marqueeRef.current;
    if (!s) return;
    const x1 = Math.min(s.x, e.clientX);
    const y1 = Math.min(s.y, e.clientY);
    const w = Math.abs(e.clientX - s.x);
    const h = Math.abs(e.clientY - s.y);
    setMarquee({ x: x1, y: y1, w, h });
    if (w < 4 && h < 4) {
      selectIds(s.base);
      return;
    }
    const root = rootRef.current;
    if (!root) return;
    const hits: string[] = [];
    root.querySelectorAll<HTMLElement>('.tile').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.left < x1 + w && r.right > x1 && r.top < y1 + h && r.bottom > y1) {
        const id = el.dataset.tileId;
        if (id) hits.push(id);
      }
    });
    selectIds([...new Set([...s.base, ...hits])]);
  };
  const endMarquee = (e: RPointerEvent<HTMLDivElement>) => {
    if (!marqueeRef.current) return;
    marqueeRef.current = null;
    setMarquee(null);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const openMenu = (photo: Photo, index: number, x: number, y: number) => {
    setMenu({ x, y, index, id: photo.id });
  };

  // Ctrl / Cmd + A：选择模式下全选当前列表（与使用说明一致）
  useEffect(() => {
    if (!selecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== 'a') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (document.querySelector('.viewer') || document.querySelector('.scrim')) return;
      e.preventDefault();
      selectIds(photos.map((p) => p.id));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selecting, photos, selectIds]);
  const menuPhoto = menu ? photos.find((p) => p.id === menu.id) : null;

  return (
    <div className="tl" ref={rootRef}>
      <div className="tl-sticky" aria-hidden={!sticky.show}>
        {sticky.show && sticky.ts > 0 && (
          <div className="tl-sticky-pill glass-strong">
            <span className="tl-sticky-day">{formatDayPrimary(sticky.ts)}</span>
            <span className="tl-sticky-meta">
              {formatDayWeekday(sticky.ts)} · {sticky.count} 张
            </span>
          </div>
        )}
      </div>

      {bubble && (
        <div className="jump-bubble glass-strong" role="status">
          {bubble}
        </div>
      )}

      <div
        className="tl-canvas"
        style={{ height: virtualizer.getTotalSize(), position: 'relative' }}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={endMarquee}
        onPointerCancel={endMarquee}
      >
        {virtualItems.map((vi) => {
          const row = rows[vi.index];
          if (!row) return null;
          return (
            <div
              key={row.key}
              className={`tl-row ${row.type}`}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: heights[vi.index],
                transform: `translateY(${vi.start - scrollMargin}px)`,
              }}
            >
              {row.type === 'header' ? (
                <DayHeader ts={row.ts} count={row.count} />
              ) : (
                <div className="tl-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
                  {row.items.map(({ photo, index }) => (
                    <Tile
                      key={photo.id}
                      photo={photo}
                      index={index}
                      selecting={selecting}
                      selected={selectionSet.has(photo.id)}
                      onOpen={onOpen}
                      onToggleSelect={onToggleSelect}
                      onEnterSelection={onEnterSelection}
                      onMenu={mode === 'pc' ? openMenu : undefined}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {marquee && (
        <div
          className="marquee"
          style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
          aria-hidden
        />
      )}

      {menu && menuPhoto && (
        <PhotoContextMenu
          x={menu.x}
          y={menu.y}
          photo={menuPhoto}
          onClose={() => setMenu(null)}
          onOpen={() => onOpen(menu.index, menu.id)}
          onOrganize={() =>
            useApp.getState().openViewer(
              photos.map((p) => p.id),
              menu.index,
              { more: true },
            )
          }
        />
      )}
    </div>
  );
}

export function DayHeader({ ts, count }: { ts: number; count: number }) {
  const rel = relativeDayLabel(ts);
  return (
    <div className="day-header">
      <div className="day-header-main">
        <span className="day-primary">{formatDayPrimary(ts)}</span>
        <span className="day-week">{formatDayWeekday(ts)}</span>
        {rel && <span className="day-rel">{rel}</span>}
      </div>
      <span className="day-count">{count} 张</span>
    </div>
  );
}

interface TileProps {
  photo: Photo;
  index: number;
  selecting: boolean;
  selected: boolean;
  onOpen: (index: number, id: string) => void;
  onToggleSelect: (id: string, opts: { shiftKey?: boolean; index?: number }) => void;
  onEnterSelection: (id: string) => void;
  onMenu?: (photo: Photo, index: number, x: number, y: number) => void;
}

function Tile({ photo, index, selecting, selected, onOpen, onToggleSelect, onEnterSelection, onMenu }: TileProps) {
  const timer = useRef<number | null>(null);
  const longFired = useRef(false);
  const startPt = useRef({ x: 0, y: 0 });

  const clearTimer = () => {
    if (timer.current != null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };
  useEffect(() => () => clearTimer(), []);

  const onPointerDown = (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    longFired.current = false;
    startPt.current = { x: e.clientX, y: e.clientY };
    clearTimer();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      longFired.current = true;
      if (selecting) onToggleSelect(photo.id, { index });
      else onEnterSelection(photo.id);
    }, 460);
  };
  const onPointerMove = (e: RPointerEvent<HTMLButtonElement>) => {
    if (timer.current == null) return;
    if (Math.hypot(e.clientX - startPt.current.x, e.clientY - startPt.current.y) > 8) clearTimer();
  };
  const onClick = (e: RMouseEvent<HTMLButtonElement>) => {
    if (longFired.current) {
      longFired.current = false;
      e.preventDefault();
      return;
    }
    if (selecting) onToggleSelect(photo.id, { shiftKey: e.shiftKey, index });
    else onOpen(index, photo.id);
  };

  return (
    <button
      type="button"
      className={`tile ${selected ? 'selected' : ''} ${selecting ? 'selecting' : ''}`}
      data-tile-id={photo.id}
      aria-label={`${formatDayPrimary(photo.dateTaken)} ${photo.fileName}${photo.favorite ? ' 已收藏' : ''}`}
      aria-pressed={selecting ? selected : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onPointerLeave={clearTimer}
      onClick={onClick}
      onContextMenu={(e) => {
        e.preventDefault();
        if (onMenu) onMenu(photo, index, e.clientX, e.clientY);
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      <PhotoThumb photo={photo} />
      {photo.favorite && !selecting && (
        <span className="tile-fav" aria-hidden>
          ♥
        </span>
      )}
      {selecting && (
        <span className={`tile-check ${selected ? 'on' : ''}`} aria-hidden>
          {selected ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          ) : null}
        </span>
      )}
    </button>
  );
}
