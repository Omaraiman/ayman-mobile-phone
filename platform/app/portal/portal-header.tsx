export function PortalHeader({ children }: { children?: React.ReactNode }) {
  return <header className="mast">
    <div className="mast-inner">
      <div className="brand">
        <span className="book-symbol" aria-hidden="true"><i/><i/></span>
        <div><b>دفتر لغتي</b><small>الأستاذ أيمن السعيد شريف</small></div>
      </div>
      {children}
    </div>
  </header>;
}
