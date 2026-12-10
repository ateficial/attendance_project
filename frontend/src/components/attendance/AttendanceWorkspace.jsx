import { useDeferredValue, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { bulkMarkAttendance, exportToExcel, exportToPDF, getAttendanceExportData, markAttendance } from '../../lib/apiClient';
import { useAttendanceData } from './useAttendanceData';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import Modal from '../ui/Modal';

const marks = ['Present', 'Late', 'Absent', 'Excused'];
const markLabels = {
  Present: 'present', Late: 'late', Absent: 'absent', Excused: 'excused', Pending: 'campusAttendanceUnmarked',
};
const lifecycle = { Active: 'campusAttendanceOpen', Closed: 'campusAttendanceClosed', Scheduled: 'campusAttendanceScheduled' };

function nameFor(record, lang) {
  return lang === 'ar'
    ? record.name_ar || record.name_en || record.name
    : record.name_en || record.name_ar || record.name;
}

function CorrectionDialog({ correction, onClose, onSave }) {
  const { i } = useAuth();
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState(correction?.status || 'Present');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setReason('');
    setStatus(correction?.status || 'Present');
    setError('');
  }, [correction]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (reason.trim().length < 3) {
      setError(i('campusReasonHelp'));
      return;
    }
    setBusy(true);
    setError('');
    const saved = await onSave(status, reason.trim());
    setBusy(false);
    if (!saved) setError(i('campusCorrectionFailed'));
  }

  return (
    <Modal open={Boolean(correction)} title={i('campusChangeAttendance')} size="sm"
      onClose={() => { if (!busy) onClose(); }} closeOnBackdrop={false}>
      {correction && (
        <form onSubmit={submit} className="campus-form">
          {correction.student
            ? <p><strong><bdi>{correction.student}</bdi></strong></p>
            : <p>{i('campusBulkScope')}</p>}
          <label className="campus-field">
            {i('status')}
            <select value={status} disabled={busy} onChange={(event) => setStatus(event.target.value)}>
              {marks.map((mark) => <option key={mark} value={mark}>{i(markLabels[mark])}</option>)}
            </select>
          </label>
          <label className="campus-field">
            {i('attendanceCorrectionReason')}
            <textarea rows={3} dir="auto" required maxLength={400} value={reason} disabled={busy}
              aria-describedby="correction-reason-help" onChange={(event) => setReason(event.target.value)} />
          </label>
          <p id="correction-reason-help" className="campus-description">{i('campusReasonHelp')}</p>
          {error && <p className="campus-feedback" role="alert">{error}</p>}
          <div className="campus-actions">
            <Button type="submit" loading={busy}>{i('campusSaveCorrection')}</Button>
            <Button variant="ghost" disabled={busy} onClick={onClose}>{i('cancel')}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default function AttendanceWorkspace({ fetchCourses, fetchSessions, section = false }) {
  const { i, lang } = useAuth();
  const [params, setParams] = useSearchParams();
  const { courses, course, sessions, session, report } = useAttendanceData({
    fetchCourses, fetchSessions,
    requestedCourse: params.get('subject_id'),
    requestedSession: params.get('session_id'),
  });
  const dateFormat = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short',
  });
  const pdfTimeFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short',
  });
  const number = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en', { maximumFractionDigits: 1 });
  const percent = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en', { style: 'percent', maximumFractionDigits: 1 });
  const search = params.get('search') || '';
  const query = useDeferredValue(search).trim().toLowerCase();
  const [group, setGroup] = useState('');
  const [filter, setFilter] = useState('');
  const [correction, setCorrection] = useState(null);
  const [exporting, setExporting] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const records = report.data?.records || [];
  const state = report.data?.session?.status || session?.status;
  const canCorrect = Boolean(report.data) && ['Active', 'Closed'].includes(state);
  const reportReady = Boolean(report.data) && state === 'Closed';
  const groupName = report.data?.group?.name || '';
  const rows = records.filter((row) => (!filter || row.status === filter) &&
    (!group || group === groupName) &&
    (!query || [row.student_name, row.student_name_ar, row.student_id_number]
      .some((value) => String(value || '').toLowerCase().includes(query))));
  const summary = report.data?.summary;
  const attended = (summary?.present || 0) + (summary?.late || 0);
  const required = attended + (summary?.absent || 0);
  const fatalError = [courses, sessions, report].find((resource) => resource.status === 'error' && !resource.data);
  const stale = !fatalError && [sessions, report].some((resource) => resource.status === 'error');
  const initialLoading = [courses, sessions, report].some((resource) => resource.status === 'loading' && !resource.data);

  function formatTime(value, formatter = dateFormat) {
    const instant = new Date(value);
    return value && !Number.isNaN(instant.getTime()) ? formatter.format(instant) : '';
  }

  function labelStatus(status) {
    return markLabels[status] ? i(markLabels[status]) : status || '—';
  }

  function labelLifecycle(status) {
    return lifecycle[status] ? i(lifecycle[status]) : status || '—';
  }

  function setSelection(name, value, replace = false) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(name, value);
      else next.delete(name);
      if (name === 'subject_id') next.delete('session_id');
      return next;
    }, { replace });
    if (name !== 'search') {
      setGroup('');
      setNotice('');
      setActionError('');
    }
  }

  function refresh() {
    if (fatalError) return fatalError.refresh();
    return Promise.all([sessions.refresh(), report.refresh()]);
  }

  async function saveCorrection(status, reason) {
    setNotice('');
    setActionError('');
    try {
      if (correction.studentId) await markAttendance(correction.sessionId, correction.studentId, status, reason);
      else await bulkMarkAttendance(correction.sessionId, status, correction.studentIds, reason);
    } catch {
      return false;
    }
    setCorrection(null);
    setNotice('campusCorrectionSaved');
    await report.refresh();
    return true;
  }

  function openBulk(status) {
    const studentIds = records.map((row) => row.student_id).filter(Boolean);
    if (studentIds.length) setCorrection({ sessionId: session.id, status, studentIds });
  }

  async function handleExport(format) {
    if (!reportReady || exporting) return;
    setExporting(format);
    setNotice('');
    setActionError('');
    try {
      const payload = await getAttendanceExportData(session.id);
      const fields = [
        { key: 'student_id_number', label: i('studentId') },
        { key: 'student_name', label: i('studentName') },
        { key: 'status', label: i('status') },
        { key: 'check_in_time', label: i('campusRecordedTime') },
      ];
      const formatter = lang === 'ar' && format === 'pdf' ? pdfTimeFormat : dateFormat;
      const exportRows = (payload.records || []).map((row) => ({
        ...row,
        student_name: (lang === 'ar' && row.student_name_ar) || row.student_name || '',
        status: labelStatus(row.status),
        check_in_time: formatTime(row.check_in_time, formatter),
      }));
      const filename = section ? 'ta-session-attendance' : 'session-attendance';
      if (format === 'pdf') {
        const meta = {
          [i('attendanceCourse')]: [nameFor(course, lang), course.code || course.subject_code].filter(Boolean).join(' · '),
          [i('campusDate')]: formatTime(session.start_time, formatter),
          [i('campusInstructor')]: payload.professor_ta_name,
        };
        await exportToPDF(exportRows, i(section ? 'campusTAReport' : 'campusSessionReport'), fields, filename, meta);
      } else {
        await exportToExcel(exportRows, fields, filename);
      }
      setNotice('campusExported');
    } catch {
      setActionError('campusExportFailed');
    } finally {
      setExporting('');
    }
  }

  return (
    <div className="campus-attendance">
      <header className="campus-page-heading">
        <div>
          <h1 className="campus-title">{i('attendanceSheets')}</h1>
          <p className="campus-description">{i('attendanceInstructions')}</p>
        </div>
        <div className="campus-actions">
          <Button variant="secondary" loading={exporting === 'pdf'} disabled={!reportReady || Boolean(exporting)}
            onClick={() => handleExport('pdf')} leftIcon={<Icon name="picture_as_pdf" />}>{i('exportPDF')}</Button>
          <Button variant="secondary" loading={exporting === 'excel'} disabled={!reportReady || Boolean(exporting)}
            onClick={() => handleExport('excel')} leftIcon={<Icon name="table_view" />}>{i('exportExcel')}</Button>
        </div>
      </header>

      <section className="campus-ledger" aria-label={i('attendanceSession')}>
        <div className="campus-session-context">
          <div>
            <h2><bdi>{course ? nameFor(course, lang) : i('attendanceChooseCourse')}</bdi></h2>
            {course && (
              <div className="campus-context-meta">
                <bdi>{course.code || course.subject_code}</bdi>
                {groupName && <bdi>{groupName}</bdi>}
                {session && <time dateTime={session.start_time?.replace(' ', 'T')}><bdi>{formatTime(session.start_time)}</bdi></time>}
              </div>
            )}
          </div>
          {state && <Badge variant={state === 'Active' ? 'ok' : 'neutral'} showDot={false}>{labelLifecycle(state)}</Badge>}
        </div>
        <div className="campus-session-fields">
          <label className="campus-field">{i('attendanceCourse')}
            <select value={course?.id || ''} disabled={!courses.data?.length} onChange={(event) => setSelection('subject_id', event.target.value)}>
              {!course && <option value="">{i('attendanceChooseCourse')}</option>}
              {courses.data?.map((item) => <option key={item.id} value={item.id}>{nameFor(item, lang)}</option>)}
            </select>
          </label>
          <label className="campus-field">{i('attendanceSession')}
            <select value={session?.id || ''} disabled={!sessions.data?.length} onChange={(event) => setSelection('session_id', event.target.value)}>
              {!session && <option value="">{i('attendanceChooseSession')}</option>}
              {sessions.data?.map((item) => (
                <option key={item.id} value={item.id}>{formatTime(item.start_time)} · {labelLifecycle(item.status)}</option>
              ))}
            </select>
          </label>
        </div>
        {session && (
          <div className="campus-refresh">
            <span>{report.updatedAt
              ? <>{i('campusUpdated')} <bdi>{formatTime(report.updatedAt)}</bdi></>
              : i('campusRefreshing')}</span>
            <Button variant="ghost" onClick={refresh} disabled={report.refreshing}
              leftIcon={<Icon name="refresh" />}>{i('campusRefresh')}</Button>
          </div>
        )}
      </section>

      {fatalError && <div className="campus-feedback" role="alert">
        {i('campusLoadAttendanceFailed')} <Button variant="ghost" onClick={refresh}>{i('tryAgain')}</Button>
      </div>}
      {stale && <p className="campus-feedback" role="status">{i('campusStale')}</p>}
      {actionError && <p className="campus-feedback" role="alert">{i(actionError)}</p>}
      {notice && <p className="campus-feedback" role="status">{i(notice)}</p>}
      {initialLoading && <p className="campus-feedback" role="status">{i('loadingAccount')}</p>}
      {!fatalError && !initialLoading && !session && <p className="campus-feedback">
        {i(!course ? 'campusNoCourses' : 'campusNoSessions')}
      </p>}

      {summary && (
        <section className="campus-ledger" aria-labelledby="roster-heading">
          <dl className="campus-results">
            <div><dt>{i('totalStudents')}</dt><dd>{number.format(summary.total_students || 0)}</dd></div>
            <div><dt>{i('campusAttended')}</dt><dd>{number.format(attended)}</dd></div>
            <div><dt>{i('absent')}</dt><dd>{number.format(summary.absent || 0)}</dd></div>
            <div><dt>{i('attendanceRate')}</dt><dd>{reportReady ? percent.format(required ? attended / required : 0) : '—'}</dd></div>
          </dl>

          <div className="campus-roster-tools">
            <h2 id="roster-heading">{i('campusRoster')} <small>{number.format(rows.length)} / {number.format(records.length)}</small></h2>
            <div className="campus-roster-filters">
              <label className="campus-field">
                {i('campusSearchRoster')}
                <input type="search" dir="auto" value={search} placeholder={i('campusRosterSearch')}
                  onChange={(event) => setSelection('search', event.target.value, true)} />
              </label>
              <label className="campus-field">{i('status')}
                <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                  <option value="">{i('attendanceAll')}</option>
                  {[...marks, 'Pending'].map((status) => <option key={status} value={status}>{labelStatus(status)}</option>)}
                </select>
              </label>
              {groupName && <label className="campus-field">{i('attendanceGroup')}
                <select value={group} onChange={(event) => setGroup(event.target.value)}>
                  <option value="">{i('attendanceAllGroups')}</option>
                  <option value={groupName}>{groupName}</option>
                </select>
              </label>}
              {(search || filter || group) && <Button variant="ghost" onClick={() => {
                setFilter('');
                setGroup('');
                setSelection('search', '', true);
              }}>{i('campusResetFilters')}</Button>}
            </div>
            {canCorrect && records.length > 0 && <div className="campus-actions">
              <Button variant="ghost" onClick={() => openBulk('Present')}>{i('markAllPresent')}</Button>
              <Button variant="ghost" onClick={() => openBulk('Absent')}>{i('markAllAbsent')}</Button>
            </div>}
            {!reportReady && state === 'Active' && <p className="campus-description">{i('attendanceReportPending')}</p>}
          </div>

          {rows.length > 0 ? (
            <table className="campus-roster">
              <thead><tr>
                <th scope="col">{i('studentName')}</th>
                <th scope="col">{i('status')}</th>
                {canCorrect && <th scope="col"><span className="sr-only">{i('campusRosterActions')}</span></th>}
              </tr></thead>
              <tbody>{rows.map((row) => {
                const student = (lang === 'ar' && row.student_name_ar) || row.student_name || row.student_id_number;
                return (
                  <tr key={row.student_id}>
                    <th scope="row">
                      <bdi>{student}</bdi>
                      <small><bdi>{row.student_id_number}</bdi></small>
                    </th>
                    <td>
                      <Badge variant={row.status === 'Excused' ? 'info' : row.status}>{labelStatus(row.status)}</Badge>
                      {row.check_in_time && <small>
                        <span className="sr-only">{i('campusRecordedTime')} </span><bdi>{formatTime(row.check_in_time)}</bdi>
                      </small>}
                    </td>
                    {canCorrect && <td className="campus-roster-edit">
                      <button type="button" className="campus-icon-button" aria-label={`${i('campusChangeAttendance')} · ${student}`}
                        onClick={() => setCorrection({
                          sessionId: session.id, studentId: row.student_id, student,
                          status: marks.includes(row.status) ? row.status : 'Present',
                        })}>
                        <Icon name="edit" />
                      </button>
                    </td>}
                  </tr>
                );
              })}</tbody>
            </table>
          ) : <p className="campus-empty">{i(records.length ? 'campusNoRosterMatches' : 'campusEmptyRoster')}</p>}
        </section>
      )}

      <CorrectionDialog correction={correction} onClose={() => setCorrection(null)} onSave={saveCorrection} />
    </div>
  );
}
