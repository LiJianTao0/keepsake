import { FlaskConical, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '../components/Bits';
import { ConfirmDialog } from '../components/Modal';
import { PhotoThumb } from '../components/PhotoThumb';
import { formatDateOnly, formatDateTime, trashDaysLeft } from '../lib/format';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';

export function TrashPage() {
  const mode = useApp((s) => s.caps.mode);
  const photos = useApp((s) => s.photos);
  const restorePhotos = useApp((s) => s.restorePhotos);
  const purgeForever = useApp((s) => s.purgeForever);
  const emptyTrash = useApp((s) => s.emptyTrash);
  const simulateTrashExpire = useApp((s) => s.simulateTrashExpire);
  const cleanupExpired = useApp((s) => s.cleanupExpired);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [purgeTarget, setPurgeTarget] = useState<Photo | null>(null);

  const list = useMemo(
    () => photos.filter((p) => p.deletedAt).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0)),
    [photos],
  );

  // 打开回收站时检查到期项目
  useEffect(() => {
    void cleanupExpired(true);
  }, [cleanupExpired]);

  const header = (
    <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
      <div>
        {mode === 'mobile' ? <h1 className="m-title">回收站</h1> : <h1 className="page-h1">回收站</h1>}
        <div className="lib-sub">共 {list.length} 张 · 保留 30 天，到期自动彻底清理</div>
      </div>
      <div className="lib-actions">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          title="验收测试用：把回收站项目的删除时间调早 31 天，再触发到期自动清理"
          onClick={() => void simulateTrashExpire()}
          disabled={!list.length}
        >
          <FlaskConical size={14} /> 模拟到期
        </button>
        <button
          type="button"
          className="btn btn-danger btn-sm"
          disabled={!list.length}
          onClick={() => setConfirmEmpty(true)}
        >
          <Trash2 size={15} /> 清空回收站
        </button>
      </div>
    </div>
  );

  return (
    <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      <div className="page-inner">
        {header}
        <div className="trash-note">
          回收站只保存应用内数据：电脑端只清索引、缩略图与预览缓存，<b>不会删除硬盘原图</b>；iPhone 只删应用内副本，<b>不会删除系统相册</b>。到期自动清理会在应用启动、回到前台或打开本页时检查；右上的「模拟到期」仅用于验收测试 30 天自动清理。
        </div>

        {list.length === 0 ? (
          <EmptyState
            icon={<Trash2 size={42} />}
            title="回收站是空的"
            description="删除的照片会先来到这里并保留 30 天；这期间随时可以还原，到期后自动彻底清理。"
          />
        ) : (
          <div className="trash-grid">
            {list.map((p) => {
              const days = trashDaysLeft(p.deletedAt || Date.now());
              return (
                <div key={p.id} className="trash-card glass-thin">
                  <div className="trash-thumb">
                    <PhotoThumb photo={p} />
                    <span className={`trash-days ${days <= 3 ? 'urgent' : ''}`}>剩余 {days} 天</span>
                  </div>
                  <div className="trash-info">
                    <div className="trash-name" title={p.fileName}>
                      {p.fileName}
                    </div>
                    <div className="trash-meta">
                      {p.source === 'import' ? '相册导入' : '硬盘引用'} · 删除于 {formatDateOnly(p.deletedAt || Date.now())}
                    </div>
                    <div className="trash-meta dim" title={formatDateTime(p.deletedAt || Date.now())}>
                      到期清理后不可恢复（原图不受影响）
                    </div>
                    <div className="trash-actions">
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => void restorePhotos([p.id])}
                        title="还原到图库"
                      >
                        <RotateCcw size={14} /> 还原
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => setPurgeTarget(p)}
                        title="彻底删除（仅应用内数据）"
                      >
                        彻底删除
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirmEmpty && (
        <ConfirmDialog
          title="清空回收站"
          danger
          confirmLabel={`彻底删除 ${list.length} 张`}
          message={
            <>
              将彻底删除回收站里的全部 <b>{list.length}</b> 张照片记录与缓存？此操作不可恢复。
              <br />
              电脑端的硬盘原图与 iPhone 的系统相册不受影响；被彻底删除的照片将无法再还原收藏、相册与标签等整理信息。
            </>
          }
          onCancel={() => setConfirmEmpty(false)}
          onConfirm={async () => {
            setConfirmEmpty(false);
            await emptyTrash();
          }}
        />
      )}

      {purgeTarget && (
        <ConfirmDialog
          title="彻底删除"
          danger
          confirmLabel="彻底删除"
          message={
            <>
              彻底删除「<b>{purgeTarget.fileName}</b>」？此操作不可恢复，只会清理应用内的记录、缩略图与缓存；
              {purgeTarget.source === 'dir' ? '硬盘上的原图不会被删除。' : '系统相册里的原图不会被删除。'}
            </>
          }
          onCancel={() => setPurgeTarget(null)}
          onConfirm={async () => {
            const id = purgeTarget.id;
            setPurgeTarget(null);
            await purgeForever([id]);
          }}
        />
      )}
    </div>
  );
}
