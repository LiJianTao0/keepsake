import { FileWarning, ImageOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { placeholderDataUrl } from '../lib/placeholder';
import { thumbUrls, useBlobUrl } from '../media/urlCache';
import type { Photo } from '../types';

/** 缩略图：ThumbHash 占位先显示，缩略图加载完成后淡入替换，避免网格跳动 */
export function PhotoThumb({ photo, alt }: { photo: Photo; alt?: string }) {
  const showThumb = photo.status !== 'error';
  const url = useBlobUrl(thumbUrls, showThumb && photo.thumbKey ? photo.thumbKey : null);
  const ph = placeholderDataUrl(photo.placeholder);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setLoaded(false);
  }, [url]);

  const grad = photo.palette
    ? `linear-gradient(135deg, ${photo.palette[0]}, ${photo.palette[1]} 55%, ${photo.palette[2]})`
    : undefined;

  return (
    <div className="thumb" style={{ background: photo.palette?.[0] || 'var(--thumb-bg)' }}>
      {ph ? (
        <img className={`thumb-ph ${loaded ? 'hide' : ''}`} src={ph} alt="" aria-hidden draggable={false} />
      ) : (
        <div className="thumb-grad" style={{ backgroundImage: grad }} aria-hidden />
      )}
      {url && showThumb && (
        <img
          className={`thumb-img ${loaded ? 'on' : ''}`}
          src={url}
          alt={alt ?? photo.fileName}
          draggable={false}
          decoding="async"
          loading="lazy"
          onLoad={() => setLoaded(true)}
        />
      )}
      {photo.status === 'error' && (
        <div className="thumb-error" aria-label="无法解码">
          <ImageOff size={22} />
          <span>无法解码</span>
        </div>
      )}
      {photo.status === 'missing' && (
        <div className="thumb-badge" aria-label="文件不可用">
          <FileWarning size={12} />
          <span>文件不可用</span>
        </div>
      )}
    </div>
  );
}
