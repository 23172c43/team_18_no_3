import { useMemo, useState } from 'react';
import { addCustomerActivity } from '../../api/customerApi';
import { ACTIVITY_TYPE_OPTIONS } from '../../utils/constants';

const localDateTime = () => { const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); return date.toISOString().slice(0, 16); };
const messageFor = (error) => error.status === 422 ? error.message : 'Không thể lưu lịch sử chăm sóc.';

export default function ActivityModal({ open, customerId, onClose, onSaved }) {
  const initial = useMemo(() => ({ activity_type: '1', activity_at: localDateTime(), content: '', next_contact_at: '' }), []);
  const [form, setForm] = useState(initial); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  if (!open) return null;
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => { event.preventDefault(); setBusy(true); setError(''); try { await addCustomerActivity({ customer_id: customerId, ...form }); setForm({ ...initial, activity_at: localDateTime() }); onSaved?.(); } catch (failure) { setError(messageFor(failure)); } finally { setBusy(false); } };
  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="activity-title"><h2 id="activity-title">Thêm lịch sử chăm sóc</h2><form onSubmit={submit}><div className="fr"><label htmlFor="activity-type">Hình thức</label><div className="ctl"><select id="activity-type" value={form.activity_type} onChange={(event) => update('activity_type', event.target.value)}>{ACTIVITY_TYPE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div></div><div className="fr"><label htmlFor="activity-at">Thời gian</label><div className="ctl"><input id="activity-at" type="datetime-local" value={form.activity_at} onChange={(event) => update('activity_at', event.target.value)} required /></div></div><div className="fr"><label htmlFor="activity-next">Hẹn tiếp theo</label><div className="ctl"><input id="activity-next" type="datetime-local" value={form.next_contact_at} onChange={(event) => update('next_contact_at', event.target.value)} /></div></div><div className="fr"><label htmlFor="activity-content">Nội dung</label><div className="ctl"><textarea id="activity-content" rows="4" maxLength="1000" value={form.content} onChange={(event) => update('content', event.target.value)} required /></div></div>{error && <p className="crm-alert crm-alert-error" role="alert">{error}</p>}<div className="btns r"><button className="btn" type="button" onClick={onClose} disabled={busy}>Hủy</button><button className="btn pri" type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button></div></form></section></div>;
}
