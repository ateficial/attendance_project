import { useEffect, useMemo, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import RoleLayoutShell from '../../components/layout/RoleLayoutShell';
import { useAuth } from '../../hooks/useAuth';
import { getProfessorCourses, getProfessorDashboardStats, getProfessorRecentAttendance } from '../../lib/apiClient';

export default function ProfessorLayout() {
  const { user, logout, toggleLang, lang, i } = useAuth();
  const navLinks = [
    { to: '/professor', icon: 'dashboard', label: i('campusOverview'), end: true },
    { to: '/professor/courses', icon: 'menu_book', label: i('myCourses') },
    { to: '/professor/attendance', icon: 'fact_check', label: i('attendanceSheets') },
    { to: '/professor/analytics', icon: 'bar_chart', label: i('reportsAnalytics') },
    { to: '/professor/schedule', icon: 'calendar_month', label: i('campusSchedule') },
    { to: '/professor/settings', icon: 'settings', label: i('settings') },
  ];
  const navigate = useNavigate();

  const [searchTerm, setSearchTerm] = useState('');
  const [atRiskCount, setAtRiskCount] = useState(0);
  const [courses, setCourses] = useState([]);
  const [recentRecords, setRecentRecords] = useState([]);

  useEffect(() => {
    let active = true;

    async function loadHeaderData() {
      try {
        const [stats, fetchedCourses, fetchedRecords] = await Promise.all([
          getProfessorDashboardStats(),
          getProfessorCourses(),
          getProfessorRecentAttendance(undefined, 40),
        ]);

        if (!active) return;
        setAtRiskCount(Array.isArray(stats?.at_risk_students) ? stats.at_risk_students.length : 0);
        setCourses(Array.isArray(fetchedCourses) ? fetchedCourses : []);
        setRecentRecords(Array.isArray(fetchedRecords) ? fetchedRecords : []);
      } catch {
        if (!active) return;
        setAtRiskCount(0);
      }
    }

    loadHeaderData();
    return () => {
      active = false;
    };
  }, []);

  const initials = useMemo(() => {
    const source = user?.name || user?.name_en || user?.email || 'PR';
    return source
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'PR';
  }, [user]);

  const searchItems = useMemo(() => {
    const studentRows = recentRecords
      .filter((row) => row?.student?.name_en)
      .map((row) => ({
        key: `student-${row.id}`,
        label: row.student.name_en,
        subLabel: row?.subject?.name_en ? `Student | ${row.subject.name_en}` : 'Student',
        to: `/professor/attendance?search=${encodeURIComponent(row.student.name_en)}`,
      }));

    const courseRows = courses.map((course) => ({
      key: `course-${course.id}`,
      label: course.name_en,
      subLabel: `Course | ${course.code || course.subject_code || 'N/A'}`,
      to: `/professor/attendance?subject_id=${encodeURIComponent(course.id)}`,
    }));

    return [...courseRows, ...studentRows];
  }, [courses, recentRecords]);

  const filteredSearchItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    return searchItems
      .filter((item) => item.label.toLowerCase().includes(q) || item.subLabel.toLowerCase().includes(q))
      .slice(0, 6);
  }, [searchItems, searchTerm]);

  async function handleLogout() {
    if (!(await logout())) return;
    navigate('/login', { replace: true });
  }

  return (
    <RoleLayoutShell
      role="professor"
      brandTitle={i('appName')}
      roleLabel={i('professor')}
      initials={initials}
      userName={user?.name || user?.name_en || 'Professor'}
      userMeta={user?.email || 'Senior Faculty'}
      navLinks={navLinks}
      onLogout={handleLogout}
      searchTerm={searchTerm}
      onSearchTermChange={setSearchTerm}
      searchPlaceholder={i('campusSearchPortal')}
      searchResults={filteredSearchItems}
      onSearchSelect={(item) => {
        setSearchTerm('');
        navigate(item.to);
      }}
      notificationCount={atRiskCount}
      onNotificationClick={() => {
        if (atRiskCount > 0) {
          navigate('/professor/analytics');
          return;
        }
        toast('No new notifications');
      }}
      lang={lang}
      onToggleLang={toggleLang}
      profileItems={[
        {
          key: 'settings',
          label: i('changeSessionPasscode'),
          icon: 'password',
          onClick: () => navigate('/professor/settings'),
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
