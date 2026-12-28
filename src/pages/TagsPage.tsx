import { ArrowLeft, ChevronRight, Pencil, Tag as TagIcon, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EmptyState } from '../components/Bits';
import { PhotoCollection, useOpenViewer, useSelectionController } from '../components/Collection';
import { ConfirmDialog, Modal } from '../components/Modal';
import { SelectionBar, FavoriteSelectionButton } from '../components/SelectionBar';
import { activePhotos, collectTags, sortByDateDesc } from '../lib/filter';
import { useApp } from '../store/useApp';

export function TagsPage() {
  const mode = useApp((s) => s.caps.mode);
  const photos = useApp((s) => s.photos);
  const tags = useMemo(() => collectTags(photos), [photos]);

  return (
    <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      <div className="page-inner">
        <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
          <div>
            {mode === 'mobile' ? <h1 className="m-title">标签</h1> : <h1 className="page-h1">标签</h1>}
            <div className="lib-sub">共 {tags.length} 个标签</div>
          </div>
        </div>

        {tags.length === 0 ? (
          <EmptyState
            icon={<TagIcon size={42} />}
            title="还没有标签"
            description="在查看器的「更多」里，或多选照片后点「打标签」，给照片加上关键词，之后就能在搜索里按标签筛选。"
            actions={
              <Link to="/" className="btn btn-primary">
                去图库
              </Link>
            }
          />
        ) : (
          <div className="tag-list">
            {tags.map(({ tag, count }) => (
              <Link key={tag} to={`/tags/${encodeURIComponent(tag)}`} className="tag-row glass-thin">
                <span className="tag-hash">#</span>
                <span className="tag-name">{tag}</span>
                <span className="tag-count">{count} 张</span>
                <ChevronRight size={16} className="tag-arrow" aria-hidden />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function TagDetailPage() {
  const { tag: rawTag } = useParams();
  const tag = rawTag ? decodeURIComponent(rawTag) : '';
  const mode = useApp((s) => s.caps.mode);
  const allPhotos = useApp((s) => s.photos);
  const renameTag = useApp((s) => s.renameTag);
  const deleteTag = useApp((s) => s.deleteTag);
  const removeTagFromPhoto = useApp((s) => s.removeTagFromPhoto);
  const softDelete = useApp((s) => s.softDelete);
  const toast = useApp((s) => s.toast);
  const navigate = useNavigate();

  const list = useMemo(
    () => sortByDateDesc(activePhotos(allPhotos).filter((p) => p.tags.includes(tag))),
    [allPhotos, tag],
  );
  const sel = useSelectionController(list);
  const open = useOpenViewer(list);

  const exists = useMemo(() => allPhotos.some((p) => p.tags.includes(tag)), [allPhotos, tag]);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);

  if (!exists && !list.length) {
    return (
      <div className="page">
        <div className="page-inner">
          <EmptyState
            icon={<TagIcon size={42} />}
            title="标签不存在"
            description="这个标签可能已被重命名或删除。"
            actions={
              <Link to="/tags" className="btn btn-primary">
                返回标签列表
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const header = (
    <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
      <div className="lib-title-wrap">
        {mode === 'mobile' && (
          <button type="button" className="icon-btn" aria-label="返回标签列表" onClick={() => navigate('/tags')}>
            <ArrowLeft size={21} />
          </button>
        )}
        <div style={{ minWidth: 0 }}>
          {mode === 'mobile' ? (
            <h1 className="m-title m-title-ellipsis">#{tag}</h1>
          ) : (
            <h1 className="page-h1">#{tag}</h1>
          )}
          <div className="lib-sub">{list.length} 张照片</div>
        </div>
      </div>
      <div className="lib-actions">
        <button
          type="button"
          className="icon-btn"
          aria-label="重命名标签"
          title="重命名标签"
          onClick={() => {
            setName(tag);
            setRenaming(true);
          }}
        >
          <Pencil size={18} />
        </button>
        <button type="button" className="icon-btn" aria-label="删除标签" title="删除标签" onClick={() => setDeleting(true)}>
          <Trash2 size={18} />
        </button>
        {list.length > 0 && (
          <button
            type="button"
            className={`btn btn-sm ${sel.selecting ? 'btn-primary' : 'btn-soft'}`}
            onClick={() => (sel.selecting ? sel.exit() : useApp.getState().setSelecting(true))}
          >
            {sel.selecting ? '完成' : '选择'}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      <div className="page-inner">
        <PhotoCollection
          photos={list}
          header={header}
          empty={
            <EmptyState
              icon={<TagIcon size={42} />}
              title="这个标签下暂时没有照片"
              description="照片可能已被移入回收站，或标签已从照片上移除。"
              actions={
                <Link to="/tags" className="btn btn-primary">
                  返回标签列表
                </Link>
              }
            />
          }
          selecting={sel.selecting}
          selection={sel.selection}
          onOpen={open}
          onToggleSelect={sel.onToggleSelect}
          onEnterSelection={sel.onEnterSelection}
        />
      </div>

      {sel.selecting && (
        <SelectionBar
          count={sel.selection.length}
          total={list.length}
          allSelected={sel.selection.length === list.length && list.length > 0}
          onSelectAll={sel.selectAll}
          onClearAll={() => useApp.getState().clearSelection()}
          onExit={sel.exit}
        >
          <FavoriteSelectionButton />
          <button
            type="button"
            className="btn btn-soft btn-sm"
            disabled={!sel.selection.length}
            onClick={async () => {
              const ids = [...sel.selection];
              sel.exit();
              for (const id of ids) await removeTagFromPhoto(id, tag);
              toast(`已从 ${ids.length} 张照片移除标签「${tag}」`);
            }}
          >
            移除此标签
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={!sel.selection.length}
            onClick={() => setConfirmTrash(true)}
          >
            <Trash2 size={15} /> 移入回收站
          </button>
        </SelectionBar>
      )}

      {renaming && (
        <Modal
          title="重命名标签"
          onClose={() => setRenaming(false)}
          sheet={mode === 'mobile'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setRenaming(false)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!name.trim()}
                onClick={async () => {
                  const newName = name.trim().replace(/^#+/, '');
                  if (!newName) return;
                  await renameTag(tag, newName);
                  setRenaming(false);
                  navigate(`/tags/${encodeURIComponent(newName)}`);
                }}
              >
                保存
              </button>
            </>
          }
        >
          <input className="field" data-autofocus value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          <p className="muted small" style={{ marginTop: 10 }}>
            重命名会同步更新所有带此标签的照片；若已有同名标签会自动合并。
          </p>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="删除标签"
          danger
          confirmLabel="删除标签"
          message={
            <>
              删除标签「<b>{tag}</b>」？将从所有照片上移除此标签，照片本身与相册不受影响。
            </>
          }
          onCancel={() => setDeleting(false)}
          onConfirm={async () => {
            setDeleting(false);
            await deleteTag(tag);
            navigate('/tags');
          }}
        />
      )}

      {confirmTrash && (
        <ConfirmDialog
          title="移入回收站"
          danger
          confirmLabel="移入回收站"
          message={
            <>
              将选中的 <b>{sel.selection.length}</b> 张照片移入回收站？回收站保留 30 天，可随时还原；不会删除硬盘原图或系统相册。
            </>
          }
          onCancel={() => setConfirmTrash(false)}
          onConfirm={async () => {
            const ids = [...sel.selection];
            setConfirmTrash(false);
            sel.exit();
            await softDelete(ids);
          }}
        />
      )}
    </div>
  );
}
