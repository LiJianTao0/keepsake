export type PhotoSource = 'dir' | 'import';
export type PhotoStatus = 'ready' | 'missing' | 'error';

export interface Photo {
  id: string;
  source: PhotoSource;
  /** 字节级指纹：SHA-256(size + 首64KB + 末64KB) */
  hash: string;
  fileName: string;
  relPath?: string;
  dirId?: string;
  blobKey?: string;
  thumbKey?: string;
  previewKey?: string;
  mime: string;
  size: number;
  fileLastModified?: number;
  width: number;
  height: number;
  orientation?: number;
  dateTaken: number;
  dateAdded: number;
  importedAt?: number;
  camera?: string;
  lens?: string;
  fNumber?: string;
  exposureTime?: string;
  iso?: number;
  focalLength?: string;
  gps?: { lat: number; lng: number };
  palette?: [string, string, string];
  placeholder?: string;
  favorite: boolean;
  albumIds: string[];
  tags: string[];
  lastViewedAt?: number;
  viewCount?: number;
  deletedAt?: number;
  missingAt?: number;
  status: PhotoStatus;
  error?: string;
  /** 首次启动写入的内置示例照片（用户导入 / 扫描到真实照片后自动移除） */
  demo?: boolean;
}

export interface DirRecord {
  id: string;
  name: string;
  handle: FileSystemDirectoryHandle;
  addedAt: number;
  lastScanAt?: number;
  invalid?: boolean;
}

export interface Album {
  id: string;
  name: string;
  coverPhotoId?: string;
  createdAt: number;
  updatedAt: number;
  order: number;
  /** 示例相册（仅示例图库存在时出现，替换为真实照片后一并移除） */
  demo?: boolean;
}

export type ThemePref = 'system' | 'light' | 'dark';
export type GlassPref = 'clear' | 'std' | 'frost';
export type PalettePref = 'obsidian' | 'aurora' | 'sunset' | 'ocean' | 'sakura' | 'forest' | 'mono';
export type GridDensity = 'comfy' | 'compact';
export type SlideshowSec = 3 | 5 | 8;

export interface Prefs {
  theme: ThemePref;
  glass: GlassPref;
  /** 主题配色（主色 + 环境光） */
  palette: PalettePref;
  /** 液态模式：流动折射光斑 + 玻璃高光与更强折射 */
  liquid: boolean;
  motion: boolean;
  /** 网格密度：舒适（大图）/ 紧凑（同屏更多照片） */
  gridDensity: GridDensity;
  /** 幻灯片放映间隔（秒） */
  slideshowSec: SlideshowSec;
  saveSpace: boolean;
  tipsSeen: string[];
  tipsDisabled: boolean;
}

export interface JobState {
  kind: 'scan' | 'import' | 'maintenance';
  label: string;
  done: number;
  total: number;
  ok: number;
  skipped: number;
  failed: number;
  status: 'running' | 'paused' | 'done' | 'cancelled' | 'error';
  detail?: string;
  summary?: string;
  indeterminate?: boolean;
}

export interface ToastItem {
  id: number;
  text: string;
  kind?: 'info' | 'error';
  actionLabel?: string;
  onAction?: () => void;
  duration?: number;
}

export interface ViewerState {
  open: boolean;
  list: string[];
  index: number;
  organize: boolean;
  info: boolean;
  more: boolean;
  transitionId?: string;
  /** 来源，用于关闭后返回 */
  from?: string;
}
