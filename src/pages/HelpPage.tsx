import {
  Album as AlbumIcon,
  BookOpen,
  Clock,
  Copy,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Palette,
  Search,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DailyTipCard } from '../components/Bits';
import { APP_AUTHOR, APP_VERSION } from '../lib/version';
import { useApp } from '../store/useApp';

function Section({ id, icon, title, children }: { id: string; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="help-section glass-thin" id={id} aria-label={title}>
      <h2 className="help-h2">
        <span className="help-h2-icon" aria-hidden>
          {icon}
        </span>
        {title}
      </h2>
      <div className="help-body">{children}</div>
    </section>
  );
}

const SHORTCUTS: Array<[string, string]> = [
  ['← / →', '查看上一张 / 下一张（缩放超过 100% 时不切换，先退出缩放）'],
  ['F', '收藏 / 取消收藏当前照片'],
  ['I', '打开或关闭信息面板'],
  ['P', '开始 / 暂停幻灯片放映（按当前列表循环）'],
  ['Delete / Backspace', '把当前照片移入回收站（可撤销；整理模式下为删除并看下一张）'],
  ['J', '整理模式：保留当前照片并看下一张'],
  ['K', '整理模式：把当前照片移入回收站并看下一张'],
  ['Esc', '关闭弹窗 / 退出整理模式 / 关闭查看器'],
  ['Ctrl / Cmd + A', '选择模式下全选当前列表'],
  ['/', '聚焦顶栏搜索框'],
  ['?', '关闭查看器并打开本使用说明'],
];

const TOC: Array<[string, string]> = [
  ['about', '项目介绍'],
  ['start', '快速上手'],
  ['browse', '浏览与手势'],
  ['keys', '键盘快捷键'],
  ['organize', '整理模式与回收站'],
  ['library', '相册 · 标签 · 搜索 · 重复照片'],
  ['memory', '那年今日与时光机'],
  ['look', '外观：主题 · 液态模式 · 玻璃'],
  ['storage', '存储体检与维护'],
  ['privacy', '数据与隐私'],
  ['faq', '常见问题'],
];

const APP_PALETTE_NAMES = '黑曜石（Obsidian，默认）、极光（Aurora）、落日（Sunset）、深海（Ocean）、樱粉（Sakura）、森野（Forest）、石墨（Graphite）';

