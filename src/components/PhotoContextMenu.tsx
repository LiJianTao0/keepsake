import { Album as AlbumIcon, Copy, Eye, Heart, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../store/useApp';
import type { Photo } from '../types';
import { MenuItem } from './Menu';

interface Props {
  x: number;
  y: number;
  photo: Photo;
  onClose: () => void;
  onOpen: () => void;
  /** 打开查看器的「更多」弹窗（加入相册 / 打标签） */
  onOrganize: () => void;
}

/** 电脑端照片右键菜单：查看、收藏、加入相册/标签、复制文件名、移入回收站 */
export function PhotoContextMenu({ x, y, photo, onClose, onOpen, onOrganize }: Props) {
  const toggleFavorite = useApp((s) => s.toggleFavorite);
  const softDelete = useApp((s) => s.softDelete);
  const toast = useApp((s) => s.toast);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const w = r.width || 216;
    const h = r.height || 280;
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - w - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - h - 8)),
    });
  }, [x, y]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onResize = () => onClose();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
    };
  }, [onClose]);

  const copyName = async () => {
    onClose();
    try {
      await navigator.clipboard.writeText(photo.fileName);
      toast(`已复制文件名：${photo.fileName}`);
    } catch {
      toast('复制失败，浏览器未允许访问剪贴板', { kind: 'error' });
    }
  };

  return (
    <div
      ref={ref}
      className="menu ctx-menu"
      role="menu"
      aria-label="照片操作"
      style={{ left: pos.left, top: pos.top }}
    >
      <div className="ctx-head" title={photo.fileName}>
        {photo.fileName}
      </div>
      <MenuItem
        icon={<Eye size={16} />}
        onClick={() => {
          onClose();
          onOpen();
        }}
      >
        查看大图
      </MenuItem>
      <MenuItem
        icon={<Heart size={16} fill={photo.favorite ? 'currentColor' : 'none'} />}
        onClick={() => {
          onClose();
          void toggleFavorite(photo.id);
        }}
      >
        {photo.favorite ? '取消收藏' : '收藏'}
      </MenuItem>
      <MenuItem
        icon={<AlbumIcon size={16} />}
        onClick={() => {
          onClose();
          onOrganize();
        }}
      >
        加入相册 / 打标签…
      </MenuItem>
      <MenuItem icon={<Copy size={16} />} onClick={() => void copyName()}>
        复制文件名
      </MenuItem>
      <div className="menu-sep" />
      <MenuItem
        danger
        icon={<Trash2 size={16} />}
        onClick={() => {
          onClose();
          void softDelete([photo.id]);
        }}
      >
        移入回收站
      </MenuItem>
    </div>
  );
}
