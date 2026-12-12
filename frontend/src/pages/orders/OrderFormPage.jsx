import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import * as stepModule from '../../components/common/StepBar';
import { getOrder, getOrderCustomers, validateOrder, saveOrder } from '../../api/orderApi';
import { formatDate } from '../../utils/format';
import { DEFAULT_PAGE_SIZE, PAYMENT_STATUSES, PAYMENT_STATUS_OPTIONS } from '../../utils/constants';
import { OrderPagination, orderError, orderMoney } from './OrderListPage';

const SharedSteps = Reflect.get(stepModule, 'default');
const blank = () => ({ customer_id: '', order_date: formatDate(new Date()), product_name: '', quantity: '1', unit_price: '', payment_status: '1', paid_amount: '', note: '' });
const rawOrder = (order) => Object.fromEntries(Object.keys(blank()).map((key) => [key, String(order[key] ?? '')]));
const initialPicker = { customer: '', page: 1, page_size: DEFAULT_PAGE_SIZE };
const noBorder = { border: 0, padding: 0, margin: 0, minWidth: 0 };

function integer(value, min, max) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const digits = value.replace(/^0+/, '') || '0';
  if (digits.length > String(max).length) return null;
  const number = BigInt(digits);
  return number >= BigInt(min) && number <= BigInt(max) ? number : null;
}
export function calculateOrderAmounts(form) {
  const quantity = integer(form.quantity, 1, 100000);
  const price = integer(form.unit_price, 0, 1000000000);
  const total = quantity !== null && price !== null ? quantity * price : null;
  const paid = form.payment_status === '3' ? total : form.payment_status === '2' ? integer(form.paid_amount, 0, 999999999999) : 0n;
  return { total, paid };
}
export function validateOrderInput(form, today = formatDate(new Date())) {
  const errors = {};
  if (integer(form.customer_id, 1, 2147483647) === null) errors.customer_id = 'Hãy chọn khách hàng.';
  if (!form.order_date || formatDate(form.order_date) !== form.order_date || form.order_date < '1000-01-01') errors.order_date = 'Ngày đặt hàng không hợp lệ.';
  else if (form.order_date > today) errors.order_date = 'Ngày đặt hàng không được sau hôm nay.';
  if (!form.product_name.trim()) errors.product_name = 'Hãy nhập tên sản phẩm.';
  else if ([...form.product_name.trim()].length > 200) errors.product_name = 'Không nhập quá 200 ký tự.';
  if (integer(form.quantity, 1, 100000) === null) errors.quantity = 'Số lượng phải là số nguyên từ 1 đến 100000.';
  if (integer(form.unit_price, 0, 1000000000) === null) errors.unit_price = 'Đơn giá phải là số nguyên từ 0 đến 1.000.000.000.';
  const { total, paid } = calculateOrderAmounts(form);
  if (total !== null && total > 999999999999n) errors.total_amount = 'Thành tiền vượt quá giới hạn cho phép.';
  if (!PAYMENT_STATUSES[form.payment_status]) errors.payment_status = 'Hãy chọn trạng thái thanh toán.';
  if (form.payment_status === '2' && (paid === null || paid <= 0n || (total !== null && paid >= total))) errors.paid_amount = 'Số tiền đã thanh toán phải lớn hơn 0 và nhỏ hơn thành tiền.';
  if ([...form.note].length > 1000) errors.note = 'Không nhập quá 1000 ký tự.';
  return errors;
}

function Progress({ step }) {
  if (SharedSteps) return <SharedSteps currentStep={step} />;
  return <ol className="step-bar" aria-label="Tiến trình" style={{ listStyle: 'none', padding: 0 }}>
    {['Nhập thông tin', 'Xác nhận thông tin', 'Hoàn tất'].map((label, i) => <li key={label}
      className={`step-bar__item step-bar__item--${step === i + 1 ? 'active' : step > i + 1 ? 'complete' : 'upcoming'}`}>
      <span className="step-bar__number" aria-current={step === i + 1 ? 'step' : undefined}>{i + 1}</span>{label}
    </li>)}
  </ol>;
}

