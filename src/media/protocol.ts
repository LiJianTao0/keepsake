export type MediaRequest =
  | { id: string; kind: 'thumb'; blob: Blob }
  | { id: string; kind: 'preview'; blob: Blob; max?: number };

export interface ThumbResult {
  thumb: Blob;
  mime: string;
  width: number;
  height: number;
  placeholder: string;
  palette: [string, string, string];
}

export interface PreviewResult {
  blob: Blob;
  width: number;
  height: number;
}

export type MediaResponse =
  | ({ id: string; ok: true; kind: 'thumb' } & ThumbResult)
  | ({ id: string; ok: true; kind: 'preview' } & PreviewResult)
  | { id: string; ok: false; error: string };
