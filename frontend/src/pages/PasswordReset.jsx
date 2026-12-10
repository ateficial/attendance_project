import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { confirmPasswordReset, requestPasswordReset } from '../lib/apiClient';
import Button from '../components/ui/Button';
import AuthLayout from '../components/layout/AuthLayout';

export default function PasswordReset({ confirm = false }) {
  const { i } = useAuth();
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get('token');
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = fields.get('password');
    const passwordConfirm = fields.get('passwordConfirm');
    if (confirm && password !== passwordConfirm) {
      setError(i('passwordMismatch'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (confirm) await confirmPasswordReset(token, password, passwordConfirm);
      else await requestPasswordReset(String(fields.get('email')).trim());
      if (confirm) window.history.replaceState(window.history.state, '', '/reset-password');
      setFinished(true);
    } catch (failure) {
      const invalidPassword = failure.payload?.data?.password || failure.payload?.data?.passwordConfirm;
      setError(i(invalidPassword ? 'invalidResetPassword' : confirm && failure.status === 400 ? 'resetLinkInvalid' : 'networkError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title={i(confirm ? 'chooseNewPassword' : 'resetPassword')}
      description={!confirm && !finished ? i('campusResetDescription') : undefined}
    >
      {finished ? <p className="campus-feedback" role="status">{i(confirm ? 'passwordResetComplete' : 'resetEmailSent')}</p>
        : confirm && !token ? (
          <p className="campus-feedback" role="alert">
            {i('resetLinkInvalid')} <Link className="campus-text-link" to="/forgot-password">{i('sendResetLink')}</Link>
          </p>
        ) : (
          <form onSubmit={submit} className="campus-form">
            {confirm ? <>
              <label className="campus-field">{i('newPassword')}
                <input name="password" type="password" dir="ltr" autoComplete="new-password" minLength={8} maxLength={72} required />
              </label>
              <label className="campus-field">{i('confirmPassword')}
                <input name="passwordConfirm" type="password" dir="ltr" autoComplete="new-password" minLength={8} maxLength={72} required />
              </label>
            </> : (
              <label className="campus-field">{i('email')}
                <input name="email" type="email" dir="ltr" autoComplete="username" maxLength={254} required />
              </label>
            )}
            {error && <p role="alert" className="campus-feedback">{error}</p>}
            <Button type="submit" size="lg" loading={busy}>{i(confirm ? 'resetPassword' : 'sendResetLink')}</Button>
          </form>
        )}
      <Link className="campus-text-link" to="/login">{i('backToLogin')}</Link>
    </AuthLayout>
  );
}