export default function OrderFormPage() {
  const { id } = useParams();
  const editing = id !== undefined;
  const [params] = useSearchParams();
  const requestedCustomer = editing ? null : params.get('customer_id');
  const location = useLocation();
  const returnSearch = typeof location.state?.ordersSearch === 'string' && location.state.ordersSearch.startsWith('?') ? location.state.ordersSearch : '';
  const [form, setForm] = useState(blank);
  const [code, setCode] = useState('');
  const [step, setStep] = useState(1);
  const [confirmed, setConfirmed] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [picker, setPicker] = useState(null);
  const [pickerQuery, setPickerQuery] = useState(initialPicker);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState('');
  const generation = useRef(0);
  const pickerSequence = useRef(0);
  const pickerController = useRef(null);
  const submitLock = useRef(false);
  const stepHeading = useRef(null);

  useEffect(() => {
    const version = ++generation.current;
    const controller = new AbortController();
    pickerController.current?.abort(); ++pickerSequence.current;
    submitLock.current = false;
    setLoading(true); setLoadError(''); setError(''); setErrors({}); setStep(1); setBusy(false);
    setConfirmed(null); setResult(null); setForm(blank()); setCode(''); setSelectedCustomer(null);
    setPickerQuery(initialPicker); setCustomerSearch(''); setPickerError(''); setPickerLoading(false);
    (async () => {
      const [detail, options] = await Promise.all([
        editing ? getOrder(id, { signal: controller.signal }) : Promise.resolve(null),
        getOrderCustomers(initialPicker, { signal: controller.signal }),
      ]);
      let selected = null;
      const order = detail?.data.order;
      if (order) selected = { id: order.customer_id, code: order.customer_code, name: order.customer_name };
      else if (requestedCustomer) {
        if (integer(requestedCustomer, 1, 2147483647) !== null) {
          selected = options.data.items.find((customer) => String(customer.id) === String(BigInt(requestedCustomer)));
          // The existing picker API has no ID filter. Resolve a preselect only
          // from owned options, paging as necessary; never invent an option.
          for (let page = 2; !selected && page <= options.data.pagination.total_pages; page += 1) {
            const response = await getOrderCustomers({ ...initialPicker, page }, { signal: controller.signal });
            selected = response.data.items.find((customer) => String(customer.id) === String(BigInt(requestedCustomer)));
          }
        }
      }
      if (version !== generation.current || controller.signal.aborted) return;
      setPicker(options.data); setSelectedCustomer(selected ?? null);
      if (order) { setForm(rawOrder(order)); setCode(order.order_code); }
      else {
        setForm({ ...blank(), customer_id: selected ? String(selected.id) : '' });
        if (requestedCustomer && !selected) setErrors({ customer_id: 'Khách hàng không hợp lệ hoặc không còn khả dụng. Hãy chọn lại.' });
      }
    })().catch((failure) => {
      if (version === generation.current && !controller.signal.aborted) setLoadError(orderError(failure));
    }).finally(() => { if (version === generation.current && !controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); pickerController.current?.abort(); ++generation.current; };
  }, [id, editing, requestedCustomer, retry]);
  useEffect(() => { if (!loading) stepHeading.current?.focus(); }, [step, loading]);

  async function loadCustomers(query) {
    pickerController.current?.abort();
    const controller = new AbortController(); pickerController.current = controller;
    const sequence = ++pickerSequence.current;
    const version = generation.current;
    setPickerQuery(query); setPickerLoading(true); setPickerError('');
    try {
      const response = await getOrderCustomers(query, { signal: controller.signal });
      if (version === generation.current && sequence === pickerSequence.current && !controller.signal.aborted) setPicker(response.data);
    } catch (failure) {
      if (version === generation.current && sequence === pickerSequence.current && !controller.signal.aborted) setPickerError(orderError(failure));
    } finally {
      if (version === generation.current && sequence === pickerSequence.current && !controller.signal.aborted) setPickerLoading(false);
    }
  }
  function change(name, value) {
    setForm((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined,
      ...(['quantity', 'unit_price'].includes(name) ? { total_amount: undefined, paid_amount: undefined } : {}),
      ...(name === 'payment_status' ? { paid_amount: undefined } : {}),
    }));
  }
  async function validate(event) {
    event.preventDefault(); if (submitLock.current) return;
    const found = validateOrderInput(form);
    setErrors(found); setError('');
    if (Object.keys(found).length) { document.getElementById(`order-${Object.keys(found)[0]}`)?.focus(); return; }
    const amounts = calculateOrderAmounts(form);
    const payload = { ...form, ...(editing ? { id } : {}), paid_amount: amounts.paid.toString() };
    await submit('validate', payload);
  }
  async function submit(phase, payload) {
    if (submitLock.current) return;
    submitLock.current = true; setBusy(true); setError('');
    const version = generation.current;
    try {
      const response = await (phase === 'validate' ? validateOrder(payload) : saveOrder(payload));
      if (version !== generation.current) return;
      if (response.data?.phase !== phase || !response.data.order) throw new Error('Invalid response');
      if (phase === 'commit' && (!response.data.order.id || !response.data.order.order_code)) throw new Error('Invalid saved order');
      if (phase === 'validate') { setConfirmed(response.data.order); setStep(2); }
      else { setResult(response); setStep(3); }
    } catch (failure) {
      if (version !== generation.current) return;
      setError(orderError(failure)); setErrors(failure.errors ?? {});
      if (failure.status === 422) {
        setStep(1);
        requestAnimationFrame(() => document.getElementById(`order-${Object.keys(failure.errors ?? {})[0]}`)?.focus());
      }
    } finally {
      if (version === generation.current) { submitLock.current = false; setBusy(false); }
    }
  }
  const amount = calculateOrderAmounts(form);
  const err = (name) => errors[name] && <span className="field-error" id={`order-${name}-error`} role="alert">{errors[name]}</span>;
  const input = (name, label, props = {}) => <div className="fr"><label htmlFor={`order-${name}`}>{label}</label><div className="ctl">
    <input id={`order-${name}`} name={name} value={form[name]} onChange={(e) => change(name, e.target.value)}
      aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `order-${name}-error` : undefined} {...props} />{err(name)}
  </div></div>;
  const selectedOutsidePage = selectedCustomer && !picker?.items.some((customer) => String(customer.id) === String(selectedCustomer.id));
  const customerOptions = [...(selectedOutsidePage ? [selectedCustomer] : []), ...(picker?.items ?? [])];

  return <section className="blk">
    <h1>{editing ? 'Sửa đơn hàng' : 'Thêm đơn hàng'}</h1>
    {code && <p>Mã đơn: <strong>{code}</strong></p>}
    <Progress step={step} />
    {loading ? <p role="status">Đang tải thông tin đơn hàng…</p> : loadError ? <div className="crm-alert crm-alert-error" role="alert">
      {loadError} <button className="btn" type="button" onClick={() => setRetry((v) => v + 1)}>Thử tải lại</button>
    </div> : <>
      <h2 ref={stepHeading} tabIndex="-1">{step === 1 ? 'Nhập thông tin' : step === 2 ? 'Xác nhận thông tin' : 'Hoàn tất'}</h2>
      {error && <p className="crm-alert crm-alert-error" role="alert">{error}</p>}
      {step === 1 && <>
        <form onSubmit={(e) => { e.preventDefault(); loadCustomers({ ...pickerQuery, customer: customerSearch, page: 1 }); }}>
          <div className="fr"><label htmlFor="customer-search">Tìm khách hàng (mã hoặc tên)</label><div className="ctl">
            <input id="customer-search" maxLength="100" value={customerSearch} disabled={busy} onChange={(e) => setCustomerSearch(e.target.value)} />
            <button className="btn" type="submit" disabled={busy}>Tìm khách hàng</button>
          </div></div>
        </form>
        {pickerLoading && <p role="status">Đang tải khách hàng…</p>}
        {pickerError && <p className="crm-alert crm-alert-error" role="alert">{pickerError}</p>}
        {picker && <OrderPagination page={picker.pagination.page} totalPages={picker.pagination.total_pages} pageSize={picker.pagination.page_size}
          disabled={busy} onPageChange={(page) => loadCustomers({ ...pickerQuery, page })}
          onPageSizeChange={(page_size) => loadCustomers({ ...pickerQuery, page: 1, page_size })} />}
        {!pickerLoading && picker?.items.length === 0 && <p role="status">Không tìm thấy khách hàng phù hợp.</p>}
        <form onSubmit={validate} noValidate>
          <fieldset disabled={busy} style={noBorder}>
            <div className="fr"><label htmlFor="order-customer_id">Khách hàng</label><div className="ctl">
              <select id="order-customer_id" value={form.customer_id} disabled={pickerLoading || Boolean(pickerError)}
                aria-invalid={Boolean(errors.customer_id)} aria-describedby={errors.customer_id ? 'order-customer_id-error' : undefined}
                onChange={(e) => { change('customer_id', e.target.value); setSelectedCustomer(customerOptions.find((c) => String(c.id) === e.target.value) ?? null); }}>
                <option value="">Hãy chọn khách hàng</option>
                {customerOptions.map((customer) => <option key={customer.id} value={String(customer.id)}>{customer.code} — {customer.name}</option>)}
              </select>{err('customer_id')}
            </div></div>
            {input('order_date', 'Ngày đặt hàng', { type: 'date', max: formatDate(new Date()) })}
            {input('product_name', 'Tên sản phẩm', { type: 'text', maxLength: 200 })}
            {input('quantity', 'Số lượng', { type: 'text', inputMode: 'numeric' })}
            {input('unit_price', 'Đơn giá (đ)', { type: 'text', inputMode: 'numeric' })}
            <div className="fr"><label htmlFor="order-total_amount">Thành tiền (đ)</label><div className="ctl">
              <output id="order-total_amount">{amount.total === null ? '—' : orderMoney(amount.total.toString())}</output>{err('total_amount')}
            </div></div>
            <div className="fr"><label htmlFor="order-payment_status">Trạng thái thanh toán</label><div className="ctl">
              <select id="order-payment_status" value={form.payment_status} onChange={(e) => change('payment_status', e.target.value)}>
                {PAYMENT_STATUS_OPTIONS.map((status) => <option key={status.value} value={String(status.value)}>{status.label}</option>)}
              </select>{err('payment_status')}
            </div></div>
            {form.payment_status === '2' ? input('paid_amount', 'Số tiền đã thanh toán (đ)', { type: 'text', inputMode: 'numeric' }) : (
              <div className="fr"><span>Đã thanh toán (đ)</span><output>{amount.paid === null ? '—' : orderMoney(amount.paid.toString())}</output></div>
            )}
            <div className="fr"><label htmlFor="order-note">Ghi chú</label><div className="ctl">
              <textarea id="order-note" maxLength="1000" rows="4" value={form.note} onChange={(e) => change('note', e.target.value)}
                aria-invalid={Boolean(errors.note)} aria-describedby={errors.note ? 'order-note-error' : undefined} />{err('note')}
            </div></div>
            <div className="btns"><button className="btn pri" type="submit" disabled={pickerLoading || Boolean(pickerError)}>{busy ? 'Đang kiểm tra…' : 'Xác nhận'}</button></div>
          </fieldset>
        </form>
      </>}
      {step === 2 && confirmed && <>
        <dl>{[
          ['Khách hàng', `${confirmed.customer_code} — ${confirmed.customer_name}`], ['Ngày đặt hàng', formatDate(confirmed.order_date)],
          ['Tên sản phẩm', confirmed.product_name], ['Số lượng', confirmed.quantity], ['Đơn giá', orderMoney(confirmed.unit_price)],
          ['Thành tiền', orderMoney(confirmed.total_amount)], ['Trạng thái thanh toán', PAYMENT_STATUSES[confirmed.payment_status]?.label],
          ['Đã thanh toán', orderMoney(confirmed.paid_amount)], ['Ghi chú', confirmed.note || '—'],
        ].map(([label, value]) => <div className="fr" key={label}><dt>{label}</dt><dd style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{value}</dd></div>)}</dl>
        <div className="btns">
          <button className="btn" type="button" disabled={busy} onClick={() => { setError(''); setStep(1); }}>Sửa lại</button>
          <button className="btn pri" type="button" disabled={busy} onClick={() => submit('commit', confirmed)}>{busy ? 'Đang lưu…' : editing ? 'Cập nhật đơn hàng' : 'Lưu đơn hàng'}</button>
        </div>
      </>}
      {step === 3 && result && <div className="crm-alert crm-alert-success" role="status">
        <p>{result.message} Mã đơn: <strong>{result.data.order.order_code}</strong></p>
        <Link className="btn" to={`/orders${returnSearch}`}>Trở về danh sách đơn hàng</Link>
      </div>}
    </>}
    {step !== 3 && <p><Link to={`/orders${returnSearch}`}>Trở về danh sách đơn hàng</Link></p>}
  </section>;
}
