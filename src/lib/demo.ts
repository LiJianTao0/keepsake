import { db, setMeta, uuid } from '../db/db';
import { mediaService } from '../media/mediaService';
import type { Album, Photo } from '../types';
import { blobstore } from './blobstore';
import { computeHash, thumbKeyFor } from './hash';

/** meta 键：是否已写入过示例图库（只写一次，避免用户清空后再次出现） */
export const DEMO_META_SEEDED = 'demoSeeded';
/** meta 键：用户已拥有自己的照片，示例不再写入 */
export const DEMO_META_REPLACED = 'demoReplaced';

export interface DemoAlbumSpec {
  key: string;
  name: string;
}

/** 示例照片条目：全部来自项目自带的示例素材（public/sample），首次启动时写入本地图库 */
export interface DemoPhotoSpec {
  file: string;
  /** 本地拍摄时间（无时区，按用户所在时区解释） */
  takenAt: string;
  camera?: string;
  lens?: string;
  fNumber?: string;
  exposureTime?: string;
  iso?: number;
  focalLength?: string;
  favorite?: boolean;
  tags?: string[];
  album?: string;
}

export const DEMO_ALBUMS: DemoAlbumSpec[] = [{ key: 'journey', name: '示例 · 远行' }];

export const DEMO_PHOTOS: DemoPhotoSpec[] = [
  {
    file: 'sunset-beach.jpg',
    takenAt: '2023-05-01T18:42:00',
    camera: 'Sony α7 IV',
    lens: 'FE 24-70mm F2.8 GM II',
    fNumber: 'f/8',
    exposureTime: '1/250 s',
    iso: 100,
    focalLength: '35mm',
    favorite: true,
    tags: ['日落', '海边', '旅行'],
    album: 'journey',
  },
  {
    file: 'sunset-glow.jpg',
    takenAt: '2023-05-01T18:46:00',
    camera: 'Sony α7 IV',
    lens: 'FE 24-70mm F2.8 GM II',
    fNumber: 'f/5.6',
    exposureTime: '1/500 s',
    iso: 100,
    focalLength: '50mm',
    tags: ['日落', '海边'],
    album: 'journey',
  },
  {
    file: 'sunset-glow-copy.jpg',
    takenAt: '2023-05-01T18:46:00',
    camera: 'Sony α7 IV',
    lens: 'FE 24-70mm F2.8 GM II',
    fNumber: 'f/5.6',
    exposureTime: '1/500 s',
    iso: 100,
    focalLength: '50mm',
    tags: ['日落'],
  },
  {
    file: 'morning-hills.jpg',
    takenAt: '2024-04-14T07:15:00',
    camera: 'Fujifilm X-T5',
    lens: 'XF 16-55mm F2.8 R LM WR',
    fNumber: 'f/5.6',
    exposureTime: '1/320 s',
    iso: 160,
    focalLength: '23mm',
    tags: ['清晨', '山野'],
    album: 'journey',
  },
  {
    file: 'mountain-path.jpg',
    takenAt: '2024-04-14T09:30:00',
    camera: 'Fujifilm X-T5',
    lens: 'XF 16-55mm F2.8 R LM WR',
    fNumber: 'f/8',
    exposureTime: '1/400 s',
    iso: 160,
    focalLength: '16mm',
    tags: ['山野', '徒步'],
    album: 'journey',
  },
  {
    file: 'city-dusk.jpg',
    takenAt: '2024-11-09T17:40:00',
    camera: 'Apple iPhone 15 Pro',
    lens: 'iPhone 15 Pro back triple camera 6.765mm f/1.78',
    fNumber: 'f/1.8',
    exposureTime: '1/60 s',
    iso: 64,
    focalLength: '24mm',
    favorite: true,
    tags: ['城市', '黄昏'],
    album: 'journey',
  },
  {
    file: 'city-night.jpg',
    takenAt: '2024-11-09T21:10:00',
    camera: 'Apple iPhone 15 Pro',
    lens: 'iPhone 15 Pro back triple camera 6.765mm f/1.78',
    fNumber: 'f/1.8',
    exposureTime: '1/30 s',
    iso: 400,
    focalLength: '24mm',
    tags: ['城市', '夜景'],
  },
  {
    file: 'city-neon.jpg',
    takenAt: '2024-11-09T21:35:00',
    camera: 'Apple iPhone 15 Pro',
    lens: 'iPhone 15 Pro back triple camera 6.765mm f/1.78',
    fNumber: 'f/1.8',
    exposureTime: '1/50 s',
    iso: 250,
    focalLength: '24mm',
    tags: ['城市', '霓虹', '夜景'],
  },
  {
    file: 'lake-view.jpg',
    takenAt: '2024-06-22T10:20:00',
    camera: 'Sony α7 IV',
    lens: 'FE 16-35mm F2.8 GM II',
    fNumber: 'f/11',
    exposureTime: '1/200 s',
    iso: 100,
    focalLength: '20mm',
    tags: ['湖泊', '旅行', '山野'],
    album: 'journey',
  },
  {
    file: 'sakura-closeup.jpg',
    takenAt: '2025-03-30T15:05:00',
    camera: 'Canon EOS R6 Mark II',
    lens: 'RF 85mm F1.2L USM',
    fNumber: 'f/1.8',
    exposureTime: '1/1000 s',
    iso: 100,
    focalLength: '85mm',
    favorite: true,
    tags: ['樱花', '春天'],
  },
  {
    file: 'spring-sakura.jpg',
    takenAt: '2025-03-30T15:20:00',
    camera: 'Canon EOS R6 Mark II',
    lens: 'RF 24-70mm F2.8 L IS USM',
    fNumber: 'f/4',
    exposureTime: '1/640 s',
    iso: 100,
    focalLength: '50mm',
    tags: ['樱花', '春天'],
  },
  {
    file: 'snow-footprints.jpg',
    takenAt: '2025-12-28T09:10:00',
    camera: 'Nikon Z 8',
    lens: 'NIKKOR Z 24-120mm f/4 S',
    fNumber: 'f/8',
    exposureTime: '1/250 s',
    iso: 100,
    focalLength: '50mm',
    tags: ['雪', '冬天'],
  },
  {
    file: 'snow-scene.jpg',
    takenAt: '2025-01-26T08:30:00',
    camera: 'Nikon Z 8',
    lens: 'NIKKOR Z 24-120mm f/4 S',
    fNumber: 'f/11',
    exposureTime: '1/160 s',
    iso: 100,
    focalLength: '35mm',
    tags: ['雪', '冬天'],
  },
  {
    file: 'xmas-table.jpg',
    takenAt: '2024-12-28T19:30:00',
    camera: 'Apple iPhone 15 Pro',
    lens: 'iPhone 15 Pro back triple camera 6.765mm f/1.78',
    fNumber: 'f/2.2',
    exposureTime: '1/40 s',
    iso: 320,
    focalLength: '24mm',
    tags: ['圣诞', '美食', '冬天'],
  },
  {
    file: 'newyear-fireworks.jpg',
    takenAt: '2025-01-01T00:05:00',
    camera: 'Sony α7 IV',
    lens: 'FE 35mm F1.4 GM',
    fNumber: 'f/2.8',
    exposureTime: '1/15 s',
    iso: 800,
    focalLength: '35mm',
    tags: ['新年', '烟花', '夜景'],
  },
];

