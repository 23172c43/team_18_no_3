import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const navigation = {
  admin: [['/admin', 'Trang chủ Admin'], ['/admin/users', 'Quản lý user']],
  user: [['/home', 'Trang chủ'], ['/customers', 'Khách hàng'], ['/orders', 'Đơn hàng'], ['/report', 'Báo cáo'], ['/profile', 'Hồ sơ']],
  public: [['/login', 'Đăng nhập'], ['/register', 'Đăng ký']],
};

function Avatar({ filename }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [filename]);
  return (
    <span className="crm-avatar" aria-hidden="true">
      {filename && !failed ? (
        <img src={`/web/avatar/${encodeURIComponent(filename)}`} alt="" width="32" height="32" onError={() => setFailed(true)} />
      ) : (
        <svg viewBox="0 0 32 32" focusable="false"><circle cx="16" cy="11" r="6" /><path d="M4 32v-4a12 12 0 0 1 24 0v4Z" /></svg>
      )}
    </span>
  );
}

/**
 * Use below AuthProvider + Router. ProtectedRoute owns access control.
 * publicView shows public navigation; children override the default <Outlet />.
 * Identity/logout come only from the existing useAuth contract (no session API).
 */
export default function MainLayout({ publicView = false, children }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [navOpen, setNavOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const account = useRef(null);
  const navToggle = useRef(null);
  const role = publicView ? 'public' : user?.role;
  const links = navigation[role] ?? [];
  const home = user?.role === 'admin' ? '/admin' : user?.role === 'user' ? '/home' : '/login';

  useEffect(() => {
    setNavOpen(false);
    account.current?.removeAttribute('open');
  }, [location.pathname, location.search]);

  useEffect(() => {
    const closeOutside = (event) => {
      if (!account.current?.contains(event.target)) account.current?.removeAttribute('open');
    };
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      if (account.current?.open) {
        account.current.removeAttribute('open');
        account.current.querySelector('summary')?.focus();
      }
      if (navToggle.current?.getAttribute('aria-expanded') === 'true') {
        navToggle.current.focus();
      }
      setNavOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch {
      // AuthContext clears local identity even on failure, so the protected
      // layout unmounts. Preserve server-failure feedback on the public route.
      navigate('/login', { replace: true, state: {
        logoutError: 'Máy chủ chưa xác nhận đăng xuất. Phiên trên máy chủ có thể vẫn còn hoạt động.',
      } });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="crm-shell">
      <a className="crm-skip" href="#crm-content">Chuyển đến nội dung</a>
      <header className="crm-header">
        <Link className="crm-brand" to={home} aria-label="CRM No3 — Trang chủ">
          <span className="crm-brand-mark" aria-hidden="true">N3</span>
          <span>CRM No3<small>Quản lý khách hàng</small></span>
        </Link>
        <div className="crm-header-actions">
          {user ? (
            <details className="crm-account" ref={account}>
              <summary>
                <Avatar filename={user.role === 'admin' ? null : user.avatar} />
                <span className="crm-account-name">{user.name || user.login_id || user.email}</span>
                <span aria-hidden="true">▾</span>
              </summary>
              <div className="crm-account-menu">
                <p className="hint">{user.login_at || (user.role === 'admin' ? 'Quản trị viên' : 'Tài khoản User')}</p>
                {user.role === 'user' && <Link to="/profile">Hồ sơ</Link>}
                <button type="button" onClick={handleLogout} disabled={loggingOut}>
                  {loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
                </button>
              </div>
            </details>
          ) : <Link className="btn" to="/login">Đăng nhập</Link>}
          <button ref={navToggle} type="button" className="btn crm-nav-toggle" aria-controls="crm-navigation"
            aria-expanded={navOpen} onClick={() => setNavOpen((open) => !open)}>
            {navOpen ? 'Đóng menu' : 'Mở menu'}
          </button>
        </div>
      </header>
      <nav id="crm-navigation" className={`crm-nav${navOpen ? ' is-open' : ''}`} aria-label="Điều hướng chính">
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => isActive ? 'is-active' : undefined}>
            {label}
          </NavLink>
        ))}
      </nav>
      <main id="crm-content" className="crm-content" tabIndex="-1">
        {children ?? <Outlet />}
      </main>
      <footer className="crm-footer">CRM No3 · Quản lý khách hàng</footer>
    </div>
  );
}

