import { Info, Layers, Maximize2, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDateTime, formatDayPrimary, formatDayWeekday } from '../lib/format';
import { placeholderDataUrl } from '../lib/placeholder';
import { pickTimeMachine } from '../lib/timeMachine';
import { resolvePhotoBlob } from '../media/viewerSource';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';
import { Modal } from './Modal';

function daysSince(ts: number | undefined, now: number): string {
  if (!ts) return '从未看过';
  const days = Math.floor((now - ts) / 86400000);
  if (days <= 0) return '今天看过';
  return `${days} 天前看过`;
}

/** 时光机：加权随机翻出一张老照片，支持“再来一张” */
export function TimeMachineDialog({ onClose }: { onClose: () => void }) {
  const mode = useApp((s) => s.caps.mode);
  const recordView = useApp((s) => s.recordView);
  const showTip = useApp((s) => s.showTip);
  const [current, setCurrent] = useState<Photo | null>(() => pickTimeMachine(useApp.getState().photos, Date.now()));
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const recordedRef = useRef<string | null>(null);

  useEffect(() => {
    showTip('timeMachine');
  }, [showTip]);

  useEffect(() => {
    if (!current) return;
    if (recordedRef.current !== current.id) {
      recordedRef.current = current.id;
      recordView(current.id);
    }
    let alive = true;
    let objUrl: string | null = null;
    setUrl(null);
    setLoading(true);
    resolvePhotoBlob(current)
      .then((blob) => {
        if (!alive) return;
        objUrl = URL.createObjectURL(blob);
        setUrl(objUrl);
        setLoading(false);
      })
      .catch(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const again = () => {
    const next = pickTimeMachine(useApp.getState().photos, Date.now(), current?.id ?? undefined);
    if (next) setCurrent(next);
  };

  const ph = placeholderDataUrl(current?.placeholder);
  const open = (organize: boolean) => {
    if (!current) return;
    onClose();
    useApp.getState().openViewer([current.id], 0, { organize });
  };

  return (
    <Modal title="时光机" onClose={onClose} sheet={mode === 'mobile'} wide>
      {!current ? (
        <div style={{ padding: '12px 0' }}>图库里还没有可翻看的老照片。</div>
      ) : (
        <div className="tm">
          <div
            className="tm-photo"
            style={{ background: current.palette?.[0] || 'var(--thumb-bg)' }}
          >
            {ph && !url && <img src={ph} alt="" aria-hidden className="tm-ph" />}
            {url && <img src={url} alt={current.fileName} className="tm-img" draggable={false} />}
            {loading && !url && <span className="spinner" aria-hidden />}
            {!loading && !url && !ph && <span className="muted">无法显示预览</span>}
          </div>
          <div className="tm-meta">
            <div className="tm-date">
              {formatDayPrimary(current.dateTaken)} <span>{formatDayWeekday(current.dateTaken)}</span>
            </div>
            <div className="tm-file">{current.fileName}</div>
            <div className="tm-sub">
              <Info size={13} aria-hidden />
              {daysSince(current.lastViewedAt, Date.now())}
              {current.viewCount ? ` · 共看过 ${current.viewCount} 次` : ''}
              {current.lastViewedAt ? ` · ${formatDateTime(current.lastViewedAt)}` : ''}
            </div>
          </div>
          <div className="tm-actions">
            <button type="button" className="btn btn-soft" onClick={again}>
              <RefreshCw size={16} /> 再来一张
            </button>
            <button type="button" className="btn btn-soft" onClick={() => open(false)}>
              <Maximize2 size={16} /> 看大图
            </button>
            <button type="button" className="btn btn-primary" onClick={() => open(true)}>
              <Layers size={16} /> 整理这张
            </button>
          </div>
          <p className="tm-note">越久没看过的照片越容易被翻到；30 天内看过的会被排除（全部都在 30 天内时退化为全库随机）。</p>
        </div>
      )}
    </Modal>
  );
}
