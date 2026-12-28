import { createContext, type RefObject } from 'react';

/** 主滚动容器（PC: 右侧内容区；手机: 页面主体）——时间线虚拟化需要 */
export const ScrollContext = createContext<RefObject<HTMLDivElement | null> | null>(null);
