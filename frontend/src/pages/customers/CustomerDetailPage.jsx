import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { deleteCustomerActivity, getCustomerDetail } from '../../api/customerApi';
import ActivityModal from './ActivityModal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { ACTIVITY_TYPES, CUSTOMER_TYPES, PAYMENT_STATUSES } from '../../utils/constants';
import { formatCurrency, formatDateTime } from '../../utils/format';

const messageFor = (error) => error.status === 401 ? 'Phiên đăng nhập đã hết hạn.' : error.status === 404 ? 'Không tìm thấy khách hàng.' : 'Không thể tải chi tiết khách hàng.';

export default function CustomerDetailPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState(null); const [error, setError] = useState(''); const [activityOpen, setActivityOpen] = useState(false); const [remove, setRemove] = useState(null); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { const controller = new AbortController(); setError(''); getCustomerDetail(id, { signal: controller.signal }).then((response) => setDetail(response.data)).catch((failure) => { if (!controller.signal.aborted) setError(messageFor(failure)); }); return () => controller.abort(); }, [id]);
  useEffect(() => load(), [load]);
  const deleteActivity = async () => { setBusy(true); try { await deleteCustomerActivity(remove.id); setRemove(null); load(); } catch (failure) { setError(failure.status === 422 ? failure.message : 'Không thể xóa lịch sử chăm sóc.'); } finally { setBusy(false); } };
  if (error && !detail) return <section className="blk"><p className="crm-alert crm-alert-error" role="alert">{error}</p><Link className="btn" to="/customers">Quay lại</Link></section>;
  if (!detail) return <section className="blk"><p role="status">Đang tải…</p></section>;
  const { customer, stats, activities, orders } = detail;
  return <section className="blk"><div className="btns"><Link className="btn" to="/customers">← Khách hàng</Link><Link className="btn" to={`/customers/${id}/edit`}>Sửa</Link><Link className="btn pri" to={`/orders/new?customer_id=${id}`}>Tạo đơn hàng</Link></div>
    <h1>{customer.name}</h1><p>{customer.code} · {CUSTOMER_TYPES[customer.customer_type]?.label} · {customer.email || '—'} · {customer.phone || '—'}</p>
    <div className="kpis"><div className="kpi"><strong>{stats.order_count}</strong><span>Số đơn</span></div><div className="kpi"><strong>{formatCurrency(stats.revenue)}</strong><span>Doanh thu</span></div><div className="kpi"><strong>{formatCurrency(stats.paid)}</strong><span>Đã thu</span></div><div className="kpi"><strong>{formatCurrency(stats.remaining)}</strong><span>Còn phải thu</span></div><div className="kpi"><strong>{formatDateTime(stats.last_activity_at)}</strong><span>Chăm sóc gần nhất</span></div><div className="kpi"><strong>{formatDateTime(stats.next_contact_at)}</strong><span>Hẹn tiếp theo</span></div></div>
    <div className="btns"><h2>Lịch sử chăm sóc</h2><button className="btn pri" type="button" onClick={() => setActivityOpen(true)}>Thêm chăm sóc</button></div>
    {activities.length === 0 ? <p>Chưa có lịch sử chăm sóc.</p> : <div className="table-wrap" tabIndex="0"><table className="lst"><thead><tr><th>Thời gian</th><th>Hình thức</th><th>Nội dung</th><th>Hẹn tiếp theo</th><th /></tr></thead><tbody>{activities.map((activity) => <tr key={activity.id}><td>{formatDateTime(activity.activity_at)}</td><td>{ACTIVITY_TYPES[activity.activity_type]?.label || 'Khác'}</td><td>{activity.content}</td><td>{formatDateTime(activity.next_contact_at)}</td><td><button className="btn danger" type="button" onClick={() => setRemove(activity)}>Xóa</button></td></tr>)}</tbody></table></div>}
    <h2>Đơn hàng</h2>{orders.length === 0 ? <p>Chưa có đơn hàng.</p> : <div className="table-wrap" tabIndex="0"><table className="lst"><thead><tr><th>Mã đơn</th><th>Ngày</th><th>Sản phẩm</th><th>Tổng tiền</th><th>Trạng thái</th></tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td>{order.order_code}</td><td>{formatDateTime(order.order_date)}</td><td>{order.product_name} × {order.quantity}</td><td>{formatCurrency(order.total_amount)}</td><td>{PAYMENT_STATUSES[order.payment_status]?.label || '—'}</td></tr>)}</tbody></table></div>}
    {error && <p className="crm-alert crm-alert-error" role="alert">{error}</p>}
    <ActivityModal open={activityOpen} customerId={id} onClose={() => setActivityOpen(false)} onSaved={() => { setActivityOpen(false); load(); }} />
    {remove && <ConfirmDialog title="Xóa lịch sử chăm sóc" message="Bạn có chắc muốn xóa lịch sử này?" confirmLabel="Xóa" danger loading={busy} onCancel={() => setRemove(null)} onConfirm={deleteActivity} />}
  </section>;
}
