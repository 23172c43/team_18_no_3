import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { getReport } from '../../api/reportApi';
import { APP_TIME_ZONE } from '../../utils/constants';
import { formatCurrency } from '../../utils/format';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
);

const BLUE = '#2B8ADB';
const ORANGE = '#C25E1C';
const intFormat = new Intl.NumberFormat('vi-VN');
const decFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

function getVietnamCurrentMonth() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

function subtractMonths(ym, count) {
  const [y, m] = ym.split('-').map(Number);
  const total = y * 12 + (m - 1) - count;
  const targetY = Math.floor(total / 12);
  const targetM = (total % 12) + 1;
  return `${String(targetY).padStart(4, '0')}-${String(targetM).padStart(2, '0')}`;
}

function diffMonthsInclusive(from, to) {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) + 1;
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-');
  return `${m}/${y.slice(-2)}`;
}

function formatNumber(value) {
  if (value === null || value === undefined) return '—';
  return decFormat.format(Number(value));
}

function formatInt(value) {
  if (value === null || value === undefined) return '—';
  return intFormat.format(Number(value));
}

function renderDelta(pct, suffix = '') {
  if (pct === null || pct === undefined) {
    return <span className="hint">—</span>;
  }
  const num = Number(pct);
  if (num > 0) {
    return (
      <span className="hint">
        <strong style={{ color: '#1F7A3D' }}>▲ +{decFormat.format(num)}%</strong>
        {suffix}
      </span>
    );
  }
  if (num < 0) {
    return (
      <span className="hint">
        <strong style={{ color: '#B3261E' }}>▼ {decFormat.format(num)}%</strong>
        {suffix}
      </span>
    );
  }
  return <span className="hint">0%{suffix}</span>;
}

function validateRange(from, to, maxMonth) {
  const errors = {};
  if (!from) errors.from = 'Hãy chọn từ tháng.';
  if (!to) errors.to = 'Hãy chọn đến tháng.';

  if (!errors.from && !errors.to) {
    if (from > to) errors.from = 'Từ tháng phải trước hoặc bằng Đến tháng.';
    if (to > maxMonth) errors.to = 'Không chọn tháng trong tương lai.';
    if (!errors.from && !errors.to && diffMonthsInclusive(from, to) > 24) {
      errors.to = 'Chỉ xem tối đa 24 tháng.';
    }
  }
  return errors;
}

