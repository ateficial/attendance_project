import AttendanceWorkspace from '../../components/attendance/AttendanceWorkspace';
import { getTASubjects, getTASessions } from '../../lib/apiClient';

const fetchCourses = () => getTASubjects();

export default function TAAttendance() {
  return <AttendanceWorkspace fetchCourses={fetchCourses} fetchSessions={getTASessions} section />;
}
