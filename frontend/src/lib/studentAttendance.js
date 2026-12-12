const cairoMonth = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: 'numeric', timeZone: 'Africa/Cairo',
});

// Use UTC for calendar arithmetic only. A cell represents a day, not a local instant.
export function currentMonth(now = new Date()) {
  const parts = Object.fromEntries(cairoMonth.formatToParts(now).map(({ type, value }) => [type, value]));
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, 1));
}

export function shiftMonth(month, delta) {
  return new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + delta, 1));
}

export function calendarCells(month, records = []) {
  const statuses = new Map(records.map(({ date, status }) => [date, status]));
  const cells = Array(month.getUTCDay()).fill(null);
  const end = shiftMonth(month, 1);
  for (const cursor = new Date(month); cursor < end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const date = cursor.toISOString().slice(0, 10);
    cells.push({ day: cursor.getUTCDate(), date, status: statuses.get(date) || 'no_session' });
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

export function historySummary(rows) {
  let attended = 0;
  let absent = 0;
  for (const row of rows) {
    const status = String(row.status || '').toLowerCase();
    if (status === 'present' || status === 'late') attended++;
    if (status === 'absent') absent++;
  }
  const required = attended + absent;
  return { total: rows.length, attended, pct: required ? attended * 100 / required : null };
}
