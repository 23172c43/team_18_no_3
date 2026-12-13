// Registration/activation remain owned by the team lead.
import axiosClient from './axiosClient.js';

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

