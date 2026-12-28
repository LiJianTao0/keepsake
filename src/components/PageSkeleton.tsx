/** 路由懒加载骨架屏：保持页面标题与网格轮廓，切换页面不再只显示转圈 */
export function PageSkeleton({ variant = 'grid' }: { variant?: 'grid' | 'text' }) {
  return (
    <div className="page pskel" aria-hidden>
      <div className="page-inner">
        <div className="pskel-head">
          <span className="skel skel-title" />
          <span className="skel skel-sub" />
        </div>
        {variant === 'grid' ? (
          <div className="pskel-grid">
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i} className="skel skel-tile" style={{ animationDelay: `${(i % 4) * 90}ms` }} />
            ))}
          </div>
        ) : (
          <div className="pskel-rows">
            {Array.from({ length: 4 }).map((_, i) => (
              <span key={i} className="skel skel-row" style={{ animationDelay: `${i * 90}ms` }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
