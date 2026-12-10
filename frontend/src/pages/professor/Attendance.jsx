import AttendanceWorkspace from '../../components/attendance/AttendanceWorkspace';
import { getProfessorCourses, getProfessorSessions } from '../../lib/apiClient';

const fetchCourses = () => getProfessorCourses();

export default function Attendance() {
  return <AttendanceWorkspace fetchCourses={fetchCourses} fetchSessions={getProfessorSessions} />;
}
