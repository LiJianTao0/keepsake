export interface ExifInfo {
  dateTaken?: number;
  camera?: string;
  lens?: string;
  fNumber?: string;
  exposureTime?: string;
  iso?: number;
  focalLength?: string;
  gps?: { lat: number; lng: number };
  orientation?: number;
}

function trimNum(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 10) / 10);
}

export function formatExposure(t: number): string {
  if (!t || t <= 0) return '';
  if (t >= 1) return `${trimNum(t)} s`;
  return `1/${Math.round(1 / t)} s`;
}

/** 解析 EXIF（失败、无 EXIF、HEIC 不支持时返回空对象，绝不抛出） */
export async function readExif(blob: Blob): Promise<ExifInfo> {
  try {
    const mod: any = await import('exifr');
    const exifr = mod.default ?? mod;
    const d: any = await exifr.parse(blob, {
      tiff: true,
      exif: true,
      gps: true,
      ifd0: true,
      interop: false,
      translateValues: true,
      reviveValues: true,
      mergeOutput: true,
    });
    if (!d) return {};
    const info: ExifInfo = {};
    const dt = d.DateTimeOriginal || d.CreateDate || d.ModifyDate;
    if (dt instanceof Date && !Number.isNaN(dt.getTime())) info.dateTaken = dt.getTime();
    const make = typeof d.Make === 'string' ? d.Make.trim() : '';
    const model = typeof d.Model === 'string' ? d.Model.trim() : '';
    if (model) info.camera = make && !model.toLowerCase().startsWith(make.toLowerCase()) ? `${make} ${model}` : model;
    else if (make) info.camera = make;
    if (typeof d.LensModel === 'string' && d.LensModel.trim()) info.lens = d.LensModel.trim();
    if (typeof d.FNumber === 'number' && d.FNumber > 0) info.fNumber = `f/${trimNum(d.FNumber)}`;
    if (typeof d.ExposureTime === 'number' && d.ExposureTime > 0) info.exposureTime = formatExposure(d.ExposureTime);
    if (typeof d.ISO === 'number' && d.ISO > 0) info.iso = Math.round(d.ISO);
    if (typeof d.FocalLength === 'number' && d.FocalLength > 0) info.focalLength = `${trimNum(d.FocalLength)} mm`;
    const lat = typeof d.latitude === 'number' ? d.latitude : typeof d.GPSLatitude === 'number' ? d.GPSLatitude : undefined;
    const lng = typeof d.longitude === 'number' ? d.longitude : typeof d.GPSLongitude === 'number' ? d.GPSLongitude : undefined;
    if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      info.gps = { lat, lng };
    }
    if (typeof d.Orientation === 'number') info.orientation = d.Orientation;
    return info;
  } catch {
    return {};
  }
}
