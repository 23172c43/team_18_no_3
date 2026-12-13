import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { deleteCustomer, exportCustomers, getCustomers } from '../../api/customerApi';
import Pagination from '../../components/common/Pagination';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { CUSTOMER_TYPES, DEFAULT_PAGE_SIZE } from '../../utils/constants';

const readFilters = (params) => ({ q: params.get('q') ?? '', customer_type: (params.get('customer_type') ?? '').split(',').filter(Boolean), date_from: params.get('date_from') ?? '', date_to: params.get('date_to') ?? '', need_contact: params.get('need_contact') === '1', page: params.get('page') ?? '1', page_size: params.get('page_size') ?? String(DEFAULT_PAGE_SIZE) });
const messageFor = (error) => error.status === 401 ? 'Phiên đăng nhập đã hết hạn.' : error.status === 422 ? error.message : 'Không thể xử lý yêu cầu.';

export default function CustomerListPage() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const [draft, setDraft] = useState(filters); const [data, setData] = useState(null); const [error, setError] = useState(''); const [selected, setSelected] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(filters); const controller = new AbortController(); setError(''); getCustomers(filters, { signal: controller.signal }).then((response) => setData(response.data)).catch((failure) => { if (!controller.signal.aborted) setError(messageFor(failure)); }); return () => controller.abort(); }, [filters]);
  const updateQuery = (next) => { const query = new URLSearchParams(); Object.entries(next).forEach(([key, value]) => { const text = Array.isArray(value) ? value.join(',') : value === true ? '1' : String(value ?? ''); if (text) query.set(key, text); }); setParams(query); };
  const download = async () => { const response = await exportCustomers(filters); const url = URL.createObjectURL(response); const link = document.createElement('a'); link.href = url; link.download = `customers_${Date.now()}.csv`; link.click(); URL.revokeObjectURL(url); };
  const remove = async () => { setBusy(true); try { await deleteCustomer(selected.id); setSelected(null); updateQuery(filters); } catch (failure) { setError(messageFor(failure)); } finally { setBusy(false); } };
  return <section className="blk"><h1>Khách hàng</h1>
    <form onSubmit={(event) => { event.preventDefault(); updateQuery({ ...draft, page: 1 }); }}>
      <div className="fr"><label htmlFor="customer-q">Từ khóa</label><div className="ctl"><input id="customer-q" maxLength="100" value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder="Mã, tên, email, số điện thoại" /></div></div>
      <div className="fr"><span>Phân loại</span><fieldset className="ctl" style={{ border: 0, padding: 0 }}><label><input type="checkbox" checked={draft.customer_type.includes('1')} onChange={(event) => setDraft({ ...draft, customer_type: event.target.checked ? [...draft.customer_type, '1'] : draft.customer_type.filter((v) => v !== '1') })} /> {CUSTOMER_TYPES[1].label}</label> <label><input type="checkbox" checked={draft.customer_type.includes('2')} onChange={(event) => setDraft({ ...draft, customer_type: event.target.checked ? [...draft.customer_type, '2'] : draft.customer_type.filter((v) => v !== '2') })} /> {CUSTOMER_TYPES[2].label}</label></fieldset></div>
      <div className="fr"><label htmlFor="customer-from">Tạo từ</label><div className="ctl"><input id="customer-from" type="date" value={draft.date_from} onChange={(event) => setDraft({ ...draft, date_from: event.target.value })} /></div></div><div className="fr"><label htmlFor="customer-to">Tạo đến</label><div className="ctl"><input id="customer-to" type="date" value={draft.date_to} onChange={(event) => setDraft({ ...draft, date_to: event.target.value })} /></div></div>
      <label><input type="checkbox" checked={draft.need_contact} onChange={(event) => setDraft({ ...draft, need_contact: event.target.checked })} /> Cần chăm sóc</label><div className="btns l"><button className="btn pri" type="submit">Tìm kiếm</button><button className="btn" type="button" onClick={download}>Export CSV</button><Link className="btn" to="/customers/new">Thêm khách hàng</Link></div>
    </form>
    {error && <p className="crm-alert crm-alert-error" role="alert">{error}</p>}
    {!data && !error ? <p role="status">Đang tải…</p> : data && <>{data.items.length === 0 ? <p role="status">Không có khách hàng phù hợp.</p> : <div className="table-wrap" tabIndex="0"><table className="lst"><thead><tr>{['STT', 'Mã', 'Tên', 'Loại', 'Email', 'Điện thoại', 'Số đơn', 'Doanh thu', 'Thao tác'].map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead><tbody>{data.items.map((customer, index) => <tr key={customer.id}><td>{(data.pagination.page - 1) * data.pagination.page_size + index + 1}</td><td>{customer.code}</td><td><Link to={`/customers/${customer.id}`}>{customer.name}</Link></td><td>{CUSTOMER_TYPES[customer.customer_type]?.label}</td><td>{customer.email || '—'}</td><td>{customer.phone || '—'}</td><td>{customer.order_count}</td><td>{customer.revenue}</td><td><Link className="btn" to={`/customers/${customer.id}/edit`}>Sửa</Link> <button className="btn danger" type="button" onClick={() => setSelected(customer)}>Xóa</button></td></tr>)}</tbody></table></div>}
      <Pagination page={data.pagination.page} totalPages={data.pagination.total_pages} pageSize={data.pagination.page_size} onPageChange={(page) => updateQuery({ ...filters, page })} onPageSizeChange={(page_size) => updateQuery({ ...filters, page: 1, page_size })} /></>}
    {selected && <ConfirmDialog title="Xóa khách hàng" message={`Bạn có chắc muốn xóa ${selected.name}?`} confirmLabel="Xóa" danger loading={busy} onCancel={() => setSelected(null)} onConfirm={remove} />}
  </section>;
}
