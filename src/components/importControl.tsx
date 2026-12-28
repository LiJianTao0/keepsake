import { useRef, type ChangeEvent } from 'react';
import { useApp } from '../store/useApp';

/**
 * 隐藏的 <input type="file" accept="image/*" multiple>：
 * 每次导入必须由用户点击按钮触发系统选择器，网页版不能在后台自动读取相册。
 */
export function useImportInput() {
  const inputRef = useRef<HTMLInputElement>(null);
  const importFromFiles = useApp((s) => s.importFromFiles);
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length) void importFromFiles(files);
  };
  const inputEl = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      multiple
      style={{ display: 'none' }}
      tabIndex={-1}
      aria-hidden
      onChange={onChange}
    />
  );
  const open = () => inputRef.current?.click();
  return { inputEl, open };
}
