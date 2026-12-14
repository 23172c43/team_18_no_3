import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { activate } from '../../api/userApi';

/**
 * No4 - Đọc ?token=... trên URL và gọi API kích hoạt.
 * Hiển thị 1 trong 3 trạng thái: thành công / không hợp lệ / hết hạn.
 */
export default function ActivatePage() {
  const [params] = useSearchParams();
  const token = (params.get('token') ?? '').trim();

  const [state, setState] = useState({ status: 'loading', message: '' });
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    if (token === '') {
      setState({ status: 'invalid', message: 'Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.' });
      return;
    }

    activate(token)
      .then((response) => {
        setState({ status: 'success', message: response.message || 'Kích hoạt tài khoản thành công.' });
      })
      .catch((error) => {
        // 410 = hết hạn, còn lại coi như không hợp lệ
        setState({
          status: error.status === 410 ? 'expired' : 'invalid',
          message: error.message || 'Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.',
        });
      });
  }, [token]);

  return (
    <section className="blk" aria-labelledby="activate-title">
      <h1 id="activate-title">Kích hoạt tài khoản</h1>

      {state.status === 'loading' && <p role="status">Đang kích hoạt…</p>}

      {state.status === 'success' && (
        <>
          <p className="crm-alert crm-alert-success" role="status">{state.message} Bạn có thể đăng nhập.</p>
          <div className="btns l"><Link className="btn pri" to="/login">Đăng nhập</Link></div>
        </>
      )}

      {state.status === 'invalid' && (
        <>
          <p className="crm-alert crm-alert-error" role="alert">
            {state.message}
          </p>
          <div className="btns l"><Link className="btn" to="/login">Đăng nhập</Link></div>
        </>
      )}

      {state.status === 'expired' && (
        <>
          <p className="crm-alert crm-alert-warning" role="alert">
            {state.message}
          </p>
          <div className="btns l">
            <Link className="btn pri" to="/register">Đăng ký lại</Link>
            <Link className="btn" to="/login">Đăng nhập</Link>
          </div>
        </>
      )}
    </section>
  );
}
