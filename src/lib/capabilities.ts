export interface Caps {
  isIOS: boolean;
  isStandalone: boolean;
  hasFS: boolean;
  isTouch: boolean;
  mobilePreview: boolean;
  mode: 'pc' | 'mobile';
  /** iPhone Safari 标签页：只展示安装引导，不开放导入，避免数据写入孤岛存储 */
  blocked: boolean;
}

const PREVIEW_KEY = 'luma.mobilePreview';

export function getMobilePreview(): boolean {
  try {
    return sessionStorage.getItem(PREVIEW_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMobilePreview(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(PREVIEW_KEY, '1');
    else sessionStorage.removeItem(PREVIEW_KEY);
  } catch {
    /* ignore */
  }
}

export function detectCapabilities(): Caps {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform || '' : '';
  const maxTouch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && maxTouch > 1);
  let isStandalone = false;
  try {
    isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (navigator as any).standalone === true;
  } catch {
    isStandalone = false;
  }
  const hasFS = typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function';
  const isTouch = maxTouch > 0;
  const mobilePreview = !isIOS && getMobilePreview();
  const mode: Caps['mode'] = isIOS || mobilePreview ? 'mobile' : 'pc';
  const blocked = mode === 'mobile' && !isStandalone && !mobilePreview;
  return { isIOS, isStandalone, hasFS, isTouch, mobilePreview, mode, blocked };
}
