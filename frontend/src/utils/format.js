import { CONTACT_STATUSES } from './constants.js';

const VIETNAM_OFFSET = 7 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const EMPTY = '—';
const money = new Intl.NumberFormat('vi-VN', {
  style: 'currency', currency: 'VND', maximumFractionDigits: 0,
});
const pad = (value) => String(value).padStart(2, '0');

export function formatCurrency(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return EMPTY;
  if (typeof value === 'string' && !/^[+-]?\d+(?:\.\d+)?$/.test(value.trim())) return EMPTY;
  // SQL SUM(DECIMAL) can exceed JS's exact integer range. Preserve integer strings.
  if (typeof value === 'string' && /^[+-]?\d+$/.test(value.trim())) return money.format(BigInt(value.trim()));
  const amount = Number(value);
  return Number.isFinite(amount) ? money.format(amount) : EMPTY;
}

/**
 * SQL DATE/DATETIME without a zone is Vietnam wall time, never browser-local.
 * ISO timestamps with Z/offset, Date instances and millisecond timestamps are
 * instants. Invalid calendar dates are rejected instead of silently rolling over.
 */
export function parseVietnamDate(value) {
  if (value instanceof Date || typeof value === 'number') {
    const date = new Date(value instanceof Date ? value.getTime() : value);
    return Number.isFinite(date.getTime()) ? date : null;
  }
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(value.trim());
  if (!match) return null;
  const [, y, m, d, h = '0', min = '0', sec = '0', fraction = '', zone] = match;
  if (+y < 1 || +m < 1 || +m > 12 || +d < 1 || +h > 23 || +min > 59 || +sec > 59) return null;
  const calendar = new Date(0);
  calendar.setUTCFullYear(+y, +m - 1, +d);
  calendar.setUTCHours(+h, +min, +sec, +(fraction.padEnd(3, '0')));
  if (calendar.getUTCFullYear() !== +y || calendar.getUTCMonth() !== +m - 1 || calendar.getUTCDate() !== +d) return null;
  let offset = VIETNAM_OFFSET;
  if (zone === 'Z') offset = 0;
  else if (zone) {
    const hours = +zone.slice(1, 3);
    const minutes = +zone.slice(4, 6);
    if (hours > 23 || minutes > 59) return null;
    offset = (hours * 60 + minutes) * 60000 * (zone[0] === '+' ? 1 : -1);
  }
  return new Date(calendar.getTime() - offset);
}

function vietnamParts(value) {
  const date = parseVietnamDate(value);
  if (!date) return null;
  const shifted = new Date(date.getTime() + VIETNAM_OFFSET);
  if (!Number.isFinite(shifted.getTime())) return null;
  return {
    date: `${String(shifted.getUTCFullYear()).padStart(4, '0')}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`,
    time: `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`,
    day: Math.floor(shifted.getTime() / DAY),
  };
}

// Match the sample UI: 2026-12-12 and 2026-12-12 09:30.
export function formatDate(value) {
  return vietnamParts(value)?.date ?? EMPTY;
}
export function formatDateTime(value) {
  const parts = vietnamParts(value);
  return parts ? `${parts.date} ${parts.time}` : EMPTY;
}

/** Calendar days in Vietnam: later today is still due today (No1 reminders). */
export function getContactStatus(value, now = new Date()) {
  const target = vietnamParts(value);
  const today = vietnamParts(now);
  if (!target || !today) {
    const status = value == null || value === '' ? 'none' : 'invalid';
    return { status, overdueDays: 0, ...CONTACT_STATUSES[status] };
  }
  const overdueDays = Math.max(0, today.day - target.day);
  const status = overdueDays > 0 ? 'overdue' : target.day === today.day ? 'today' : 'upcoming';
  const config = CONTACT_STATUSES[status];
  return {
    ...config, status, overdueDays,
    label: status === 'overdue' ? `${config.label} ${overdueDays} ngày` : config.label,
  };
}
export function isContactDue(value, now = new Date()) {
  return ['today', 'overdue'].includes(getContactStatus(value, now).status);
}
export function getOverdueDays(value, now = new Date()) {
  return getContactStatus(value, now).overdueDays;
}

