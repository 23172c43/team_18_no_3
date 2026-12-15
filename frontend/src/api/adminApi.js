import axiosClient from './axiosClient';

export const getUsers = (filters = {}, options = {}) => axiosClient.get('/api/admin/users.php', { ...options, params: filters });
export const userAction = (id, action) => axiosClient.post('/api/admin/user_action.php', { id, action });
