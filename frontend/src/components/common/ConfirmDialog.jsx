export default function ConfirmDialog({ open = true, isOpen, title = 'Xác nhận thao tác', message = 'Bạn có chắc muốn tiếp tục?', children, confirmLabel = 'Xác nhận', cancelLabel = 'Hủy', onConfirm, onCancel, danger = false, loading = false }) {
  const visible = isOpen ?? open;
  if (!visible) return null;
  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onCancel?.()}>
    <section className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <h2 id="confirm-dialog-title">{title}</h2><div className="dialog__message">{children ?? message}</div>
      <div className="dialog__actions"><button type="button" className="button button--secondary" onClick={onCancel} disabled={loading}>{cancelLabel}</button>
        <button type="button" className={`button ${danger ? 'button--danger' : 'button--primary'}`} onClick={onConfirm} disabled={loading} autoFocus>{loading ? 'Đang xử lý…' : confirmLabel}</button></div>
    </section>
  </div>;
}

