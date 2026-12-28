import { Sparkles, X } from 'lucide-react';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { dailyTip } from '../lib/tips';
import { useApp } from '../store/useApp';

export function ProgressRing({ value, size = 34 }: { value: number | null; size?: number }) {
  const r = 13;
  const c = 2 * Math.PI * r;
  const v = value == null ? 0.28 : Math.max(0, Math.min(1, value));
  return (
    <svg className="ring" width={size} height={size} viewBox="0 0 34 34" aria-hidden>
      <circle className="bg" cx="17" cy="17" r={r} />
      <circle
        className="fg"
        cx="17"
        cy="17"
        r={r}
        strokeDasharray={c}
        strokeDashoffset={c * (1 - v)}
        style={value == null ? { opacity: 0.7, animation: 'spin 1.2s linear infinite', transformOrigin: '17px 17px' } : undefined}
      />
    </svg>
  );
}

export function BrandMark({ size = 30 }: { size?: number }) {
  const id = useMemo(() => 'bm' + Math.random().toString(36).slice(2, 7), []);
  const u = (k: string) => `url(#${id}${k})`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden style={{ flex: 'none', display: 'block' }}>
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="20" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3D9FFF" />
          <stop offset=".32" stopColor="#4666FF" />
          <stop offset=".64" stopColor="#6E3CF8" />
          <stop offset=".86" stopColor="#8B2AE9" />
          <stop offset="1" stopColor="#A02CE0" />
        </linearGradient>
        <radialGradient id={`${id}lite`} cx="7.5" cy="3.25" r="21" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#96E0FF" stopOpacity=".55" />
          <stop offset="1" stopColor="#96E0FF" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}warm`} cx="1.25" cy="60.75" r="19" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FF905C" stopOpacity=".55" />
          <stop offset="1" stopColor="#FF905C" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}wcard`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFD173" />
          <stop offset=".45" stopColor="#FF8F5E" />
          <stop offset="1" stopColor="#FF587C" />
        </linearGradient>
        <linearGradient id={`${id}mcard`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#82F4D4" />
          <stop offset=".5" stopColor="#3ED8EE" />
          <stop offset="1" stopColor="#3C90FF" />
        </linearGradient>
        <linearGradient id={`${id}frame`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset=".55" stopColor="#FAFBFF" />
          <stop offset="1" stopColor="#E4EAFF" />
        </linearGradient>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2D95FF" />
          <stop offset=".3" stopColor="#58BEFF" />
          <stop offset=".5" stopColor="#A2E0FF" />
          <stop offset=".575" stopColor="#F2F0DC" />
          <stop offset=".64" stopColor="#FFD9A8" />
          <stop offset=".72" stopColor="#FFBB94" />
        </linearGradient>
        <radialGradient id={`${id}sglow`} cx="37" cy="25.75" r="8.5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFF0C4" stopOpacity=".58" />
          <stop offset="1" stopColor="#FFF0C4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}sun`} cx="37" cy="25.75" r="3.25" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFFFFC" />
          <stop offset=".55" stopColor="#FFEFC2" />
          <stop offset="1" stopColor="#FFDE92" />
        </radialGradient>
        <linearGradient id={`${id}mtnb`} x1="0" y1="28" x2="0" y2="45" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#88A0FF" />
          <stop offset="1" stopColor="#5862E4" />
        </linearGradient>
        <linearGradient id={`${id}mtnf`} x1="0" y1="33" x2="0" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5648E2" />
          <stop offset="1" stopColor="#281E90" />
        </linearGradient>
        <clipPath id={`${id}photo`}>
          <rect x="18.875" y="15.625" width="26.25" height="33.75" rx="3" />
        </clipPath>
      </defs>

      <rect width="64" height="64" rx="14.5" fill={u('bg')} />
      <rect width="64" height="64" rx="14.5" fill={u('lite')} />
      <rect width="64" height="64" rx="14.5" fill={u('warm')} />

      <g transform="rotate(-15 24.75 32)">
        <rect x="11.75" y="17" width="26" height="30" rx="3.75" fill={u('wcard')} stroke="#fff" strokeOpacity=".35" strokeWidth=".4" />
      </g>
      <g transform="rotate(15 39.25 32)">
        <rect x="26.25" y="17" width="26" height="30" rx="3.75" fill={u('mcard')} stroke="#fff" strokeOpacity=".35" strokeWidth=".4" />
      </g>

      <rect x="17.25" y="14" width="29.5" height="37" rx="4.375" fill={u('frame')} />
      <g clipPath={u('photo')}>
        <rect x="18.875" y="15.625" width="26.25" height="33.75" fill={u('sky')} />
        <circle cx="37" cy="25.75" r="8.5" fill={u('sglow')} />
        <circle cx="37" cy="25.75" r="3.25" fill={u('sun')} />
        <path d="M17.25 35.75 L24.5 30 L29.5 34 L35 28 L40.75 32.75 L46.75 29.5 L46.75 51.25 L17.25 51.25 Z" fill={u('mtnb')} />
        <path d="M17.25 40 L24 34.75 L30.5 39 L37 33.25 L46.75 38.25 L46.75 51.25 L17.25 51.25 Z" fill={u('mtnf')} />
      </g>

      <path d="M53 9.2 C53.45 11.2 54.25 11.95 56.65 12.5 C54.25 13 53.45 13.7 53 15.8 C52.55 13.7 51.75 13 49.35 12.5 C51.75 11.95 52.55 11.2 53 9.2 Z" fill="#fff" />
      <path d="M49.5 7.9 C49.7 8.65 50 8.95 50.85 9.25 C50 9.55 49.7 9.85 49.5 10.6 C49.3 9.85 49 9.55 48.15 9.25 C49 8.95 49.3 8.65 49.5 7.9 Z" fill="#fff" />
    </svg>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  style?: CSSProperties;
}

export function EmptyState({ icon, title, description, actions, children, style }: EmptyStateProps) {
  return (
    <div className="empty anim-fade-up" style={style}>
      <div className="empty-art" aria-hidden>
        <div className="frame" />
        <div className="frame" />
        <div className="glyph">{icon}</div>
      </div>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {actions && <div className="empty-actions">{actions}</div>}
      {children}
    </div>
  );
}

/** 每日本地小贴士：安静展示，不弹窗、不推送、不联网，可按天关闭 */
export function DailyTipCard({ compact, style }: { compact?: boolean; style?: CSSProperties }) {
  const dismissed = useApp((s) => s.dailyTipDismissed);
  const tip = dailyTip();
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
  if (dismissed === todayKey) return null;
  return (
    <div className="daily-tip" style={style} role="note" aria-label="每日小贴士">
      <Sparkles size={16} className="spark" aria-hidden />
      <div style={{ flex: 1, minWidth: 0 }}>
        {!compact && (
          <div style={{ fontWeight: 600, color: 'var(--text)', marginBottom: 2, fontSize: 13 }}>今日小贴士</div>
        )}
        <span>{tip}</span>
      </div>
      <button
        type="button"
        className="icon-btn"
        style={{ width: 28, height: 28, minWidth: 28, flex: 'none' }}
        aria-label="今天不再显示小贴士"
        title="今天不再显示"
        onClick={() => {
          useApp.setState({ dailyTipDismissed: todayKey });
          try {
            localStorage.setItem('luma.dailyTipDismissed', todayKey);
          } catch {
            /* ignore */
          }
        }}
      >
        <X size={14} />
      </button>
    </div>
  );
}
