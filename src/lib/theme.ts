import type { Prefs, ThemePref } from '../types';

export const LIGHT_BG = '#F4F2EF';
export const DARK_BG = '#111114';

export function systemPrefersDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function resolveTheme(pref: ThemePref, prefersDark = systemPrefersDark()): 'light' | 'dark' {
  if (pref === 'system') return prefersDark ? 'dark' : 'light';
  return pref;
}

export type DomPrefs = Pick<Prefs, 'theme' | 'glass' | 'motion' | 'palette' | 'liquid'>;

export const FALLBACK_DOM_PREFS: DomPrefs = {
  theme: 'system',
  glass: 'std',
  motion: true,
  palette: 'obsidian',
  liquid: false,
};

/** 需要即时反映到 DOM 的外观类偏好键 */
export const APPEARANCE_KEYS: Array<keyof DomPrefs> = ['theme', 'glass', 'motion', 'palette', 'liquid'];

/**
 * 应用外观偏好：data-theme / data-palette / data-glass / data-liquid / data-motion
 * + color-scheme / theme-color / localStorage 首屏镜像（index.html 内联脚本读取）
 */
export function applyPrefsToDom(prefs: DomPrefs): 'light' | 'dark' {
  const root = document.documentElement;
  const resolved = resolveTheme(prefs.theme);
  root.dataset.theme = resolved;
  root.dataset.themePref = prefs.theme;
  root.dataset.palette = prefs.palette;
  root.dataset.glass = prefs.glass;
  root.dataset.liquid = prefs.liquid ? 'on' : 'off';
  root.dataset.motion = prefs.motion ? 'on' : 'off';
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? DARK_BG : LIGHT_BG);
  try {
    localStorage.setItem('luma.theme', prefs.theme);
    localStorage.setItem('luma.palette', prefs.palette);
    localStorage.setItem('luma.glass', prefs.glass);
    localStorage.setItem('luma.liquid', prefs.liquid ? '1' : '0');
    localStorage.setItem('luma.motion', prefs.motion ? '1' : '0');
  } catch {
    /* 隐私模式等场景忽略 */
  }
  return resolved;
}
