import axios from 'axios';

/**
 * Các endpoint KHÔNG được tự động đá về /login khi trả 401
 * (vì chính chúng dùng để kiểm tra phiên / đăng nhập).
 */
const AUTH_FREE =
  /\/api\/(auth\/(login|logout|me|forgot_password)|user\/(register|activate))\.php$/;

const axiosClient = axios.create({
  baseURL: '', // rỗng: dùng proxy của Vite -> same-origin, giữ được cookie PHPSESSID
  withCredentials: true,
  timeout: 20000,
  headers: { Accept: 'application/json' },
});

axiosClient.interceptors.request.use((config) => {
  // Khi upload FormData: KHÔNG set Content-Type thủ công để browser tự thêm boundary
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  } else if (config.data !== undefined) {
    config.headers['Content-Type'] = 'application/json';
  }

  return config;
});

axiosClient.interceptors.response.use(
  // Unwrap: nơi gọi nhận thẳng { success, message, data }
  (res) => res.data,
  (error) => {
    const status = error.response?.status;
    const payload = error.response?.data ?? {
      success: false,
      message: 'Không kết nối được máy chủ.',
    };
    const url = error.config?.url ?? '';

    // 401 ở API nghiệp vụ => phiên đã hết hạn / tài khoản bị khóa
    if (status === 401 && !AUTH_FREE.test(url)) {
      window.dispatchEvent(new Event('auth:unauthorized'));
    }

    const err = new Error(payload.message || 'Có lỗi xảy ra.');
    err.status = status;
    err.payload = payload;
    err.errors = payload.errors ?? {};

    return Promise.reject(err);
  }
);

export default axiosClient;
