// Registration/activation remain owned by the team lead.
import axiosClient from './axiosClient.js';

/**
 * No3 - Đăng ký 2 pha. `phase` = 'validate' chỉ kiểm tra, 'commit' mới ghi DB.
 * Payload có avatar (File) thì gửi multipart, ngược lại gửi JSON.
 */
export function register(payload, phase = 'commit') {
  const { avatar, ...rest } = payload;

  if (avatar instanceof File) {
    const form = new FormData();
    form.append('phase', phase);
    Object.entries(rest).forEach(([key, value]) => form.append(key, value ?? ''));
    form.append('avatar', avatar);
    return axiosClient.post('/api/user/register.php', form);
  }

  return axiosClient.post('/api/user/register.php', { ...rest, phase });
}

/** No4 - Kích hoạt theo token trên URL. */
export const activate = (token) =>
  axiosClient.post('/api/user/activate.php', { token });

export const getProfile = (options = {}) => axiosClient.get('/api/user/profile.php', options);

export function updateProfile(payload) {
  const form = payload instanceof FormData ? payload : new FormData();
  if (!(payload instanceof FormData)) {
    form.append('name', payload.name);
    if (payload.avatar) form.append('avatar', payload.avatar);
  }
  return axiosClient.post('/api/user/profile.php', form);
}

export const changePassword = (payload) => axiosClient.post('/api/user/change_password.php', {
  current_password: payload.current_password,
  new_password: payload.new_password,
  confirm_password: payload.confirm_password,
});

