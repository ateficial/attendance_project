import { useEffect, useMemo, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import RoleLayoutShell from '../../components/layout/RoleLayoutShell';
import { useAuth } from '../../hooks/useAuth';
import { getTARecentAttendance, getTADashboardStats, getTASubjects } from '../../lib/apiClient';

export default function TALayout() {
  const { user, logout, toggleLang, lang, i } = useAuth();
  const navLinks = [
    { to: '/ta', label: i('campusOverview'), icon: 'dashboard', end: true },
    { to: '/ta/subjects', label: i('campusSubjects'), icon: 'menu_book' },
    { to: '/ta/attendance', label: i('attendanceSheets'), icon: 'fact_check' },
    { to: '/ta/reports', label: i('campusReports'), icon: 'bar_chart' },
    { to: '/ta/profile', label: i('profile'), icon: 'person' },
  ];
  const navigate = useNavigate();

  const [searchTerm, setSearchTerm] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [recentRecords, setRecentRecords] = useState([]);
  const [atRiskCount, setAtRiskCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadHeaderData() {
      try {
        const [stats, fetchedSubjects, fetchedRecords] = await Promise.all([
          getTADashboardStats(),
          getTASubjects(),
          getTARecentAttendance(40),
        ]);

        if (!active) return;
        setSubjects(Array.isArray(fetchedSubjects) ? fetchedSubjects : []);
        setRecentRecords(Array.isArray(fetchedRecords) ? fetchedRecords : []);
        setAtRiskCount(Array.isArray(stats?.at_risk_students) ? stats.at_risk_students.length : 0);
      } catch (error) {
        if (!active) return;
        setSubjects([]);
        setRecentRecords([]);
        setAtRiskCount(0);
      }
    }

    loadHeaderData();
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    if (!(await logout())) return;
    navigate('/login', { replace: true });
  };

  const initials = useMemo(() => {
    const source = user?.name || user?.name_en || user?.email || 'TA';
    return source
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'TA';
  }, [user]);

  const searchItems = useMemo(() => {
    const subjectRows = subjects.map((subject) => ({
      key: `subject-${subject.id}`,
      label: subject.name_en || subject.name_ar || 'Untitled Subject',
      subLabel: `Section • ${subject.code || subject.subject_code || 'N/A'}`,
      to: `/ta/attendance?subject_id=${encodeURIComponent(subject.id)}`,
    }));

    const studentRows = recentRecords
      .filter((row) => row?.student?.name_en)
      .map((row) => ({
        key: `student-${row.id}`,
        label: row.student.name_en,
        subLabel: row?.subject?.name_en ? `Student • ${row.subject.name_en}` : 'Student',
        to: `/ta/attendance?search=${encodeURIComponent(row.student.name_en)}`,
      }));

    return [...subjectRows, ...studentRows];
  }, [subjects, recentRecords]);

  const filteredSearchItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    return searchItems
      .filter((item) => item.label.toLowerCase().includes(q) || item.subLabel.toLowerCase().includes(q))
      .slice(0, 6);
  }, [searchItems, searchTerm]);

  return (
    <RoleLayoutShell
      role="ta"
      brandTitle={i('appName')}
      roleLabel={i('teachingAssistant')}
      initials={initials}
      userName={user?.name || user?.name_en || 'Teaching Assistant'}
      userMeta={user?.email || 'Section Staff'}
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
          navigate('/ta/reports');
          return;
        }
        toast('No new notifications');
      }}
      lang={lang}
      onToggleLang={toggleLang}
      profileItems={[
        {
          key: 'profile',
          label: i('profile'),
          icon: 'person',
          onClick: () => navigate('/ta/profile'),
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
