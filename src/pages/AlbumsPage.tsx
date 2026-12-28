import { Album as AlbumIcon, ArrowLeft, Copy, Heart, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EmptyState } from '../components/Bits';
import { PhotoCollection, useOpenViewer, useSelectionController } from '../components/Collection';
import { ConfirmDialog, Modal } from '../components/Modal';
import { PhotoThumb } from '../components/PhotoThumb';
import { SelectionBar, FavoriteSelectionButton } from '../components/SelectionBar';
import { duplicateGroups, sortByDateDesc } from '../lib/filter';
import { formatDateOnly } from '../lib/format';
import { useApp } from '../store/useApp';
import type { Album, Photo } from '../types';

export function albumPhotos(album: Album, photos: Photo[]): Photo[] {
  return sortByDateDesc(photos.filter((p) => !p.deletedAt && p.albumIds.includes(album.id)));
}

export function albumCover(album: Album, photos: Photo[]): Photo | null {
  const list = albumPhotos(album, photos);
  if (album.coverPhotoId) {
    const c = list.find((p) => p.id === album.coverPhotoId);
    if (c) return c;
  }
  return list[0] ?? null;
}

function AlbumCoverView({ album, photos }: { album: Album; photos: Photo[] }) {
  const cover = albumCover(album, photos);
  if (cover) return <PhotoThumb photo={cover} />;
  return (
    <div className="album-cover-empty" aria-hidden>
      <AlbumIcon size={30} />
    </div>
  );
}

export function AlbumsPage() {
  const mode = useApp((s) => s.caps.mode);
  const albums = useApp((s) => s.albums);
  const photos = useApp((s) => s.photos);
  const createAlbum = useApp((s) => s.createAlbum);
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const counts = useMemo(() => {
    const fav = photos.filter((p) => !p.deletedAt && p.favorite).length;
    const trash = photos.filter((p) => p.deletedAt).length;
    const tags = new Set<string>();
    for (const p of photos) if (!p.deletedAt) p.tags.forEach((t) => tags.add(t));
    return { fav, trash, tags: tags.size, dup: duplicateGroups(photos).length };
  }, [photos]);

  const submit = async () => {
    const n = name.trim();
    if (!n) return;
    const id = await createAlbum(n);
    if (id) {
      setCreating(false);
      setName('');
      navigate(`/albums/${id}`);
    }
  };

  return (
    <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      <div className="page-inner">
        <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
          <div>
            {mode === 'mobile' ? <h1 className="m-title">相册</h1> : <h1 className="page-h1">相册</h1>}
            <div className="lib-sub">共 {albums.length} 个相册</div>
          </div>
          {mode === 'mobile' ? (
            <button type="button" className="icon-btn" aria-label="新建相册" onClick={() => setCreating(true)}>
              <Plus size={21} />
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
              <Plus size={16} /> 新建相册
            </button>
          )}
        </div>

        {mode === 'mobile' && (
          <div className="quick-links">
            <Link to="/favorites" className="quick-link glass-thin">
              <Heart size={18} />
              <span className="ql-name">收藏</span>
              <span className="ql-count">{counts.fav}</span>
            </Link>
            <Link to="/tags" className="quick-link glass-thin">
              <Tag size={18} />
              <span className="ql-name">标签</span>
              <span className="ql-count">{counts.tags}</span>
            </Link>
            <Link to="/duplicates" className="quick-link glass-thin">
              <Copy size={18} />
              <span className="ql-name">重复照片</span>
              <span className="ql-count">{counts.dup} 组</span>
            </Link>
            <Link to="/trash" className="quick-link glass-thin">
              <Trash2 size={18} />
              <span className="ql-name">回收站</span>
              <span className="ql-count">{counts.trash}</span>
            </Link>
          </div>
        )}

        {albums.length === 0 ? (
          <EmptyState
            icon={<AlbumIcon size={42} />}
            title="还没有相册"
            description="把同一段旅程、同一个主题的照片收进相册。封面会自动选用相册里拍摄时间最新的一张。"
            actions={
              <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
                <Plus size={16} /> 新建相册
              </button>
            }
          />
        ) : (
          <div className="albums-grid">
            {albums.map((a) => {
              const n = photos.filter((p) => !p.deletedAt && p.albumIds.includes(a.id)).length;
              return (
                <button
                  key={a.id}
                  type="button"
                  className="album-card glass"
                  onClick={() => navigate(`/albums/${a.id}`)}
                  aria-label={`打开相册 ${a.name}，${n} 张`}
                >
                  <div className="album-cover">
                    <AlbumCoverView album={a} photos={photos} />
                  </div>
                  <div className="album-meta">
                    <div className="album-name">{a.name}</div>
                    <div className="album-count">{n} 张</div>
                  </div>
                </button>
              );
            })}
            <button type="button" className="album-card album-add" onClick={() => setCreating(true)}>
              <div className="album-cover album-cover-add">
                <Plus size={28} />
              </div>
              <div className="album-meta">
                <div className="album-name">新建相册</div>
              </div>
            </button>
          </div>
        )}
      </div>

      {creating && (
        <Modal
          title="新建相册"
          onClose={() => {
            setCreating(false);
            setName('');
          }}
          sheet={mode === 'mobile'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => { setCreating(false); setName(''); }}>
                取消
              </button>
              <button type="button" className="btn btn-primary" disabled={!name.trim()} onClick={() => void submit()}>
                创建
              </button>
            </>
          }
        >
          <input
            className="field"
            data-autofocus
            placeholder="相册名称（最多 40 字）"
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit();
            }}
          />
          <p className="muted small" style={{ marginTop: 10 }}>
            创建后可以在图库多选照片批量加入，或在查看器的「更多」里逐张加入。
          </p>
        </Modal>
      )}
    </div>
  );
}

