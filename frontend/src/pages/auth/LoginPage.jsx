import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const HOME_BY_ROLE = { admin: '/admin', user: '/home' };

const blankForm = { login_id: '', password: '' };

function validate(form) {
  const errors = {};

  if (form.login_id.trim() === '') {
    errors.login_id = 'Hãy nhập login id';
  } else if (form.login_id.trim().length < 4) {
    errors.login_id = 'Hãy nhập login id tối thiểu 4 ký tự';
  }

  if (form.password === '') {
    errors.password = 'Hãy nhập password';
  } else if (form.password.length < 6) {
    errors.password = 'Hãy nhập mật khẩu tối thiểu 6 ký tự';
  }

  return errors;
}

export default function LoginPage() {
  const { user, role, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [form, setForm] = useState(blankForm);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const gate = useRef(false);
  const mounted = useRef(false);
  const loginInput = useRef(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Đã đăng nhập (vd. bấm back) thì không ở lại màn hình login.
  useEffect(() => {
    if (!loading && user) {
      navigate(location.state?.from ?? HOME_BY_ROLE[role] ?? '/home', { replace: true });
    }
  }, [loading, user, role, navigate, location.state]);

  useEffect(() => {
    if (!loading && !user) loginInput.current?.focus();
  }, [loading, user]);

  function change(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => (previous[name] ? { ...previous, [name]: undefined } : previous));
    setNotice('');
  }

  async function submit(event) {
    event.preventDefault();
    if (gate.current) return;

    const found = validate(form);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      setNotice('');
      return;
    }

    gate.current = true;
    setSubmitting(true);
    setErrors({});
    setNotice('');

    try {
      await login(form.login_id.trim(), form.password);
      // AuthContext.refresh() đã cập nhật user; effect phía trên sẽ điều hướng.
    } catch (error) {
      if (!mounted.current) return;

      if (error.status === 422 && error.errors) {
        setErrors(error.errors);
      } else {
        setNotice(error.message || 'Không thể đăng nhập. Vui lòng thử lại.');
      }
      setForm((previous) => ({ ...previous, password: '' }));
    } finally {
      gate.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  return (
    <section className="blk" aria-labelledby="login-title">
      <h1 id="login-title">Đăng nhập</h1>
      <p className="hint">
        User nhập email, admin nhập login id. Hệ thống dùng chung một màn hình đăng nhập.
      </p>

      {notice && <p className="crm-alert crm-alert-error" role="alert">{notice}</p>}

      <form onSubmit={submit} noValidate aria-label="Đăng nhập" aria-busy={submitting}>
        <fieldset disabled={submitting} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="fr">
            <label htmlFor="login_id">Người dùng</label>
            <div className="ctl">
              <input
                id="login_id"
                name="login_id"
                ref={loginInput}
                type="text"
                autoComplete="username"
                value={form.login_id}
                onChange={change}
                required
                aria-invalid={Boolean(errors.login_id)}
                aria-describedby={errors.login_id ? 'login_id-error' : 'login_id-help'}
              />
              {errors.login_id
                ? <p id="login_id-error" className="field-error" role="alert">{errors.login_id}</p>
                : <p id="login_id-help" className="hint">Email (user) hoặc login id (admin).</p>}
            </div>
          </div>

          <div className="fr">
            <label htmlFor="password">Mật khẩu</label>
            <div className="ctl">
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={form.password}
                onChange={change}
                required
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'password-error' : undefined}
              />
              {errors.password && <p id="password-error" className="field-error" role="alert">{errors.password}</p>}
            </div>
          </div>

          <div className="btns l">
            <button type="submit" className="btn pri">{submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
            <Link className="btn" to="/forgot-password">Quên mật khẩu</Link>
            <Link className="btn" to="/register">Đăng ký</Link>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
