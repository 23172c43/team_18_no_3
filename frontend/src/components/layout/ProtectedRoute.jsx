import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const HOME_BY_ROLE = {
  admin: '/admin',
  user: '/home',
};

/**
 * Chặn truy cập sai quyền ở phía UI (server vẫn kiểm tra lại — đây chỉ là lớp UX).
 * Dùng làm layout route:
 *   <Route element={<ProtectedRoute role="user"><MainLayout /></ProtectedRoute>}>
 *
 * role: 'user' | 'admin' | undefined (chỉ cần đăng nhập)
 */
export default function ProtectedRoute({ role, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="page-loading">Đang tải…</div>;
  }

  if (!user) {
    // Keep the query string too, so post-login return restores e.g. ?customer_id=123.
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  if (role && user.role !== role) {
    return <Navigate to={HOME_BY_ROLE[user.role] ?? '/login'} replace />;
  }

  return children;
}