function buildChartOptions({ showLegend, unitSuffix = '', isMoney = false }) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        display: showLegend,
        position: 'bottom',
        labels: { boxWidth: 14, color: '#17324D' },
      },
      tooltip: {
        callbacks: {
          title: () => '',
          label: (ctx) => {
            const raw = ctx.parsed.y ?? 0;
            const formatted = isMoney ? decFormat.format(raw) : intFormat.format(raw);
            return `${ctx.label} · ${ctx.dataset.label}: ${formatted}${unitSuffix}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: '#17324D' },
      },
      y: {
        beginAtZero: true,
        ticks: {
          color: '#17324D',
          precision: isMoney ? undefined : 0,
        },
        grid: { color: '#E3EBF3' },
      },
    },
  };
}

export default function ReportPage() {
  const currentMonth = useMemo(() => getVietnamCurrentMonth(), []);
  const initialRange = useMemo(
    () => ({ from: subtractMonths(currentMonth, 11), to: currentMonth }),
    [currentMonth]
  );

  const [draft, setDraft] = useState(initialRange);
  const [applied, setApplied] = useState(initialRange);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    getReport(applied, { signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) {
          setData(response.data);
          setFieldErrors({});
        }
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure.errors && Object.keys(failure.errors).length > 0) {
          setFieldErrors(failure.errors);
        }
        setError(failure.message || 'Không thể tải báo cáo.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [applied]);

  function handleSubmit(event) {
    event.preventDefault();
    const found = validateRange(draft.from, draft.to, currentMonth);
    if (Object.keys(found).length > 0) {
      setFieldErrors(found);
      return;
    }
    setFieldErrors({});
    setError('');
    setApplied({ from: draft.from, to: draft.to });
  }

  const monthLabels = useMemo(
    () => (data?.months ?? []).map(formatMonthLabel),
    [data]
  );

  const customerChartData = useMemo(() => ({
    labels: monthLabels,
    datasets: [
      {
        label: 'Khách hàng mới',
        data: data?.new_customers ?? [],
        backgroundColor: BLUE,
        borderRadius: 3,
      },
      {
        label: 'Chuyển đổi',
        data: data?.converted ?? [],
        backgroundColor: ORANGE,
        borderRadius: 3,
      },
    ],
  }), [monthLabels, data]);

  const cumulativeChartData = useMemo(() => ({
    labels: monthLabels,
    datasets: [
      {
        label: 'Tổng khách hàng',
        data: data?.total_customers ?? [],
        borderColor: BLUE,
        backgroundColor: BLUE,
        pointRadius: 3,
        tension: 0.15,
      },
    ],
  }), [monthLabels, data]);

  const revenueChartData = useMemo(() => ({
    labels: monthLabels,
    datasets: [
      {
        label: 'Doanh thu',
        data: (data?.revenue ?? []).map((v) => Number(v) / 1_000_000),
        backgroundColor: BLUE,
        borderRadius: 3,
      },
      {
        label: 'Đã thu',
        data: (data?.paid ?? []).map((v) => Number(v) / 1_000_000),
        backgroundColor: ORANGE,
        borderRadius: 3,
      },
    ],
  }), [monthLabels, data]);

  const ordersChartData = useMemo(() => ({
    labels: monthLabels,
    datasets: [
      {
        label: 'Số đơn hàng',
        data: data?.orders ?? [],
        borderColor: BLUE,
        backgroundColor: BLUE,
        pointRadius: 3,
        tension: 0.15,
      },
    ],
  }), [monthLabels, data]);

  const customerChartOptions = useMemo(
    () => buildChartOptions({ showLegend: true, unitSuffix: ' khách' }),
    []
  );
  const cumulativeChartOptions = useMemo(
    () => buildChartOptions({ showLegend: false, unitSuffix: ' khách' }),
    []
  );
  const revenueChartOptions = useMemo(
    () => buildChartOptions({ showLegend: true, unitSuffix: ' triệu đồng', isMoney: true }),
    []
  );
  const ordersChartOptions = useMemo(
    () => buildChartOptions({ showLegend: false, unitSuffix: ' đơn' }),
    []
  );

  return (
    <div>
      <h1>Báo cáo</h1>

      <section className="blk">
        <form onSubmit={handleSubmit} noValidate>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px 24px', alignItems: 'flex-start' }}>
            <div>
              <label htmlFor="report-from" style={{ display: 'block', marginBottom: '4px' }}>
                Từ tháng
              </label>
              <input
                id="report-from"
                type="month"
                className="crm-input"
                max={currentMonth}
                value={draft.from}
                aria-invalid={Boolean(fieldErrors.from)}
                onChange={(event) => {
                  setDraft((prev) => ({ ...prev, from: event.target.value }));
                  setFieldErrors((prev) => (prev.from ? { ...prev, from: undefined } : prev));
                }}
              />
              {fieldErrors.from && <div className="field-error">{fieldErrors.from}</div>}
            </div>

            <div>
              <label htmlFor="report-to" style={{ display: 'block', marginBottom: '4px' }}>
                Đến tháng
              </label>
              <input
                id="report-to"
                type="month"
                className="crm-input"
                max={currentMonth}
                value={draft.to}
                aria-invalid={Boolean(fieldErrors.to)}
                onChange={(event) => {
                  setDraft((prev) => ({ ...prev, to: event.target.value }));
                  setFieldErrors((prev) => (prev.to ? { ...prev, to: undefined } : prev));
                }}
              />
              {fieldErrors.to && <div className="field-error">{fieldErrors.to}</div>}
            </div>

            <div style={{ paddingTop: '24px' }}>
              <button type="submit" className="btn pri" disabled={loading}>
                {loading ? 'Đang tải…' : 'Xem báo cáo'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {error && (
        <p className="crm-alert crm-alert-error" role="alert">
          {error}
        </p>
      )}

      {loading && !data && (
        <p className="blk" role="status">
          Đang tải dữ liệu báo cáo…
        </p>
      )}

      {data && (
        <>
          <section className="kpis" aria-label="Chỉ số KPI" style={{ marginBottom: '18px' }}>
            <div className="kpi">
              <div>Tổng khách hàng</div>
              <div className="v">{formatInt(data.kpi.total_customers)}</div>
              <div>{renderDelta(data.kpi.total_customers_change_pct, ' so với đầu kỳ')}</div>
            </div>

            <div className="kpi">
              <div>Khách hàng mới</div>
              <div className="v">{formatInt(data.kpi.new_customers)}</div>
              <div>{renderDelta(data.kpi.new_customers_change_pct, ' so với kỳ trước')}</div>
            </div>

            <div className="kpi">
              <div>Tỷ lệ chuyển đổi</div>
              <div className="v">
                {data.kpi.conversion_rate !== null ? `${formatNumber(data.kpi.conversion_rate)}%` : '—'}
              </div>
              <div className="hint">{formatInt(data.kpi.converted_count)} lead đã chuyển đổi</div>
            </div>

            <div className="kpi">
              <div>Doanh thu</div>
              <div className="v" style={{ overflowWrap: 'anywhere' }}>
                {formatCurrency(data.kpi.revenue)}
              </div>
              <div>{renderDelta(data.kpi.revenue_change_pct, ' so với kỳ trước')}</div>
            </div>

            <div className="kpi">
              <div>Số đơn hàng</div>
              <div className="v">{formatInt(data.kpi.orders)}</div>
              <div>{renderDelta(data.kpi.orders_change_pct, ' so với kỳ trước')}</div>
            </div>

            <div className="kpi">
              <div>Giá trị đơn trung bình</div>
              <div className="v" style={{ overflowWrap: 'anywhere' }}>
                {data.kpi.aov !== null ? formatCurrency(data.kpi.aov) : '—'}
              </div>
              <div className="hint">Doanh thu / số đơn</div>
            </div>

            <div className="kpi">
              <div>Còn phải thu</div>
              <div className="v" style={{ overflowWrap: 'anywhere' }}>
                {formatCurrency(data.kpi.receivable)}
              </div>
              <div className="hint">{formatInt(data.kpi.receivable_orders)} đơn còn nợ</div>
            </div>
          </section>

          {!data.has_data ? (
            <section className="blk">
              <p role="status" style={{ margin: 0 }}>
                Chưa có dữ liệu trong khoảng thời gian này.
              </p>
            </section>
          ) : (
            <section
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
                gap: '16px',
                marginBottom: '18px',
              }}
              aria-label="Biểu đồ thống kê"
            >
              <div className="blk" style={{ marginBottom: 0, minWidth: 0 }}>
                <h3>Khách hàng mới &amp; chuyển đổi theo tháng</h3>
                <p className="hint" style={{ marginTop: '-8px' }}>Đơn vị: số khách hàng</p>
                <div style={{ height: '280px', position: 'relative' }}>
                  <Bar data={customerChartData} options={customerChartOptions} />
                </div>
              </div>

              <div className="blk" style={{ marginBottom: 0, minWidth: 0 }}>
                <h3>Tổng số khách hàng (lũy kế)</h3>
                <p className="hint" style={{ marginTop: '-8px' }}>Đơn vị: số khách hàng</p>
                <div style={{ height: '280px', position: 'relative' }}>
                  <Line data={cumulativeChartData} options={cumulativeChartOptions} />
                </div>
              </div>

              <div className="blk" style={{ marginBottom: 0, minWidth: 0 }}>
                <h3>Doanh thu &amp; đã thu theo tháng</h3>
                <p className="hint" style={{ marginTop: '-8px' }}>Đơn vị: triệu đồng</p>
                <div style={{ height: '280px', position: 'relative' }}>
                  <Bar data={revenueChartData} options={revenueChartOptions} />
                </div>
              </div>

              <div className="blk" style={{ marginBottom: 0, minWidth: 0 }}>
                <h3>Số đơn hàng theo tháng</h3>
                <p className="hint" style={{ marginTop: '-8px' }}>Số đơn (không tính đơn đã hủy)</p>
                <div style={{ height: '280px', position: 'relative' }}>
                  <Line data={ordersChartData} options={ordersChartOptions} />
                </div>
              </div>
            </section>
          )}

          <section className="blk">
            <h3>Top 5 khách hàng theo doanh thu</h3>
            {data.top_customers.length === 0 ? (
              <p style={{ margin: 0 }}>Chưa có dữ liệu đơn hàng trong khoảng thời gian này.</p>
            ) : (
              <div className="table-wrap" tabIndex="0">
                <table className="lst">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Mã</th>
                      <th scope="col">Khách hàng</th>
                      <th scope="col">Số đơn</th>
                      <th scope="col">Doanh thu</th>
                      <th scope="col">Tỷ trọng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.top_customers.map((customer, index) => (
                      <tr key={customer.id}>
                        <td>{index + 1}</td>
                        <td>{customer.code}</td>
                        <td>
                          <Link to={`/customers/${customer.id}`}>{customer.name}</Link>
                        </td>
                        <td>{formatInt(customer.orders)}</td>
                        <td>{formatCurrency(customer.revenue)}</td>
                        <td>{formatNumber(customer.share_pct)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
