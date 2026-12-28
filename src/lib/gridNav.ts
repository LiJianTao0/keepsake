/** 顶栏年月跳转 → 时间线滚动的命令通道 */
type JumpHandler = (ym: string) => void;

let handler: JumpHandler | null = null;
let pending: string | null = null;

export function registerJump(h: JumpHandler): void {
  handler = h;
  if (pending) {
    const p = pending;
    pending = null;
    requestAnimationFrame(() => h(p));
  }
}

export function unregisterJump(h: JumpHandler): void {
  if (handler === h) handler = null;
}

export function jumpToMonth(ym: string): void {
  if (handler) handler(ym);
  else pending = ym;
}

export function takePendingJump(): string | null {
  const p = pending;
  pending = null;
  return p;
}