export function AlbumDetailPage() {
  const { id } = useParams();
  const mode = useApp((s) => s.caps.mode);
  const album = useApp((s) => s.albums.find((a) => a.id === id));
  const allPhotos = useApp((s) => s.photos);
  const renameAlbum = useApp((s) => s.renameAlbum);
  const deleteAlbum = useApp((s) => s.deleteAlbum);
  const removeFromAlbum = useApp((s) => s.removeFromAlbum);
  const setAlbumCover = useApp((s) => s.setAlbumCover);
  const toast = useApp((s) => s.toast);
  const navigate = useNavigate();

  const list = useMemo(() => (album ? albumPhotos(album, allPhotos) : []), [album, allPhotos]);
  const sel = useSelectionController(list);
  const open = useOpenViewer(list);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState(false);

  if (!album) {
    return (
      <div className="page">
        <div className="page-inner">
          <EmptyState
            icon={<AlbumIcon size={42} />}
            title="相册不存在"
            description="这个相册可能已经被删除了。"
            actions={
              <Link to="/albums" className="btn btn-primary">
                返回相册列表
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const header = (
    <>
      <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
        <div className="lib-title-wrap">
          {mode === 'mobile' && (
            <button type="button" className="icon-btn" aria-label="返回相册列表" onClick={() => navigate('/albums')}>
              <ArrowLeft size={21} />
            </button>
          )}
          <div style={{ minWidth: 0 }}>
            {mode === 'mobile' ? <h1 className="m-title m-title-ellipsis">{album.name}</h1> : <h1 className="page-h1">{album.name}</h1>}
            <div className="lib-sub">
              {list.length} 张 · 创建于 {formatDateOnly(album.createdAt)}
              {album.coverPhotoId ? ' · 已手动设置封面' : ''}
            </div>
          </div>
        </div>
        <div className="lib-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="重命名相册"
            title="重命名"
            onClick={() => {
              setName(album.name);
              setRenaming(true);
            }}
          >
            <Pencil size={18} />
          </button>
          <button type="button" className="icon-btn" aria-label="删除相册" title="删除相册" onClick={() => setDeleting(true)}>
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
    </>
  );

  const empty = (
    <EmptyState
      icon={<AlbumIcon size={42} />}
      title="相册还是空的"
      description="在图库进入选择模式，选中照片后点「加入相册」；或在查看器的「更多」里逐张加入。"
      actions={
        <Link to="/" className="btn btn-primary">
          去图库选照片
        </Link>
      }
    />
  );

  return (
    <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      <div className="page-inner">
        <PhotoCollection
          photos={list}
          header={header}
          empty={empty}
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
            disabled={sel.selection.length !== 1}
            title={sel.selection.length === 1 ? '把所选照片设为相册封面' : '请只选择 1 张照片作为封面'}
            onClick={async () => {
              await setAlbumCover(album.id, sel.selection[0]);
              toast('已设为相册封面');
              sel.exit();
            }}
          >
            设为封面
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={!sel.selection.length}
            onClick={async () => {
              const ids = [...sel.selection];
              sel.exit();
              await removeFromAlbum(ids, album.id);
            }}
          >
            从相册移除
          </button>
        </SelectionBar>
      )}

      {renaming && (
        <Modal
          title="重命名相册"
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
                  const ok = await renameAlbum(album.id, name);
                  if (ok) setRenaming(false);
                }}
              >
                保存
              </button>
            </>
          }
        >
          <input className="field" data-autofocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="删除相册"
          danger
          confirmLabel="删除相册"
          message={
            <>
              删除相册「<b>{album.name}</b>」？相册里的 {list.length} 张照片仍保留在图库中，只会移除相册本身与其中的归属关系。
            </>
          }
          onCancel={() => setDeleting(false)}
          onConfirm={async () => {
            setDeleting(false);
            await deleteAlbum(album.id);
            navigate('/albums');
          }}
        />
      )}
    </div>
  );
}
