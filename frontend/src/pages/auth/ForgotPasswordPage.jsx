import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { forgotPassword } from '../../api/authApi';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const gate = useRef(false);
  const mounted = useRef(false);
  const emailInput = useRef(null);

  useEffect(() => {
    mounted.current = true;
    emailInput.current?.focus();
    return () => { mounted.current = false; };
  }, []);

  function change(event) {
    setEmail(event.target.value);
    setError('');
    setNotice('');
  }

  async function submit(event) {
    event.preventDefault();
    if (gate.current) return;

    const value = email.trim();
    if (value === '') {
      setError('Hãy nhập email.');
      return;
    }
    if (!EMAIL_PATTERN.test(value)) {
      setError('Email không đúng định dạng.');
      return;
    }

    gate.current = true;
    setSubmitting(true);
    setError('');
    setNotice('');

    try {
      const response = await forgotPassword(value);
      if (mounted.current) {
        setNotice(response.message || 'Đã ghi nhận yêu cầu.');
        setEmail('');
      }
    } catch (failure) {
      if (!mounted.current) return;
      if (failure.status === 422 && failure.errors?.email) {
        setError(failure.errors.email);
      } else {
        setNotice(failure.message || 'Không thể gửi yêu cầu. Vui lòng thử lại.');
      }
    } finally {
      gate.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  return (
    <section className="blk" aria-labelledby="forgot-title">
      <h1 id="forgot-title">Quên mật khẩu</h1>
      <p className="hint">
        Nhập email đã đăng ký. Yêu cầu sẽ được chuyển tới quản trị viên; hệ thống không tự gửi email.
      </p>

      {notice && <p className="crm-alert crm-alert-success" role="status">{notice}</p>}

      <form onSubmit={submit} noValidate aria-label="Gửi yêu cầu cấp lại mật khẩu" aria-busy={submitting}>
        <fieldset disabled={submitting} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="fr">
            <label htmlFor="forgot-email">Email</label>
            <div className="ctl">
              <input
                id="forgot-email"
                ref={emailInput}
                type="email"
                autoComplete="email"
                value={email}
                onChange={change}
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'forgot-email-error' : undefined}
              />
              {error && <p id="forgot-email-error" className="field-error" role="alert">{error}</p>}
            </div>
          </div>

          <div className="btns l">
            <button type="submit" className="btn pri">{submitting ? 'Đang gửi…' : 'Gửi yêu cầu'}</button>
            <Link className="btn" to="/login">Đăng nhập</Link>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
