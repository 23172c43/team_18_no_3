import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as authApi from '../api/authApi';

const AuthContext = createContext(null);

/**
 * Giữ state đăng nhập cho toàn app.
 * - Khi F5: gọi GET /api/auth/me.php để khôi phục phiên (loading = true trong lúc chờ).
 * - Khi server trả 401 ở API nghiệp vụ (bị khóa / hết hạn): xóa user,
 *   ProtectedRoute tự chuyển về /login.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // { id, email, name, avatar, role }
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await authApi.me();
      setUser(res.data ?? null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('auth:unauthorized', onUnauthorized);

    return () => window.removeEventListener('auth:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(
    async (loginId, password) => {
      await authApi.login(loginId, password);
      await refresh();
    },
    [refresh]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const value = {
    user,
    role: user?.role ?? null,
    isAuthenticated: Boolean(user),
    loading,
    refresh,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);

  if (!ctx) {
    throw new Error('useAuth phải dùng bên trong <AuthProvider>');
  }

  return ctx;
}
