import axiosClient from './axiosClient.js';
const index = '/api/customers/index.php';
const pick = (value, keys) => Object.fromEntries(keys.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]));
const body = (payload, phase) => ({ ...pick(payload, ['id', 'code', 'name', 'customer_type', 'email', 'phone', 'facebook', 'facebook_url', 'note']), phase });
export const getCustomers = (filters = {}, options = {}) => axiosClient.get(index, { ...options, params: { ...pick(filters, ['q', 'search', 'date_from', 'date_to', 'page', 'page_size']), ...(filters.need_contact !== undefined ? { need_contact: filters.need_contact ? '1' : '0' } : {}), ...(filters.customer_type !== undefined ? { customer_type: Array.isArray(filters.customer_type) ? filters.customer_type.join(',') : filters.customer_type } : {}) } });
export const getCustomer = (id, options = {}) => axiosClient.get(index, { ...options, params: { id } });
export const getCustomerDetail = (id, options = {}) => axiosClient.get('/api/customers/detail.php', { ...options, params: { id } });
export const addCustomerActivity = (payload) => axiosClient.post('/api/customers/activity.php', payload);
export const deleteCustomerActivity = (id) => axiosClient.delete('/api/customers/activity.php', { data: { id } });
export const validateCustomer = (payload) => axiosClient.post('/api/customers/save.php', body(payload, 'validate'));
export const saveCustomer = (payload) => axiosClient.post('/api/customers/save.php', body(payload, 'commit'));
export const deleteCustomer = (id) => axiosClient.post('/api/customers/delete.php', { id });
export const exportCustomers = (filters = {}) => axiosClient.get('/api/customers/export_csv.php', { params: filters, responseType: 'blob' });

export function importPreview(file, onDuplicate = 'skip') {
  const form = new FormData();
  if (file) form.append('file', file);
  form.append('on_duplicate', onDuplicate);
  return axiosClient.post('/api/customers/import_preview.php', form);
}

export const clearImportPreview = () =>
  axiosClient.post('/api/customers/import_preview.php', { action: 'clear' });

export const importConfirm = () =>
  axiosClient.post('/api/customers/import_confirm.php', {});


