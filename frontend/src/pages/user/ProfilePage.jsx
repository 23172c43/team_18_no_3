import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { changePassword, getProfile, updateProfile } from '../../api/userApi';

function Avatar({ src, preview }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const style = { width: 96, height: 96, maxWidth: '100%', borderRadius: '50%', objectFit: 'cover', background: '#C9CED6' };
  return src && !failed ? <img src={src} alt={preview ? 'Xem trước avatar' : 'Avatar hiện tại'} style={style} onError={() => setFailed(true)} />
    : <svg role="img" aria-label="Avatar mặc định" viewBox="0 0 32 32" style={style}>
      <circle cx="16" cy="11" r="6" fill="white" /><path d="M4 32v-4a12 12 0 0 1 24 0v4Z" fill="white" />
    </svg>;
}

function failureMessage(error, fallback) {
  if (error.status === 403) return 'Bạn không có quyền truy cập hồ sơ.';
  if (error.status === 401) return 'Phiên đăng nhập đã hết hạn.';
  if (error.status === 422) return 'Vui lòng kiểm tra các trường được đánh dấu.';
  return fallback;
}

const passwordFields = [
  ['current_password', 'Mật khẩu hiện tại', 'current-password'],
  ['new_password', 'Mật khẩu mới', 'new-password'],
  ['confirm_password', 'Nhập lại mật khẩu mới', 'new-password'],
];
const blankPasswords = () => ({ current_password: '', new_password: '', confirm_password: '' });

