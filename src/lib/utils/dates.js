/**
 * @param {Date | null | undefined} date
 * @returns {string}
 */
export function relativeDate(date) {
  if (!date) return '';
  const then = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(then.getTime())) return '';

  const now = new Date();
  const startOfDay = (/** @type {Date} */ d) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.floor((startOfDay(now) - startOfDay(then)) / (24 * 60 * 60 * 1000));

  if (diff < 0) return then.toLocaleDateString();
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'ontem';
  return `há ${diff} dias`;
}

/** @returns {string} — formato `YYYY-MM-DD` em local time */
export function todayIso() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
