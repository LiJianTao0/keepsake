import {
  AlertTriangle,
  ArchiveRestore,
  CircleHelp,
  Database,
  Download,
  HardDrive,
  ImagePlus,
  Info,
  Lightbulb,
  Palette,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { DailyTipCard } from '../components/Bits';
import { useImportInput } from '../components/importControl';
import { ConfirmDialog } from '../components/Modal';
import { db } from '../db/db';
import { blobstore } from '../lib/blobstore';
import { formatBytes } from '../lib/format';
import { downloadText } from '../lib/download';
import { cleanOrphans, storageReport, type StorageReport } from '../lib/gc';
import {
  buildMetadata,
  metadataFileName,
  parseMetadata,
  planMetadataImport,
  type ImportPlan,
  type ImportSummary,
} from '../lib/metadata';
import { PALETTES } from '../lib/palettes';
import { TIP_DEFS } from '../lib/tips';
import { previewTargets, rebuildThumbnails, regeneratePreviews } from '../source/maintenance';
import { useApp } from '../store/useApp';
import type { GlassPref, ThemePref } from '../types';
import { APP_AUTHOR, APP_VERSION } from '../lib/version';

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    />
  );
}

function Row({ title, desc, children }: { title: ReactNode; desc?: ReactNode; children?: ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-row-text">
        <div className="set-row-title">{title}</div>
        {desc && <div className="set-row-desc">{desc}</div>}
      </div>
      {children !== undefined && <div className="set-row-ctl">{children}</div>}
    </div>
  );
}

function Card({ icon, title, id, children }: { icon: ReactNode; title: string; id?: string; children: ReactNode }) {
  return (
    <section className="set-card glass-thin" id={id} aria-label={title}>
      <div className="set-card-head">
        <span className="set-card-icon" aria-hidden>
          {icon}
        </span>
        <h2>{title}</h2>
      </div>
      <div className="set-card-body">{children}</div>
    </section>
  );
}

type ConfirmKind = null | 'rebuild' | 'orphans' | 'previews' | 'clear';

function importSummaryText(s: ImportSummary): string {
  const parts: string[] = [];
  if (s.favoritesAdded) parts.push(`收藏 +${s.favoritesAdded}`);
  if (s.tagsAdded) parts.push(`标签 +${s.tagsAdded}`);
  if (s.albumLinksAdded) parts.push(`相册关联 +${s.albumLinksAdded}`);
  if (s.albumsCreated) parts.push(`新建相册 ${s.albumsCreated}`);
  if (s.albumsMatched) parts.push(`复用相册 ${s.albumsMatched}`);
  if (s.viewsUpdated) parts.push(`浏览记录 ${s.viewsUpdated}`);
  return parts.length ? parts.join(' · ') : '无新增内容';
}