export function HelpPage() {
  const mode = useApp((s) => s.caps.mode);
  const caps = useApp((s) => s.caps);

  const modeLabel =
    caps.mode === 'pc'
      ? '电脑端 · 目录引用模式'
      : caps.mobilePreview
        ? '移动版界面预览'
        : 'iPhone · 主屏 App 模式';

  useEffect(() => {
    window.scrollTo?.({ top: 0 });
  }, []);

  return (
    <div className={`page help ${mode === 'mobile' ? 'page-mobile' : ''}`}>
      <div className="page-inner">
        <div className={`lib-head ${mode === 'mobile' ? 'm-header' : ''}`}>
          <div className="help-title-wrap">
            <div className="help-badge" aria-hidden>
              <BookOpen size={22} />
            </div>
            <div>
              <h1 className={mode === 'mobile' ? 'm-title' : 'page-h1'}>使用说明</h1>
              <div className="lib-sub">
                Keepsake v{APP_VERSION} · 作者 {APP_AUTHOR} · 完全离线可读 · 本地优先、无账号、无云端、无备份
              </div>
            </div>
          </div>
          <div className="lib-actions">
            <Link to="/settings" className="btn btn-soft btn-sm">
              前往设置
            </Link>
            <Link to="/" className="btn btn-ghost btn-sm">
              回到图库
            </Link>
          </div>
        </div>

        <DailyTipCard style={{ marginBottom: 14 }} />

        <nav className="help-toc glass-thin" aria-label="目录">
          {TOC.map(([id, label], i) => (
            <a key={id} href={`#${id}`} className="help-toc-link">
              <span className="help-toc-num">{i + 1}</span>
              {label}
            </a>
          ))}
        </nav>

        <Section id="about" icon={<Sparkles size={18} />} title="项目介绍">
          <p className="help-about-lead">
            <b>Keepsake</b> 是一款<b>本地优先、纯前端、液态玻璃风格</b>的照片图库：电脑端以只读方式引用硬盘文件夹里的照片，iPhone 端从系统相册导入副本，两端各自独立运行——没有服务器、没有账号、没有上传，也没有云同步。
          </p>
          <p>
            Keepsake 希望把“浏览与整理自己的照片”做成一件轻量而顺手的事：按拍摄日期倒序的时间线、那年今日、时光机、相册 / 标签 / 搜索、整理模式（电脑 <kbd>J</kbd> / <kbd>K</kbd>，手机左右滑）、幻灯片放映、照片右键菜单、重复照片对比与一键去重、保留 30 天的回收站、存储体检与维护，以及深浅模式、七套主题配色、液态模式、玻璃浓度与网格密度等外观选项。照片解码、指纹计算、缩略图与预览生成全部在本机完成，安装后离线也能正常使用。
          </p>
          <div className="help-meta">
            <div className="help-meta-item">
              <div className="help-meta-k">作者</div>
              <div className="help-meta-v">{APP_AUTHOR}</div>
            </div>
            <div className="help-meta-item">
              <div className="help-meta-k">版本</div>
              <div className="help-meta-v">
                v{APP_VERSION} <small>V1 定稿</small>
              </div>
            </div>
            <div className="help-meta-item">
              <div className="help-meta-k">形态</div>
              <div className="help-meta-v">本地优先静态 PWA</div>
            </div>
            <div className="help-meta-item">
              <div className="help-meta-k">当前运行</div>
              <div className="help-meta-v">{modeLabel}</div>
            </div>
          </div>
        </Section>

        <Section id="start" icon={<FolderOpen size={18} />} title="快速上手">
          <div className="help-grid">
            <div className="help-card">
              <h3>
                <span className="help-chip">电脑端</span> 引用硬盘文件夹
              </h3>
              <ol>
                <li>点击顶栏或图库空状态里的「添加文件夹」，选择一个存放照片的文件夹，并允许浏览器以只读方式访问。</li>
                <li>Keepsake 会扫描其中的 JPG / PNG / WebP / HEIC，提取拍摄时间、相机参数，并生成缩略图与占位图。<b>不会复制照片原文件，也不会修改或删除硬盘上的任何文件。</b></li>
                <li>把 Keepsake 安装为桌面应用（Edge / Chrome 地址栏右侧的“安装”图标），从桌面或开始菜单以独立窗口打开，即可离线使用。</li>
                <li>浏览器重启后，目录授权可能需要一次点击：到「文件夹」页点「恢复访问」，授权后自动增量扫描；文件夹被移动或改名时用「重新定位」。</li>
              </ol>
            </div>
            <div className="help-card">
              <h3>
                <span className="help-chip">iPhone 端</span> 添加主屏并从主屏打开
              </h3>
              <ol>
                <li>用 Safari 打开 Keepsake，点击底部 <b>分享</b> 按钮，选择 <b>添加到主屏幕</b>，再点右上角 <b>添加</b>。</li>
                <li>回到主屏幕，<b>从 Keepsake 图标打开</b>。如果仍在 Safari 标签页里，页面只显示安装引导，不提供导入按钮——因为标签页与主屏 App 的存储相互隔离，在标签页里导入的数据无法带过去。</li>
                <li>在主屏 App 内点击「从相册导入」，在系统选择器中手动多选照片。Safari 不允许网页后台自动读取整个相册。</li>
                <li>导入的照片会保存一份应用内副本（原图仍在系统相册）；再次导入时，相同内容会自动跳过，不会重复占空间。</li>
              </ol>
            </div>
          </div>
          <p className="help-p">
            <b>两端相互独立：</b>电脑端与 iPhone 端各自维护自己的图库，没有服务器、没有账号，也没有同步与备份。两端唯一的共同点是都可以从同一份本地照片出发，各自建立索引与整理信息。
          </p>
        </Section>

        <Section id="browse" icon={<ImageIcon size={18} />} title="浏览与手势">
          <ul className="help-list">
            <li>
              <b>时间线：</b>照片按拍摄日期倒序分组，每一天一个日期标题；滚动时顶部会吸顶显示当前日期与张数。缩略图未加载前先显示由 ThumbHash 解码的模糊占位，加载完成后淡入，不跳动。
            </li>
            <li>
              <b>按年月快速跳转：</b>电脑端用顶栏右侧的「年月跳转」；手机端按住屏幕右侧的细长月份索引上下滑动，气泡会显示当前月份并实时定位。
            </li>
            <li>
              <b>多选：</b>电脑端点「选择」进入多选，之后单击切换选中，按住 Shift 单击可选中区间，在空白处按住拖动可以框选；手机端长按任意一张照片进入多选，或点页头的选择按钮。多选栏可以批量收藏 / 取消收藏、加入相册、打标签或移入回收站。
            </li>
            <li>
              <b>右键菜单（电脑端）：</b>在缩略图上单击右键，可快速查看大图、收藏、加入相册 / 打标签、复制文件名或移入回收站。
            </li>
            <li>
              <b>查看器手势：</b>左右滑动切换上一张 / 下一张；双击或双指捏合放大到 2.5 倍（再次双击还原）；放大后可单指拖动平移；向下滑动关闭查看器。底部工具条与顶栏在 2.5 秒无操作后自动隐藏，轻点或移动指针即可再次唤出。
            </li>
            <li>
              <b>幻灯片放映：</b>在查看器底部点「放映」（或按 <kbd>P</kbd>），会按设定间隔循环播放当前列表；期间工具条自动隐藏，移动鼠标或轻点屏幕可唤出。按 P、点「暂停」、手动切图、双击缩放或打开「更多」都会自动停下。间隔可在 设置 → 外观 → 幻灯片间隔 里选 3 / 5 / 8 秒。
            </li>
            <li>
              <b>共享元素转场：</b>点开照片时，缩略图会平滑放大为查看器中的大图；若系统开启“减弱动态效果”或在设置里关闭了界面动效，则改为直接打开并缩放淡入。
            </li>
          </ul>
        </Section>

        <Section id="keys" icon={<Keyboard size={18} />} title="键盘快捷键（电脑端）">
          <div className="help-keys">
            {SHORTCUTS.map(([key, desc]) => (
              <div key={key} className="help-key-row">
                <span className="help-key">
                  <kbd>{key}</kbd>
                </span>
                <span>{desc}</span>
              </div>
            ))}
          </div>
          <p className="help-p muted small">在输入框内输入时，快捷键不会触发；打开弹窗时 Esc 优先关闭弹窗。</p>
        </Section>

        <Section id="organize" icon={<Layers size={18} />} title="整理模式与回收站">
          <div className="help-grid">
            <div className="help-card">
              <h3>整理模式</h3>
              <p>适合快速逐张筛选一次拍摄或一段旅程的照片：</p>
              <ul>
                <li>
                  <b>电脑端：</b>按 <kbd>J</kbd> 保留并看下一张，按 <kbd>K</kbd> 移入回收站并看下一张，按 <kbd>Esc</kbd> 退出。
                </li>
                <li>
                  <b>手机端：</b>右滑保留，左滑删除。
                </li>
                <li>每次删除都可以点「撤销」还原到原位置与原始顺序；工具栏会显示 保留 X · 移除 Y · 当前序号。</li>
                <li>整理模式只移动应用内的记录，<b>绝不删除硬盘原图或系统相册中的照片</b>。</li>
              </ul>
            </div>
            <div className="help-card">
              <h3>回收站规则</h3>
              <ul>
                <li>移入回收站的照片保留 <b>30 天</b>，期间可随时点「还原」回到图库，原有的收藏、相册归属与标签一并保留。</li>
                <li>到期后自动彻底清理：应用启动、回到前台、打开回收站时都会检查一次；也可以手动「清空回收站」。</li>
                <li>
                  <b>彻底清理只删除应用内数据：</b>记录、缩略图、预览与导入副本。电脑端硬盘原图与 iPhone 系统相册不受影响，但该照片的收藏、相册、标签与浏览记录会一并消失。
                </li>
                <li>回收站页右上角的「模拟到期」仅用于验收测试 30 天自动清理逻辑：它会把回收站内项目的删除时间调早 31 天，再触发到期清理。</li>
              </ul>
            </div>
          </div>
        </Section>

        <Section id="library" icon={<AlbumIcon size={18} />} title="相册 · 标签 · 搜索 · 重复照片">
          <ul className="help-list">
            <li>
              <b>相册：</b>在相册页新建；封面自动选用相册里拍摄时间最新的一张。在图库多选后点「加入相册」，或在查看器「更多」里逐张加入。在相册详情页多选后可以把某一张「设为封面」，或「从相册移除」；删除相册不会删除照片。
            </li>
            <li>
              <b>标签：</b>在查看器「更多」或多选后「打标签」里添加，支持一次输入多个（用逗号分隔），也可以点选已有标签。标签页可重命名（同名标签会自动合并）或删除标签（只移除标签本身）。
            </li>
            <li>
              <b>搜索与筛选：</b>顶栏搜索框（或按 <kbd>/</kbd>）输入关键词，匹配文件名、相册名与标签；搜索页还能按收藏、相册、标签与起止日期组合筛选，所有条件都会写进地址栏，刷新或分享地址后仍然有效。
            </li>
            <li>
              <b>重复照片：</b>按 SHA-256 指纹找出<b>字节级完全相同</b>的照片。每组默认建议保留分辨率更高、文件更大、拍摄更早的那一份，也可以点选其他照片改为保留；确认后其余的照片移入回收站（30 天内可还原）。右上角「一键应用全部建议」会按默认建议批量处理所有分组；点「对比」或缩略图可以并排、滑动擦除或放大比对。
            </li>
            <li>
              <b>收藏：</b>在查看器点爱心或按 <kbd>F</kbd>；也可以在图库、相册或标签页进入多选后批量「收藏 / 取消收藏」；电脑端还可在缩略图上右键收藏。侧边栏的「收藏」页集中展示所有已收藏的照片。
            </li>
          </ul>
        </Section>

        <Section id="memory" icon={<Shuffle size={18} />} title="那年今日与时光机">
          <ul className="help-list">
            <li>
              <b>那年今日：</b>图库页顶部会显示往年“今天”拍摄的照片（最多 8 张缩略图，多余的可点 +N 查看），点击即可进入查看器浏览全部。
            </li>
            <li>
              <b>时光机：</b>点图库页的「时光机」随机翻出一张旧照片。它按“多久没看过”加权：从未看过的权重最高，30 天内看过的会被排除；若图库里所有照片 30 天内都看过，则退化为全库随机。「再来一张」换一张，「看大图」在查看器打开，「整理这张」直接进入整理模式。
            </li>
            <li>查看器会记录每张照片的浏览次数与最近一次查看时间，这些记录只保存在本机，用于时光机加权与信息面板展示。</li>
          </ul>
        </Section>

        <Section id="look" icon={<Palette size={18} />} title="外观：主题 · 液态模式 · 玻璃">
          <ul className="help-list">
            <li>
              <b>深浅模式：</b>跟随系统 / 浅色 / 深色。选择会立即生效并写入本地镜像，下次冷启动在首屏渲染前应用，不闪屏。
            </li>
            <li>
              <b>主题模式：</b>共七套主题配色——{APP_PALETTE_NAMES}。切换主题会同时改变主色（按钮、开关、选中态、链接）与背景环境光的色调，浅色与深色各有独立配色；切换立即生效并记住选择。
            </li>
            <li>
              <b>液态模式：</b>开启后，玻璃表面叠加斜向高光与更强的背景折射，背后出现缓慢旋转、漂移的流动光斑，界面更有“液态”感；关闭则保持静态玻璃。液态模式可与任意玻璃浓度、任意主题自由组合；关闭界面动效或系统开启“减弱动态效果”时，光斑保留但静止不动。
            </li>
            <li>
              <b>玻璃浓度：</b>清透（模糊更轻、背景更透）、标准（默认液态玻璃）、磨砂（更厚实、文字更易读）。三档随主题不同而各自适配。
            </li>
            <li>
              <b>网格密度：</b>舒适（更大的缩略图，按屏幕宽度自适应列数）或紧凑（同屏显示更多照片，手机端 3 列变 4 列），适合大屏或快速浏览时切换。
            </li>
            <li>
              <b>幻灯片间隔：</b>设置查看器里幻灯片放映时每张照片的停留时间（3 / 5 / 8 秒）。
            </li>
            <li>
              <b>降级与无障碍：</b>浏览器不支持 backdrop-filter 或系统开启“降低透明度”时，玻璃层自动替换为接近不透明的纯色底；系统开启“减弱动态效果”或在设置中关闭界面动效时，转场、漂移、光斑流动与平滑滚动都会被关闭。
            </li>
            <li>查看器打开时，应用背景的极光会染上当前照片的主色，退出后恢复当前主题的环境光。</li>
          </ul>
        </Section>

        <Section id="storage" icon={<Wrench size={18} />} title="存储体检与维护">
          <p className="help-p">
            在 <Link to="/settings#storage" className="help-link">设置 → 存储体检与维护</Link> 可以看到应用内数据的总占用、浏览器配额的用量，以及原图 / 预览 / 缩略图 / 回收站 / 孤儿文件各自的体积与数量。
          </p>
          <ul className="help-list">
            <li>
              <b>重建缩略图与占位：</b>重新读取来源文件，为所有正常照片重新生成缩略图、ThumbHash 与主色。只读取来源，不修改原图。
            </li>
            <li>
              <b>清理孤儿文件：</b>删除应用存储中没有任何照片记录引用的残留文件（例如中断的导入或被替换的旧缩略图）。
            </li>
            <li>
              <b>重新生成缺失预览：</b>为 HEIC、超大图（长边超过 2800 像素）或缓存缺失的照片重新生成 2048 像素展示版。
            </li>
            <li>
              <b>持久化存储：</b>如果浏览器尚未授予持久化存储，可点「申请持久化存储」，降低空间紧张时本地数据被回收的风险。
            </li>
            <li>所有维护任务都在后台逐张处理，底部任务条可以暂停、继续或取消，不会阻塞浏览；取消后已生成的部分文件仍可用，未完成的会在下次按需重建。</li>
          </ul>
        </Section>

        <Section id="privacy" icon={<ShieldCheck size={18} />} title="数据与隐私">
          <ul className="help-list">
            <li>
              <b>本地优先：</b>照片解码、指纹计算、缩略图与预览生成全部在本机完成；没有账号、没有统计埋点、没有第三方字体或外部脚本，也不会上传照片或元数据。
            </li>
            <li>
              <b>电脑端</b>只保存目录句柄、索引、缩略图与预览缓存，照片本体始终留在你的硬盘上；<b>iPhone 端</b>保存导入副本与缓存，系统相册里的原图不会被改动。
            </li>
            <li>
              <b>本应用没有备份，也没有云同步。</b>清除站点数据、卸载主屏 App、更换域名或端口（例如从 localhost:5273 换到另一个地址），浏览器都会把它视为全新的空白图库，收藏、相册、标签、浏览记录、缩略图与导入副本都会丢失且无法恢复。
            </li>
            <li>
              <b>丢失之后：</b>电脑端可以重新添加文件夹扫描恢复照片本体；iPhone 可以重新从相册导入恢复照片本体——但收藏、相册与标签需要重新整理。
            </li>
            <li>
              设置页的「清除全部应用数据」会删除索引、目录授权、收藏、相册、标签、设置与所有缓存，然后重启应用；硬盘原图与系统相册不受影响。
            </li>
          </ul>
          <div className="help-callout">
            <b>请记住：</b>Keepsake 是浏览与整理工具，不是备份工具。重要的照片请保留在硬盘或系统相册，并另行做好备份。
          </div>
        </Section>

        <Section id="faq" icon={<Clock size={18} />} title="常见问题">
          <dl className="help-faq">
            <dt>为什么有些 iPhone 照片显示“无法解码”？</dt>
            <dd>
              HEIC 依赖浏览器内置的 HEIC 解码能力；当浏览器无法直接解码时，Keepsake 会按需加载自带的 HEIC 解码器转换。若仍失败，该照片会被标记为“无法解码”，但不影响其他照片；可以稍后在存储体检里尝试「重新生成缺失预览」。
            </dd>
            <dt>重启浏览器后，电脑端的照片为什么打不开了？</dt>
            <dd>
              出于安全原因，浏览器重启后会收回对本地文件夹的访问权限。到「文件夹」页点击「恢复访问」，或在查看器的错误卡片上点「恢复访问」，授权后即可继续浏览并自动增量扫描。
            </dd>
            <dt>照片显示“文件不可用 / 已失联”怎么办？</dt>
            <dd>
              说明硬盘上的原文件被移动、改名、删除，或外接硬盘没有连接。重新连接后点「重新扫描文件夹」；若整个文件夹被移动，到「文件夹」页用「重新定位」选择新位置，Keepsake 会按相对路径与指纹自动重新关联。
            </dd>
            <dt>导入时提示空间不足？</dt>
            <dd>可以先在设置页清理回收站或孤儿文件；iPhone 端还可在设置里开启「省空间：只存长边 2048 展示版」，减少每张导入副本的体积。</dd>
            <dt>同一个文件夹能重复添加吗？</dt>
            <dd>可以，但同名文件夹会被拒绝。重新扫描使用「重新扫描」按钮即可；相同指纹的文件不会重复创建记录，被移动的文件会自动更新路径。</dd>
            <dt>为什么有些照片导入后没有出现在图库里？</dt>
            <dd>
              如果文件内容（SHA-256 指纹）与图库中已有的照片完全相同，导入时会自动跳过，避免重复占空间；被移入回收站的照片也仍占用指纹，还原即可。
            </dd>
            <dt>删除照片会删除硬盘上的原图或系统相册吗？</dt>
            <dd>
              <b>不会。</b>无论是移入回收站、彻底删除、清空回收站还是删除文件夹，都只处理应用内的索引、缩略图、预览与导入副本；硬盘原图与系统相册始终不受影响。
            </dd>
            <dt>怎么完全卸载 Keepsake？</dt>
            <dd>
              电脑端：在设置页点「清除全部应用数据」，再从浏览器卸载桌面应用；iPhone 端：长按主屏幕上的 Keepsake 图标删除 App（或清除站点数据）。两者都只会删除应用内数据。
            </dd>
          </dl>
        </Section>

        <footer className="help-foot glass-thin">
          <div>
            <div className="help-foot-title">Keepsake v{APP_VERSION}</div>
            <div className="muted small">
              作者：{APP_AUTHOR} · V1 定稿 · 本地优先静态 PWA · {modeLabel}
            </div>
          </div>
          <div className="help-foot-links">
            <Link to="/settings#storage" className="btn btn-soft btn-sm">
              <HardDrive size={14} /> 存储体检
            </Link>
            <Link to="/trash" className="btn btn-soft btn-sm">
              <Trash2 size={14} /> 回收站
            </Link>
            <Link to="/duplicates" className="btn btn-soft btn-sm">
              <Copy size={14} /> 重复照片
            </Link>
            <Link to="/search" className="btn btn-soft btn-sm">
              <Search size={14} /> 搜索
            </Link>
            <Link to="/" className="btn btn-primary btn-sm">
              开始浏览
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
