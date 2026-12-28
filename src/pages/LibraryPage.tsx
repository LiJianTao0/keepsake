import {
  Album as AlbumIcon,
  ArrowLeft,
  Check,
  CircleHelp,
  FolderPlus,
  Heart,
  History,
  ImagePlus,
  Images,
  Layers,
  ListChecks,
  Plus,
  Shuffle,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DailyTipCard, EmptyState } from '../components/Bits';
import { PhotoCollection, useOpenViewer, useSelectionController } from '../components/Collection';
import { useImportInput } from '../components/importControl';
import { ConfirmDialog, Modal } from '../components/Modal';
import { PhotoThumb } from '../components/PhotoThumb';
import { SelectionBar, FavoriteSelectionButton } from '../components/SelectionBar';
import { TimeMachineDialog } from '../components/TimeMachine';
import { activePhotos, collectTags, onThisDay, sortByDateDesc } from '../lib/filter';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';

function OnThisDayCard({ photos, onOpen }: { photos: Photo[]; onOpen: (index: number, id: string) => void }) {
  const years = useMemo(
    () => [...new Set(photos.map((p) => new Date(p.dateTaken).getFullYear()))].sort((a, b) => b - a),
    [photos],
  );
  const shown = photos.slice(0, 8);
  const yearText =
    years.length <= 3 ? years.join(' · ') : `${years.slice(0, 3).join(' · ')} 等 ${years.length} 个年份`;
  return (
    <section className="otd glass spot anim-fade-up" aria-label="那年今日">
      <div className="otd-head">
        <div className="otd-badge" aria-hidden>
          <History size={17} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="otd-title">那年今日</div>
          <div className="otd-sub">
            {yearText} 的今天 · 共 {photos.length} 张
          </div>
        </div>
      </div>
      <div className="otd-strip">
        {shown.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className="otd-thumb"
            onClick={() => onOpen(i, p.id)}
            aria-label={`查看 ${new Date(p.dateTaken).getFullYear()} 年的今天：${p.fileName}`}
          >
            <PhotoThumb photo={p} />
            <span className="otd-year">{new Date(p.dateTaken).getFullYear()}</span>
          </button>
        ))}
        {photos.length > shown.length && (
          <button
            type="button"
            className="otd-more"
            onClick={() => onOpen(shown.length, photos[shown.length].id)}
            aria-label={`查看全部 ${photos.length} 张那年今日`}
          >
            +{photos.length - shown.length}
          </button>
        )}
      </div>
    </section>
  );
}

