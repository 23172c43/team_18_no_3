import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getUsers } from '../../api/adminApi';

export default function AdminHomePage() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getUsers({ page: 1, page_size: 10 })
      .then((response) => {
        // axiosClient đã unwrap -> response = { success, message, data: { items, summary, pagination } }
        setSummary(response?.data?.summary ?? null);
      })
      .catch(() => setError('Không thể tải thống kê user.'));
  }, []);

  if (error) {
    return (
      <section className="blk">
        <div className="btns l">
          <h1>Trang chủ Admin</h1>
          <Link className="btn pri" to="/admin/users">Quản lý user</Link>
        </div>
        <p className="crm-alert crm-alert-error">{error}</p>
      </section>
    );
  }

  if (!summary) {
    return (
      <section className="blk">
        <div className="btns l">
          <h1>Trang chủ Admin</h1>
          <Link className="btn pri" to="/admin/users">Quản lý user</Link>
        </div>
        <p role="status">Đang tải…</p>
      </section>
    );
  }

  return (
    <section className="blk">
      <div className="btns l">
        <h1>Trang chủ Admin</h1>
        <Link className="btn pri" to="/admin/users">Quản lý user</Link>
      </div>
      <div className="kpis">
        <div className="kpi">
          <div className="v">{summary.total}</div>
          <div className="lbl">Tổng user</div>
        </div>
        <div className="kpi">
          <div className="v">{summary.active}</div>
          <div className="lbl">Đang hoạt động</div>
        </div>
        <div className="kpi">
          <div className="v">{summary.pending}</div>
          <div className="lbl">Chưa kích hoạt</div>
        </div>
        <div className="kpi">
          <div className="v">{summary.locked}</div>
          <div className="lbl">Bị khóa</div>
        </div>
        <div className="kpi">
          <div className="v">{summary.reset_requested}</div>
          <div className="lbl">Yêu cầu reset</div>
        </div>
      </div>
    </section>
  );
}
