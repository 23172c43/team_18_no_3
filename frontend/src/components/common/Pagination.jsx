export default function Pagination({ page = 1, currentPage, totalPages = 1, onPageChange, pageSize, onPageSizeChange }) {
  const current = currentPage ?? page; const total = Math.max(1, Number(totalPages) || 1);
  if (total <= 1 && !onPageSizeChange) return null;
  const start = Math.max(1, Math.min(current - 2, total - 4)); const end = Math.min(total, start + 4);
  return <nav className="pagination" aria-label="Phân trang">
    <button type="button" onClick={() => onPageChange?.(current - 1)} disabled={current <= 1}>‹ Trước</button>
    {Array.from({ length: end - start + 1 }, (_, i) => start + i).map((value) => <button type="button" key={value} className={value === current ? 'is-active' : ''} aria-current={value === current ? 'page' : undefined} onClick={() => onPageChange?.(value)}>{value}</button>)}
    <button type="button" onClick={() => onPageChange?.(current + 1)} disabled={current >= total}>Sau ›</button>
    {onPageSizeChange && <label className="pagination__size">Hiển thị <select value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}><option value={10}>10</option><option value={20}>20</option></select> dòng</label>}
  </nav>;
}

