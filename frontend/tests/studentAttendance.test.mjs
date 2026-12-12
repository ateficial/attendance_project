import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarCells, currentMonth, historySummary, shiftMonth } from '../src/lib/studentAttendance.js';

test('calendar starts in Cairo and keeps marks on their original days across month boundaries', () => {
  const month = currentMonth(new Date('2024-01-31T22:15:00Z'));
  const cells = calendarCells(month, [
    { date: '2024-02-01', status: 'late' },
    { date: '2024-02-29', status: 'absent' },
  ]);
  assert.deepEqual(cells[4], { day: 1, date: '2024-02-01', status: 'late' });
  assert.equal(cells[5].status, 'no_session');
  assert.deepEqual(cells[32], { day: 29, date: '2024-02-29', status: 'absent' });
  assert.equal(cells.length, 35);
  assert.equal(shiftMonth(month, -2).toISOString().slice(0, 10), '2023-12-01');
  const summer = currentMonth(new Date('2026-06-30T21:15:00Z'));
  assert.equal(summer.getUTCMonth(), 6);
});

test('excused sessions stay in history without decreasing attendance', () => {
  const rows = ['Present', 'Late', 'Absent', 'Absent', 'Excused'].map(status => ({ status }));
  assert.deepEqual(historySummary(rows), { total: 5, attended: 2, pct: 50 });
  assert.equal(historySummary(rows.slice(-1)).pct, null);
  assert.equal(historySummary([]).pct, null);
});
