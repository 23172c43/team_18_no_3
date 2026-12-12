import axiosClient from './axiosClient.js';

const index = '/api/orders/index.php';
const fields = ['id', 'customer_id', 'order_date', 'product_name', 'quantity', 'unit_price', 'payment_status', 'paid_amount', 'note'];
const body = (payload, phase) => ({
  ...Object.fromEntries(fields.filter((key) => payload[key] !== undefined).map((key) => [key, payload[key]])), phase,
});
const pick = (value, keys) => Object.fromEntries(keys.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]));

// Keep the existing unwrapped {success,message,data} envelope and cookie settings.
export const getOrders = (filters = {}, options = {}) => axiosClient.get(index, {
  ...options, params: { ...pick(filters, ['customer', 'product_name', 'date_from', 'date_to', 'page', 'page_size']),
    ...(filters.payment_status !== undefined ? { payment_status: Array.isArray(filters.payment_status) ? filters.payment_status.join(',') : filters.payment_status } : {}) },
});
export const getOrder = (id, options = {}) => axiosClient.get(index, { ...options, params: { id } });
export const getOrderCustomers = (filters = {}, options = {}) => axiosClient.get(index, {
  ...options, params: { ...pick(filters, ['customer', 'page', 'page_size']), mode: 'customers' },
});
export const validateOrder = (payload) => axiosClient.post('/api/orders/save.php', body(payload, 'validate'));
export const saveOrder = (payload) => axiosClient.post('/api/orders/save.php', body(payload, 'commit'));
export const deleteOrder = (id) => axiosClient.post('/api/orders/delete.php', { id });