export function LibraryPage({ favorites }: { favorites?: boolean }) {
  const mode = useApp((s) => s.caps.mode);
  const caps = useApp((s) => s.caps);
  const allPhotos = useApp((s) => s.photos);
  const albums = useApp((s) => s.albums);
  const addFolder = useApp((s) => s.addFolder);
  const addToAlbum = useApp((s) => s.addToAlbum);
  const addTags = useApp((s) => s.addTags);
  const softDelete = useApp((s) => s.softDelete);
  const createAlbum = useApp((s) => s.createAlbum);
  const openViewer = useApp((s) => s.openViewer);
  const navigate = useNavigate();
  const { inputEl, open: openImport } = useImportInput();

  const list = useMemo(() => {
    const base = activePhotos(allPhotos);
    return favorites ? sortByDateDesc(base.filter((p) => p.favorite)) : sortByDateDesc(base);
  }, [allPhotos, favorites]);
  const hasDemo = useMemo(() => allPhotos.some((p) => p.demo && !p.deletedAt), [allPhotos]);

  const sel = useSelectionController(list);
  const open = useOpenViewer(list);
  const otd = useMemo(() => (favorites ? [] : onThisDay(allPhotos)), [allPhotos, favorites]);
  const openOtd = useOpenViewer(otd);
  const allTags = useMemo(() => collectTags(allPhotos), [allPhotos]);

  const [tmOpen, setTmOpen] = useState(false);
  const [dialog, setDialog] = useState<null | 'album' | 'tag' | 'delete'>(null);
  const [albumName, setAlbumName] = useState('');
  const [tagText, setTagText] = useState('');
  const [pickedTags, setPickedTags] = useState<string[]>([]);

  useEffect(() => {
    if (!dialog) {
      setAlbumName('');
      setTagText('');
      setPickedTags([]);
    }
  }, [dialog]);

  const title = favorites ? '收藏' : '图库';
  const totalText = favorites ? `共 ${list.length} 张收藏` : `共 ${list.length} 张照片`;

  const startOrganize = () => {
    if (!list.length) return;
    openViewer(
      list.map((p) => p.id),
      0,
      { organize: true },
    );
  };
  const toggleSelectMode = () => {
    if (sel.selecting) sel.exit();
    else useApp.getState().setSelecting(true);
  };

  const header = (
    <>
      <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
        <div className="lib-title-wrap">
          {mode === 'mobile' && favorites && (
            <button type="button" className="icon-btn" aria-label="返回图库" onClick={() => navigate('/')}>
              <ArrowLeft size={21} />
            </button>
          )}
          <div>
            {mode === 'mobile' ? <h1 className="m-title">{title}</h1> : <h1 className="page-h1">{title}</h1>}
            <div className="lib-sub">
              {totalText}
              {otd.length > 0 ? ` · 那年今日 ${otd.length} 张` : ''}
            </div>
          </div>
        </div>
        {list.length > 0 && (
          <div className="lib-actions">
            <button
              type="button"
              className={mode === 'mobile' ? 'icon-btn' : 'btn btn-soft btn-sm'}
              onClick={() => setTmOpen(true)}
              aria-label="时光机"
              title="时光机：随机翻出一张很久没看的老照片"
            >
              <Shuffle size={mode === 'mobile' ? 19 : 16} />
              {mode === 'pc' && <span>时光机</span>}
            </button>
            <button
              type="button"
              className={mode === 'mobile' ? 'icon-btn' : 'btn btn-soft btn-sm'}
              onClick={startOrganize}
              aria-label="整理模式"
              title="整理模式：逐张保留或删除"
            >
              <Layers size={mode === 'mobile' ? 19 : 16} />
              {mode === 'pc' && <span>整理</span>}
            </button>
            <button
              type="button"
              className={
                mode === 'mobile'
                  ? `icon-btn ${sel.selecting ? 'active' : ''}`
                  : `btn btn-sm ${sel.selecting ? 'btn-primary' : 'btn-soft'}`
              }
              onClick={toggleSelectMode}
              aria-label={sel.selecting ? '完成选择' : '进入多选'}
              title={sel.selecting ? '完成选择' : '多选'}
            >
              <ListChecks size={mode === 'mobile' ? 19 : 16} />
              {mode === 'pc' && <span>{sel.selecting ? '完成' : '选择'}</span>}
            </button>
          </div>
        )}
      </div>
      {!favorites && hasDemo && (
        <div className="demo-banner glass-thin anim-fade-up" role="note" aria-label="示例照片说明">
          <span className="demo-banner-icon" aria-hidden>
            <Sparkles size={17} />
          </span>
          <div className="demo-banner-text">
            <b>现在看到的是内置示例照片</b>
            <span>
              {caps.mode === 'pc'
                ? '它们用来展示时间线、相册、标签、重复照片与那年今日；添加你的照片文件夹后，示例会自动清空并替换成你的照片。'
                : '它们用来展示时间线、相册、标签、重复照片与那年今日；从相册导入你的照片后，示例会自动清空并替换成你的照片。'}
            </span>
          </div>
          <div className="demo-banner-actions">
            <Link to="/help#start" className="btn btn-ghost btn-sm">
              如何导入
            </Link>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => void useApp.getState().clearDemoPhotos()}
            >
              清空示例
            </button>
          </div>
        </div>
      )}
      {otd.length > 0 && <OnThisDayCard photos={otd} onOpen={openOtd} />}
    </>
  );

  const empty = favorites ? (
    <EmptyState
      icon={<Heart size={44} />}
      title="还没有收藏"
      description="在查看器里按 F 或点一下爱心，把喜欢的照片收进来。"
      actions={
        <Link to="/" className="btn btn-primary">
          去图库看看
        </Link>
      }
    />
  ) : (
    <EmptyState
      icon={<Images size={44} />}
      title="图库还是空的"
      description={
        caps.mode === 'pc'
          ? '添加一个照片文件夹，Keepsake 会以只读方式引用硬盘原图——不复制、不上传，也不会修改你的文件。'
          : '点击「从相册导入」选择照片。Keepsake 只保存应用内的副本，系统相册原图不受影响；之后再次导入会自动跳过已导入的照片。'
      }
      actions={
        caps.mode === 'pc' ? (
          <>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => void addFolder()}>
              <FolderPlus size={18} /> 添加文件夹
            </button>
            <Link to="/help" className="btn btn-soft btn-lg">
              <CircleHelp size={18} /> 使用说明
            </Link>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-primary btn-lg" onClick={openImport}>
              <ImagePlus size={18} /> 从相册导入
            </button>
            <Link to="/help" className="btn btn-soft btn-lg">
              <CircleHelp size={18} /> 使用说明
            </Link>
          </>
        )
      }
    >
      <div className="empty-extra">
        <DailyTipCard />
        <p className="empty-note">
          {caps.mode === 'pc'
            ? '本应用没有账号与云端上传，照片和元数据只保存在这台电脑的浏览器里。'
            : '受 Safari 限制，网页版无法在后台自动读取系统相册，每次导入都需要你手动点击多选。'}
        </p>
      </div>
    </EmptyState>
  );

  return (
    <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      {inputEl}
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
            disabled={!sel.selection.length}
            onClick={() => setDialog('album')}
          >
            <AlbumIcon size={15} /> 加入相册
          </button>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            disabled={!sel.selection.length}
            onClick={() => setDialog('tag')}
          >
            <Tag size={15} /> 打标签
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={!sel.selection.length}
            onClick={() => setDialog('delete')}
          >
            <Trash2 size={15} /> 移入回收站
          </button>
        </SelectionBar>
      )}

      {tmOpen && <TimeMachineDialog onClose={() => setTmOpen(false)} />}

      {dialog === 'album' && (
        <Modal title={`加入相册（已选 ${sel.selection.length} 张）`} onClose={() => setDialog(null)} sheet={mode === 'mobile'}>
          <div className="more-albums">
            {albums.length === 0 && <div className="more-hint">还没有相册，在下方新建一个吧。</div>}
            {albums.map((a) => (
              <button
                key={a.id}
                type="button"
                className="more-album-row"
                onClick={async () => {
                  await addToAlbum(sel.selection, a.id);
                  setDialog(null);
                  sel.exit();
                }}
              >
                <span className="more-album-name">{a.name}</span>
                <span className="muted small">{allPhotos.filter((p) => !p.deletedAt && p.albumIds.includes(a.id)).length} 张</span>
              </button>
            ))}
          </div>
          <div className="more-inline" style={{ marginTop: 12 }}>
            <input
              className="field"
              placeholder="新建相册名称"
              value={albumName}
              maxLength={40}
              onChange={(e) => setAlbumName(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!albumName.trim()}
              onClick={async () => {
                const id = await createAlbum(albumName);
                if (id) {
                  await addToAlbum(sel.selection, id);
                  setDialog(null);
                  sel.exit();
                }
              }}
            >
              <Plus size={16} /> 新建并加入
            </button>
          </div>
        </Modal>
      )}

      {dialog === 'tag' && (
        <Modal title={`添加标签（已选 ${sel.selection.length} 张）`} onClose={() => setDialog(null)} sheet={mode === 'mobile'}>
          {allTags.length > 0 && (
            <>
              <div className="more-title">选择已有标签</div>
              <div className="chip-wrap" style={{ marginBottom: 12 }}>
                {allTags.slice(0, 24).map((t) => {
                  const on = pickedTags.includes(t.tag);
                  return (
                    <button
                      key={t.tag}
                      type="button"
                      className={`chip ${on ? 'accent' : ''}`}
                      onClick={() => setPickedTags((prev) => (on ? prev.filter((x) => x !== t.tag) : [...prev, t.tag]))}
                      aria-pressed={on}
                    >
                      {on && <Check size={12} />}#{t.tag}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <div className="more-title">新标签</div>
          <div className="more-inline">
            <input
              className="field"
              placeholder="输入标签，多个用逗号分隔"
              value={tagText}
              maxLength={120}
              onChange={(e) => setTagText(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!tagText.trim() && !pickedTags.length}
              onClick={async () => {
                await addTags(sel.selection, [...pickedTags, tagText]);
                setDialog(null);
                sel.exit();
              }}
            >
              添加
            </button>
          </div>
        </Modal>
      )}

      {dialog === 'delete' && (
        <ConfirmDialog
          title="移入回收站"
          danger
          confirmLabel="移入回收站"
          message={
            <>
              将选中的 <b>{sel.selection.length}</b> 张照片移入回收站？回收站会保留 30 天，期间可随时还原；
              {caps.mode === 'pc' ? '不会删除硬盘原图。' : '不会删除系统相册里的原图。'}
            </>
          }
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            const ids = [...sel.selection];
            setDialog(null);
            sel.exit();
            await softDelete(ids);
          }}
        />
      )}
    </div>
  );
}
