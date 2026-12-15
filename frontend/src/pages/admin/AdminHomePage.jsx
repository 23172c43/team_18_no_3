import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getUsers } from '../../api/adminApi';

export default function AdminHomePage() {
  const [summary, setSummary] = useState(null); const [error, setError] = useState('');
  useEffect(() => { getUsers({ page: 1, page_size: 10 }).then((response) => setSummary(response.data.summary)).catch(() => setError('Không thể tải thống kê user.')); }, []);
  return <section className="blk"><div className="btns l"><h1>Trang chủ Admin</h1><Link className="btn pri" to="/admin/users">Quản lý user</Link></div>{error&&<p className="crm-alert crm-alert-error">{error}</p>}{summary&&<div className="kpis"><div className="kpi"><strong>{summary.total}</strong><span>Tổng user</span></div><div className="kpi"><strong>{summary.active}</strong><span>Đang hoạt động</span></div><div className="kpi"><strong>{summary.pending}</strong><span>Chưa kích hoạt</span></div><div className="kpi"><strong>{summary.locked}</strong><span>Bị khóa</span></div><div className="kpi"><strong>{summary.reset_requested}</strong><span>Yêu cầu reset</span></div></div>}{!summary&&!error&&<p role="status">Đang tải…</p>}</section>;
}
