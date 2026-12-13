import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import ProtectedRoute from './components/layout/ProtectedRoute';
import MainLayout from './components/layout/MainLayout';

// TODO pages currently have no exports. Namespace imports let the foundation
// boot without editing teammates' files. A page's default export replaces this
// neutral integration notice automatically; no business data/forms are mocked.
const pageModules = import.meta.glob('./pages/**/*.jsx', { eager: true });
export const APP_ROUTES = Object.freeze([
  { path: '/login', group: 'public', title: 'Đăng nhập', page: 'auth/LoginPage' },
  { path: '/register', group: 'public', title: 'Đăng ký', page: 'auth/RegisterPage' },
  { path: '/activate', group: 'public', title: 'Kích hoạt email', page: 'auth/ActivatePage' },
  { path: '/forgot-password', group: 'public', title: 'Quên mật khẩu', page: 'auth/ForgotPasswordPage' },
  { path: '/admin', group: 'admin', title: 'Trang chủ Admin', page: 'admin/AdminHomePage' },
  { path: '/admin/users', group: 'admin', title: 'Quản lý user', page: 'admin/UserListPage' },
  { path: '/home', group: 'user', title: 'Trang chủ', page: 'user/UserHomePage' },
  { path: '/profile', group: 'user', title: 'Hồ sơ', page: 'user/ProfilePage' },
  { path: '/customers', group: 'user', title: 'Khách hàng', page: 'customers/CustomerListPage' },
  { path: '/customers/new', group: 'user', title: 'Thêm khách hàng', page: 'customers/CustomerFormPage' },
  { path: '/customers/:id/edit', group: 'user', title: 'Sửa khách hàng', page: 'customers/CustomerFormPage' },
  { path: '/customers/import', group: 'user', title: 'Import khách hàng', page: 'customers/CustomerImportPage' },
  { path: '/customers/:id', group: 'user', title: 'Chi tiết khách hàng', page: 'customers/CustomerDetailPage' },
  { path: '/orders', group: 'user', title: 'Đơn hàng', page: 'orders/OrderListPage' },
  { path: '/orders/new', group: 'user', title: 'Thêm đơn hàng', page: 'orders/OrderFormPage' },
  { path: '/orders/:id/edit', group: 'user', title: 'Sửa đơn hàng', page: 'orders/OrderFormPage' },
  { path: '/report', group: 'user', title: 'Báo cáo', page: 'report/ReportPage' },
]);
// Care history and ActivityModal belong to CustomerDetailPage (No9), not a
// standalone URL. Query strings (activation token, reminder filters, customer_id)
// pass through unchanged to the respective page.
function PageSlot({ page, title }) {
  const module = pageModules[`./pages/${page}.jsx`];
  const Component = module && Reflect.get(module, 'default');
  if (Component) return <Component />;
  return (
    <section className="blk crm-pending" aria-labelledby="pending-title">
      <h1 id="pending-title">{title}</h1>
      <p role="status">Chức năng này đang chờ triển khai.</p>
      <p className="hint">Giao diện sẽ được bổ sung trong đợt tiếp theo.</p>
    </section>
  );
}

function HomeRedirect() {
  const { role, loading } = useAuth();
  if (loading) return <div className="page-loading" role="status">Đang tải…</div>;
  return <Navigate to={role === 'admin' ? '/admin' : role === 'user' ? '/home' : '/login'} replace />;
}

export default function App() {
  const location = useLocation();
  const routes = (group) => APP_ROUTES.filter((route) => route.group === group).map((route) => (
    <Route key={route.path} path={route.path} element={<PageSlot {...route} />} />
  ));
  return (
    <>
      {location.state?.logoutError && <p className="crm-logout-error" role="alert">{location.state.logoutError}</p>}
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route element={<MainLayout publicView />}>
          {routes('public')}
        </Route>
        <Route element={<ProtectedRoute role="admin"><MainLayout /></ProtectedRoute>}>
          {routes('admin')}
        </Route>
        <Route element={<ProtectedRoute role="user"><MainLayout /></ProtectedRoute>}>
          {routes('user')}
        </Route>
        <Route element={<MainLayout publicView />}>
          <Route path="*" element={(
            <section className="blk">
              <h1>Không tìm thấy trang</h1>
              <p>Đường dẫn không tồn tại.</p>
              <Link className="btn" to="/">Trở về trang chủ</Link>
            </section>
          )} />
        </Route>
      </Routes>
    </>
  );
}

