import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getUsers } from '../../api/adminApi';

const cards = [
  ['total', 'Tổng user', 'admin-stat--blue'],
  ['active', 'Đang hoạt động', 'admin-stat--green'],
  ['pending', 'Chưa kích hoạt', 'admin-stat--amber'],
  ['locked', 'Bị khóa', 'admin-stat--red'],
  ['reset_requested', 'Yêu cầu reset', 'admin-stat--purple'],
];

export default function AdminHomePage() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    getUsers({ page: 1, page_size: 10 })
      .then((response) => setSummary(response.data.summary))
      .catch(() => setError('Không thể tải thống kê user.'));
  }, []);
  return <section className="admin-dashboard">
    <div className="admin-hero"><div><span className="admin-eyebrow">QUẢN TRỊ HỆ THỐNG</span><h1>Trang chủ Admin</h1><p>Tổng quan nhanh về tài khoản và hoạt động trong CRM.</p></div><Link className="admin-primary-action" to="/admin/users"><span>Quản lý user</span><b aria-hidden="true">→</b></Link></div>
    {error && <p className="crm-alert crm-alert-error" role="alert">{error}</p>}
    {summary ? <div className="admin-stat-grid">{cards.map(([key, label, className]) => <article className={`admin-stat ${className}`} key={key}><span className="admin-stat__label">{label}</span><strong>{summary[key]}</strong><span className="admin-stat__dot" aria-hidden="true" /></article>)}</div> : !error && <div className="admin-loading" role="status">Đang tải thống kê…</div>}
    <div className="admin-tip"><span className="admin-tip__icon" aria-hidden="true">i</span><div><strong>Mẹo quản trị</strong><p>Vào mục Quản lý user để tìm kiếm, lọc trạng thái và xử lý tài khoản nhanh chóng.</p></div></div>
  </section>;
}