export default function ProfilePage() {
  const { refresh } = useAuth();
  const [profile, setProfile] = useState(null);
  const [name, setName] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);
  const [profileErrors, setProfileErrors] = useState({});
  const [profileNotice, setProfileNotice] = useState({});
  const [profileSaving, setProfileSaving] = useState(false);
  const [passwords, setPasswords] = useState(blankPasswords);
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordNotice, setPasswordNotice] = useState({});
  const [passwordSaving, setPasswordSaving] = useState(false);
  const mounted = useRef(false);
  const profileGate = useRef(false);
  const passwordGate = useRef(false);
  const fileInput = useRef(null);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    getProfile({ signal: controller.signal }).then((response) => {
      if (controller.signal.aborted) return;
      setProfile(response.data);
      setName(response.data.name);
    }).catch((error) => {
      if (!controller.signal.aborted) setLoadError(failureMessage(error, 'Không thể tải hồ sơ. Vui lòng thử lại.'));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    if (!file) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function chooseFile(event) {
    const selected = event.target.files?.[0] ?? null;
    let error = '';
    if (selected && (!/\.(jpe?g|png|gif)$/i.test(selected.name)
      || !['image/jpeg', 'image/png', 'image/gif'].includes(selected.type))) {
      error = 'Avatar phải là ảnh jpg, jpeg, png hoặc gif.';
    } else if (selected?.size > 2 * 1024 * 1024) error = 'Avatar không vượt quá 2MB.';
    setProfileErrors((previous) => ({ ...previous, avatar: error }));
    setProfileNotice({});
    setFile(error ? null : selected);
    if (error) event.target.value = '';
  }

  async function saveProfile(event) {
    event.preventDefault();
    if (profileGate.current) return;
    const errors = {};
    if (!name.trim()) errors.name = 'Hãy nhập tên hiển thị.';
    else if ([...name.trim()].length > 50) errors.name = 'Không nhập quá 50 ký tự.';
    if (profileErrors.avatar) errors.avatar = profileErrors.avatar;
    setProfileErrors(errors);
    setProfileNotice({});
    if (Object.keys(errors).length) return;
    profileGate.current = true;
    setProfileSaving(true);
    try {
      const response = await updateProfile({ name: name.trim(), avatar: file });
      if (!mounted.current) return;
      setProfile(response.data);
      setName(response.data.name);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setProfileNotice({ success: true, message: 'Đã cập nhật hồ sơ.' });
      // The shared AuthContext contract refreshes me and updates the header.
      await refresh();
    } catch (error) {
      if (mounted.current) {
        setProfileErrors(error.status === 422 ? error.errors : {});
        setProfileNotice({ message: failureMessage(error, 'Không thể cập nhật hồ sơ. Vui lòng thử lại.') });
      }
    } finally {
      profileGate.current = false;
      if (mounted.current) setProfileSaving(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    if (passwordGate.current) return;
    passwordGate.current = true;
    setPasswordSaving(true);
    setPasswordErrors({});
    setPasswordNotice({});
    try {
      await changePassword(passwords);
      if (mounted.current) {
        setPasswords(blankPasswords());
        setPasswordNotice({ success: true, message: 'Đã đổi mật khẩu.' });
      }
    } catch (error) {
      if (mounted.current) {
        setPasswordErrors(error.status === 422 ? error.errors : {});
        setPasswordNotice({ message: failureMessage(error, 'Không thể đổi mật khẩu. Vui lòng thử lại.') });
      }
    } finally {
      passwordGate.current = false;
      if (mounted.current) setPasswordSaving(false);
    }
  }

  function notice(value) {
    return value.message && <p className={`crm-alert crm-alert-${value.success ? 'success' : 'error'}`}
      role={value.success ? 'status' : 'alert'}>{value.message}</p>;
  }

  return <>
    <h1>Hồ sơ</h1>
    {loading && <p role="status">Đang tải hồ sơ…</p>}
    {!loading && loadError && <div role="alert" className="crm-alert crm-alert-error">
      <p>{loadError}</p><button type="button" className="btn" onClick={() => setRevision((value) => value + 1)}>Thử lại</button>
    </div>}
    {!loading && !loadError && profile && <>
      <section className="blk" aria-labelledby="account-title">
        <h2 id="account-title">Thông tin tài khoản</h2>
        <form onSubmit={saveProfile} noValidate aria-label="Cập nhật hồ sơ" aria-busy={profileSaving}>
          <fieldset disabled={profileSaving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <div className="fr"><label htmlFor="profile-email">Email</label>
              <input id="profile-email" type="email" value={profile.email} readOnly /></div>
            <div className="fr"><label htmlFor="profile-name">Tên hiển thị</label><div className="ctl">
              <input id="profile-name" value={name} onChange={(event) => setName(event.target.value)} required
                aria-invalid={Boolean(profileErrors.name)} aria-describedby={profileErrors.name ? 'profile-name-error' : undefined} />
              {profileErrors.name && <p id="profile-name-error" role="alert">{profileErrors.name}</p>}
            </div></div>
            <div className="fr"><label htmlFor="profile-avatar">Avatar</label><div className="ctl">
              <div><Avatar src={preview || (profile.avatar ? `/web/avatar/${encodeURIComponent(profile.avatar)}` : '')} preview={Boolean(preview)} /></div>
              <input id="profile-avatar" ref={fileInput} type="file" accept=".jpg,.jpeg,.png,.gif,image/jpeg,image/png,image/gif"
                onChange={chooseFile} aria-invalid={Boolean(profileErrors.avatar)} aria-describedby="avatar-help avatar-error" />
              <p id="avatar-help" className="hint">JPG, JPEG, PNG hoặc GIF, tối đa 2MB. Bỏ trống để giữ ảnh cũ.</p>
              <p id="avatar-error" role={profileErrors.avatar ? 'alert' : undefined}>{profileErrors.avatar || ''}</p>
            </div></div>
            <button type="submit" className="btn pri">{profileSaving ? 'Đang cập nhật…' : 'Cập nhật'}</button>
          </fieldset>
          {notice(profileNotice)}
        </form>
      </section>
      <section className="blk" aria-labelledby="password-title">
        <h2 id="password-title">Đổi mật khẩu</h2>
        <form onSubmit={savePassword} noValidate aria-label="Đổi mật khẩu" aria-busy={passwordSaving}>
          <fieldset disabled={passwordSaving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            {passwordFields.map(([field, label, autoComplete]) => <div className="fr" key={field}>
              <label htmlFor={field}>{label}</label><div className="ctl">
                <input id={field} type="password" autoComplete={autoComplete} required value={passwords[field]}
                  onChange={(event) => setPasswords((previous) => ({ ...previous, [field]: event.target.value }))}
                  aria-invalid={Boolean(passwordErrors[field])} aria-describedby={passwordErrors[field] ? `${field}-error` : undefined} />
                {passwordErrors[field] && <p id={`${field}-error`} role="alert">{passwordErrors[field]}</p>}
              </div>
            </div>)}
            <p className="hint">Mật khẩu mới từ 8 đến 32 ký tự, có chữ và số, khác mật khẩu hiện tại.</p>
            <button type="submit" className="btn pri">{passwordSaving ? 'Đang đổi mật khẩu…' : 'Đổi mật khẩu'}</button>
          </fieldset>
          {notice(passwordNotice)}
        </form>
      </section>
    </>}
  </>;
}
