export type PermissionState = 'granted' | 'prompt' | 'denied';

/** 从目录句柄按相对路径读取原文件（只读，不复制、不修改） */
export async function getFileByRelPath(dir: FileSystemDirectoryHandle, relPath: string): Promise<File> {
  const parts = relPath.split('/').filter(Boolean);
  let cur: any = dir;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = await cur.getDirectoryHandle(parts[i]);
  }
  const fh = await cur.getFileHandle(parts[parts.length - 1]);
  return (await fh.getFile()) as File;
}

export async function queryHandlePermission(handle: FileSystemHandle, mode: 'read' | 'readwrite' = 'read'): Promise<PermissionState> {
  const h: any = handle;
  if (typeof h?.queryPermission !== 'function') return 'granted';
  try {
    return (await h.queryPermission({ mode })) as PermissionState;
  } catch {
    return 'prompt';
  }
}

/** 必须在用户手势的调用栈内触发 */
export async function requestHandlePermission(handle: FileSystemHandle, mode: 'read' | 'readwrite' = 'read'): Promise<boolean> {
  const h: any = handle;
  try {
    if (typeof h?.requestPermission === 'function') {
      return (await h.requestPermission({ mode })) === 'granted';
    }
    return (await queryHandlePermission(handle, mode)) === 'granted';
  } catch {
    return false;
  }
}
