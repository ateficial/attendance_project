import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Button from '../components/ui/Button';
import AuthLayout from '../components/layout/AuthLayout';
import Icon from '../components/ui/Icon';
import { useAuth } from '../hooks/useAuth';

const ROLE_CARDS = [
  {
    key: 'professor',
    icon: 'school',
    labelKey: 'professor',
  },
  {
    key: 'student',
    icon: 'person',
    labelKey: 'student',
  },
  { key: 'ta', icon: 'assignment_ind', labelKey: 'teachingAssistant' },
  {
    key: 'admin',
    icon: 'admin_panel_settings',
    labelKey: 'admin',
  },
];

function resolveRoute(role) {
  if (role === 'professor') return '/professor';
  if (role === 'student') return '/student';
  if (role === 'ta') return '/ta';
  return '/admin';
}

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [userType, setUserType] = useState('professor');
  const [rememberSession, setRememberSession] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const { login, i, user, loading } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const routeFor = (role) => {
    const home = resolveRoute(role);
    const from = state?.from;
    return from && (from.pathname === home || from.pathname.startsWith(home + '/'))
      ? from.pathname + from.search + from.hash
      : home;
  };
  if (!loading && user) return <Navigate to={routeFor(user.role)} replace />;

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!email.trim()) {
      setError(i('emailRequired'));
      return;
    }

    if (!password) {
      setError(i('passwordRequired'));
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const result = await login(email.trim(), password, userType, rememberSession);

      if (!result.success) {
        setError(result.error || i('loginFailed'));
        return;
      }

      const targetRole = result.role || result.user?.role || userType;
      navigate(routeFor(targetRole), { replace: true });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout title={i('loginTitle')} description={i('campusSignInDescription')}>
      <form className="campus-form" onSubmit={handleSubmit}>
        <fieldset className="campus-role-picker">
          <legend>{i('campusChooseRole')}</legend>
          <div className="campus-role-options">
            {ROLE_CARDS.map(({ key, icon, labelKey }) => (
              <button key={key} type="button" aria-pressed={userType === key} onClick={() => {
                setUserType(key);
                setError('');
              }}>
                <Icon name={icon} />
                {i(labelKey)}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="campus-field" htmlFor="email">
          {i('email')}
          <input id="email" type="email" dir="ltr" autoComplete="username" maxLength={254} required
            value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <div className="campus-field">
          <label htmlFor="password">{i('password')}</label>
          <div className="campus-password">
            <input id="password" type={showPassword ? 'text' : 'password'} dir="ltr" autoComplete="current-password"
              value={password} onChange={(event) => setPassword(event.target.value)} required />
            <button type="button" className="campus-icon-button" onClick={() => setShowPassword((prev) => !prev)}
              aria-label={i(showPassword ? 'campusHidePassword' : 'campusShowPassword')} aria-controls="password">
              <Icon name={showPassword ? 'visibility_off' : 'visibility'} />
            </button>
          </div>
        </div>
        <div className="campus-auth-options">
          <label><input id="remember-session" type="checkbox" checked={rememberSession} onChange={(event) => setRememberSession(event.target.checked)} /> {i('rememberMe')}</label>
          <Link className="campus-text-link" to="/forgot-password">{i('forgotPassword')}</Link>
        </div>
        {error && <p className="campus-feedback" role="alert">{error}</p>}
        <Button type="submit" loading={isLoading} fullWidth size="lg">{i('login')}</Button>
      </form>
    </AuthLayout>
  );
}
