import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  HardDrive,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Lock,
  Pause,
  Play,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { TIP_DEFS } from '../lib/tips';
import { useApp } from '../store/useApp';
import { ProgressRing } from './Bits';

function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <div className="toasts" aria-live="polite" role="region" aria-label="通知">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`} role="status">
          {t.kind === 'error' && <AlertCircle size={16} aria-hidden />}
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{t.text}</span>
          {t.actionLabel && t.onAction && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                const fn = t.onAction;
                dismiss(t.id);
                fn?.();
              }}
            >
              {t.actionLabel}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

const TIP_ICONS = {
  image: ImageIcon,
  layers: Layers,
  copy: Copy,
  shuffle: Shuffle,
  'hard-drive': HardDrive,
  trash: Trash2,
  sparkles: Sparkles,
  help: HelpCircle,
} as const;

function TipHost() {
  const tipId = useApp((s) => s.tipId);
  const closeTip = useApp((s) => s.closeTip);

  useEffect(() => {
    if (!tipId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeTip(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tipId, closeTip]);

  if (!tipId) return null;
  const def = TIP_DEFS[tipId];
  if (!def) return null;
  const Icon = TIP_ICONS[def.icon] || Lightbulb;
  return (
    <div className="tip-host" role="status" aria-live="polite">
      <div className="tip-card glass-strong">
        <div className="tip-icon" aria-hidden>
          <Icon size={18} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="tip-title">{def.title}</div>
          <div className="tip-text">{def.text}</div>
          <div className="tip-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => closeTip(true)}>
              不再提示
            </button>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => closeTip(false)}>
              知道了
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function JobBar() {
  const job = useApp((s) => s.job);
  const pauseJob = useApp((s) => s.pauseJob);
  const resumeJob = useApp((s) => s.resumeJob);
  const cancelJob = useApp((s) => s.cancelJob);
  const dismissJob = useApp((s) => s.dismissJob);
  if (!job) return null;
  const active = job.status === 'running' || job.status === 'paused';
  const pct = job.total > 0 ? job.done / job.total : null;
  return (
    <div className="jobbar glass-strong" role="status" aria-live="polite">
      {active ? (
        <ProgressRing value={job.indeterminate ? null : pct} />
      ) : job.status === 'error' ? (
        <AlertCircle size={20} color="var(--danger)" aria-hidden />
      ) : (
        <CheckCircle2 size={20} color="var(--ok)" aria-hidden />
      )}
      <div className="job-text">
        <div className="job-label">
          <span className="job-title">{job.label}</span>
          {active && job.total > 0 && (
            <span className="job-count">
              {job.done}/{job.total}
            </span>
          )}
        </div>
        <div className="job-detail">
          {active
            ? job.indeterminate
              ? job.detail || '处理中…'
              : `${job.detail ? job.detail.slice(0, 22) + ' · ' : ''}成功 ${job.ok} · 跳过 ${job.skipped} · 失败 ${job.failed}`
            : job.summary}
        </div>
      </div>
      {active ? (
        <>
          {job.total > 0 || job.indeterminate ? (
            <button
              type="button"
              className="icon-btn"
              aria-label={job.status === 'paused' ? '继续' : '暂停'}
              title={job.status === 'paused' ? '继续' : '暂停'}
              onClick={() => (job.status === 'paused' ? resumeJob() : pauseJob())}
            >
              {job.status === 'paused' ? <Play size={17} /> : <Pause size={17} />}
            </button>
          ) : null}
          <button type="button" className="icon-btn" aria-label="取消任务" title="取消" onClick={cancelJob}>
            <X size={17} />
          </button>
        </>
      ) : (
        <button type="button" className="icon-btn" aria-label="关闭任务提示" title="关闭" onClick={dismissJob}>
          <X size={17} />
        </button>
      )}
    </div>
  );
}

function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ onRegisterError: () => {} });
  if (!needRefresh) return null;
  return (
    <div className="update-pill glass-strong" role="status">
      <Download size={15} aria-hidden />
      <span>发现新版本</span>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => void updateServiceWorker(true)}>
        立即更新
      </button>
      <button type="button" className="icon-btn" style={{ width: 30, height: 30, minWidth: 30 }} aria-label="稍后再说" onClick={() => setNeedRefresh(false)}>
        <X size={15} />
      </button>
    </div>
  );
}

function ReadOnlyBanner() {
  const readOnly = useApp((s) => s.readOnly);
  const ready = useApp((s) => s.ready);
  if (!readOnly || !ready) return null;
  return (
    <div className="readonly-pill glass-strong" role="status">
      <Lock size={14} aria-hidden />
      <span>另一个标签页正在使用 Keepsake · 当前为只读模式，不能导入或整理</span>
    </div>
  );
}

export function Overlays() {
  return (
    <>
      <ReadOnlyBanner />
      <TipHost />
      <JobBar />
      <UpdatePrompt />
      <Toasts />
    </>
  );
}
