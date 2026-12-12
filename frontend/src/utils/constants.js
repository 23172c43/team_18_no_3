// Numeric codes are the database contract; labels/classes match the No3 HTML.
const option = (value, label, className, color, backgroundColor, borderColor) =>
  Object.freeze({ value, label, className, color, backgroundColor, borderColor });

export const CUSTOMER_TYPES = Object.freeze({
  1: option(1, 'Lead', 'tg lead', '#8A4B12', '#FFF3E6', '#F0C9A0'),
  2: option(2, 'Khách hàng', 'tg kh', '#1F6B3A', '#EAF7EE', '#A9D9B8'),
});
export const PAYMENT_STATUSES = Object.freeze({
  1: option(1, 'Chưa thanh toán', 'tg no', '#8A1F1F', '#FDECEC', '#F0B4B4'),
  2: option(2, 'Thanh toán một phần', 'tg mot', '#8A4B12', '#FFF3E6', '#F0C9A0'),
  3: option(3, 'Đã thanh toán', 'tg ok', '#1F6B3A', '#EAF7EE', '#A9D9B8'),
  4: option(4, 'Đã hủy', 'tg huy', '#555555', '#F0F0F0', '#CCCCCC'),
});
export const ACTIVITY_TYPES = Object.freeze({
  1: Object.freeze({ value: 1, label: 'Gọi điện' }),
  2: Object.freeze({ value: 2, label: 'Gặp mặt' }),
  3: Object.freeze({ value: 3, label: 'Nhắn tin' }),
  4: Object.freeze({ value: 4, label: 'Email' }),
  5: Object.freeze({ value: 5, label: 'Khác' }),
});
export const CONTACT_STATUSES = Object.freeze({
  none: Object.freeze({ label: 'Chưa có hẹn', className: 'tg huy' }),
  invalid: Object.freeze({ label: 'Ngày không hợp lệ', className: 'tg huy' }),
  upcoming: Object.freeze({ label: 'Sắp tới', className: 'tg ok' }),
  today: Object.freeze({ label: 'Hôm nay', className: 'tg mot' }),
  overdue: Object.freeze({ label: 'Quá hạn', className: 'tg qh' }),
});
export const CUSTOMER_TYPE_OPTIONS = Object.freeze(Object.values(CUSTOMER_TYPES));
export const PAYMENT_STATUS_OPTIONS = Object.freeze(Object.values(PAYMENT_STATUSES));
export const ACTIVITY_TYPE_OPTIONS = Object.freeze(Object.values(ACTIVITY_TYPES));
export const PAGE_SIZE_OPTIONS = Object.freeze([10, 20]);
export const DEFAULT_PAGE_SIZE = PAGE_SIZE_OPTIONS[0];
export const APP_TIME_ZONE = 'Asia/Ho_Chi_Minh';

