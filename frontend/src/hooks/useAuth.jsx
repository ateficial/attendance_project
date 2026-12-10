import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { t } from '../lib/i18n';
import { ApiError, fetchCurrentUser, loginWithCustomAuth, revokeCustomSession } from '../lib/apiClient';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [lang, setLang] = useState(() => localStorage.getItem('lang') === 'ar' ? 'ar' : 'en');

  const restore = useCallback(async () => {
    setLoading(true);
    setConnectionError(false);
    try {
      setUser(await fetchCurrentUser());
    } catch (error) {
      if (error.status === 401) setUser(null);
      else setConnectionError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    for (const key of ['smart_attendance_auth_v1', 'smart_attendance_remember', 'auth_user', 'auth_type', 'auth_token', 'pocketbase_auth']) {
      localStorage.removeItem(key);
    }
    const clearUser = () => setUser(null);
    window.addEventListener('attendance-session-ended', clearUser);
    void restore();
    return () => window.removeEventListener('attendance-session-ended', clearUser);
  }, [restore]);

  useEffect(() => {
    localStorage.setItem('lang', lang);
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  async function login(email, password, role, remember) {
    try {
      const account = await loginWithCustomAuth(role, email, password, remember);
      setConnectionError(false);
      setUser(account);
      return { success: true, user: account, role: account.role };
    } catch (error) {
      if (error instanceof ApiError && [400, 401, 403].includes(error.status)) {
        return { success: false, error: t('loginFailed', lang) };
      }
      return { success: false, error: t('networkError', lang) };
    }
  }

  async function logout() {
    try {
      await revokeCustomSession();
      setUser(null);
      return true;
    } catch {
      toast.error(t('networkError', lang));
      return false;
    }
  }

  const toggleLang = () => setLang((prev) => prev === 'en' ? 'ar' : 'en');
  const i = (key) => t(key, lang);

  return (
    <AuthContext.Provider value={{ user, userType: user?.role || null, loading, connectionError, restore, lang, login, logout, toggleLang, i }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
