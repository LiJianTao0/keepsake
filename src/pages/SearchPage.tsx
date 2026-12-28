import { Heart, Search, Tag as TagIcon, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '../components/Bits';
import { PhotoCollection, useOpenViewer } from '../components/Collection';
import { activePhotos, collectTags, filterPhotos } from '../lib/filter';
import { useApp } from '../store/useApp';

function startTs(v: string): number | null {
  if (!v) return null;
  const t = new Date(`${v}T00:00:00`).getTime();
  return Number.isNaN(t) ? null : t;
}
function endTs(v: string): number | null {
  if (!v) return null;
  const t = new Date(`${v}T00:00:00`).getTime();
  return Number.isNaN(t) ? null : t;
}

export function SearchPage() {
  const mode = useApp((s) => s.caps.mode);
  const photos = useApp((s) => s.photos);
  const albums = useApp((s) => s.albums);
  const [params, setParams] = useSearchParams();

  const q = params.get('q') || '';
  const fav = params.get('fav') === '1';
  const album = params.get('album') || '';
  const tag = params.get('tag') || '';
  const from = params.get('from') || '';
  const to = params.get('to') || '';

  const [qInput, setQInput] = useState(q);
  const lastPushedQ = useRef(q);

  // 外部 URL 变化（例如顶栏搜索）时同步输入框
  useEffect(() => {
    if (q !== lastPushedQ.current) {
      lastPushedQ.current = q;
      setQInput(q);
    }
  }, [q]);

  // 关键词防抖写入 URL
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (qInput === lastPushedQ.current) return;
      lastPushedQ.current = qInput;
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (qInput.trim()) next.set('q', qInput.trim());
          else next.delete('q');
          return next;
        },
        { replace: true },
      );
    }, 220);
    return () => window.clearTimeout(t);
  }, [qInput, setParams]);

  const update = (key: string, value: string | null) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  };

  const active = activePhotos(photos);
  const allTags = useMemo(() => collectTags(photos), [photos]);
  const list = useMemo(
    () =>
      filterPhotos(
        photos,
        {
          q,
          favorite: fav,
          albumId: album || null,
          tag: tag || null,
          from: startTs(from),
          to: endTs(to),
        },
        albums,
      ),
    [photos, albums, q, fav, album, tag, from, to],
  );
  const open = useOpenViewer(list);
  const hasFilter = !!(q || fav || album || tag || from || to);
  const albumName = albums.find((a) => a.id === album)?.name;

  const clearAll = () => {
    lastPushedQ.current = '';
    setQInput('');
    setParams(new URLSearchParams(), { replace: true });
  };

  const header = (
    <>
      <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
        <div>
          {mode === 'mobile' ? <h1 className="m-title">搜索</h1> : <h1 className="page-h1">搜索</h1>}
          <div className="lib-sub">
            {hasFilter ? `找到 ${list.length} 张照片` : `共 ${active.length} 张照片 · 可按关键词、时间、收藏、标签与相册筛选`}
          </div>
        </div>
      </div>

      <div className="search-panel glass-thin">
        <div className="search-field">
          <Search size={18} aria-hidden />
          <input
            className="search-input"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="搜索文件名、相册名、标签…"
            aria-label="搜索关键词"
            enterKeyHint="search"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                lastPushedQ.current = qInput;
                update('q', qInput.trim() || null);
              }
            }}
          />
          {qInput && (
            <button
              type="button"
              className="icon-btn"
              style={{ width: 30, height: 30, minWidth: 30 }}
              aria-label="清空关键词"
              onClick={() => {
                lastPushedQ.current = '';
                setQInput('');
                update('q', null);
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="filter-row">
          <button
            type="button"
            className={`chip filter-chip ${fav ? 'accent' : ''}`}
            onClick={() => update('fav', fav ? null : '1')}
            aria-pressed={fav}
          >
            <Heart size={13} fill={fav ? 'currentColor' : 'none'} /> 收藏
          </button>

          <label className="filter-select">
            <span>相册</span>
            <select className="field select" value={album} onChange={(e) => update('album', e.target.value || null)} aria-label="按相册筛选">
              <option value="">全部相册</option>
              {albums.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-select">
            <span>标签</span>
            <select className="field select" value={tag} onChange={(e) => update('tag', e.target.value || null)} aria-label="按标签筛选">
              <option value="">全部标签</option>
              {allTags.map((t) => (
                <option key={t.tag} value={t.tag}>
                  #{t.tag}（{t.count}）
                </option>
              ))}
            </select>
          </label>

          <label className="filter-select">
            <span>从</span>
            <input
              type="date"
              className="field date-field"
              value={from}
              onChange={(e) => update('from', e.target.value || null)}
              aria-label="开始日期"
            />
          </label>
          <label className="filter-select">
            <span>至</span>
            <input
              type="date"
              className="field date-field"
              value={to}
              onChange={(e) => update('to', e.target.value || null)}
              aria-label="结束日期"
            />
          </label>

          {hasFilter && (
            <button type="button" className="btn btn-ghost btn-sm clear-btn" onClick={clearAll}>
              <X size={14} /> 清空筛选
            </button>
          )}
        </div>

        {hasFilter && (
          <div className="filter-summary" aria-live="polite">
            <span className="filter-summary-label">当前条件</span>
            {q && (
              <button type="button" className="chip accent" onClick={() => { lastPushedQ.current = ''; setQInput(''); update('q', null); }}>
                关键词：{q} <X size={12} />
              </button>
            )}
            {fav && (
              <button type="button" className="chip accent" onClick={() => update('fav', null)}>
                仅收藏 <X size={12} />
              </button>
            )}
            {album && (
              <button type="button" className="chip accent" onClick={() => update('album', null)}>
                相册：{albumName || '已删除'} <X size={12} />
              </button>
            )}
            {tag && (
              <button type="button" className="chip accent" onClick={() => update('tag', null)}>
                <TagIcon size={12} /> #{tag} <X size={12} />
              </button>
            )}
            {(from || to) && (
              <button type="button" className="chip accent" onClick={() => { update('from', null); update('to', null); }}>
                {from || '最早'} ～ {to || '最近'} <X size={12} />
              </button>
            )}
            <span className="muted small" style={{ marginLeft: 4 }}>
              {list.length} 张结果
            </span>
          </div>
        )}
      </div>
    </>
  );

  const empty = hasFilter ? (
    <EmptyState
      icon={<Search size={42} />}
      title="没有符合条件的照片"
      description="换个关键词，或放宽时间范围与筛选条件试试。关键词会匹配文件名、相册名与标签。"
      actions={
        <button type="button" className="btn btn-primary" onClick={clearAll}>
          清空筛选
        </button>
      }
    />
  ) : (
    <EmptyState
      icon={<Search size={42} />}
      title="图库还是空的"
      description="先添加照片，再回来搜索吧。"
    />
  );

  return (
    <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      <div className="page-inner">
        <PhotoCollection
          photos={list}
          header={header}
          empty={empty}
          selecting={false}
          selection={[]}
          onOpen={open}
          onToggleSelect={() => {}}
          onEnterSelection={() => {}}
        />
      </div>
    </div>
  );
}
