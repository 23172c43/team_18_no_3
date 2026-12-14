import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import StepBar from '../../components/common/StepBar';
import { useAuth } from '../../context/AuthContext';
import { register } from '../../api/userApi';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACCEPT = '.jpg,.jpeg,.png,.gif,image/jpeg,image/png,image/gif';
const MAX_AVATAR = 2 * 1024 * 1024;

const blank = {
  email: '', password: '', password_confirm: '', name: '', avatar: null,
};

function validate(form) {
  const errors = {};

  if (form.email.trim() === '') errors.email = 'Hãy nhập email.';
  else if (form.email.trim().length > 100) errors.email = 'Không nhập quá 100 ký tự.';
  else if (!EMAIL_PATTERN.test(form.email.trim())) errors.email = 'Email không đúng định dạng.';

  if (form.password === '') errors.password = 'Hãy nhập mật khẩu.';
  else if (form.password.length < 8 || form.password.length > 32) errors.password = 'Mật khẩu từ 8 đến 32 ký tự.';
  else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) errors.password = 'Mật khẩu phải có cả chữ và số.';

  if (form.password_confirm === '') errors.password_confirm = 'Hãy nhập lại mật khẩu.';
  else if (form.password !== form.password_confirm) errors.password_confirm = 'Mật khẩu nhập lại không khớp.';

  if (form.name.trim() === '') errors.name = 'Hãy nhập tên hiển thị.';
  else if (form.name.trim().length > 50) errors.name = 'Không nhập quá 50 ký tự.';

  if (form.avatar instanceof File) {
    if (!/^image\/(jpeg|png|gif)$/.test(form.avatar.type)) errors.avatar = 'Avatar phải là ảnh jpg, jpeg, png hoặc gif.';
    else if (form.avatar.size > MAX_AVATAR) errors.avatar = 'Avatar không vượt quá 2MB.';
  }

  return errors;
}

