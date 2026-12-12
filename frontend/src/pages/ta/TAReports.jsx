import StaffAnalytics from '../../components/attendance/StaffAnalytics';
import { getTASubjects } from '../../lib/apiClient';

export default function TAReports() {
  return <StaffAnalytics fetchCourses={getTASubjects} section />;
}
