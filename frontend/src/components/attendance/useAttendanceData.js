import { useCallback, useEffect, useRef, useState } from 'react';
import { getAttendanceReport } from '../../lib/apiClient';
import { useRealtimePulse } from '../../hooks/useRealtimePulse';

function useResource(key, fetchData) {
  const [state, setState] = useState(null);
  const generation = useRef(0);
  const activeKey = useRef(key);

  const refresh = useCallback(async () => {
    if (!key || activeKey.current !== key) return true;
    const request = ++generation.current;
    setState((current) => ({
      key,
      data: current?.key === key ? current.data : null,
      updatedAt: current?.key === key ? current.updatedAt : null,
      status: current?.key === key && current.data && current.status === 'error' ? 'error' : 'loading',
      refreshing: true,
    }));
    try {
      const data = await fetchData(key);
      if (request === generation.current) setState({ key, data, updatedAt: new Date(), status: 'ready', refreshing: false });
      return true;
    } catch {
      if (request === generation.current) setState((current) => ({ ...current, status: 'error', refreshing: false }));
      return false;
    }
  }, [key, fetchData]);

  useEffect(() => {
    activeKey.current = key;
    void refresh();
    return () => {
      activeKey.current = null;
      generation.current += 1;
    };
  }, [key, refresh]);

  return {
    ...(state?.key === key ? state : { data: null, updatedAt: null, status: key ? 'loading' : 'idle' }),
    refresh,
  };
}

function fetchReport(sessionId) {
  return getAttendanceReport({ sessionId });
}

export function useAttendanceData({ fetchCourses, fetchSessions, requestedCourse, requestedSession }) {
  const courses = useResource('assigned', fetchCourses);
  const course = courses.data?.find(({ id }) => id === requestedCourse) || courses.data?.[0];
  const sessions = useResource(course?.id, fetchSessions);
  const session = sessions.data?.find(({ id }) => id === requestedSession) || sessions.data?.[0];
  const report = useResource(session?.id, fetchReport);

  useRealtimePulse(async () => {
    const results = await Promise.all([sessions.refresh(), report.refresh()]);
    return results.every(Boolean);
  }, { enabled: Boolean(course), interval: 15000 });

  return { courses, course, sessions, session, report };
}
