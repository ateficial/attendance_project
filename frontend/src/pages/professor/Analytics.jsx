import StaffAnalytics from '../../components/attendance/StaffAnalytics';
import { getProfessorCourses } from '../../lib/apiClient';

export default function Analytics() {
  return <StaffAnalytics fetchCourses={getProfessorCourses} />;
}