export function demoAlbumId(key: string): string {
  return `demo-album-${key}`;
}

/**
 * 写入内置示例图库：读取 public/sample 下的示例照片，按正常导入相同的流程生成缩略图、
 * 占位与主色并写入本地存储。仅在首次打开、图库为空时调用。
 */
export async function seedDemoLibrary(): Promise<number> {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const now = Date.now();
  const albumIdByKey = new Map(DEMO_ALBUMS.map((a) => [a.key, demoAlbumId(a.key)] as const));
  const albums: Album[] = DEMO_ALBUMS.map((a, i) => ({
    id: demoAlbumId(a.key),
    name: a.name,
    demo: true,
    createdAt: now - (DEMO_ALBUMS.length - i) * 1000,
    updatedAt: now,
    order: i + 1,
  }));
  const photos: Photo[] = [];

  for (const spec of DEMO_PHOTOS) {
    try {
      const res = await fetch(`${base}sample/${spec.file}`);
      if (!res.ok) continue;
      const blob = await res.blob();
      if (!blob.size) continue;
      const hash = await computeHash(blob);
      const id = uuid();
      const thumb = await mediaService.thumb(blob);
      const thumbKey = thumbKeyFor(hash, thumb.mime);
      const blobKey = `originals/${id}.jpg`;
      await blobstore.put(blobKey, blob);
      // 重复内容的示例（如 sunset-glow-copy）共用同一张缩略图
      if (!(await blobstore.exists(thumbKey))) await blobstore.put(thumbKey, thumb.thumb);
      const albumId = spec.album ? albumIdByKey.get(spec.album) : undefined;
      photos.push({
        id,
        source: 'import',
        demo: true,
        hash,
        fileName: spec.file,
        blobKey,
        thumbKey,
        mime: 'image/jpeg',
        size: blob.size,
        width: thumb.width,
        height: thumb.height,
        dateTaken: new Date(spec.takenAt).getTime(),
        dateAdded: now,
        importedAt: now,
        camera: spec.camera,
        lens: spec.lens,
        fNumber: spec.fNumber,
        exposureTime: spec.exposureTime,
        iso: spec.iso,
        focalLength: spec.focalLength,
        palette: thumb.palette,
        placeholder: thumb.placeholder,
        favorite: !!spec.favorite,
        albumIds: albumId ? [albumId] : [],
        tags: spec.tags ? [...spec.tags] : [],
        status: 'ready',
      });
    } catch {
      /* 单张示例失败不影响其余示例与启动 */
    }
  }
  if (!photos.length) return 0;

  const usedAlbumIds = new Set(photos.flatMap((p) => p.albumIds));
  await db.transaction('rw', db.photos, db.albums, async () => {
    await db.albums.bulkPut(albums.filter((a) => usedAlbumIds.has(a.id)));
    await db.photos.bulkPut(photos);
  });
  await setMeta(DEMO_META_SEEDED, true);
  return photos.length;
}
