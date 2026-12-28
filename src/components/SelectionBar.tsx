import { Heart } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../store/useApp';

/** 批量收藏 / 取消收藏：根据已选照片是否全部已收藏自动切换文案 */
export function FavoriteSelectionButton() {
  const selection = useApp((s) => s.selection);
  const photoMap = useApp((s) => s.photoMap);
  const setFavorite = useApp((s) => s.setFavorite);
  const allFav = selection.length > 0 && selection.every((id) => photoMap[id]?.favorite);
  return (
    <button
      type="button"
      className={`btn btn-soft btn-sm ${allFav ? 'fav-on' : ''}`}
      disabled={!selection.length}
      onClick={() => void setFavorite(selection, !allFav)}
      title={allFav ? '取消收藏所选照片' : '收藏所选照片'}
    >
      <Heart size={15} fill={allFav ? 'currentColor' : 'none'} />
      {allFav ? '取消收藏' : '收藏'}
    </button>
  );
}

interface Props {
  count: number;
  total: number;
  allSelected: boolean;
  onSelectAll: () => void;
  onClearAll: () => void;
  onExit: () => void;
  children?: ReactNode;
}

/** 多选模式底部浮动操作栏（PC 与手机共用，位于底栏之上） */
export function SelectionBar({ count, total, allSelected, onSelectAll, onClearAll, onExit, children }: Props) {
  return (
    <div className="selection-bar glass-strong" role="toolbar" aria-label="批量操作">
      <div className="sel-bar-row">
        <span className="sel-count" aria-live="polite">
          已选 {count} 张
        </span>
        {allSelected ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClearAll}>
            取消全选
          </button>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onSelectAll}>
            全选（{total}）
          </button>
        )}
        <span className="sel-sep" aria-hidden />
        <div className="sel-actions">{children}</div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onExit}>
          完成
        </button>
      </div>
    </div>
  );
}
