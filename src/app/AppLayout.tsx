import {
  Album as AlbumIcon,
  CalendarRange,
  CircleHelp,
  Copy,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Heart,
  Images,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Tag,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as RPointerEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/Bits';
import { Menu } from '../components/Menu';
import { Overlays } from '../components/Overlays';
import { Viewer } from '../components/Viewer';
import { setMobilePreview } from '../lib/capabilities';
import { formatBytes, formatMonthLabel, monthKey } from '../lib/format';
import { jumpToMonth } from '../lib/gridNav';
import { useApp } from '../store/useApp';
import { ScrollContext } from './scrollContext';

function Aurora() {
  return (
    <div className="aurora" aria-hidden>
      <i />
      <i />
      <i />
      <b className="lq lq1" />
      <b className="lq lq2" />
      <b className="lq lq3" />
    </div>
  );
}

function Splash({ error }: { error?: string | null }) {
  if (error) {
    return (
      <div className="splash">
        <div className="splash-card glass-strong">
          <BrandMark size={44} />
          <h1>初始化失败</h1>
          <p>{error}</p>
          <p className="muted">请刷新页面重试；若仍失败，可能是浏览器禁用了本地存储（IndexedDB）。</p>
          <button type="button" className="btn btn-primary" onClick={() => location.reload()}>
            重新加载
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="splash" role="status" aria-live="polite">
      <div className="splash-mark">
        <BrandMark size={64} />
        <span className="spinner light" aria-hidden />
      </div>
      <div className="splash-title">Keepsake</div>
      <div className="splash-sub">正在准备本地图库…</div>
    </div>
  );
}

/** iPhone Safari 标签页：只展示安装引导，不允许导入（存储孤岛保护） */
function GatePage() {
  const isIOS = useApp((s) => s.caps.isIOS);
  return (
    <div className="gate">
      <div className="gate-card glass-strong anim-fade-up">
        <div className="gate-brand">
          <BrandMark size={64} />
          <div>
            <div className="gate-name">Keepsake</div>
            <div className="gate-sub">本地优先的照片图库</div>
          </div>
        </div>
        <h1 className="gate-title">请先添加到主屏幕，再从主屏幕打开</h1>
        <p className="gate-lead">
          iPhone 上，Safari 标签页与主屏幕 App 的存储相互隔离。为了不让你导入的照片“丢掉”，这里不提供导入入口。
        </p>
        <ol className="gate-steps">
          <li>
            <span className="gate-num">1</span>
            <div>
              点击 Safari 底部工具栏的 <b>分享</b> 按钮
              <span className="gate-share" aria-hidden>
                <svg width="18" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 16V4" />
                  <path d="m7 9 5-5 5 5" />
                  <path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6" />
                </svg>
              </span>
            </div>
          </li>
          <li>
            <span className="gate-num">2</span>
            <div>
              在菜单中向下滑动，选择 <b>添加到主屏幕</b>，再点右上角 <b>添加</b>
            </div>
          </li>
          <li>
            <span className="gate-num">3</span>
            <div>
              回到主屏幕，<b>从 Keepsake 图标打开</b>，即可开始从相册导入照片
            </div>
          </li>
        </ol>
        <div className="gate-note">
          <b>说明：</b>导入的照片副本、收藏、相册与标签只保存在主屏幕 App 内；清除站点数据或删除主屏 App 会丢失这些数据，但系统相册里的原图不受影响，随时可以重新导入。
        </div>
        {!isIOS && (
          <div className="gate-dev">
            <button type="button" className="btn btn-soft btn-sm" onClick={() => { setMobilePreview(true); location.reload(); }}>
              <Smartphone size={15} /> 在电脑上预览移动版界面
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function useStorageUsage(deps: unknown[]) {
  const [usage, setUsage] = useState(0);
  useEffect(() => {
    let alive = true;
    navigator.storage?.estimate?.()
      .then((est) => {
        if (alive) setUsage(est.usage || 0);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return usage;
}

function Sidebar() {
  const photos = useApp((s) => s.photos);
  const albums = useApp((s) => s.albums);
  const job = useApp((s) => s.job);
  const usage = useStorageUsage([photos.length, job?.status, job?.done]);
  const trashCount = useMemo(() => photos.filter((p) => p.deletedAt).length, [photos]);
  const dupCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of photos) {
      if (p.deletedAt || !p.hash) continue;
      m.set(p.hash, (m.get(p.hash) || 0) + 1);
    }
    let n = 0;
    for (const v of m.values()) if (v >= 2) n++;
    return n;
  }, [photos]);

  const onSpot = (e: RPointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  };

  return (
    <aside className="sidebar glass spot" onPointerMove={onSpot} aria-label="主导航">
      <div className="brand">
        <BrandMark size={34} />
        <div>
          <div className="brand-name">Keepsake</div>
          <div className="brand-sub">本地照片图库</div>
        </div>
      </div>

      <nav className="nav">
        <div className="nav-label">图库</div>
        <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Images size={18} />
          <span>图库</span>
        </NavLink>
        <NavLink to="/favorites" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Heart size={18} />
          <span>收藏</span>
        </NavLink>
        <NavLink to="/albums" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <AlbumIcon size={18} />
          <span>相册</span>
          {albums.length > 0 && <span className="nav-badge">{albums.length}</span>}
        </NavLink>
        <NavLink to="/tags" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Tag size={18} />
          <span>标签</span>
        </NavLink>
        <div className="nav-label" style={{ marginTop: 14 }}>
          管理
        </div>
        <NavLink to="/folders" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <FolderOpen size={18} />
          <span>文件夹</span>
        </NavLink>
        <NavLink to="/duplicates" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Copy size={18} />
          <span>重复照片</span>
          {dupCount > 0 && <span className="nav-badge">{dupCount}</span>}
        </NavLink>
        <NavLink to="/trash" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Trash2 size={18} />
          <span>回收站</span>
          {trashCount > 0 && <span className="nav-badge">{trashCount}</span>}
        </NavLink>
      </nav>

      <div className="nav-bottom">
        <Link to="/settings#storage" className="nav-usage" title="查看存储体检">
          <HardDrive size={15} />
          <span>存储占用 {formatBytes(usage)}</span>
        </Link>
        <NavLink to="/help" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <CircleHelp size={18} />
          <span>使用说明</span>
        </NavLink>
        <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Settings size={18} />
          <span>设置</span>
        </NavLink>
      </div>
    </aside>
  );
}

function JumpMenu() {
  const photos = useApp((s) => s.photos);
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const years = useMemo(() => {
    const map = new Map<number, string[]>();
    const seen = new Set<string>();
    const list = photos.filter((p) => !p.deletedAt).sort((a, b) => b.dateTaken - a.dateTaken);
    for (const p of list) {
      const ym = monthKey(p.dateTaken);
      if (seen.has(ym)) continue;
      seen.add(ym);
      const y = new Date(p.dateTaken).getFullYear();
      if (!map.has(y)) map.set(y, []);
      map.get(y)!.push(ym);
    }
    return [...map.entries()].map(([year, months]) => ({ year, months }));
  }, [photos]);

  const go = (ym: string) => {
    setOpen(false);
    if (location.pathname !== '/') navigate('/');
    jumpToMonth(ym);
  };

  return (
    <div className="jump-wrap">
      <button
        type="button"
        className={`btn btn-ghost btn-sm jump-btn ${open ? 'open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title="按年份 / 月份快速跳转"
      >
        <CalendarRange size={16} />
        <span>年月跳转</span>
      </button>
      <Menu open={open} onClose={() => setOpen(false)} className="jump-panel" label="按年月快速跳转" style={{ right: 0, top: 46 }}>
        {years.length === 0 && <div className="menu-label">图库里还没有照片</div>}
        {years.map(({ year, months }) => (
          <div key={year} className="jump-year">
            <div className="jump-year-label">{year} 年</div>
            <div className="jump-months">
              {months.map((ym) => (
                <button key={ym} type="button" className="jump-month" onClick={() => go(ym)} role="menuitem">
                  {Number(ym.slice(5))} 月
                </button>
              ))}
            </div>
          </div>
        ))}
      </Menu>
    </div>
  );
}

function TopBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const dirs = useApp((s) => s.dirs);
  const job = useApp((s) => s.job);
  const rescanAll = useApp((s) => s.rescanAll);
  const addFolder = useApp((s) => s.addFolder);
  const caps = useApp((s) => s.caps);
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setQ(location.pathname === '/search' ? params.get('q') || '' : '');
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === '/' && !(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))) {
        if (document.querySelector('.scrim') || useApp.getState().viewer.open) return;
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    navigate(query ? `/search?q=${encodeURIComponent(query)}` : '/search');
  };

  return (
    <header className="topbar glass">
      <form className="topbar-search" onSubmit={onSubmit} role="search">
        <Search size={17} aria-hidden />
        <input
          ref={inputRef}
          className="topbar-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜索文件名、相册、标签…"
          aria-label="搜索"
          enterKeyHint="search"
        />
        <kbd className="topbar-kbd">/</kbd>
      </form>
      <div className="topbar-actions">
        <JumpMenu />
        <button type="button" className="icon-btn topbar-sm" aria-label="筛选" title="筛选（时间范围 / 收藏 / 标签 / 相册）" onClick={() => navigate('/search')}>
          <SlidersHorizontal size={18} />
        </button>
        {caps.hasFS && (
          <button
            type="button"
            className="icon-btn topbar-sm"
            aria-label="重新扫描文件夹"
            title="刷新（增量扫描文件夹）"
            disabled={!dirs.length}
            onClick={() => void rescanAll(false)}
          >
            <RefreshCw size={18} className={job?.kind === 'scan' && (job.status === 'running' || job.status === 'paused') ? 'spin' : ''} />
          </button>
        )}
        {caps.hasFS && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void addFolder()} title="引用硬盘文件夹，不复制原图">
            <FolderPlus size={16} />
            <span>添加文件夹</span>
          </button>
        )}
      </div>
    </header>
  );
}

function MobileTabBar() {
  const job = useApp((s) => s.job);
  const cls = ({ isActive }: { isActive: boolean }) => `tab-item ${isActive ? 'active' : ''}`;
  return (
    <nav className="tabbar glass-strong" aria-label="底部导航">
      <NavLink to="/" end className={cls}>
        <Images size={22} />
        <span>图库</span>
      </NavLink>
      <NavLink to="/albums" className={cls}>
        <AlbumIcon size={22} />
        <span>相册</span>
      </NavLink>
      <NavLink to="/search" className={cls}>
        <Search size={22} />
        <span>搜索</span>
      </NavLink>
      <NavLink to="/settings" className={cls}>
        <Settings size={22} />
        <span>设置</span>
      </NavLink>
      {job && (job.status === 'running' || job.status === 'paused') && <span className="tab-dot" aria-hidden />}
    </nav>
  );
}

export function AppLayout() {
  const ready = useApp((s) => s.ready);
  const caps = useApp((s) => s.caps);
  const bootError = useApp((s) => s.bootError);
  const location = useLocation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const init = useApp((s) => s.init);
  const setSelecting = useApp((s) => s.setSelecting);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    setSelecting(false);
  }, [location.pathname, setSelecting]);

  if (caps.blocked) return <GatePage />;
  if (!ready) return <Splash error={bootError} />;
  if (bootError && !useApp.getState().photos.length && !useApp.getState().dirs.length) {
    // 仅在完全无法读取时展示初始化错误，避免误导
  }

  const mobile = caps.mode === 'mobile';
  return (
    <ScrollContext.Provider value={scrollRef}>
      <div className={`app ${mobile ? 'app-mobile' : 'app-desktop'}`}>
        <Aurora />
        {mobile ? (
          <div className="shell-mobile">
            <main className="m-main" id="main-scroll" ref={scrollRef}>
              <Outlet />
            </main>
            <MobileTabBar />
          </div>
        ) : (
          <div className="shell-desktop">
            <Sidebar />
            <div className="main">
              <TopBar />
              <main className="content" id="main-scroll" ref={scrollRef}>
                <Outlet />
              </main>
            </div>
          </div>
        )}
        <Viewer />
        <Overlays />
      </div>
    </ScrollContext.Provider>
  );
}
