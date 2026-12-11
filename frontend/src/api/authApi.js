import axiosClient from './axiosClient';

/** No1 - Đăng nhập gộp user/admin. login_id = email (user) hoặc login_id (admin). */
export const login = (loginId, password) =>
  axiosClient.post('/api/auth/login.php', { login_id: loginId, password });

/** Đăng xuất: hủy đúng $_SESSION['user'] hoặc $_SESSION['admin']. */
export const logout = () => axiosClient.post('/api/auth/logout.php');

/** Kiểm tra phiên khi F5. Trả 401 nếu chưa đăng nhập. */
export const me = () => axiosClient.get('/api/auth/me.php');

/** No1 - Quên mật khẩu: chỉ bật cờ reset_requested, không gửi mail. */
export const forgotPassword = (email) =>
  axiosClient.post('/api/auth/forgot_password.php', { email });
