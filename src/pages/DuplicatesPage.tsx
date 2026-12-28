import { Check, Columns2, Copy, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '../components/Bits';
import { DupCompareDialog } from '../components/DupCompare';
import { ConfirmDialog } from '../components/Modal';
import { PhotoThumb } from '../components/PhotoThumb';
import { removableCount, suggestKeepId } from '../lib/duplicates';
import { duplicateGroups } from '../lib/filter';
import {
  formatBytes,
  formatDateTime,
  formatMegapixel,
  formatDayPrimary,
  shortHash,
} from '../lib/format';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';

export function DuplicatesPage() {
  const mode = useApp((s) => s.caps.mode);
  const photos = useApp((s) => s.photos);
  const softDelete = useApp((s) => s.softDelete);
  const showTip = useApp((s) => s.showTip);
  const openViewer = useApp((s) => s.openViewer);

  const groups = useMemo(() => duplicateGroups(photos), [photos]);
  const [keepMap, setKeepMap] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [confirmGroup, setConfirmGroup] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [compare, setCompare] = useState<{ hash: string; bId: string | null } | null>(null);

  useEffect(() => {
    if (groups.length) showTip('duplicates');
  }, [groups.length, showTip]);

  // 建议保留初始化 + 清理已不存在的组
  useEffect(() => {
    setKeepMap((prev) => {
      const next: Record<string, string> = {};
      let changed = false;
      for (const g of groups) {
        const hash = g[0].hash;
        if (prev[hash] && g.some((p) => p.id === prev[hash])) next[hash] = prev[hash];
        else {
          next[hash] = suggestKeepId(g) || g[0].id;
          changed = true;
        }
      }
      if (!changed && Object.keys(prev).length === Object.keys(next).length) return prev;
      return next;
    });
    setPicked((prev) => {
      const valid = new Set(groups.map((g) => g[0].hash));
      const next = new Set([...prev].filter((h) => valid.has(h)));
      return next.size === prev.size ? prev : next;
    });
  }, [groups]);

  const suggestedAll = useMemo(() => {
    const m: Record<string, string> = {};
    for (const g of groups) m[g[0].hash] = suggestKeepId(g) || g[0].id;
    return m;
  }, [groups]);

  const batchExtras = useMemo(() => {
    let n = 0;
    for (const g of groups) {
      const hash = g[0].hash;
      if (picked.has(hash)) n += removableCount(g, keepMap[hash] || g[0].id);
    }
    return n;
  }, [groups, picked, keepMap]);

  const reclaimable = useMemo(() => {
    let bytes = 0;
    for (const g of groups) {
      const keep = keepMap[g[0].hash] || suggestKeepId(g);
      for (const p of g) if (p.id !== keep) bytes += p.size;
    }
    return bytes;
  }, [groups, keepMap]);

  const togglePicked = (hash: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(hash)) next.delete(hash);
      else next.add(hash);
      return next;
    });
  };

  // 一键应用全部建议：每组按默认建议保留 1 张，其余全部移入回收站
  const suggestedAllDeletes = useMemo(() => {
    const ids: string[] = [];
    let bytes = 0;
    for (const g of groups) {
      const keep = suggestedAll[g[0].hash] || g[0].id;
      for (const p of g) {
        if (p.id !== keep) {
          ids.push(p.id);
          bytes += p.size;
        }
      }
    }
    return { ids, bytes };
  }, [groups, suggestedAll]);

  const openCompare = (group: Photo[], clickIdx?: number) => {
    const hash = group[0].hash;
    const keep = keepMap[hash] || suggestedAll[hash] || group[0].id;
    const clicked = clickIdx != null ? group[clickIdx] : undefined;
    setCompare({ hash, bId: clicked && clicked.id !== keep ? clicked.id : null });
  };

  // 组内照片被处理后（如移入回收站）关闭已失效的对比弹窗
  useEffect(() => {
    if (compare && !groups.some((g) => g[0].hash === compare.hash)) setCompare(null);
  }, [groups, compare]);

  const doBatchDelete = async () => {
    const ids: string[] = [];
    for (const g of groups) {
      const hash = g[0].hash;
      if (!picked.has(hash)) continue;
      const keep = keepMap[hash] || g[0].id;
      for (const p of g) if (p.id !== keep) ids.push(p.id);
    }
    setConfirmBatch(false);
    setPicked(new Set());
    if (ids.length) await softDelete(ids, { silentTip: true });
  };

  const header = (
    <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
      <div>
        {mode === 'mobile' ? <h1 className="m-title">重复照片</h1> : <h1 className="page-h1">重复照片</h1>}
        <div className="lib-sub">
          {groups.length > 0 ? (
            <>
              {groups.length} 组精确重复 · 按当前保留选择可释放约 {formatBytes(reclaimable)}
            </>
          ) : (
            '字节级精确去重（SHA-256 指纹）'
          )}
        </div>
      </div>
      {groups.length > 0 && (
        <div className="lib-actions">
          <button
            type="button"
            className={`${mode === 'mobile' ? 'btn btn-soft btn-sm' : 'btn btn-primary btn-sm'}`}
            disabled={!suggestedAllDeletes.ids.length}
            onClick={() => setConfirmAll(true)}
            title="每组按默认建议保留 1 张，其余全部移入回收站"
          >
            <Sparkles size={15} /> 一键应用全部建议
          </button>
        </div>
      )}
    </div>
  );

  if (!groups.length) {
    return (
      <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
        <div className="page-inner">
          {header}
          <EmptyState
            icon={<Copy size={42} />}
            title="没有发现重复照片"
            description="精确去重只比较文件字节级指纹：电脑端同一个文件夹里内容完全相同、但文件名不同的多份文件会出现在这里；iPhone 导入时相同照片会被自动跳过。"
          />
        </div>
      </div>
    );
  }

  return (
    <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      <div className="page-inner">
        {header}
        <p className="dup-lead">
          每一组里的照片内容完全相同（指纹一致）。默认建议保留分辨率更高、文件更大、拍摄更早的那一份；你可以点选其他照片作为保留版本，也可以直接点右上角「一键应用全部建议」按默认建议批量处理。点「对比」可并排、滑动擦除或放大对照，再决定留哪张。移入回收站不会删除硬盘原图或系统相册，30 天内可还原。
        </p>

        <div className="dup-list">
          {groups.map((g) => {
            const hash = g[0].hash;
            const suggested = suggestedAll[hash];
            const keep = keepMap[hash] || suggested;
            const extra = removableCount(g, keep);
            return (
              <section key={hash} className="dup-group glass-thin" aria-label={`重复组 ${shortHash(hash)}`}>
                <div className="dup-head">
                  <label className="dup-check">
                    <input
                      type="checkbox"
                      checked={picked.has(hash)}
                      onChange={() => togglePicked(hash)}
                      aria-label="选择此重复组"
                    />
                    <span className="dup-check-box" aria-hidden>
                      {picked.has(hash) && <Check size={13} />}
                    </span>
                  </label>
                  <div className="dup-title">
                    <span>重复组</span>
                    <span className="dup-meta">· {g.length} 张 · 指纹 {shortHash(hash, 12)}</span>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openCompare(g)}>
                    <Columns2 size={14} /> 对比
                  </button>
                </div>
                <div className="dup-items">
                  {g.map((p, idx) => {
                    const isKeep = p.id === keep;
                    return (
                      <div key={p.id} className={`dup-item ${isKeep ? 'keep' : ''} ${isKeep && p.id === suggested ? 'suggested' : ''}`}>
                        <button
                          type="button"
                          className="dup-img"
                          onClick={() => openCompare(g, idx)}
                          aria-label={`与保留版本对比：${p.fileName}`}
                        >
                          <PhotoThumb photo={p} />
                          {p.id === suggested && (
                            <span className="dup-badge tip">
                              <Sparkles size={11} /> 建议保留
                            </span>
                          )}
                        </button>
                        <div className="dup-info">
                          <div className="dup-file" title={p.fileName}>
                            {p.fileName}
                          </div>
                          <div className="dup-path" title={p.relPath || '相册导入'}>
                            {p.relPath || '相册导入'}
                          </div>
                          <div className="dup-facts">
                            <span>
                              {p.width} × {p.height}
                              {p.width > 0 ? `（${formatMegapixel(p.width, p.height)}）` : ''}
                            </span>
                            <span>{formatBytes(p.size)}</span>
                            <span>{formatDateTime(p.dateTaken)}</span>
                          </div>
                          <button
                            type="button"
                            className={`dup-keep-btn ${isKeep ? 'on' : ''}`}
                            onClick={() => setKeepMap((prev) => ({ ...prev, [hash]: p.id }))}
                            aria-pressed={isKeep}
                            title="选择这一张作为保留版本"
                          >
                            <span className={`radio ${isKeep ? 'on' : ''}`} aria-hidden>
                              {isKeep && <Check size={12} />}
                            </span>
                            {isKeep ? '保留这一张' : '改为保留这张'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="dup-foot">
                  <span className="muted small">
                    {formatDayPrimary(g[0].dateTaken)} 拍摄 · 保留 1 张，移入回收站 {extra} 张
                    {keep !== suggested ? '（已手动改选）' : ''}
                  </span>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={!extra}
                    onClick={() => setConfirmGroup(hash)}
                  >
                    其余 {extra} 张移入回收站
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {picked.size > 0 && (
        <div className="selection-bar glass-strong" role="toolbar" aria-label="批量处理重复组">
          <div className="sel-bar-row">
            <span className="sel-count">已选 {picked.size} 组 · 将移入回收站 {batchExtras} 张</span>
            <span className="sel-sep" aria-hidden />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicked(new Set())}>
              取消选择
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={!batchExtras}
              onClick={() => setConfirmBatch(true)}
            >
              批量移入回收站
            </button>
          </div>
        </div>
      )}

      {confirmAll && (
        <ConfirmDialog
          title="一键应用全部建议"
          danger
          confirmLabel={`移入回收站 ${suggestedAllDeletes.ids.length} 张`}
          message={
            <>
              共 {groups.length} 组重复照片：每组按默认建议保留 1 张，把其余 <b>{suggestedAllDeletes.ids.length}</b> 张移入回收站（约 {formatBytes(suggestedAllDeletes.bytes)}）。
              手动改选过的保留版本不会被采用；移入回收站后 30 天内可随时还原，不会删除硬盘原图或系统相册。
            </>
          }
          onCancel={() => setConfirmAll(false)}
          onConfirm={async () => {
            const ids = suggestedAllDeletes.ids;
            setConfirmAll(false);
            if (ids.length) await softDelete(ids, { silentTip: true });
          }}
        />
      )}

      {confirmBatch && (
        <ConfirmDialog
          title="批量移入回收站"
          danger
          confirmLabel={`移入回收站 ${batchExtras} 张`}
          message={
            <>
              将所选 {picked.size} 组重复照片中未保留的 <b>{batchExtras}</b> 张移入回收站？每组保留的 1 张会留在图库；
              回收站保留 30 天，期间可随时还原。
            </>
          }
          onCancel={() => setConfirmBatch(false)}
          onConfirm={() => void doBatchDelete()}
        />
      )}

      {confirmGroup && (
        <ConfirmDialog
          title="移入回收站"
          danger
          confirmLabel="移入回收站"
          message={(() => {
            const g = groups.find((x) => x[0].hash === confirmGroup);
            if (!g) return null;
            const keep = keepMap[confirmGroup] || suggestedAll[confirmGroup];
            const ex = g.length - 1;
            return (
              <>
                将本组中未保留的 <b>{ex}</b> 张重复照片移入回收站？保留的版本会继续留在图库；不会删除硬盘原图或系统相册，30 天内可还原。
              </>
            );
          })()}
          onCancel={() => setConfirmGroup(null)}
          onConfirm={async () => {
            const hash = confirmGroup;
            const g = groups.find((x) => x[0].hash === hash);
            setConfirmGroup(null);
            if (!g) return;
            const keep = keepMap[hash] || suggestedAll[hash];
            const ids = g.filter((p) => p.id !== keep).map((p) => p.id);
            if (ids.length) await softDelete(ids, { silentTip: true });
          }}
        />
      )}

      {compare &&
        (() => {
          const g = groups.find((x) => x[0].hash === compare.hash);
          if (!g || g.length < 2) return null;
          const hash = compare.hash;
          const keepId = keepMap[hash] || suggestedAll[hash] || g[0].id;
          return (
            <DupCompareDialog
              group={g}
              keepId={keepId}
              suggestedId={suggestedAll[hash]}
              initialBId={compare.bId}
              onSetKeep={(id) => setKeepMap((prev) => ({ ...prev, [hash]: id }))}
              onClose={() => setCompare(null)}
              onOpenViewer={(idx) => {
                setCompare(null);
                openViewer(
                  g.map((p) => p.id),
                  idx,
                  {},
                );
              }}
            />
          );
        })()}
    </div>
  );
}
