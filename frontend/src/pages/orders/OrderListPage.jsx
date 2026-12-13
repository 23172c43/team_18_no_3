import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import * as confirmModule from '../../components/common/ConfirmDialog';
import * as paginationModule from '../../components/common/Pagination';
import { getOrders, deleteOrder } from '../../api/orderApi';
import { formatCurrency, formatDate } from '../../utils/format';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS, PAYMENT_STATUS_OPTIONS, PAYMENT_STATUSES } from '../../utils/constants';

const SharedConfirm = Reflect.get(confirmModule, 'default');
const SharedPagination = Reflect.get(paginationModule, 'default');
const plainFieldset = { border: 0, padding: 0, margin: 0, minWidth: 0 };

// Common modules are TODO on this branch. These small Orders-only fallbacks
// disappear automatically when shared default exports are integrated. No shared
// files or remote source are copied/changed to make the build pass.
export function OrderPagination({ page, totalPages, pageSize, onPageChange, onPageSizeChange, disabled = false }) {
  return <fieldset disabled={disabled} style={plainFieldset}>
    {SharedPagination ? <SharedPagination {...{ page, totalPages, pageSize, onPageChange, onPageSizeChange }} /> : (
      <nav className="pagination" aria-label="Phân trang">
        <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>‹ Trước</button>
        <span>Trang {page} / {totalPages}</span>
        <button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Sau ›</button>
        <label className="pagination__size">Số dòng mỗi trang <select value={pageSize} onChange={(e) => onPageSizeChange(Number(e.target.value))}>
          {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
        </select></label>
      </nav>
    )}
  </fieldset>;
}

// Shared formatCurrency handles ordinary amounts. Preserve exact aggregate
// DECIMAL strings above MAX_SAFE_INTEGER using Intl's BigInt formatting support.
export function orderMoney(value) {
  if (typeof value === 'string' && /^\d{1,30}$/.test(value) && BigInt(value) > BigInt(Number.MAX_SAFE_INTEGER)) {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(BigInt(value));
  }
  return formatCurrency(value);
}

export function orderError(error) {
  if (error.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (error.status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (error.status === 404) return 'Không tìm thấy đơn hàng hoặc đơn hàng không còn khả dụng.';
  if (error.status === 422) return error.message || 'Vui lòng kiểm tra thông tin đã nhập.';
  if (error.status >= 500) return 'Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.';
  return 'Không kết nối được máy chủ. Nếu vừa lưu hoặc xóa, hãy kiểm tra danh sách trước khi thử lại.';
}

function DeleteConfirmation({ order, busy, onCancel, onConfirm, returnFocus }) {
  const root = useRef(null);
  const native = useRef(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    const before = returnFocus ?? document.activeElement;
    native.current?.showModal();
    const keydown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busyRef.current) onCancel();
      }
      if (event.key === 'Tab' && SharedConfirm) {
        const buttons = [...root.current.querySelectorAll('button:not(:disabled)')];
        const next = event.shiftKey ? buttons.at(-1) : buttons[0];
        if (document.activeElement === (event.shiftKey ? buttons[0] : buttons.at(-1))) {
          event.preventDefault(); next?.focus();
        }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); if (before?.isConnected) before.focus(); };
  }, [onCancel, returnFocus]);
  const message = `Bạn có chắc chắn muốn xóa đơn hàng ${order.order_code}?`;
  return <div ref={root}>
    {SharedConfirm ? <SharedConfirm open title="Xóa đơn hàng" message={message} confirmLabel="Xóa" onConfirm={onConfirm}
      onCancel={() => !busy && onCancel()} loading={busy} danger /> : (
      <dialog ref={native} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="order-delete-title"
        onCancel={(e) => { e.preventDefault(); if (!busy) onCancel(); }}>
        <h2 id="order-delete-title">Xóa đơn hàng</h2><p>{message}</p>
        <div className="dialog__actions">
          <button className="btn" type="button" disabled={busy} onClick={onCancel} autoFocus>Hủy</button>
          <button className="btn danger" type="button" disabled={busy} onClick={onConfirm}>{busy ? 'Đang xóa…' : 'Xóa'}</button>
        </div>
      </dialog>
    )}
  </div>;
}

