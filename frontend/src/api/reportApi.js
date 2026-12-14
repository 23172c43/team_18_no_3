import axiosClient from './axiosClient.js';

export const getReport = (params = {}, options = {}) =>
  axiosClient.get('/api/report/index.php', { ...options, params });
