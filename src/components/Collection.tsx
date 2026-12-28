import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ScrollContext } from '../app/scrollContext';
import { monthKey } from '../lib/format';
import { jumpToMonth } from '../lib/gridNav';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';
import { DateIndex } from './DateIndex';
import { VirtualTimeline } from './VirtualTimeline';

/** 打开查看器：支持 View Transitions 共享元素转场，不支持或降低动效时降级为直接打开（查看器内缩放淡入） */
export function useOpenViewer(photos: Photo[]) {
  const openViewer = useApp((s) => s.openViewer);
  return useCallback(
    (index: number, id: string) => {
      const ids = photos.map((p) => p.id);
      const prefs = useApp.getState().prefs;
      const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const doc = document as any;
      if (prefs.motion && !reduced && typeof doc.startViewTransition === 'function') {
        const tile = document.querySelector<HTMLElement>(`[data-tile-id="${id}"]`);
        if (tile) {
          tile.style.viewTransitionName = 'hero';
          let tr: any = null;
          try {
            tr = doc.startViewTransition(() => {
              flushSync(() => openViewer(ids, index, { transitionId: id }));
              // 旧状态已捕获：清掉瓦片上的转场名，避免新 DOM 中与查看器里的 hero 重名
              tile.style.viewTransitionName = '';
            });
          } catch {
            tile.style.viewTransitionName = '';
            openViewer(ids, index, {});
            return;
          }
          if (tr?.finished?.catch) {
            tr.finished
              .catch(() => {})
              .finally(() => {
                tile.style.viewTransitionName = '';
              });
          } else {
            tile.style.viewTransitionName = '';
          }
          return;
        }
      }
      openViewer(ids, index, {});
    },
    [photos, openViewer],
  );
}

/** 多选控制：长按进入、普通点击切换、Shift + 点击区间选择 */
export function useSelectionController(photos: Photo[]) {
  const selecting = useApp((s) => s.selecting);
  const selection = useApp((s) => s.selection);
  const setSelecting = useApp((s) => s.setSelecting);
  const toggleSelect = useApp((s) => s.toggleSelect);
  const selectIds = useApp((s) => s.selectIds);
  const anchorRef = useRef<number | null>(null);

  const onToggleSelect = useCallback(
    (id: string, opts: { shiftKey?: boolean; index?: number }) => {
      if (opts.shiftKey && opts.index != null && anchorRef.current != null) {
        const a = Math.min(anchorRef.current, opts.index);
        const b = Math.max(anchorRef.current, opts.index);
        const range = photos.slice(a, b + 1).map((p) => p.id);
        const cur = useApp.getState().selection;
        selectIds(Array.from(new Set([...cur, ...range])));
      } else {
        if (opts.index != null) anchorRef.current = opts.index;
        toggleSelect(id);
      }
    },
    [photos, selectIds, toggleSelect],
  );

  const onEnterSelection = useCallback(
    (id: string) => {
      setSelecting(true);
      anchorRef.current = photos.findIndex((p) => p.id === id);
      selectIds([id]);
    },
    [photos, selectIds, setSelecting],
  );

  const exit = useCallback(() => {
    setSelecting(false);
    anchorRef.current = null;
  }, [setSelecting]);

  const selectAll = useCallback(() => {
    selectIds(photos.map((p) => p.id));
  }, [photos, selectIds]);

  // 列表变化后（如收藏页批量取消收藏、相册移除照片）把已不在当前列表的选择项剔除，避免批量操作误伤不可见的照片
  useEffect(() => {
    if (!selecting) return;
    const valid = new Set(photos.map((p) => p.id));
    const cur = useApp.getState().selection;
    const next = cur.filter((id) => valid.has(id));
    if (next.length !== cur.length) selectIds(next);
  }, [photos, selecting, selectIds]);

  return { selecting, selection, onToggleSelect, onEnterSelection, exit, selectAll };
}

interface CollectionProps {
  photos: Photo[];
  header?: ReactNode;
  empty: ReactNode;
  selecting: boolean;
  selection: string[];
  onOpen: (index: number, id: string) => void;
  onToggleSelect: (id: string, opts: { shiftKey?: boolean; index?: number }) => void;
  onEnterSelection: (id: string) => void;
}

/** 照片集合：头部 + 虚拟化时间线 + 手机端年月索引 */
export function PhotoCollection({
  photos,
  header,
  empty,
  selecting,
  selection,
  onOpen,
  onToggleSelect,
  onEnterSelection,
}: CollectionProps) {
  const mode = useApp((s) => s.caps.mode);
  const scrollRef = useContext(ScrollContext);
  const [activeMonth, setActiveMonth] = useState<string | null>(null);
  const months = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const p of photos) {
      const ym = monthKey(p.dateTaken);
      if (!seen.has(ym)) {
        seen.add(ym);
        out.push(ym);
      }
    }
    return out;
  }, [photos]);

  if (!photos.length) {
    return (
      <>
        {header}
        {empty}
      </>
    );
  }
  if (!scrollRef) return null;
  return (
    <>
      {header}
      <VirtualTimeline
        photos={photos}
        scrollRef={scrollRef}
        onOpen={onOpen}
        selecting={selecting}
        selection={selection}
        onToggleSelect={onToggleSelect}
        onEnterSelection={onEnterSelection}
        onActiveMonth={setActiveMonth}
      />
      {mode === 'mobile' && <DateIndex months={months} activeMonth={activeMonth} onJump={jumpToMonth} />}
    </>
  );
}