function filtersFrom(search) {
  const params = new URLSearchParams(search);
  return {
    customer: params.get('customer') ?? '', product_name: params.get('product_name') ?? '',
    payment_status: (params.get('payment_status') ?? '').split(',').filter(Boolean),
    date_from: params.get('date_from') ?? '', date_to: params.get('date_to') ?? '',
    page: params.get('page') ?? '1', page_size: params.get('page_size') ?? String(DEFAULT_PAGE_SIZE),
  };
}

export default function OrderListPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const search = params.toString();
  const filters = useMemo(() => filtersFrom(search), [search]);
  const [draft, setDraft] = useState(filters);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const deleteLock = useRef(false);
  const returnFocus = useRef(null);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const cancelDelete = useMemo(() => () => setSelected(null), []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => setDraft(filters), [filters]);
  useEffect(() => {
    const version = ++sequence.current;
    const controller = new AbortController();
    setLoading(true); setError(''); setErrors({});
    getOrders(filters, { signal: controller.signal }).then((response) => {
      if (version === sequence.current && !controller.signal.aborted) setData(response.data);
    }).catch((failure) => {
      if (version === sequence.current && !controller.signal.aborted) { setError(orderError(failure)); setErrors(failure.errors ?? {}); }
    }).finally(() => { if (version === sequence.current && !controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, revision]);

  function updateQuery(next) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      const text = Array.isArray(value) ? value.join(',') : String(value ?? '');
      if (text !== '') query.set(key, text);
    }
    setParams(query);
  }
  function searchOrders(event) {
    event.preventDefault();
    if (draft.date_from && draft.date_to && draft.date_from > draft.date_to) {
      setErrors({ date_to: 'Ngày đặt từ phải trước hoặc bằng Ngày đặt đến.' }); return;
    }
    setNotice(''); updateQuery({ ...draft, page: '1' }); setRevision((value) => value + 1);
  }
  async function confirmDelete() {
    if (deleteLock.current || !selected) return;
    deleteLock.current = true; setDeleting(true); setError(''); setNotice('');
    try {
      const response = await deleteOrder(selected.id);
      if (mounted.current) { setNotice(response.message); setSelected(null); setRevision((value) => value + 1); }
    } catch (failure) {
      if (mounted.current) { setSelected(null); setError(orderError(failure)); }
    } finally {
      deleteLock.current = false; if (mounted.current) setDeleting(false);
    }
  }
  const field = (name, label, type = 'text', maxLength) => <div className="fr">
    <label htmlFor={`filter-${name}`}>{label}</label><div className="ctl">
      <input id={`filter-${name}`} type={type} maxLength={maxLength} value={draft[name]}
        aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `filter-${name}-error` : undefined}
        onChange={(e) => setDraft({ ...draft, [name]: e.target.value })} />
      {errors[name] && <span id={`filter-${name}-error`} className="field-error" role="alert">{errors[name]}</span>}
    </div>
  </div>;
  return <section className="blk">
    <h1>Đơn hàng</h1>
    <form onSubmit={searchOrders}>
      {field('customer', 'Khách hàng (mã hoặc tên)', 'text', 100)}
      {field('product_name', 'Tên sản phẩm', 'text', 200)}
      <div className="fr"><span>Trạng thái thanh toán</span><fieldset className="ctl" style={plainFieldset} aria-label="Trạng thái thanh toán">
        {PAYMENT_STATUS_OPTIONS.map((status) => <label key={status.value}>
          <input type="checkbox" checked={draft.payment_status.includes(String(status.value))} onChange={(e) => setDraft({ ...draft,
            payment_status: e.target.checked ? [...draft.payment_status, String(status.value)] : draft.payment_status.filter((s) => s !== String(status.value)) })} /> {status.label}
        </label>)}
        {errors.payment_status && <span className="field-error" role="alert">{errors.payment_status}</span>}
      </fieldset></div>
      {field('date_from', 'Ngày đặt từ', 'date')}{field('date_to', 'Ngày đặt đến', 'date')}
      <div className="btns l">
        <button className="btn pri" type="submit">Tìm kiếm</button>
        <button className="btn" type="button" onClick={() => { updateQuery({ page_size: DEFAULT_PAGE_SIZE }); setRevision((v) => v + 1); setNotice(''); }}>Xóa điều kiện lọc</button>
        <Link className="btn" to="/orders/new" state={{ ordersSearch: location.search }}>Thêm đơn hàng</Link>
      </div>
    </form>
    {notice && <p className="crm-alert crm-alert-success" role="status">{notice}</p>}
    {error && <p className="crm-alert crm-alert-error" role="alert">{error} <button className="btn" type="button" onClick={() => setRevision((v) => v + 1)}>Thử tải lại</button></p>}
    {loading ? <p role="status">Đang tải đơn hàng…</p> : !error && data && <>
      <p>Số đơn hàng tìm thấy: <strong>{data.pagination.total}</strong></p>
      <div className="kpis" aria-label="Tổng tiền toàn bộ kết quả">
        {[['Tổng thành tiền', 'total_amount'], ['Đã thu', 'paid_amount'], ['Còn phải thu', 'remaining_amount']].map(([label, key]) =>
          <div className="kpi" key={key}><span>{label}</span><div className="v">{orderMoney(data.totals[key])}</div></div>)}
      </div>
      {data.items.length === 0 ? <p role="status">Không có đơn hàng phù hợp.</p> : <div className="table-wrap" tabIndex="0" role="region" aria-label="Bảng đơn hàng">
        <table className="lst"><thead><tr>{['STT', 'Mã đơn', 'Ngày đặt', 'Khách hàng', 'Sản phẩm', 'SL', 'Thành tiền', 'Đã thanh toán', 'Trạng thái', 'Thao tác'].map((text) => <th scope="col" key={text}>{text}</th>)}</tr></thead>
          <tbody>{data.items.map((order, index) => <tr key={order.id}>
            <td>{(data.pagination.page - 1) * data.pagination.page_size + index + 1}</td><td className="nw">{order.order_code}</td>
            <td className="nw">{formatDate(order.order_date)}</td><td><Link to={`/customers/${order.customer_id}`} title={order.customer_code}>{order.customer_name}</Link></td>
            <td>{order.product_name}</td><td>{order.quantity}</td><td className="nw">{orderMoney(order.total_amount)}</td><td className="nw">{orderMoney(order.paid_amount)}</td>
            <td><span className={PAYMENT_STATUSES[order.payment_status]?.className}>{PAYMENT_STATUSES[order.payment_status]?.label ?? 'Không xác định'}</span></td>
            <td className="act"><Link className="btn" to={`/orders/${order.id}/edit`} state={{ ordersSearch: location.search }}>Sửa</Link>{' '}
              <button className="btn danger" type="button" disabled={deleting} onClick={(event) => { returnFocus.current = event.currentTarget; setSelected(order); }}>Xóa</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
      <OrderPagination page={data.pagination.page} totalPages={data.pagination.total_pages} pageSize={data.pagination.page_size}
        disabled={deleting} onPageChange={(page) => updateQuery({ ...filters, page })}
        onPageSizeChange={(page_size) => updateQuery({ ...filters, page: 1, page_size })} />
    </>}
    {selected && <DeleteConfirmation order={selected} busy={deleting} onCancel={cancelDelete} onConfirm={confirmDelete} returnFocus={returnFocus.current} />}
  </section>;
}
