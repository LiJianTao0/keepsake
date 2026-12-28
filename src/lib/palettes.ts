import type { PalettePref } from '../types';

export interface PaletteDef {
  id: PalettePref;
  /** 中文名 */
  name: string;
  /** 英文名（小字标注） */
  en: string;
  /** 一句话风格说明 */
  hint: string;
  /** 设置页色板预览（浅色环境光 + 主色） */
  swatch: string;
}

/** 主题配色：CSS 变量在 tokens.css 的 [data-palette] 中定义，此表同时驱动设置页色板 */
export const PALETTES: PaletteDef[] = [
  {
    id: 'obsidian',
    name: '黑曜石',
    en: 'Obsidian',
    hint: '默认：冷静的蓝紫主色，紫 / 暖橙 / 青绿极光',
    swatch: 'linear-gradient(135deg, #3e6bff 0%, #c9baff 38%, #ffd3bd 68%, #b5e8de 100%)',
  },
  {
    id: 'aurora',
    name: '极光',
    en: 'Aurora',
    hint: '薄荷绿主色，绿 / 蓝 / 紫极光',
    swatch: 'linear-gradient(135deg, #0e9a8c 0%, #9ff0d0 40%, #b9c4ff 70%, #d9b3ff 100%)',
  },
  {
    id: 'sunset',
    name: '落日',
    en: 'Sunset',
    hint: '暖橙主色，金橙 / 玫红 / 暮紫',
    swatch: 'linear-gradient(135deg, #db5a28 0%, #ffd0a6 38%, #ffb0c0 68%, #d9c2ff 100%)',
  },
  {
    id: 'ocean',
    name: '深海',
    en: 'Ocean',
    hint: '海蓝主色，天蓝 / 碧青 / 淡紫',
    swatch: 'linear-gradient(135deg, #0b72c9 0%, #a6d6ff 38%, #a9f0ee 68%, #c3c8ff 100%)',
  },
  {
    id: 'sakura',
    name: '樱粉',
    en: 'Sakura',
    hint: '玫粉主色，樱粉 / 蜜桃 / 淡紫',
    swatch: 'linear-gradient(135deg, #cf3d7c 0%, #ffd0de 38%, #ffd9c4 68%, #e4ccff 100%)',
  },
  {
    id: 'forest',
    name: '森野',
    en: 'Forest',
    hint: '松绿主色，嫩绿 / 苔绿 / 青瓷',
    swatch: 'linear-gradient(135deg, #1f8a4c 0%, #bdeac9 38%, #d6edb2 68%, #aee2d6 100%)',
  },
  {
    id: 'mono',
    name: '石墨',
    en: 'Graphite',
    hint: '去彩色的中性灰阶，安静克制',
    swatch: 'linear-gradient(135deg, #3a3a44 0%, #e4e1dc 38%, #d6dce4 68%, #ecdcd0 100%)',
  },
];

export const PALETTE_IDS = PALETTES.map((p) => p.id);

export function isPalette(v: unknown): v is PalettePref {
  return typeof v === 'string' && (PALETTE_IDS as string[]).includes(v);
}
