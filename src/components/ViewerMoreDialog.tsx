import { Check, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { collectTags } from '../lib/filter';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';
import { Modal } from './Modal';

interface Props {
  photo: Photo;
  onClose: () => void;
}

/** 查看器「更多」：加入相册、打标签、移入回收站 */
export function ViewerMoreDialog({ photo, onClose }: Props) {
  const albums = useApp((s) => s.albums);
  const photos = useApp((s) => s.photos);
  const mode = useApp((s) => s.caps.mode);
  const addToAlbum = useApp((s) => s.addToAlbum);
  const removeFromAlbum = useApp((s) => s.removeFromAlbum);
  const addTags = useApp((s) => s.addTags);
  const removeTagFromPhoto = useApp((s) => s.removeTagFromPhoto);
  const createAlbum = useApp((s) => s.createAlbum);
  const softDelete = useApp((s) => s.softDelete);

  const [newAlbum, setNewAlbum] = useState('');
  const [tagInput, setTagInput] = useState('');

  const current = useApp((s) => s.photoMap[photo.id]) || photo;
  const allTags = useMemo(() => collectTags(photos), [photos]);
  const suggestions = allTags.filter((t) => !current.tags.includes(t.tag)).slice(0, 12);

  const toggleAlbum = async (albumId: string) => {
    if (current.albumIds.includes(albumId)) await removeFromAlbum([current.id], albumId);
    else await addToAlbum([current.id], albumId);
  };

  const handleCreateAlbum = async () => {
    const name = newAlbum.trim();
    if (!name) return;
    const id = await createAlbum(name);
    if (id) {
      await addToAlbum([current.id], id);
      setNewAlbum('');
    }
  };

  const handleAddTags = async () => {
    if (!tagInput.trim()) return;
    await addTags([current.id], [tagInput]);
    setTagInput('');
  };

  return (
    <Modal title="更多操作" onClose={onClose} sheet={mode === 'mobile'}>
      <div className="more-section">
        <div className="more-title">加入相册</div>
        <div className="more-albums">
          {albums.length === 0 && <div className="more-hint">还没有相册，在下方新建一个吧。</div>}
          {albums.map((a) => {
            const inAlbum = current.albumIds.includes(a.id);
            return (
              <button key={a.id} type="button" className={`more-album-row ${inAlbum ? 'on' : ''}`} onClick={() => void toggleAlbum(a.id)}>
                <span className="more-album-name">{a.name}</span>
                <span className={`more-check ${inAlbum ? 'on' : ''}`}>{inAlbum && <Check size={14} />}</span>
              </button>
            );
          })}
        </div>
        <div className="more-inline">
          <input
            className="field"
            placeholder="新建相册名称"
            value={newAlbum}
            maxLength={40}
            onChange={(e) => setNewAlbum(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreateAlbum();
            }}
          />
          <button type="button" className="btn btn-soft" onClick={() => void handleCreateAlbum()} disabled={!newAlbum.trim()}>
            <Plus size={16} /> 新建
          </button>
        </div>
      </div>

      <div className="more-section">
        <div className="more-title">标签</div>
        {current.tags.length > 0 ? (
          <div className="chip-wrap">
            {current.tags.map((t) => (
              <button key={t} type="button" className="chip accent" onClick={() => void removeTagFromPhoto(current.id, t)} title="点击移除标签">
                #{t}
                <X size={12} />
              </button>
            ))}
          </div>
        ) : (
          <div className="more-hint">还没有标签。可以输入新标签，或从已有标签中选择。</div>
        )}
        {suggestions.length > 0 && (
          <div className="chip-wrap" style={{ marginTop: 8 }}>
            {suggestions.map((t) => (
              <button key={t.tag} type="button" className="chip" onClick={() => void addTags([current.id], [t.tag])}>
                <Plus size={12} />
                {t.tag}
              </button>
            ))}
          </div>
        )}
        <div className="more-inline" style={{ marginTop: 10 }}>
          <input
            className="field"
            placeholder="输入标签，多个用逗号分隔"
            value={tagInput}
            maxLength={60}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAddTags();
            }}
          />
          <button type="button" className="btn btn-soft" onClick={() => void handleAddTags()} disabled={!tagInput.trim()}>
            添加
          </button>
        </div>
      </div>

      <div className="more-section">
        <button
          type="button"
          className="btn btn-danger"
          style={{ width: '100%' }}
          onClick={() => {
            onClose();
            void softDelete([current.id]);
          }}
        >
          <Trash2 size={16} /> 移入回收站（30 天内可还原）
        </button>
      </div>
    </Modal>
  );
}
