import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { formatMonthLabel } from '../lib/format';

interface Props {
  /** 形如 '2024-06'，按时间倒序（最新月份在前） */
  months: string[];
  activeMonth?: string | null;
  onJump: (ym: string) => void;
}

/** 手机端右侧细长年月索引：按住上下滑动实时显示气泡并定位 */
export function DateIndex({ months, activeMonth, onJump }: Props) {
  const stripRef = useRef<HTMLDivElement>(null);
  const lastJump = useRef('');
  const hideTimer = useRef<number | null>(null);
  const dragging = useRef(false);
  const [bubble, setBubble] = useState<string | null>(null);
  const [bubbleTop, setBubbleTop] = useState(0);

  if (!months.length) return null;

  const scheduleHide = (delay: number) => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!dragging.current) setBubble(null);
    }, delay);
  };

  const pick = (clientY: number, rect: DOMRect, force = false) => {
    const ratio = Math.min(0.9999, Math.max(0, (clientY - rect.top) / rect.height));
    const idx = Math.floor(ratio * months.length);
    const ym = months[idx];
    setBubbleTop(rect.top + ((idx + 0.5) * rect.height) / months.length);
    setBubble(formatMonthLabel(ym));
    if (force || ym !== lastJump.current) {
      lastJump.current = ym;
      onJump(ym);
    }
    scheduleHide(900);
  };

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    const strip = stripRef.current;
    if (!strip) return;
    e.preventDefault();
    dragging.current = true;
    lastJump.current = '';
    try {
      strip.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    pick(e.clientY, strip.getBoundingClientRect(), true);
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const strip = stripRef.current;
    if (!strip) return;
    pick(e.clientY, strip.getBoundingClientRect());
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    try {
      stripRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    scheduleHide(700);
  };

  return (
    <>
      <div
        ref={stripRef}
        className="date-index"
        role="slider"
        aria-label="按年月快速跳转"
        aria-valuetext={activeMonth ? formatMonthLabel(activeMonth) : undefined}
        aria-valuemin={0}
        aria-valuemax={months.length - 1}
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={(e) => {
          const cur = months.indexOf(activeMonth || months[0]);
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            const next = months[Math.min(months.length - 1, cur + 1)];
            onJump(next);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const next = months[Math.max(0, cur - 1)];
            onJump(next);
          }
        }}
      >
        {months.map((ym) => (
          <i key={ym} className={ym === activeMonth ? 'on' : ''} aria-hidden />
        ))}
      </div>
      {bubble && (
        <div className="di-bubble glass-strong" style={{ top: bubbleTop }} role="status">
          {bubble}
        </div>
      )}
    </>
  );
}
