// Which dated backups to keep: the newest 30, the last of each month for a year, and the last of every year.
export const backupName = day => `storehouse-${day}.json`;
export const backupDay = name => { const m = /^storehouse-(\d{4}-\d{2}-\d{2})\.json$/.exec(name); return m ? m[1] : ''; };
export function backupsToRemove(names) {
  const days = names.map(backupDay).filter(Boolean).sort().reverse(), keep = new Set(days.slice(0, 30)), months = new Set(), years = new Set();
  days.forEach(d => {
    const m = d.slice(0, 7), y = d.slice(0, 4);
    if (!months.has(m)) { months.add(m); if (months.size <= 12) keep.add(d); }
    if (!years.has(y)) { years.add(y); keep.add(d); }
  });
  return days.filter(d => !keep.has(d)).map(backupName);
}
