// Run: node --test src/utils/format.test.js (no extra test dependencies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { formatCurrency, parseVietnamDate, formatDate, formatDateTime, getContactStatus, isContactDue, getOverdueDays } from './format.js';
import { CUSTOMER_TYPES, PAYMENT_STATUSES, ACTIVITY_TYPES, CONTACT_STATUSES, CUSTOMER_TYPE_OPTIONS, PAYMENT_STATUS_OPTIONS, ACTIVITY_TYPE_OPTIONS, PAGE_SIZE_OPTIONS, DEFAULT_PAGE_SIZE, APP_TIME_ZONE } from './constants.js';

test('VND accepts DECIMAL strings, zero and large exact amounts; rejects missing and nonfinite data', () => {
  assert.match(formatCurrency('999999999999'), /999\.999\.999\.999/);
  assert.match(formatCurrency(0), /^0\s*₫$/u);
  assert.match(formatCurrency(' 1500000 '), /1\.500\.000/);
  for (const value of [null, undefined, '', ' ', 'invalid', NaN, Infinity, {}, [], true, '1,000']) {
    assert.equal(formatCurrency(value), '—');
  }
});

test('VND preserves odd signed integer strings beyond Number.MAX_SAFE_INTEGER', () => {
  assert.equal(formatCurrency('9007199254740993'), '9.007.199.254.740.993 ₫');
  assert.equal(formatCurrency('-9007199254740993'), '-9.007.199.254.740.993 ₫');
  assert.equal(formatCurrency(' +9999999989989999 '), '9.999.999.989.989.999 ₫');
});

test('SQL dates keep their calendar date and SQL DATETIME is Vietnam time', () => {
  assert.equal(formatDate('2026-12-12'), '2026-12-12');
  assert.equal(formatDateTime('2026-12-12 00:01:09'), '2026-12-12 00:01');
  assert.equal(parseVietnamDate('2026-12-12').toISOString(), '2026-12-11T17:00:00.000Z');
  assert.equal(parseVietnamDate('2026-12-12 09:30:15.5').toISOString(), '2026-12-12T02:30:15.500Z');
});

test('zoned instants cross midnight into the correct Vietnam date', () => {
  assert.equal(formatDateTime('2026-12-31T18:01:00Z'), '2027-01-01 01:01');
  assert.equal(formatDateTime('2026-12-12T09:00:00+09:00'), '2026-12-12 07:00');
  assert.equal(formatDateTime(new Date('2026-12-11T17:00:00Z')), '2026-12-12 00:00');
  assert.equal(formatDateTime(Date.parse('2026-12-11T17:00:00Z')), '2026-12-12 00:00');
});

test('reject invalid dates rather than letting JS roll them into another month', () => {
  for (const value of [null, undefined, '', 'bad', '2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10',
    '2026-12-00', '2026-12-12 24:00', '2026-12-12 09:60', '2026-12-12 09:00:60',
    '2026-12-12T09:00:00+24:00', '0000-01-01', new Date(NaN), Infinity, false, {}]) {
    assert.equal(parseVietnamDate(value), null);
    assert.equal(formatDate(value), '—');
    assert.equal(formatDateTime(value), '—');
  }
  assert.equal(formatDate('2024-02-29'), '2024-02-29');
});

test('care is due for the entire Vietnam day, including an appointment later today', () => {
  const now = '2026-12-12T00:01:00+07:00';
  assert.equal(getContactStatus('2026-12-12 23:59', now).status, 'today');
  assert.equal(isContactDue('2026-12-12 23:59', now), true);
  assert.equal(getOverdueDays('2026-12-11 23:59', now), 1);
  assert.equal(getContactStatus('2026-12-13', now).status, 'upcoming');
  assert.equal(isContactDue('2026-12-13', now), false);
  assert.equal(getContactStatus(null, now).status, 'none');
  assert.equal(getContactStatus('bad', now).status, 'invalid');
  assert.equal(isContactDue('2026-12-12', 'invalid-now'), false);
});

test('calendar day arithmetic works at month/year/leap boundaries and the UTC day split', () => {
  assert.equal(getOverdueDays('2026-02-28 23:59', '2026-03-01 00:01'), 1);
  assert.equal(getOverdueDays('2024-02-28', '2024-03-01'), 2);
  assert.equal(getOverdueDays('2026-12-31', '2027-01-01'), 1);
  assert.equal(getContactStatus('2026-12-11', '2026-12-11T17:01:00Z').status, 'overdue');
  assert.equal(getContactStatus('2026-12-11', '2026-12-11T16:59:00Z').status, 'today');
});

test('formatting and overdue calculation are independent of the browser/system timezone', () => {
  const moduleUrl = new URL('./format.js', import.meta.url).href;
  const code = `import {formatDateTime,getOverdueDays} from ${JSON.stringify(moduleUrl)};
    console.log(formatDateTime('2026-03-01 00:15'), getOverdueDays('2026-02-28','2026-03-01'));`;
  for (const tz of ['UTC', 'America/Los_Angeles', 'Asia/Ho_Chi_Minh']) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ: tz }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), '2026-03-01 00:15 1');
  }
});

test('constants preserve DB codes, labels, sample colors and immutable options', () => {
  assert.deepEqual(CUSTOMER_TYPE_OPTIONS.map((o) => o.value), [1, 2]);
  assert.deepEqual(PAYMENT_STATUS_OPTIONS.map((o) => o.value), [1, 2, 3, 4]);
  assert.deepEqual(ACTIVITY_TYPE_OPTIONS.map((o) => o.value), [1, 2, 3, 4, 5]);
  assert.equal(CUSTOMER_TYPES[1].label, 'Lead');
  assert.equal(PAYMENT_STATUSES[4].label, 'Đã hủy');
  assert.equal(ACTIVITY_TYPES[5].label, 'Khác');
  assert.equal(CONTACT_STATUSES.overdue.className, 'tg qh');
  assert.equal(PAYMENT_STATUSES[2].backgroundColor, '#FFF3E6');
  assert.ok(Object.isFrozen(CUSTOMER_TYPES[1]));
  assert.ok(Object.isFrozen(PAYMENT_STATUS_OPTIONS));
  assert.deepEqual(PAGE_SIZE_OPTIONS, [10, 20]);
  assert.equal(DEFAULT_PAGE_SIZE, 10);
  assert.equal(APP_TIME_ZONE, 'Asia/Ho_Chi_Minh');
});