export function SettingsPage() {
  const mode = useApp((s) => s.caps.mode);
  const caps = useApp((s) => s.caps);
  const prefs = useApp((s) => s.prefs);
  const photos = useApp((s) => s.photos);
  const dirs = useApp((s) => s.dirs);
  const dirPerms = useApp((s) => s.dirPerms);
  const job = useApp((s) => s.job);
  const setTheme = useApp((s) => s.setTheme);
  const setGlass = useApp((s) => s.setGlass);
  const setPref = useApp((s) => s.setPref);
  const setTipsDisabled = useApp((s) => s.setTipsDisabled);
  const resetTips = useApp((s) => s.resetTips);
  const addFolder = useApp((s) => s.addFolder);
  const rescanAll = useApp((s) => s.rescanAll);
  const showTip = useApp((s) => s.showTip);
  const startMaintenance = useApp((s) => s.startMaintenance);
  const toast = useApp((s) => s.toast);
  const importMetadata = useApp((s) => s.importMetadata);
  const { inputEl, open: openImport } = useImportInput();
  const location = useLocation();

  const [report, setReport] = useState<StorageReport | null>(null);
  const [busyReport, setBusyReport] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmKind>(null);
  const [pendingImport, setPendingImport] = useState<{ plan: ImportPlan; fileName: string; fileVersion: string } | null>(null);
  const metaInputRef = useRef<HTMLInputElement>(null);

  const refreshReport = useCallback(async () => {
    setBusyReport(true);
    try {
      const r = await storageReport();
      setReport(r);
    } catch {
      /* ignore */
    } finally {
      setBusyReport(false);
    }
  }, []);

  useEffect(() => {
    void refreshReport();
  }, [refreshReport]);

  useEffect(() => {
    if (!job || job.status === 'done' || job.status === 'cancelled' || job.status === 'error') {
      void refreshReport();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.status]);

  useEffect(() => {
    if (location.hash === '#storage') {
      const t = window.setTimeout(() => {
        document.getElementById('storage')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }, 160);
      return () => window.clearTimeout(t);
    }
  }, [location.hash]);

  const activeDirs = dirs.length;
  const needPerm = dirs.filter((d) => {
    const p = dirPerms[d.id];
    return p === 'prompt' || p === 'denied' || d.invalid;
  }).length;
  const trashCount = photos.filter((p) => p.deletedAt).length;
  const tipsTotal = Object.keys(TIP_DEFS).length;

  const runRebuild = () => {
    const targets = useApp.getState().photos.filter((p) => !p.deletedAt && p.status === 'ready');
    if (!targets.length) {
      toast('没有可用于重建的照片');
      return;
    }
    void startMaintenance('重建缩略图与占位', async (ctrl, setJob) => {
      setJob({ indeterminate: false, total: targets.length, done: 0 });
      const res = await rebuildThumbnails(targets, ctrl, (p) =>
        setJob({ done: p.done, total: p.total, ok: p.ok, failed: p.failed, indeterminate: false, detail: p.detail }),
      );
      return {
        summary: `${res.cancelled ? '重建已取消' : '重建完成'}：成功 ${res.ok}，失败 ${res.failed}`,
        error: res.failed > 0 && res.ok === 0,
      };
    });
  };

  const runOrphans = () => {
    void startMaintenance('清理孤儿文件', async (_ctrl, setJob) => {
      setJob({ indeterminate: true, detail: '正在查找无记录引用的残留文件…' });
      const res = await cleanOrphans();
      return {
        summary: res.count ? `已清理 ${res.count} 个孤儿文件，释放 ${formatBytes(res.bytes)}` : '没有发现孤儿文件',
      };
    });
  };

  const runPreviews = () => {
    void startMaintenance('重新生成缺失预览', async (ctrl, setJob) => {
      setJob({ indeterminate: true, detail: '正在检查缺失的展示版…' });
      const targets = await previewTargets(useApp.getState().photos);
      if (!targets.length) return { summary: '没有缺失的展示版预览' };
      setJob({ indeterminate: false, total: targets.length, done: 0 });
      const res = await regeneratePreviews(targets, ctrl, (p) =>
        setJob({ done: p.done, total: p.total, ok: p.ok, failed: p.failed, indeterminate: false, detail: p.detail }),
      );
      return {
        summary: `${res.cancelled ? '预览生成已取消' : '预览生成完成'}：成功 ${res.ok}，失败 ${res.failed}`,
        error: res.failed > 0 && res.ok === 0,
      };
    });
  };

  const clearAllData = async () => {
    setConfirm(null);
    try {
      await db.transaction('rw', db.photos, db.dirs, db.albums, db.meta, db.blobs, async () => {
        await Promise.all([db.photos.clear(), db.dirs.clear(), db.albums.clear(), db.meta.clear(), db.blobs.clear()]);
      });
      await blobstore.clear();
      try {
        localStorage.removeItem('luma.theme');
        localStorage.removeItem('luma.palette');
        localStorage.removeItem('luma.glass');
        localStorage.removeItem('luma.liquid');
        localStorage.removeItem('luma.motion');
        localStorage.removeItem('luma.dailyTipDismissed');
      } catch {
        /* ignore */
      }
      window.location.reload();
    } catch (e: any) {
      toast('清除失败：' + (e?.message || '未知错误'), { kind: 'error' });
    }
  };

  const exportMeta = () => {
    const st = useApp.getState();
    const { file, counts } = buildMetadata(st.photos, st.albums);
    if (!counts.photos && !counts.albums) {
      toast(
        st.photos.some((p) => p.demo && !p.deletedAt)
          ? '当前只有示例照片：先添加或导入你自己的照片，再导出整理信息'
          : '还没有可导出的内容：先收藏、建相册或给照片加标签吧',
      );
      return;
    }
    downloadText(metadataFileName(), JSON.stringify(file, null, 2));
    toast(
      `已导出整理信息：${counts.photos} 张照片记录 · 收藏 ${counts.favorites} · 标签 ${counts.tags} · 相册 ${counts.albums}`,
      { duration: 4200 },
    );
  };

  const onMetaFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) {
      toast('文件过大，不像是 Keepsake 导出的整理信息', { kind: 'error' });
      return;
    }
    let text = '';
    try {
      text = await f.text();
    } catch {
      toast('读取文件失败，请重试', { kind: 'error' });
      return;
    }
    const parsed = parseMetadata(text);
    if (!parsed.ok) {
      toast(parsed.error, { kind: 'error' });
      return;
    }
    const st = useApp.getState();
    const plan = planMetadataImport(parsed.file, st.photos, st.albums);
    if (!plan.albumsToPut.length && !plan.photoPatches.length) {
      if (plan.summary.unmatchedPhotos > 0) {
        toast('文件里的照片在当前图库中都没有找到：请先重新添加文件夹或从相册导入照片，再导入这份文件', {
          kind: 'error',
          duration: 5200,
        });
      } else {
        toast('当前图库已包含这些整理信息，无需导入');
      }
      return;
    }
    setPendingImport({ plan, fileName: f.name, fileVersion: parsed.file.version });
  };

  const persistStorage = async () => {
    try {
      const ok = await navigator.storage?.persist?.();
      toast(ok ? '已开启持久化存储' : '浏览器暂未授予持久化存储');
      await refreshReport();
    } catch {
      toast('无法申请持久化存储', { kind: 'error' });
    }
  };

  const maxBytes = Math.max(1, ...(report?.buckets.map((b) => b.bytes) || [1]));
  const usagePct = report && report.quota > 0 ? Math.min(100, (report.usage / report.quota) * 100) : 0;

  const segBtn = (on: boolean, label: string, onClick: () => void) => (
    <button key={label} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={onClick}>
      {label}
    </button>
  );

  return (
    <div className={`page ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      {inputEl}
      <div className="page-inner">
        <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
          <div>
            {mode === 'mobile' ? <h1 className="m-title">设置</h1> : <h1 className="page-h1">设置</h1>}
            <div className="lib-sub">
              Keepsake v{APP_VERSION} · 本地优先 · 无账号 · 无云端
            </div>
          </div>
        </div>

        <div className="settings">
          <DailyTipCard style={{ marginBottom: 14 }} />

          <Card icon={<Database size={19} />} title="照片与导入">
            {caps.hasFS && (
              <Row
                title="文件夹"
                desc={
                  <>
                    已引用 {activeDirs} 个文件夹，只读访问、不复制原图。
                    {needPerm > 0 ? ` 其中 ${needPerm} 个需要恢复授权或重新定位。` : ''}
                  </>
                }
              >
                <Link to="/folders" className="btn btn-soft btn-sm">
                  管理文件夹
                </Link>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void addFolder()}>
                  添加文件夹
                </button>
              </Row>
            )}
            {mode === 'mobile' && (
              <>
                <Row
                  title="从相册导入"
                  desc="可随时再次导入补图：已导入的照片会按指纹自动跳过，不会重复占空间。受 Safari 限制，网页版不能在后台自动读取系统相册，每次都需要你手动点击多选。"
                >
                  <button type="button" className="btn btn-primary btn-sm" onClick={openImport} disabled={!caps.isStandalone && caps.isIOS}>
                    <ImagePlus size={15} /> 从相册导入
                  </button>
                </Row>
                <Row
                  title="省空间：只存长边 2048 展示版"
                  desc="开启后导入时只保存 2048 像素的展示版，降低本机占用与画质；原图仍在系统相册，可随时关闭后重新导入。去重指纹仍按所选原文件计算。"
                >
                  <Toggle
                    checked={prefs.saveSpace}
                    onChange={(v) => void setPref('saveSpace', v)}
                    label="省空间模式"
                  />
                </Row>
              </>
            )}
            <Row
              title="存储占用"
              desc={
                report ? (
                  <>
                    应用数据约 {formatBytes(report.blobTotal)}；浏览器估算已用 {formatBytes(report.usage)} / 配额 {formatBytes(report.quota)}。
                    {report.persisted ? ' 已开启持久化存储。' : ' 尚未开启持久化存储，浏览器在空间紧张时可能回收本地数据。'}
                  </>
                ) : (
                  '正在统计…'
                )
              }
            >
              {report && !report.persisted && (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => void persistStorage()}>
                  申请持久化存储
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refreshReport()} disabled={busyReport}>
                <RefreshCw size={14} className={busyReport ? 'spin' : ''} /> 刷新
              </button>
            </Row>
          </Card>

          <Card icon={<Palette size={19} />} title="外观">
            <Row title="深浅模式" desc="跟随系统，或手动选择浅色 / 深色；立即生效并记住选择，冷启动不闪屏。">
              <div className="seg" role="group" aria-label="深浅模式">
                {segBtn(prefs.theme === ('system' as ThemePref), '跟随系统', () => void setTheme('system'))}
                {segBtn(prefs.theme === ('light' as ThemePref), '浅色', () => void setTheme('light'))}
                {segBtn(prefs.theme === ('dark' as ThemePref), '深色', () => void setTheme('dark'))}
              </div>
            </Row>
            <div className="set-block">
              <div className="set-row-title">主题模式</div>
              <div className="set-row-desc">
                多套主题配色：同时改变主色（按钮、选中态、开关）与背景环境光，浅色 / 深色各自适配；默认「黑曜石」。
              </div>
              <div className="palette-grid" role="group" aria-label="主题模式">
                {PALETTES.map((p) => {
                  const on = prefs.palette === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`palette-opt ${on ? 'on' : ''}`}
                      aria-pressed={on}
                      title={p.hint}
                      onClick={() => void setPref('palette', p.id)}
                    >
                      <span className="palette-swatch" style={{ background: p.swatch }} aria-hidden />
                      <span className="palette-name">{p.name}</span>
                      <span className="palette-en">{p.en}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <Row
              title="液态模式"
              desc="开启后玻璃表面叠加斜向高光与更强折射，背景光斑缓慢旋转流动，界面更有「液态」感；关闭则保持静态玻璃。可与玻璃浓度自由组合。"
            >
              <Toggle checked={prefs.liquid} onChange={(v) => void setPref('liquid', v)} label="液态模式" />
            </Row>
            <Row title="玻璃浓度" desc="清透：更通透、模糊更轻；标准：默认液态玻璃；磨砂：更厚实、更易读。">
              <div className="seg" role="group" aria-label="玻璃浓度">
                {segBtn(prefs.glass === ('clear' as GlassPref), '清透', () => void setGlass('clear'))}
                {segBtn(prefs.glass === ('std' as GlassPref), '标准', () => void setGlass('std'))}
                {segBtn(prefs.glass === ('frost' as GlassPref), '磨砂', () => void setGlass('frost'))}
              </div>
            </Row>
            <Row
              title="网格密度"
              desc="舒适：更大的缩略图，按屏幕宽度自适应列数；紧凑：同屏显示更多照片，适合大屏快速浏览。只影响图库、相册、标签等照片网格。"
            >
              <div className="seg" role="group" aria-label="网格密度">
                {segBtn(prefs.gridDensity === 'comfy', '舒适', () => void setPref('gridDensity', 'comfy'))}
                {segBtn(prefs.gridDensity === 'compact', '紧凑', () => void setPref('gridDensity', 'compact'))}
              </div>
            </Row>
            <Row
              title="幻灯片间隔"
              desc="在查看器里开始幻灯片放映后，每张照片停留的时间；放映时按 P 或点「暂停」可随时停下，手动切换也会自动暂停。"
            >
              <div className="seg" role="group" aria-label="幻灯片间隔">
                {segBtn(prefs.slideshowSec === 3, '3 秒', () => void setPref('slideshowSec', 3))}
                {segBtn(prefs.slideshowSec === 5, '5 秒', () => void setPref('slideshowSec', 5))}
                {segBtn(prefs.slideshowSec === 8, '8 秒', () => void setPref('slideshowSec', 8))}
              </div>
            </Row>
            <Row title="界面动效" desc="控制转场、共享元素动画、背景漂移与液态模式的光斑流动；系统开启“减弱动态效果”时始终自动关闭。">
              <Toggle checked={prefs.motion} onChange={(v) => void setPref('motion', v)} label="界面动效" />
            </Row>
          </Card>

          <Card icon={<Lightbulb size={19} />} title="提示与使用说明">
            <Row
              title="情境提示"
              desc={`进入查看器、整理模式、重复照片、时光机、存储体检等场景时，首次显示一次操作提示；一次只显示一条，可随时关闭。已读 ${prefs.tipsSeen.length} / ${tipsTotal}。`}
            >
              <Toggle
                checked={!prefs.tipsDisabled}
                onChange={(v) => void setTipsDisabled(!v)}
                label="情境提示开关"
              />
            </Row>
            <Row title="重置情境提示" desc="清除“已关闭 / 已读”的记录，下次进入对应功能时会再次出现提示。">
              <button type="button" className="btn btn-soft btn-sm" onClick={() => void resetTips()}>
                重新显示已关闭提示
              </button>
            </Row>
            <Row title="使用说明" desc="离线可读：快速上手、手势与快捷键、功能说明、回收站规则、无备份说明与常见问题。">
              <Link to="/help" className="btn btn-soft btn-sm">
                <CircleHelp size={15} /> 打开使用说明
              </Link>
            </Row>
          </Card>

          <Card icon={<ArchiveRestore size={19} />} title="整理成果备份">
            <Row
              title="导出整理信息"
              desc="把收藏、相册、标签与浏览记录导出为一个 JSON 文件（不包含照片、缩略图或外观设置）。清空浏览器数据、换设备或重装前先导出一份。"
            >
              <button type="button" className="btn btn-soft btn-sm" onClick={exportMeta}>
                <Download size={15} /> 导出 JSON
              </button>
            </Row>
            <Row
              title="导入整理信息"
              desc="选择之前导出的 JSON 文件，按照片指纹把收藏、相册与标签合并回当前图库；只增不减，不会覆盖现有整理结果。照片本体需先重新添加文件夹或从相册导入。"
            >
              <button type="button" className="btn btn-soft btn-sm" onClick={() => metaInputRef.current?.click()}>
                <Upload size={15} /> 选择 JSON 文件
              </button>
              <input
                ref={metaInputRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => void onMetaFile(e)}
                aria-label="选择整理信息文件"
              />
            </Row>
            <p className="set-note">
              文件是纯文本 JSON，可自行查看与留存，不含照片内容与文件路径；回收站与删除状态、外观设置不参与导出。导入按字节指纹匹配照片，重新导入照片后（即使顺序、位置变化）也能正确恢复。
            </p>
          </Card>

          <Card icon={<Wrench size={19} />} title="存储体检与维护" id="storage">
            <div className="storage-overview">
              <div className="storage-top">
                <div>
                  <div className="storage-big">{formatBytes(report?.blobTotal || 0)}</div>
                  <div className="muted small">应用内数据合计（索引、缩略图、预览、导入副本与回收站）</div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refreshReport()} disabled={busyReport}>
                  <RefreshCw size={14} className={busyReport ? 'spin' : ''} /> 重新统计
                </button>
              </div>
              {report && (
                <>
                  <div className="storage-quota">
                    <div className="storage-quota-row">
                      <span>浏览器配额：已用 {formatBytes(report.usage)} / {formatBytes(report.quota)}</span>
                      <span className="muted small">{report.quota > 0 ? `${usagePct.toFixed(1)}%` : '—'}</span>
                    </div>
                    <div className="storage-track">
                      <div className="storage-fill quota" style={{ width: `${Math.max(usagePct > 0 ? 1.5 : 0, usagePct)}%` }} />
                    </div>
                    <div className="muted small" style={{ marginTop: 4 }}>
                      {report.persisted ? '持久化存储：已开启' : '持久化存储：未开启'} · 统计仅针对本机浏览器存储，不含硬盘照片原文件
                    </div>
                  </div>
                  <div className="storage-bars">
                    {report.buckets.map((b) => (
                      <div key={b.key} className="storage-row">
                        <div className="storage-label">
                          <span>{b.label}</span>
                          <span className="storage-val">
                            {formatBytes(b.bytes)} · {b.count} 个文件
                          </span>
                        </div>
                        <div className="storage-track">
                          <div
                            className={`storage-fill ${b.key}`}
                            style={{ width: `${b.bytes > 0 ? Math.max(2, (b.bytes / maxBytes) * 100) : 0}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <div className="maint-actions">
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setConfirm('rebuild')}>
                  重建缩略图与占位
                </button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setConfirm('orphans')}>
                  清理孤儿文件{report?.orphanCount ? `（${report.orphanCount}）` : ''}
                </button>
                <button type="button" className="btn btn-soft btn-sm" onClick={() => setConfirm('previews')}>
                  重新生成缺失预览
                </button>
                {caps.hasFS && (
                  <button type="button" className="btn btn-soft btn-sm" disabled={!dirs.length} onClick={() => void rescanAll(false)}>
                    重新扫描文件夹
                  </button>
                )}
              </div>
              <p className="set-note">
                所有维护操作只处理应用内的缩略图、占位、预览缓存与孤儿文件，<b>绝不触碰硬盘原图与系统相册</b>；运行中可随时暂停或取消，不会阻塞浏览。
              </p>
            </div>
          </Card>

          <Card icon={<Trash2 size={19} />} title="回收站">
            <Row
              title={`回收站（当前 ${trashCount} 张）`}
              desc="删除的照片先移入回收站并保留 30 天，到期自动彻底清理；也支持随时还原或手动清空。自动清理会在应用启动、回到前台或打开回收站时检查，只清理应用内数据。"
            >
              <Link to="/trash" className="btn btn-soft btn-sm">
                打开回收站
              </Link>
            </Row>
          </Card>

          <Card icon={<ShieldCheck size={19} />} title="隐私与数据">
            <ul className="set-list">
              <li>无网络上传、无统计埋点、无第三方字体或外部脚本；加载完成后除同源更新检查外不发起任何网络请求。</li>
              <li>照片与元数据只保存在这台设备的浏览器存储中；电脑端引用硬盘原文件，不复制；iPhone 端保存导入副本，系统相册原图不动。</li>
              <li>
                <b>本应用没有自动备份。</b>清除站点数据、卸载主屏 App 或更换域名 / 地址，都会丢失收藏、相册、标签、浏览记录、缩略图与导入副本；可先用上方「整理成果备份」导出 JSON 手动保存整理信息。
              </li>
              <li>
                丢失后：电脑端可重新添加文件夹扫描恢复照片本体，iPhone 可重新从相册导入恢复照片本体；随后导入之前导出的 JSON，即可按指纹恢复收藏、相册、标签与浏览记录。
              </li>
              <li>更换域名（或端口）等于更换数据源：浏览器会把它视为全新的空白图库。</li>
            </ul>
            <div className="set-warn">
              <AlertTriangle size={16} />
              <span>清除全部应用数据会把索引、目录授权、收藏、相册、标签、设置与缓存一并删除，且无法恢复。硬盘原图与系统相册不受影响。</span>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirm('clear')}>
                <Trash2 size={15} /> 清除全部应用数据
              </button>
            </div>
          </Card>

          <Card icon={<Info size={19} />} title="版本与安装">
            <Row title="版本" desc={`Keepsake v${APP_VERSION}（V1 定稿 · 本地优先静态 PWA · 作者：${APP_AUTHOR}）`} />
            <Row
              title="运行模式"
              desc={
                caps.mode === 'pc'
                  ? '电脑端 · 目录引用模式（只读访问硬盘文件夹，不复制原图）'
                  : caps.mobilePreview
                    ? '移动版界面预览（电脑浏览器中模拟 iPhone 主屏 App）'
                    : 'iPhone · 主屏 App 模式（导入副本，数据仅保存在主屏 App 内）'
              }
            />
            <Row
              title="安装状态"
              desc={
                caps.isStandalone
                  ? '正在以独立应用方式运行（无地址栏），可离线打开。'
                  : '当前在浏览器标签页中运行。在 Edge / Chrome 地址栏右侧或菜单中选择“安装 Keepsake / 将此站点作为应用安装”，即可离线作为桌面应用使用。'
              }
            />
            <Row title="网络与隐私" desc="图片处理、缩略图、指纹计算全部在本机完成；联网只用于加载或更新应用壳。" />
            <Row title="图标与反馈" desc="公开静态托管只分发应用壳，不设后端，不上传照片和元数据；本版本不含联网帮助中心与用户反馈。" />
          </Card>
        </div>
      </div>

      {confirm === 'rebuild' && (
        <ConfirmDialog
          title="重建缩略图与占位"
          confirmLabel="开始重建"
          message={
            <>
              将重新读取照片来源，为图库中 {photos.filter((p) => !p.deletedAt && p.status === 'ready').length} 张照片重新生成缩略图、ThumbHash 占位与主色，覆盖应用内缓存。<br />
              只读取来源文件，<b>不会修改原图</b>；过程中可暂停或取消。
            </>
          }
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            runRebuild();
          }}
        />
      )}

      {confirm === 'orphans' && (
        <ConfirmDialog
          title="清理孤儿文件"
          confirmLabel="清理"
          message={
            <>
              将清理应用存储中没有任何照片记录引用的残留文件（例如中断的导入、被替换的旧缩略图）
              {report ? `，当前共 ${report.orphanCount} 个、约 ${formatBytes(report.orphanBytes)}` : ''}。<br />
              只删除应用内存储中的孤儿文件，不会影响正常照片与硬盘原图、系统相册。
            </>
          }
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            runOrphans();
          }}
        />
      )}

      {confirm === 'previews' && (
        <ConfirmDialog
          title="重新生成缺失预览"
          confirmLabel="开始生成"
          message={
            <>
              将为 HEIC、超大图或缓存缺失的照片重新生成 2048 像素展示版预览（按需逐张处理，可暂停或取消）。<br />
              只写入应用内预览缓存，不修改原图。
            </>
          }
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            runPreviews();
          }}
        />
      )}

      {confirm === 'clear' && (
        <ConfirmDialog
          title="清除全部应用数据"
          danger
          confirmLabel="全部清除并重启"
          message={
            <>
              此操作不可恢复：会删除全部索引、目录授权、收藏、相册、标签、设置、缩略图、预览缓存与导入副本，然后重新加载应用。
              <br />
              硬盘上的照片原图与系统相册<b>不受影响</b>，可重新添加文件夹或从相册导入恢复照片本体，但整理信息需要重新建立。
            </>
          }
          onCancel={() => setConfirm(null)}
          onConfirm={() => void clearAllData()}
        />
      )}

      {pendingImport && (() => {
        const sm = pendingImport.plan.summary;
        const total = sm.matchedPhotos + sm.unmatchedPhotos;
        return (
          <ConfirmDialog
            title="导入整理信息"
            confirmLabel="合并导入"
            message={
              <>
                <p style={{ margin: '0 0 8px' }}>
                  来自文件 <b>{pendingImport.fileName}</b>
                  {pendingImport.fileVersion ? `（导出自 Keepsake v${pendingImport.fileVersion}）` : ''}：
                </p>
                <ul style={{ margin: '0 0 8px', paddingLeft: 18, lineHeight: 1.85 }}>
                  {sm.favoritesAdded > 0 && <li>收藏 +{sm.favoritesAdded} 张</li>}
                  {sm.tagsAdded > 0 && <li>标签关联 +{sm.tagsAdded} 个</li>}
                  {(sm.albumsCreated > 0 || sm.albumsMatched > 0) && (
                    <li>
                      相册：新建 {sm.albumsCreated} 个{sm.albumsMatched > 0 ? ` · 复用已有 ${sm.albumsMatched} 个` : ''}
                    </li>
                  )}
                  {sm.albumLinksAdded > 0 && <li>照片加入相册 +{sm.albumLinksAdded} 处</li>}
                  {sm.viewsUpdated > 0 && <li>浏览记录更新 {sm.viewsUpdated} 张</li>}
                </ul>
                <p style={{ margin: '0 0 6px' }}>
                  按指纹匹配到 <b>{sm.matchedPhotos}</b> / {total} 张照片；
                  {sm.unmatchedPhotos > 0
                    ? `另有 ${sm.unmatchedPhotos} 张暂未在当前图库中找到，重新添加文件夹或导入对应照片后可再次导入补齐。`
                    : '全部匹配成功。'}
                </p>
                <p style={{ margin: 0 }}>
                  只增不减：不会移除现有收藏、标签、相册或相册里的照片，也不会改动任何照片文件。
                </p>
                {pendingImport.plan.warnings.map((w, i) => (
                  <p key={i} style={{ margin: '6px 0 0', color: 'var(--text-3)' }}>
                    提示：{w}
                  </p>
                ))}
              </>
            }
            onCancel={() => setPendingImport(null)}
            onConfirm={() => {
              const p = pendingImport;
              setPendingImport(null);
              void importMetadata(p.plan)
                .then(() => {
                  toast(`已恢复整理信息：${importSummaryText(p.plan.summary)}（匹配 ${p.plan.summary.matchedPhotos} 张照片）`, {
                    duration: 5200,
                  });
                })
                .catch((err: any) => {
                  toast('导入失败：' + (err?.message || '未知错误'), { kind: 'error' });
                });
            }}
          />
        );
      })()}
    </div>
  );
}
