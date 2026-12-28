import { describe, expect, it } from 'vitest';
import type { Album, Photo } from '../src/types';
import {
  buildMetadata,
  metadataFileName,
  parseMetadata,
  planMetadataImport,
  METADATA_KIND,
  METADATA_SCHEMA,
} from '../src/lib/metadata';

function photo(over: Partial<Photo> = {}): Photo {
  return {
    id: 'p' + Math.random().toString(36).slice(2, 8),
    source: 'import',
    hash: 'h' + Math.random().toString(36).slice(2, 10),
    fileName: 'a.jpg',
    mime: 'image/jpeg',
    size: 1000,
    width: 1000,
    height: 800,
    dateTaken: new Date(2024, 4, 1).getTime(),
    dateAdded: new Date(2025, 0, 1).getTime(),
    favorite: false,
    albumIds: [],
    tags: [],
    status: 'ready',
    ...over,
  };
}

function album(over: Partial<Album> = {}): Album {
  return {
    id: 'a' + Math.random().toString(36).slice(2, 8),
    name: '相册',
    createdAt: 1000,
    updatedAt: 1000,
    order: 1,
    ...over,
  };
}

describe('整理信息导出', () => {
  it('只导出未删除且带整理信息的照片，并把相册封面转成指纹', () => {
    const p1 = photo({ hash: 'h1', favorite: true });
    const p2 = photo({ hash: 'h2', tags: ['风景'], albumIds: ['al1'] });
    const p3 = photo({ hash: 'h3' }); // 无整理信息，不导出
    const p4 = photo({ hash: 'h4', favorite: true, deletedAt: 123 }); // 回收站内，不导出
    const p5 = photo({ hash: 'h5', favorite: true, status: 'error' }); // 解码失败，不导出
    const al1 = album({ id: 'al1', name: '旅行', coverPhotoId: p2.id });
    const al2 = album({ id: 'al2', name: '空相册' });

    const { file, counts } = buildMetadata([p1, p2, p3, p4, p5], [al1, al2], 999);
    expect(file.kind).toBe(METADATA_KIND);
    expect(file.schema).toBe(METADATA_SCHEMA);
    expect(file.exportedAt).toBe(999);
    expect(file.photos.map((r) => r.hash).sort()).toEqual(['h1', 'h2']);
    expect(file.albums.find((a) => a.id === 'al1')?.coverHash).toBe('h2');
    expect(file.albums.find((a) => a.id === 'al2')?.coverHash).toBeUndefined();
    expect(counts).toEqual({ photos: 2, favorites: 1, tags: 1, albums: 2 });
  });

  it('导出的 JSON 能被解析回来', () => {
    const p = photo({ hash: 'hx', favorite: true, tags: ['#海边', '夏天'], viewCount: 3, lastViewedAt: 5000 });
    const { file } = buildMetadata([p], [], 1);
    const parsed = parseMetadata(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.file.photos[0]).toMatchObject({
      hash: 'hx',
      favorite: true,
      tags: ['海边', '夏天'],
      viewCount: 3,
      lastViewedAt: 5000,
    });
  });

  it('仍能识别旧版 Luma 导出的文件（向后兼容）', () => {
    const legacy = parseMetadata(
      JSON.stringify({ app: 'Luma', kind: METADATA_KIND, schema: 1, version: '1.2.0', albums: [], photos: [{ hash: 'h1', favorite: true }] }),
    );
    expect(legacy.ok).toBe(true);
    if (legacy.ok) expect(legacy.file.photos[0].favorite).toBe(true);
  });

  it('文件名带日期时间', () => {
    const name = metadataFileName(new Date(2026, 11, 28, 9, 5));
    expect(name).toBe('keepsake-metadata-20261228-0905.json');
  });
});

