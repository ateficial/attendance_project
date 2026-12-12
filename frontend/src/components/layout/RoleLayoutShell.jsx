import { Component, Suspense, useEffect, useId, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import Button from '../ui/Button';
import Icon from '../ui/Icon';

class PageBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div>
        <p className="campus-feedback" role="alert">{this.props.message}</p>
        <button type="button" className="campus-text-link mt-3" onClick={() => window.location.reload()}>
          {this.props.retryLabel}
        </button>
      </div>
    );
  }
}

function matchLabel(pathname, links) {
  const route = links.find((link) => link.end ? pathname === link.to
    : pathname === link.to || pathname.startsWith(link.to + '/'));
  return route?.label || links[0]?.label;
}

export default function RoleLayoutShell({
  role, brandTitle, roleLabel, initials, userName, userMeta, navLinks, onLogout,
  searchTerm, onSearchTermChange, searchPlaceholder, searchResults, onSearchSelect,
  notificationCount, onNotificationClick, lang, onToggleLang, profileItems, children,
}) {
  const { i } = useAuth();
  const { pathname } = useLocation();
  const drawerId = useId();
  const profileId = useId();
  const drawer = useRef(null);
  const profile = useRef(null);
  const profileButton = useRef(null);
  const main = useRef(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1024px)');
    function closeOnDesktop(event) {
      if (event.matches) drawer.current?.close();
    }
    wide.addEventListener('change', closeOnDesktop);
    return () => wide.removeEventListener('change', closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!profileOpen) return;
    function dismiss(event) {
      if (!profile.current?.contains(event.target)) setProfileOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [profileOpen]);

  function openDrawer() {
    drawer.current.showModal();
    setMobileOpen(true);
  }

  function selectNavigation(mobile, destination) {
    if (mobile) drawer.current.close();
    if (destination !== pathname) requestAnimationFrame(() => main.current?.focus());
  }

  function navigation(mobile) {
    return (
      <div className="campus-sidebar-content">
        <div className="campus-sidebar-heading">
          <div className="campus-brand">
            <span className="campus-mark"><Icon name="school" /></span>
            <span>{brandTitle}<small>{roleLabel}</small></span>
          </div>
          {mobile && (
            <button type="button" autoFocus className="campus-icon-button"
              aria-label={i('campusCloseNavigation')} onClick={() => drawer.current.close()}>
              <Icon name="close" />
            </button>
          )}
        </div>
        <nav className="campus-nav" aria-label={i('campusNavigation')}>
          {navLinks.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end}
              onClick={(event) => {
                if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) selectNavigation(mobile, link.to);
              }}>
              <Icon name={link.icon} />
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="campus-account">
          <div>
            <span className="campus-avatar" aria-hidden="true">{initials}</span>
            <div className="min-w-0">
              <bdi className="block truncate">{userName}</bdi>
              <small className="truncate"><bdi>{userMeta}</bdi></small>
            </div>
          </div>
          <Button variant="ghost" fullWidth onClick={onLogout} leftIcon={<Icon name="logout" />}>{i('logout')}</Button>
        </div>
      </div>
    );
  }

  return (
    <div data-role={role} className="campus-shell">
      <a href="#main-content" className="skip-link">{i('campusSkip')}</a>
      <aside className="campus-sidebar campus-sidebar-desktop">{navigation(false)}</aside>
      <dialog ref={drawer} id={drawerId} className="campus-sidebar campus-drawer"
        aria-label={i('campusNavigation')} onClose={() => setMobileOpen(false)}
        onClick={(event) => {
          if (event.target === drawer.current) drawer.current.close();
        }}>
        {mobileOpen && navigation(true)}
      </dialog>

      <div className="min-w-0">
        <header className="campus-topbar">
          <div className="campus-topbar-current">
            <button type="button" className="campus-icon-button campus-mobile-only" aria-label={i('campusOpenNavigation')}
              aria-controls={drawerId} aria-haspopup="dialog" aria-expanded={mobileOpen} onClick={openDrawer}>
              <Icon name="menu" />
            </button>
            <strong>{matchLabel(pathname, navLinks)}</strong>
          </div>

          {onSearchTermChange && (
            <div className="campus-topbar-search" onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setSearchOpen(false);
            }} onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.currentTarget.querySelector('input').focus();
                setSearchOpen(false);
              }
            }}>
              <label className="campus-field">
                <span className="sr-only">{searchPlaceholder}</span>
                <input type="search" value={searchTerm} dir="auto" placeholder={searchPlaceholder}
                  onFocus={() => setSearchOpen(true)} onChange={(event) => {
                    onSearchTermChange(event.target.value);
                    setSearchOpen(true);
                  }} />
              </label>
              {searchOpen && String(searchTerm || '').trim() && searchResults?.length > 0 && (
                <div className="campus-popover max-h-72 w-full overflow-auto">
                  {searchResults.map((item) => (
                    <button type="button" key={item.key} onClick={() => {
                      onSearchSelect?.(item);
                      setSearchOpen(false);
                    }}>
                      <span><bdi className="block font-semibold">{item.label}</bdi><bdi>{item.subLabel}</bdi></span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="campus-topbar-actions">
            {onNotificationClick && notificationCount > 0 && (
              <button type="button" className="campus-icon-button relative"
                aria-label={i('campusNotifications') + ' (' + notificationCount + ')'} onClick={onNotificationClick}>
                <Icon name="notifications" />
                <span aria-hidden="true" className="absolute end-1 top-0 rounded-full bg-[var(--color-warning)] px-1 text-xs text-white">{notificationCount}</span>
              </button>
            )}
            <button className="campus-language" type="button" lang={lang === 'en' ? 'ar' : 'en'} onClick={onToggleLang}>
              <Icon name="language" />{i('langSwitch')}
            </button>
            <div className="relative" ref={profile} onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setProfileOpen(false);
            }} onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setProfileOpen(false);
                profileButton.current?.focus();
              }
            }}>
              <button type="button" className="campus-icon-button" ref={profileButton}
                aria-label={i('campusAccount')} aria-expanded={profileOpen}
                aria-controls={profileOpen ? profileId : undefined} onClick={() => setProfileOpen((value) => !value)}>
                <span className="campus-avatar" aria-hidden="true">{initials}</span>
              </button>
              {profileOpen && (
                <div className="campus-popover" id={profileId}>
                  {profileItems?.map((item) => (
                    <button type="button" key={item.key} onClick={() => {
                      setProfileOpen(false);
                      profileButton.current?.focus();
                      item.onClick?.();
                    }}>
                      <Icon name={item.icon} />{item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" ref={main} tabIndex={-1} className="campus-main">
          <PageBoundary key={pathname} retryLabel={i('tryAgain')} message={i('pageLoadError')}>
            <Suspense fallback={<p role="status">{i('loadingAccount')}</p>}>
              {children}
            </Suspense>
          </PageBoundary>
        </main>
      </div>
    </div>
  );
}
