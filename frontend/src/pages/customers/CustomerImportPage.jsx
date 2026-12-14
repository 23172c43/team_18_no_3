import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import StepBar from '../../components/common/StepBar';
import { clearImportPreview, importConfirm, importPreview } from '../../api/customerApi';
import { CUSTOMER_TYPES } from '../../utils/constants';

const STEPS = ['Chọn tệp', 'Kết quả kiểm tra', 'Hoàn tất'];
const MAX_FILE_BYTES = 2 * 1024 * 1024;

export default function CustomerImportPage() {
  const [step, setStep] = useState(1);
  const [file, setFile] = useState(null);
  const [onDuplicate, setOnDuplicate] = useState('skip');
  const [errors, setErrors] = useState({});
  const [alert, setAlert] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [result, setResult] = useState(null);
  const fileInputRef = useRef(null);

  function handleFileChange(event) {
    const picked = event.target.files?.[0] ?? null;
    setFile(picked);
    setErrors((prev) => (prev.file ? { ...prev, file: undefined } : prev));
    setAlert('');
  }

  function validateClient() {
    const found = {};
    if (!(file instanceof File)) {
      found.file = 'Hãy chọn tệp CSV.';
    } else if (!file.name.toLowerCase().endsWith('.csv')) {
      found.file = 'Chỉ nhận tệp .csv.';
    } else if (file.size > MAX_FILE_BYTES) {
      found.file = 'Tệp không được quá 2MB.';
    }
    return found;
  }

  async function handlePreview(event) {
    event.preventDefault();
    if (busy) return;

    const found = validateClient();
    if (Object.keys(found).length > 0) {
      setErrors(found);
      setAlert('');
      return;
    }

    setBusy(true);
    setErrors({});
    setAlert('');

    try {
      const response = await importPreview(file, onDuplicate);
      setPreview(response.data);
      setOnlyErrors(false);
      setStep(2);
    } catch (err) {
      if (err.errors && Object.keys(err.errors).length > 0) {
        setErrors(err.errors);
      }
      setAlert(err.message || 'Không thể kiểm tra tệp CSV.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    if (busy || !preview || preview.summary.importable <= 0) return;

    setBusy(true);
    setAlert('');

    try {
      const response = await importConfirm();
      setResult(response.data);
      setStep(3);
    } catch (err) {
      setAlert(err.message || 'Nhập dữ liệu thất bại, chưa có dòng nào được lưu.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetToStep1() {
    if (busy) return;
    setBusy(true);
    setAlert('');
    try {
      await clearImportPreview();
    } catch {
      // Bỏ qua lỗi xóa session tạm khi người dùng chọn lại tệp
    } finally {
      setBusy(false);
      setPreview(null);
      setResult(null);
      setOnlyErrors(false);
      setFile(null);
      setErrors({});
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setStep(1);
    }
  }

  const visibleRows = preview
    ? (onlyErrors ? preview.rows.filter((row) => row.status === 'error') : preview.rows)
    : [];

  return (
    <section className="blk">
      <h1>Import khách hàng từ CSV</h1>
      <StepBar steps={STEPS} currentStep={step} />

      {alert && (
        <p className="crm-alert crm-alert-error" role="alert">
          {alert}
        </p>
      )}

      {step === 1 && (
        <form onSubmit={handlePreview} noValidate>
          <div className="fr">
            <label htmlFor="csv-file">Tệp CSV</label>
            <div className="ctl">
              <input
                ref={fileInputRef}
                id="csv-file"
                type="file"
                accept=".csv,text/csv"
                aria-invalid={Boolean(errors.file)}
                onChange={handleFileChange}
              />
              {errors.file && <span className="field-error">{errors.file}</span>}
              <span className="hint" style={{ flexBasis: '100%' }}>
                Định dạng UTF-8, đuôi .csv, tối đa 2MB và 1000 dòng dữ liệu.{' '}
                <a href="/web/import_template.csv" download="import_template.csv">
                  Tải tệp mẫu
                </a>
              </span>
            </div>
          </div>

          <div className="fr">
            <span>Khi trùng mã / email / SĐT</span>
            <fieldset className="ctl" style={{ border: 0, padding: 0, margin: 0 }}>
              <label>
                <input
                  type="radio"
                  name="on_duplicate"
                  value="skip"
                  checked={onDuplicate === 'skip'}
                  onChange={() => setOnDuplicate('skip')}
                />{' '}
                Bỏ qua dòng trùng
              </label>
              <label>
                <input
                  type="radio"
                  name="on_duplicate"
                  value="update"
                  checked={onDuplicate === 'update'}
                  onChange={() => setOnDuplicate('update')}
                />{' '}
                Cập nhật khách hàng đã có
              </label>
              {errors.on_duplicate && <span className="field-error">{errors.on_duplicate}</span>}
            </fieldset>
          </div>

          <div className="btns">
            <button type="submit" className="btn pri" disabled={busy}>
              {busy ? 'Đang kiểm tra…' : 'Kiểm tra dữ liệu'}
            </button>
            <Link className="btn" to="/customers">
              Quay lại danh sách
            </Link>
          </div>
        </form>
      )}

      {step === 2 && preview && (
        <div>
          <p className="hint" style={{ marginTop: 0 }}>
            Tệp đã chọn: <strong>{preview.filename}</strong>
          </p>

          <div className="kpis" style={{ marginBottom: '16px' }}>
            <div className="kpi">
              <div>Tổng số dòng</div>
              <div className="v">{preview.summary.total}</div>
            </div>
            <div className="kpi">
              <div>Hợp lệ (thêm mới)</div>
              <div className="v" style={{ color: '#1F6B3A' }}>{preview.summary.valid}</div>
            </div>
            <div className="kpi">
              <div>Trùng dữ liệu</div>
              <div className="v" style={{ color: '#8A4B12' }}>{preview.summary.duplicate}</div>
              <div className="hint">
                {preview.on_duplicate === 'update' ? 'Sẽ cập nhật khách hàng đã có' : 'Sẽ bỏ qua dòng trùng'}
              </div>
            </div>
            <div className="kpi">
              <div>Dòng lỗi</div>
              <div className="v" style={{ color: '#8A1F1F' }}>{preview.summary.error}</div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <label>
              <input
                type="checkbox"
                checked={onlyErrors}
                onChange={(event) => setOnlyErrors(event.target.checked)}
              />{' '}
              Chỉ hiện dòng lỗi
            </label>
            <span className="hint">Hiển thị {visibleRows.length} / {preview.rows.length} dòng</span>
          </div>

          {visibleRows.length === 0 ? (
            <p className="crm-alert" role="status">Không có dòng lỗi nào.</p>
          ) : (
            <div className="table-wrap" tabIndex="0">
              <table className="lst">
                <thead>
                  <tr>
                    <th scope="col">Dòng</th>
                    <th scope="col">Mã</th>
                    <th scope="col">Tên khách hàng</th>
                    <th scope="col">Phân loại</th>
                    <th scope="col">Email</th>
                    <th scope="col">Số điện thoại</th>
                    <th scope="col">Kết quả</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => {
                    const typeInfo = CUSTOMER_TYPES[row.customer_type];
                    return (
                      <tr key={row.line}>
                        <td>{row.line}</td>
                        <td>{row.code || 'Tự sinh'}</td>
                        <td>{row.name || '—'}</td>
                        <td>
                          {typeInfo ? (
                            <span className={typeInfo.className}>{typeInfo.label}</span>
                          ) : (
                            row.type_display
                          )}
                        </td>
                        <td>{row.email || '—'}</td>
                        <td>{row.phone || '—'}</td>
                        <td>
                          {row.status === 'valid' && (
                            <span className="tg ok">Hợp lệ</span>
                          )}
                          {row.status === 'duplicate' && (
                            <span className="tg mot">
                              {row.action === 'update' ? 'Trùng — cập nhật' : 'Trùng — bỏ qua'}{' '}
                              {row.duplicate_of?.code ?? ''}
                            </span>
                          )}
                          {row.status === 'error' && (
                            <div>
                              <span className="tg no">Lỗi</span>
                              <ul style={{ margin: '6px 0 0', paddingLeft: '18px', color: '#8A1F1F', fontSize: '12px' }}>
                                {row.errors.map((msg, idx) => (
                                  <li key={idx}>{msg}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="btns">
            <button
              type="button"
              className="btn pri"
              disabled={busy || preview.summary.importable <= 0}
              onClick={handleConfirm}
            >
              {busy ? 'Đang nhập dữ liệu…' : `Nhập ${preview.summary.importable} dòng`}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={handleResetToStep1}>
              Chọn lại tệp
            </button>
          </div>
        </div>
      )}

      {step === 3 && result && (
        <div>
          <p className="crm-alert crm-alert-success" role="status">
            Đã nhập: thêm mới <strong>{result.inserted}</strong> · cập nhật{' '}
            <strong>{result.updated}</strong> · bỏ qua <strong>{result.skipped}</strong> dòng trùng ·{' '}
            <strong>{result.errors}</strong> dòng lỗi không nhập.
          </p>
          <div className="btns">
            <Link className="btn pri" to="/customers">
              Về danh sách khách hàng
            </Link>
            <button type="button" className="btn" onClick={handleResetToStep1}>
              Import tệp khác
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
