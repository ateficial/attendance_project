import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import Icon from '../ui/Icon';

export default function AuthLayout({ title, description, children }) {
  const { i, lang, toggleLang } = useAuth();

  return (
    <main className="campus-auth">
      <div className="campus-auth-branding">
        <Link to="/login" className="campus-brand">
          <span className="campus-mark"><Icon name="school" /></span>
          {i('appName')}
        </Link>
        <p>{i('campusAuthIntro')}</p>
        <div className="campus-auth-grid" aria-hidden="true">
          <span /><span /><span /><span /><span />
        </div>
      </div>

      <section className="campus-auth-content" aria-labelledby="auth-title">
        <button className="campus-language" type="button" onClick={toggleLang} lang={lang === 'en' ? 'ar' : 'en'}>
          <Icon name="language" />{i('langSwitch')}
        </button>
        <div className="campus-auth-form">
          <header>
            <h1 id="auth-title" className="campus-title">{title}</h1>
            {description && <p className="campus-description">{description}</p>}
          </header>
          {children}
        </div>
      </section>
    </main>
  );
}