describe('整理信息解析校验', () => {
  it('拒绝非 JSON、非本应用文件、更新版本与空文件', () => {
    expect(parseMetadata('not json').ok).toBe(false);
    expect(parseMetadata('[]').ok).toBe(false);
    expect(parseMetadata(JSON.stringify({ app: 'Other', kind: METADATA_KIND, schema: 1, albums: [], photos: [{ hash: 'h' }] })).ok).toBe(false);
    expect(parseMetadata(JSON.stringify({ app: 'Keepsake', kind: 'other', schema: 1, photos: [{ hash: 'h' }] })).ok).toBe(false);
    const newer = parseMetadata(JSON.stringify({ app: 'Keepsake', kind: METADATA_KIND, schema: 99, photos: [{ hash: 'h' }] }));
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.error).toContain('更新版本');
    const empty = parseMetadata(JSON.stringify({ app: 'Keepsake', kind: METADATA_KIND, schema: 1, albums: [], photos: [] }));
    expect(empty.ok).toBe(false);
  });

  it('容忍脏数据：无名称相册、重复指纹、非法标签', () => {
    const parsed = parseMetadata(
      JSON.stringify({
        app: 'Keepsake',
        kind: METADATA_KIND,
        schema: 1,
        albums: [{ id: 'a1', name: '  ' }, { id: 'a2', name: '旅行', date: 123 }, { id: 'a2', name: '旅行' }],
        photos: [
          { hash: 'h1', tags: [' #风景 ', '风景', 42, 'x'.repeat(80)], favorite: 'yes' },
          { hash: 'h1', tags: ['重复'] },
          { hash: '' },
          null,
        ],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.file.albums).toHaveLength(1);
    expect(parsed.file.albums[0].name).toBe('旅行');
    expect(parsed.file.photos).toHaveLength(1);
    expect(parsed.file.photos[0].favorite).toBeUndefined();
    expect(parsed.file.photos[0].tags).toEqual(['风景', 'x'.repeat(20)]);
  });
});

describe('整理信息导入计划', () => {
  it('按指纹匹配并合并：只增不减、不重复', () => {
    const p1 = photo({ hash: 'h1', favorite: false, tags: ['旧'], albumIds: ['old'] });
    const p2 = photo({ hash: 'h2', viewCount: 2, lastViewedAt: 100 });
    const p3 = photo({ id: 'gone', hash: 'h3', deletedAt: 1 }); // 回收站内，不参与匹配

    const { file } = buildMetadata([p1, p2], [album({ id: 'old', name: '旧相册' })], 10);
    // 模拟「清空后重新导入」：照片 id 全新、指纹相同，收藏/标签/相册都为空
    const fresh1 = photo({ id: 'n1', hash: 'h1', fileName: p1.fileName });
    const fresh2 = photo({ id: 'n2', hash: 'h2', fileName: p2.fileName });
    file.photos.find((r) => r.hash === 'h1')!.favorite = true;
    file.photos.find((r) => r.hash === 'h1')!.tags = ['旧', '新'];
    file.photos.find((r) => r.hash === 'h2')!.lastViewedAt = 500;
    file.photos.find((r) => r.hash === 'h2')!.viewCount = 5;
    file.photos.push({ hash: 'missing-hash', favorite: true });

    const plan = planMetadataImport(file, [fresh1, fresh2], [], { now: 777, genId: () => 'gen-id' });
    expect(plan.summary).toMatchObject({
      matchedPhotos: 2,
      unmatchedPhotos: 1,
      favoritesAdded: 1,
      tagsAdded: 2,
      albumsCreated: 1,
      viewsUpdated: 1,
    });
    // 原来不存在的相册被新建（保留原 id 以恢复相册关联）
    expect(plan.albumsToPut).toHaveLength(1);
    expect(plan.albumsToPut[0]).toMatchObject({ id: 'old', name: '旧相册', order: 1, updatedAt: 777 });
    const patch1 = plan.photoPatches.find((x) => x.id === 'n1')!.patch;
    expect(patch1.favorite).toBe(true);
    expect(patch1.tags).toEqual(['旧', '新']);
    expect(patch1.albumIds).toEqual(['old']);
    const patch2 = plan.photoPatches.find((x) => x.id === 'n2')!.patch;
    expect(patch2.lastViewedAt).toBe(500);
    expect(patch2.viewCount).toBe(5);
  });

  it('已有同名相册时复用并映射关联，不重复建相册', () => {
    const p = photo({ hash: 'h1' });
    const existing = album({ id: 'local-a', name: '旅行', order: 3 });
    const file = {
      app: 'Keepsake',
      kind: METADATA_KIND,
      schema: 1,
      version: '1.0.0',
      exportedAt: 1,
      albums: [{ id: 'remote-a', name: '旅行', coverHash: 'h1', createdAt: 1, updatedAt: 1, order: 1 }],
      photos: [{ hash: 'h1', albumIds: ['remote-a'] }],
    };
    const plan = planMetadataImport(file, [p], [existing], { now: 50 });
    expect(plan.summary.albumsCreated).toBe(0);
    expect(plan.summary.albumsMatched).toBe(1);
    expect(plan.summary.albumLinksAdded).toBe(1);
    expect(plan.photoPatches[0].patch.albumIds).toEqual(['local-a']);
    // 现有相册没有封面时顺便补上
    expect(plan.albumsToPut[0]).toMatchObject({ id: 'local-a', coverPhotoId: p.id });
  });

  it('重复导入是幂等的：已包含的内容不会再次产生变更', () => {
    const p1 = photo({ hash: 'h1', favorite: true, tags: ['风景'], albumIds: ['a1'], viewCount: 3, lastViewedAt: 300 });
    const a1 = album({ id: 'a1', name: '旅行', coverPhotoId: p1.id });
    const { file } = buildMetadata([p1], [a1], 1);
    const plan = planMetadataImport(file, [p1], [a1, album({ id: 'x', name: '其他' })], { now: 2 });
    expect(plan.photoPatches).toHaveLength(0);
    expect(plan.albumsToPut).toHaveLength(0);
    expect(plan.summary).toMatchObject({
      matchedPhotos: 1,
      favoritesAdded: 0,
      tagsAdded: 0,
      albumLinksAdded: 0,
      albumsCreated: 0,
      albumsMatched: 1,
      viewsUpdated: 0,
    });
  });

  it('同指纹多张照片优先匹配同名同大小的那张', () => {
    const old = photo({ id: 'o1', hash: 'dup', fileName: 'copy.jpg', size: 999 });
    const target = photo({ id: 't1', hash: 'dup', fileName: 'orig.jpg', size: 100 });
    const file = {
      app: 'Keepsake',
      kind: METADATA_KIND,
      schema: 1,
      version: '1.0.0',
      exportedAt: 1,
      albums: [],
      photos: [{ hash: 'dup', favorite: true, fileName: 'orig.jpg', size: 100 }],
    };
    const plan = planMetadataImport(file, [old, target], []);
    expect(plan.photoPatches).toHaveLength(1);
    expect(plan.photoPatches[0].id).toBe('t1');
  });

  it('内置示例照片与示例相册不参与导出，真实照片上的示例相册归属会被剔除', () => {
    const demo = photo({ hash: 'demo1', favorite: true, tags: ['示例'], albumIds: ['demo-album-journey'], demo: true });
    const real = photo({ hash: 'real1', favorite: true, albumIds: ['demo-album-journey', 'al-real'] });
    const demoAlbum = album({ id: 'demo-album-journey', name: '示例 · 远行', demo: true });
    const realAlbum = album({ id: 'al-real', name: '我的相册' });

    const { file, counts } = buildMetadata([demo, real], [demoAlbum, realAlbum], 999);
    expect(file.photos.map((r) => r.hash)).toEqual(['real1']);
    expect(file.photos[0].albumIds).toEqual(['al-real']);
    expect(file.albums.map((a) => a.id)).toEqual(['al-real']);
    expect(counts).toEqual({ photos: 1, favorites: 1, tags: 0, albums: 1 });

    const onlyDemo = buildMetadata([demo], [demoAlbum], 999);
    expect(onlyDemo.counts).toEqual({ photos: 0, favorites: 0, tags: 0, albums: 0 });
  });
});
