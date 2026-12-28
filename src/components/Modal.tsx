import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  /** 手机端底部抽屉样式 */
  sheet?: boolean;
  wide?: boolean;
  /** 隐藏默认标题栏（自定义内容） */
  bare?: boolean;
  /** 追加到弹窗容器的类名（如加宽弹窗） */
  panelClass?: string;
}

/** 带焦点陷阱、Esc 关闭、焦点还原的模态框 / 底部抽屉 */
export function Modal({ title, onClose, children, footer, sheet, wide, bare, panelClass }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  // 用 ref 保存最新的 onClose：父组件因输入而重渲染时不会重建 effect，避免抢焦点或打断输入法组合输入
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel) {
      const target =
        panel.querySelector<HTMLElement>('[data-autofocus]') ||
        panel.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled])') ||
        panel.querySelector<HTMLElement>('.modal-body button:not([disabled])') ||
        panel.querySelector<HTMLElement>('button:not([disabled])') ||
        panel;
      target.focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && panel) {
        const list = Array.from(
          panel.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((n) => n.offsetParent !== null);
        if (!list.length) return;
        const first = list[0];
        const last = list[list.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || !panel.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !panel.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      prev?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div
      className={`scrim ${sheet ? 'sheet-scrim' : ''}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`${sheet ? 'sheet' : 'modal'}${panelClass ? ' ' + panelClass : ''}`}
        style={wide ? { width: 'min(560px, 100%)' } : undefined}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        {sheet && <div className="sheet-handle" aria-hidden />}
        {!bare && (
          <div className="modal-head">
            <div className="modal-title">{title}</div>
            <button className="icon-btn" onClick={onClose} aria-label="关闭">
              <X size={18} />
            </button>
          </div>
        )}
        <div className="modal-body" style={sheet ? { paddingBottom: 'calc(18px + var(--safe-bottom))' } : undefined}>
          {children}
        </div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

interface ConfirmProps {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, message, confirmLabel = '确定', cancelLabel = '取消', danger, onConfirm, onCancel }: ConfirmProps) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} data-autofocus>
            {confirmLabel}
          </button>
        </>
      }
    >
      <div style={{ lineHeight: 1.7 }}>{message}</div>
    </Modal>
  );
}
