import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axiosClient from '../../api/axiosClient';
import { ACTIVITY_TYPES, CONTACT_STATUSES } from '../../utils/constants';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/format';

export const getReminders = (options = {}) => axiosClient.get('/api/dashboard/reminders.php', options);

// SUM(DECIMAL) can exceed the JS safe integer range even for valid individual orders.
function money(value) {
  if (typeof value === 'string' && /^\d+$/.test(value) && BigInt(value) > BigInt(Number.MAX_SAFE_INTEGER)) {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(BigInt(value));
  }
  return formatCurrency(value);
}

const rowStyle = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', justifyContent: 'space-between' };

export default function UserHomePage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const sequence = useRef(0);

  useEffect(() => {
    const current = ++sequence.current;
    const controller = new AbortController();
    const active = () => !controller.signal.aborted && sequence.current === current;
    setLoading(true);
    setError('');
    getReminders({ signal: controller.signal })
      .then((response) => { if (active()) setData(response.data); })
      .catch((failure) => {
        if (active()) setError(failure.status === 403
          ? 'Bạn không có quyền xem nhắc việc.' : 'Không thể tải nhắc việc. Vui lòng thử lại.');
      })
      .finally(() => { if (active()) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  const refresh = () => setRevision((value) => value + 1);
  return <>
    <div style={rowStyle}>
      <h1>Trang chủ</h1><button className="btn" type="button" onClick={refresh}>Làm mới</button>
    </div>
    <section className="blk" aria-label="Truy cập nhanh">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '16px' }}>
        {[
          ['Khách hàng', [['/customers', 'Tìm kiếm'], ['/customers/new', 'Thêm khách hàng'], ['/customers/import', 'Nhập CSV']]],
          ['Đơn hàng', [['/orders', 'Tìm kiếm'], ['/orders/new', 'Thêm đơn hàng']]],
          ['Báo cáo', [['/report', 'Xem báo cáo']]],
          ['Tài khoản', [['/profile', 'Hồ sơ']]],
        ].map(([title, links]) => <div key={title}>
          <h3 style={{ margin: '0 0 8px' }}>{title}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {links.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
          </div>
        </div>)}
      </div>
    </section>
    {loading && <p role="status">Đang tải nhắc việc…</p>}
    {!loading && error && <div className="crm-alert crm-alert-error" role="alert">
      <p>{error}</p><button className="btn" type="button" onClick={refresh}>Thử lại</button>
    </div>}
    {!loading && !error && data && <>
      <section className="kpis" aria-label="Tóm tắt nhắc việc" style={{ marginBottom: '18px' }}>
        {[
          ['Khách cần chăm sóc', data.summary.need_contact_count],
          ['Khách quá hạn', data.summary.overdue_count],
          ['Đơn chưa thanh toán đủ', data.summary.unpaid_order_count],
          ['Còn phải thu', money(data.summary.unpaid_amount)],
        ].map(([label, value]) => <div className="kpi" key={label}>
          <div>{label}</div><div className="v" style={{ overflowWrap: 'anywhere' }}>{value}</div>
        </div>)}
      </section>
      <section className="blk" aria-labelledby="contact-reminders">
        <div style={rowStyle}><h2 id="contact-reminders">Khách hàng cần chăm sóc</h2>
          <Link to="/customers?need_contact=1">Xem tất cả</Link></div>
        {!data.customers.length ? <p>Không có khách hàng cần chăm sóc hôm nay.</p>
          : <div className="table-wrap" role="region" aria-label="Khách cần chăm sóc" tabIndex={0}>
            <table className="lst"><thead><tr>
              <th scope="col">Mã khách</th><th scope="col">Tên khách hàng</th><th scope="col">Thời gian hẹn</th>
              <th scope="col">Chăm sóc gần nhất</th><th scope="col">Tình trạng</th>
            </tr></thead><tbody>{data.customers.slice(0, 10).map((customer) => {
              const overdue = customer.overdue_days > 0;
              const status = CONTACT_STATUSES[overdue ? 'overdue' : 'today'];
              return <tr key={customer.id}>
                <td>{customer.code}</td><td><Link to={`/customers/${customer.id}`}>{customer.name}</Link></td>
                <td className="nw">{formatDateTime(customer.next_contact_at)}</td>
                <td>{ACTIVITY_TYPES[customer.last_activity_type]?.label ?? 'Chưa chăm sóc'}</td>
                <td><span className={status.className}>{status.label}{overdue ? ` ${customer.overdue_days} ngày` : ''}</span></td>
              </tr>;
            })}</tbody></table></div>}
      </section>
      <section className="blk" aria-labelledby="unpaid-reminders">
        <div style={rowStyle}><h2 id="unpaid-reminders">Đơn hàng còn nợ</h2>
          <Link to="/orders?payment_status=1,2">Xem tất cả</Link></div>
        {!data.orders.length ? <p>Không có đơn hàng còn nợ.</p>
          : <div className="table-wrap" role="region" aria-label="Đơn hàng còn nợ" tabIndex={0}>
            <table className="lst"><thead><tr>
              <th scope="col">Mã đơn</th><th scope="col">Khách hàng</th><th scope="col">Ngày đặt</th>
              <th scope="col">Thành tiền</th><th scope="col">Còn phải thu</th>
            </tr></thead><tbody>{data.orders.slice(0, 10).map((order) => <tr key={order.id}>
              <td><Link to={`/orders/${order.id}/edit`}>{order.order_code}</Link></td>
              <td><Link to={`/customers/${order.customer_id}`}>{order.customer_name}</Link></td>
              <td className="nw">{formatDate(order.order_date)}</td>
              <td className="nw">{money(order.total_amount)}</td><td className="nw">{money(order.remaining)}</td>
            </tr>)}</tbody></table></div>}
      </section>
    </>}
  </>;
}
