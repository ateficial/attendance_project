import { useMemo } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import RoleLayoutShell from '../../components/layout/RoleLayoutShell';
import { useAuth } from '../../hooks/useAuth';

export default function StudentLayout() {
  const { user, logout, toggleLang, lang, i } = useAuth();
  const navLinks = [
    { to: '/student', icon: 'dashboard', label: i('campusOverview'), end: true },
    { to: '/student/courses', icon: 'menu_book', label: i('myCourses') },
    { to: '/student/history', icon: 'calendar_month', label: i('campusHistory') },
    { to: '/student/warnings', icon: 'bar_chart', label: i('campusWarnings') },
    { to: '/student/profile', icon: 'person', label: i('profile') },
  ];
  const navigate = useNavigate();

  const initials = useMemo(() => {
    const source = user?.name_en || user?.name || user?.email || 'ST';
    return source
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'ST';
  }, [user]);

  async function handleLogout() {
    if (!(await logout())) return;
    navigate('/login', { replace: true });
  }

  return (
    <RoleLayoutShell
      role="student"
      brandTitle={i('appName')}
      roleLabel={i('student')}
      initials={initials}
      userName={user?.name_en || user?.name || 'Student'}
      userMeta={user?.national_id || user?.email || 'Student'}
      navLinks={navLinks}
      onLogout={handleLogout}
      lang={lang}
      onToggleLang={toggleLang}
      profileItems={[
        {
          key: 'profile',
          label: i('profile'),
          icon: 'person',
          onClick: () => navigate('/student/profile'),
        },
        {
          key: 'logout',
          label: i('logout'),
          icon: 'logout',
          onClick: handleLogout,
          danger: true,
        },
      ]}
    >
      <Outlet />
    </RoleLayoutShell>
  );
}