export default function RegisterPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState('');
  const gate = useRef(false);
  const mounted = useRef(false);
  const fileInput = useRef(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Đang đăng nhập thì không ở lại màn hình đăng ký.
  useEffect(() => {
    if (!loading && user) navigate('/profile', { replace: true });
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!(form.avatar instanceof File)) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(form.avatar);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [form.avatar]);

  function change(event) {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => (previous[name] ? { ...previous, [name]: undefined } : previous));
    setNotice('');
  }

  function chooseFile(event) {
    const file = event.target.files?.[0] ?? null;
    setForm((previous) => ({ ...previous, avatar: file }));
    setErrors((previous) => (previous.avatar ? { ...previous, avatar: undefined } : previous));
  }

  // Bước 1 -> 2: validate phía client rồi xác nhận phía server
  async function toConfirm(event) {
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
      await register(
        {
          email: form.email.trim(),
          password: form.password,
          password_confirm: form.password_confirm,
          name: form.name.trim(),
          avatar: form.avatar,
        },
        'validate'
      );
      if (mounted.current) setStep(2);
    } catch (error) {
      if (!mounted.current) return;
      if (error.status === 422 && error.errors) {
        setErrors(error.errors);
        setNotice('Vui lòng kiểm tra các trường được đánh dấu.');
      } else {
        setNotice(error.message || 'Không thể kiểm tra dữ liệu. Vui lòng thử lại.');
      }
    } finally {
      gate.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  // Bước 2 -> 3: ghi DB + gửi mail
  async function toDone() {
    if (gate.current) return;
    gate.current = true;
    setSubmitting(true);
    setErrors({});
    setNotice('');

    try {
      await register(
        {
          email: form.email.trim(),
          password: form.password,
          password_confirm: form.password_confirm,
          name: form.name.trim(),
          avatar: form.avatar,
        },
        'commit'
      );
      if (mounted.current) setStep(3);
    } catch (error) {
      if (!mounted.current) return;
      if (error.status === 422 && error.errors) {
        setErrors(error.errors);
        setStep(1);
        setNotice('Vui lòng kiểm tra các trường được đánh dấu.');
      } else {
        setNotice(error.message || 'Không thể hoàn tất đăng ký. Vui lòng thử lại.');
      }
    } finally {
      gate.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  return (
    <section className="blk" aria-labelledby="register-title">
      <h1 id="register-title">Đăng ký tài khoản</h1>
      <StepBar activeStep={step} />

      {notice && <p className="crm-alert crm-alert-error" role="alert">{notice}</p>}

      {step === 1 && (
        <form onSubmit={toConfirm} noValidate aria-label="Nhập thông tin đăng ký" aria-busy={submitting}>
          <fieldset disabled={submitting} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <div className="fr">
              <label htmlFor="reg-email">Email</label>
              <div className="ctl">
                <input id="reg-email" name="email" type="email" autoComplete="email" value={form.email}
                  onChange={change} required
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'reg-email-error' : undefined} />
                {errors.email && <p id="reg-email-error" className="field-error" role="alert">{errors.email}</p>}
              </div>
            </div>

            <div className="fr">
              <label htmlFor="reg-password">Mật khẩu</label>
              <div className="ctl">
                <input id="reg-password" name="password" type="password" autoComplete="new-password"
                  value={form.password} onChange={change} required
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'reg-password-error' : 'reg-password-help'} />
                {errors.password
                  ? <p id="reg-password-error" className="field-error" role="alert">{errors.password}</p>
                  : <p id="reg-password-help" className="hint">Từ 8 đến 32 ký tự, có ít nhất 1 chữ và 1 số.</p>}
              </div>
            </div>

            <div className="fr">
              <label htmlFor="reg-password-confirm">Nhập lại mật khẩu</label>
              <div className="ctl">
                <input id="reg-password-confirm" name="password_confirm" type="password" autoComplete="new-password"
                  value={form.password_confirm} onChange={change} required
                  aria-invalid={Boolean(errors.password_confirm)}
                  aria-describedby={errors.password_confirm ? 'reg-password-confirm-error' : undefined} />
                {errors.password_confirm
                  && <p id="reg-password-confirm-error" className="field-error" role="alert">{errors.password_confirm}</p>}
              </div>
            </div>

            <div className="fr">
              <label htmlFor="reg-name">Tên hiển thị</label>
              <div className="ctl">
                <input id="reg-name" name="name" type="text" autoComplete="name" value={form.name}
                  onChange={change} required maxLength={50}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? 'reg-name-error' : undefined} />
                {errors.name && <p id="reg-name-error" className="field-error" role="alert">{errors.name}</p>}
              </div>
            </div>

            <div className="fr">
              <label htmlFor="reg-avatar">Avatar</label>
              <div className="ctl">
                {preview && (
                  <div>
                    <img src={preview} alt="Xem trước avatar"
                      style={{ width: 96, height: 96, borderRadius: '50%', objectFit: 'cover' }} />
                  </div>
                )}
                <input id="reg-avatar" ref={fileInput} type="file" accept={ACCEPT} onChange={chooseFile}
                  aria-invalid={Boolean(errors.avatar)}
                  aria-describedby={errors.avatar ? 'reg-avatar-error' : 'reg-avatar-help'} />
                {errors.avatar
                  ? <p id="reg-avatar-error" className="field-error" role="alert">{errors.avatar}</p>
                  : <p id="reg-avatar-help" className="hint">Không bắt buộc. JPG, JPEG, PNG hoặc GIF, tối đa 2MB.</p>}
              </div>
            </div>

            <div className="btns l">
              <button type="submit" className="btn pri">{submitting ? 'Đang kiểm tra…' : 'Xác nhận'}</button>
              <Link className="btn" to="/login">Đăng nhập</Link>
            </div>
          </fieldset>
        </form>
      )}

      {step === 2 && (
        <>
          <div className="fr">
            <label>Email</label>
            <div className="ctl"><span>{form.email}</span></div>
          </div>
          <div className="fr">
            <label>Mật khẩu</label>
            <div className="ctl"><span>{form.password}</span></div>
          </div>
          <div className="fr">
            <label>Nhập lại mật khẩu</label>
            <div className="ctl"><span>{form.password_confirm}</span></div>
          </div>
          <div className="fr">
            <label>Tên hiển thị</label>
            <div className="ctl"><span>{form.name}</span></div>
          </div>
          <div className="fr">
            <label>Avatar</label>
            <div className="ctl">
              {preview
                ? <img src={preview} alt="Avatar đã chọn" style={{ width: 96, height: 96, borderRadius: '50%', objectFit: 'cover' }} />
                : <span>(không chọn ảnh)</span>}
            </div>
          </div>

          <div className="btns l">
            <button type="button" className="btn pri" onClick={toDone} disabled={submitting}>
              {submitting ? 'Đang đăng ký…' : 'Đăng ký'}
            </button>
            <button type="button" className="btn" onClick={() => setStep(1)} disabled={submitting}>Sửa lại</button>
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <p className="crm-alert crm-alert-success" role="status">
            Đăng ký thành công. Email kích hoạt đã được gửi tới <strong>{form.email}</strong>.
            Vui lòng bấm vào liên kết trong email trong vòng 24 giờ.
          </p>
          <div className="btns l">
            <Link className="btn pri" to="/login">Đến trang đăng nhập</Link>
          </div>
        </>
      )}
    </section>
  );
}
