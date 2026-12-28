import {
  AlertTriangle,
  FolderInput,
  FolderOpen,
  FolderPlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useMemo, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/Bits';
import { ConfirmDialog } from '../components/Modal';
import { formatDateTime } from '../lib/format';
import { useApp } from '../store/useApp';
import type { DirRecord } from '../types';

function supportsDrop() {
  try {
    return typeof window !== 'undefined' && typeof (DataTransferItem.prototype as any).getAsFileSystemHandle === 'function';
  } catch {
    return false;
  }
}

export function FoldersPage() {
  const mode = useApp((s) => s.caps.mode);
  const caps = useApp((s) => s.caps);
  const dirs = useApp((s) => s.dirs);
  const dirPerms = useApp((s) => s.dirPerms);
  const photos = useApp((s) => s.photos);
  const job = useApp((s) => s.job);
  const addFolder = useApp((s) => s.addFolder);
  const addFolderHandle = useApp((s) => s.addFolderHandle);
  const grantDir = useApp((s) => s.grantDir);
  const relinkDir = useApp((s) => s.relinkDir);
  const removeDir = useApp((s) => s.removeDir);
  const rescanAll = useApp((s) => s.rescanAll);
  const toast = useApp((s) => s.toast);

  const [dragOver, setDragOver] = useState(false);
  const [removing, setRemoving] = useState<DirRecord | null>(null);
  const dropOk = useMemo(supportsDrop, []);
  const scanning = !!job && job.kind === 'scan' && (job.status === 'running' || job.status === 'paused');

  const stats = useMemo(() => {
    const map = new Map<string, { total: number; missing: number; deleted: number }>();
    for (const p of photos) {
      if (!p.dirId) continue;
      const e = map.get(p.dirId) || { total: 0, missing: 0, deleted: 0 };
      if (p.deletedAt) e.deleted++;
      else {
        e.total++;
        if (p.status === 'missing') e.missing++;
      }
      map.set(p.dirId, e);
    }
    return map;
  }, [photos]);

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (!dropOk) {
      toast('当前浏览器不支持拖拽文件夹，请点击「添加文件夹」', { kind: 'error' });
      return;
    }
    const items = Array.from(e.dataTransfer.items || []);
    let handled = 0;
    for (const it of items) {
      const anyIt = it as any;
      if (typeof anyIt.getAsFileSystemHandle !== 'function') continue;
      try {
        const h = await anyIt.getAsFileSystemHandle();
        if (h && h.kind === 'directory') {
          handled++;
          await addFolderHandle(h as FileSystemDirectoryHandle);
        }
      } catch {
        /* 取消或读取失败 */
      }
    }
    if (!handled) toast('没有检测到文件夹，请直接拖入整个文件夹', { kind: 'error' });
  };

  if (caps.mode !== 'pc' && !caps.hasFS) {
    return (
      <div className="page page-mobile">
        <div className="page-inner">
          <div className="lib-head m-header">
            <div>
              <h1 className="m-title">文件夹</h1>
              <div className="lib-sub">目录引用仅电脑端可用</div>
            </div>
          </div>
          <EmptyState
            icon={<FolderOpen size={42} />}
            title="iPhone 端从相册导入"
            description="目录引用（只读访问硬盘文件夹）仅在电脑端 Edge / Chrome 可用。在 iPhone 上，请在设置页点击「从相册导入」选择照片。"
            actions={
              <Link to="/settings" className="btn btn-primary">
                去设置页导入
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-inner">
        <div className="lib-head">
          <div>
            <h1 className="page-h1">文件夹</h1>
            <div className="lib-sub">
              已引用 {dirs.length} 个文件夹 · 只读访问，不复制原图，也不会修改或删除硬盘文件
            </div>
          </div>
          <div className="lib-actions">
            <button type="button" className="btn btn-soft btn-sm" disabled={!dirs.length || scanning} onClick={() => void rescanAll(false)}>
              <RefreshCw size={15} className={scanning ? 'spin' : ''} /> 全部重新扫描
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void addFolder()}>
              <FolderPlus size={16} /> 添加文件夹
            </button>
          </div>
        </div>

        {dirs.length === 0 ? (
          <EmptyState
            icon={<FolderOpen size={42} />}
            title="还没有引用任何文件夹"
            description="选择一个存放照片的文件夹（例如从 iPhone 导出的照片、iCloud for Windows 同步目录）。Keepsake 只会以只读方式读取其中的 JPG / PNG / WebP / HEIC 文件。"
            actions={
              <button type="button" className="btn btn-primary btn-lg" onClick={() => void addFolder()}>
                <FolderPlus size={18} /> 添加文件夹
              </button>
            }
          >
            <div className="folder-note">
              <ShieldCheck size={15} />
              默认只申请只读权限；图片只在本机处理，不上传任何数据。
            </div>
          </EmptyState>
        ) : (
          <>
            <div
              className={`dropzone ${dragOver ? 'over' : ''} ${dropOk ? '' : 'disabled'}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dropOk) setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => void onDrop(e)}
            >
              <FolderInput size={20} />
              <div>
                <div className="dropzone-title">{dragOver ? '松开以添加文件夹' : '把文件夹拖到这里添加'}</div>
                <div className="dropzone-sub">
                  {dropOk ? '也可以点击右上角「添加文件夹」；拖入后同样只申请只读权限。' : '当前浏览器不支持拖拽文件夹，请点击「添加文件夹」按钮。'}
                </div>
              </div>
            </div>

            <div className="folder-list">
              {dirs.map((d) => {
                const perm = dirPerms[d.id] || 'unknown';
                const st = stats.get(d.id) || { total: 0, missing: 0, deleted: 0 };
                const needPerm = perm === 'prompt' || perm === 'denied';
                return (
                  <div key={d.id} className="folder-card glass-thin">
                    <div className="folder-icon" aria-hidden>
                      <FolderOpen size={24} />
                    </div>
                    <div className="folder-main">
                      <div className="folder-name-row">
                        <span className="folder-name">{d.name}</span>
                        {d.invalid ? (
                          <span className="status-chip danger">
                            <AlertTriangle size={12} /> 目录不可访问
                          </span>
                        ) : needPerm ? (
                          <span className="status-chip warn">需要恢复访问</span>
                        ) : perm === 'granted' ? (
                          <span className="status-chip ok">已授权 · 只读</span>
                        ) : (
                          <span className="status-chip">状态未知</span>
                        )}
                      </div>
                      <div className="folder-sub">
                        {st.total} 张照片
                        {st.deleted > 0 ? ` · 回收站 ${st.deleted} 张` : ''}
                        {st.missing > 0 ? ` · ${st.missing} 张文件缺失` : ''}
                        {' · '}
                        {d.lastScanAt ? `上次扫描 ${formatDateTime(d.lastScanAt)}` : '尚未扫描'}
                      </div>
                      {d.invalid && (
                        <div className="folder-alert">
                          该文件夹可能被移动、改名，或外接硬盘未连接。请点击「重新定位」重新选择它，系统会按相对路径与指纹自动重新关联已有照片。
                        </div>
                      )}
                      {needPerm && (
                        <div className="folder-alert">
                          浏览器重启后需要你点一次「恢复访问」，授权后会自动进行增量扫描。
                        </div>
                      )}
                    </div>
                    <div className="folder-actions">
                      {needPerm && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => void grantDir(d.id)}>
                          恢复访问
                        </button>
                      )}
                      {d.invalid && (
                        <button type="button" className="btn btn-soft btn-sm" onClick={() => void relinkDir(d.id)}>
                          重新定位
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={needPerm || scanning}
                        title={needPerm ? '请先恢复访问' : '增量扫描该文件夹'}
                        onClick={() => void useApp.getState().runScan(d.id)}
                      >
                        <RefreshCw size={14} className={scanning ? 'spin' : ''} /> 重新扫描
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        title="文件夹被移动或改名后，重新选择它并按路径与指纹重新关联"
                        onClick={() => void relinkDir(d.id)}
                      >
                        <FolderInput size={14} /> 重新定位
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm folder-remove"
                        title="从图库移除（不删除硬盘文件）"
                        aria-label={`从图库移除 ${d.name}`}
                        onClick={() => setRemoving(d)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {removing && (
        <ConfirmDialog
          title="从图库移除文件夹"
          danger
          confirmLabel="从图库移除"
          message={
            <>
              从图库移除文件夹「<b>{removing.name}</b>」？
              <br />
              只会移除该文件夹的 {stats.get(removing.id)?.total ?? 0} 张照片的索引、缩略图与预览缓存，以及它们的收藏、相册归属和标签；
              <b>不会删除硬盘上的原文件</b>。之后重新添加该文件夹即可再次扫描恢复照片本体（需重新整理元数据）。
            </>
          }
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            const dir = removing;
            setRemoving(null);
            await removeDir(dir.id);
          }}
        />
      )}
    </div>
  );
}
