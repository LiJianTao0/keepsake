/**
 * 单写者锁：同一来源同时只允许一个标签页写入。
 * 拿到锁后一直持有到页面卸载；拿不到表示另一个标签页正在使用（只读模式）。
 */
export function acquireWriterLock(lockName = 'luma-writer'): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: boolean) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    try {
      (navigator as any).locks
        .request(lockName, { ifAvailable: true }, async (lock: any) => {
          if (!lock) {
            done(false);
            return;
          }
          done(true);
          // 持有到页面关闭
          await new Promise<void>((r) => {
            window.addEventListener('pagehide', () => r(), { once: true });
          });
        })
        .catch(() => done(true));
    } catch {
      done(true);
    }
    // 兜底：极短时间未返回则按可用处理，避免锁异常导致无法初始化
    setTimeout(() => done(true), 1500);
  });
}
