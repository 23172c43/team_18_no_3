<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('GET');

if (currentAdmin() !== null) {
    jsonError('Không có quyền truy cập.', 403);
}

$uid = requireUser()['id'];

function pctChange(float|int $curr, float|int $prev): ?float
{
    if ((float) $prev === 0.0) {
        return null;
    }

    return round((($curr - $prev) / $prev) * 100, 1);
}

function toJsonAmount(mixed $raw): int|string
{
    $text = trim((string) ($raw ?? '0'));
    if ($text === '' || !preg_match('/^-?\d+$/', $text)) {
        return 0;
    }

    if (strlen(ltrim($text, '-')) <= 15) {
        return (int) $text;
    }

    return $text;
}

$currentMonth = date('Y-m');
$defaultFrom = (new DateTimeImmutable($currentMonth . '-01'))->modify('-11 months')->format('Y-m');

$from = array_key_exists('from', $_GET) ? trim((string) $_GET['from']) : $defaultFrom;
$to = array_key_exists('to', $_GET) ? trim((string) $_GET['to']) : $currentMonth;

$errors = [];
$monthPattern = '/^\d{4}-(0[1-9]|1[0-2])$/';

if ($from === '') {
    $errors['from'] = 'Hãy chọn từ tháng.';
} elseif (!preg_match($monthPattern, $from)) {
    $errors['from'] = 'Từ tháng không đúng định dạng.';
}

if ($to === '') {
    $errors['to'] = 'Hãy chọn đến tháng.';
} elseif (!preg_match($monthPattern, $to)) {
    $errors['to'] = 'Đến tháng không đúng định dạng.';
}

if ($errors === []) {
    if ($from > $to) {
        $errors['from'] = 'Từ tháng phải trước hoặc bằng Đến tháng.';
    }
    if ($to > $currentMonth) {
        $errors['to'] = 'Không chọn tháng trong tương lai.';
    }
}

$monthCount = 0;
if ($errors === []) {
    [$fromY, $fromM] = array_map('intval', explode('-', $from));
    [$toY, $toM] = array_map('intval', explode('-', $to));
    $monthCount = ($toY - $fromY) * 12 + ($toM - $fromM) + 1;

    if ($monthCount > 24) {
        $errors['to'] = 'Chỉ xem tối đa 24 tháng.';
    }
}

if ($errors !== []) {
    jsonValidation($errors);
}

$months = [];
$cursor = new DateTimeImmutable($from . '-01');
for ($i = 0; $i < $monthCount; $i++) {
    $months[] = $cursor->format('Y-m');
    $cursor = $cursor->modify('+1 month');
}

$startDate = $from . '-01';
$startDt = $startDate . ' 00:00:00';
$endExclusiveDate = (new DateTimeImmutable($to . '-01'))->modify('+1 month')->format('Y-m-d');
$endExclusiveDt = $endExclusiveDate . ' 00:00:00';

$prevStartDate = (new DateTimeImmutable($from . '-01'))->modify("-{$monthCount} months")->format('Y-m-d');
$prevStartDt = $prevStartDate . ' 00:00:00';

$pdo = db();

// 1. Tổng khách hàng trước kỳ (đầu kỳ)
$beforeStmt = $pdo->prepare(
    'SELECT COUNT(*) FROM customers WHERE user_id = :uid AND created < :start_dt'
);
$beforeStmt->execute([':uid' => $uid, ':start_dt' => $startDt]);
$beforeTotal = (int) $beforeStmt->fetchColumn();

// 2. Khách hàng mới theo tháng trong kỳ
$newStmt = $pdo->prepare(
    "SELECT DATE_FORMAT(created, '%Y-%m') AS ym, COUNT(*) AS cnt
     FROM customers
     WHERE user_id = :uid AND created >= :start_dt AND created < :end_dt
     GROUP BY ym"
);
$newStmt->execute([':uid' => $uid, ':start_dt' => $startDt, ':end_dt' => $endExclusiveDt]);
$newByMonth = [];
foreach ($newStmt->fetchAll() as $row) {
    $newByMonth[(string) $row['ym']] = (int) $row['cnt'];
}

// 3. Khách hàng chuyển đổi theo tháng trong kỳ
$convStmt = $pdo->prepare(
    "SELECT DATE_FORMAT(converted_at, '%Y-%m') AS ym, COUNT(*) AS cnt
     FROM customers
     WHERE user_id = :uid AND converted_at IS NOT NULL
       AND converted_at >= :start_dt AND converted_at < :end_dt
     GROUP BY ym"
);
$convStmt->execute([':uid' => $uid, ':start_dt' => $startDt, ':end_dt' => $endExclusiveDt]);
$convByMonth = [];
foreach ($convStmt->fetchAll() as $row) {
    $convByMonth[(string) $row['ym']] = (int) $row['cnt'];
}

// 4. Khách hàng mới kỳ trước cùng độ dài
$prevNewStmt = $pdo->prepare(
    'SELECT COUNT(*) FROM customers WHERE user_id = :uid AND created >= :prev_start_dt AND created < :start_dt'
);
$prevNewStmt->execute([':uid' => $uid, ':prev_start_dt' => $prevStartDt, ':start_dt' => $startDt]);
$prevNew = (int) $prevNewStmt->fetchColumn();

// 5. Đơn hàng, doanh thu, đã thu theo tháng (bỏ đơn Đã hủy)
$ordersStmt = $pdo->prepare(
    "SELECT DATE_FORMAT(order_date, '%Y-%m') AS ym,
            COUNT(*) AS orders,
            COALESCE(SUM(total_amount), 0) AS revenue,
            COALESCE(SUM(paid_amount), 0) AS paid
     FROM orders
     WHERE user_id = :uid AND payment_status <> 4
       AND order_date >= :start_date AND order_date < :end_date
     GROUP BY ym"
);
$ordersStmt->execute([':uid' => $uid, ':start_date' => $startDate, ':end_date' => $endExclusiveDate]);
$ordersByMonth = [];
foreach ($ordersStmt->fetchAll() as $row) {
    $ordersByMonth[(string) $row['ym']] = [
        'orders'  => (int) $row['orders'],
        'revenue' => toJsonAmount($row['revenue']),
        'paid'    => toJsonAmount($row['paid']),
    ];
}

// 6. Đơn hàng và doanh thu kỳ trước
$prevOrdersStmt = $pdo->prepare(
    'SELECT COUNT(*) AS orders, COALESCE(SUM(total_amount), 0) AS revenue
     FROM orders
     WHERE user_id = :uid AND payment_status <> 4
       AND order_date >= :prev_start_date AND order_date < :start_date'
);
$prevOrdersStmt->execute([':uid' => $uid, ':prev_start_date' => $prevStartDate, ':start_date' => $startDate]);
$prevOrdersRow = $prevOrdersStmt->fetch() ?: ['orders' => 0, 'revenue' => 0];
$prevOrders = (int) $prevOrdersRow['orders'];
$prevRevenueFloat = (float) $prevOrdersRow['revenue'];

// 7. Công nợ hiện tại (tính đến hiện tại, mọi đơn chưa thanh toán đủ)
$recvStmt = $pdo->prepare(
    'SELECT COUNT(*) AS unpaid_orders, COALESCE(SUM(total_amount - paid_amount), 0) AS unpaid_amount
     FROM orders
     WHERE user_id = :uid AND payment_status IN (1, 2)'
);
$recvStmt->execute([':uid' => $uid]);
$recvRow = $recvStmt->fetch() ?: ['unpaid_orders' => 0, 'unpaid_amount' => 0];

// 8. Top 5 khách hàng theo doanh thu trong kỳ
$topStmt = $pdo->prepare(
    'SELECT c.id, c.code, c.name,
            COUNT(o.id) AS orders,
            COALESCE(SUM(o.total_amount), 0) AS revenue
     FROM orders o
     INNER JOIN customers c ON c.id = o.customer_id AND c.user_id = o.user_id
     WHERE o.user_id = :uid AND o.payment_status <> 4
       AND o.order_date >= :start_date AND o.order_date < :end_date
     GROUP BY c.id, c.code, c.name
     ORDER BY revenue DESC, orders DESC, c.id ASC
     LIMIT 5'
);
$topStmt->execute([':uid' => $uid, ':start_date' => $startDate, ':end_date' => $endExclusiveDate]);
$topRows = $topStmt->fetchAll();

// Lấp đầy các tháng theo mảng $months
$newCustomersSeries = [];
$convertedSeries = [];
$totalCustomersSeries = [];
$revenueSeries = [];
$paidSeries = [];
$ordersSeries = [];

$runningTotal = $beforeTotal;
$periodNew = 0;
$periodConverted = 0;
$periodOrders = 0;
$periodRevenueFloat = 0.0;

foreach ($months as $ym) {
    $nc = $newByMonth[$ym] ?? 0;
    $cv = $convByMonth[$ym] ?? 0;
    $runningTotal += $nc;

    $ord = $ordersByMonth[$ym] ?? ['orders' => 0, 'revenue' => 0, 'paid' => 0];

    $newCustomersSeries[] = $nc;
    $convertedSeries[] = $cv;
    $totalCustomersSeries[] = $runningTotal;
    $revenueSeries[] = $ord['revenue'];
    $paidSeries[] = $ord['paid'];
    $ordersSeries[] = $ord['orders'];

    $periodNew += $nc;
    $periodConverted += $cv;
    $periodOrders += $ord['orders'];
    $periodRevenueFloat += (float) $ord['revenue'];
}

$periodRevenueExactStmt = $pdo->prepare(
    'SELECT COALESCE(SUM(total_amount), 0)
     FROM orders
     WHERE user_id = :uid AND payment_status <> 4
       AND order_date >= :start_date AND order_date < :end_date'
);
$periodRevenueExactStmt->execute([':uid' => $uid, ':start_date' => $startDate, ':end_date' => $endExclusiveDate]);
$periodRevenueExact = toJsonAmount($periodRevenueExactStmt->fetchColumn());

$topCustomers = array_map(static function (array $row) use ($periodRevenueFloat): array {
    $rev = toJsonAmount($row['revenue']);
    $share = $periodRevenueFloat > 0.0
        ? round(((float) $row['revenue'] / $periodRevenueFloat) * 100, 1)
        : 0.0;

    return [
        'id'        => (int) $row['id'],
        'code'      => (string) $row['code'],
        'name'      => (string) $row['name'],
        'orders'    => (int) $row['orders'],
        'revenue'   => $rev,
        'share_pct' => $share,
    ];
}, $topRows);

$hasData = ($runningTotal > 0 || $periodNew > 0 || $periodConverted > 0 || $periodOrders > 0);

jsonSuccess([
    'from'            => $from,
    'to'              => $to,
    'months'          => $months,
    'has_data'        => $hasData,
    'kpi'             => [
        'total_customers'            => $runningTotal,
        'total_customers_before'     => $beforeTotal,
        'total_customers_change_pct' => pctChange($runningTotal, $beforeTotal),
        'new_customers'              => $periodNew,
        'new_customers_change_pct'   => pctChange($periodNew, $prevNew),
        'conversion_rate'            => $periodNew > 0 ? round(($periodConverted / $periodNew) * 100, 1) : null,
        'converted_count'            => $periodConverted,
        'revenue'                    => $periodRevenueExact,
        'revenue_change_pct'         => pctChange($periodRevenueFloat, $prevRevenueFloat),
        'orders'                     => $periodOrders,
        'orders_change_pct'          => pctChange($periodOrders, $prevOrders),
        'aov'                        => $periodOrders > 0 ? (int) round($periodRevenueFloat / $periodOrders) : null,
        'receivable'                 => toJsonAmount($recvRow['unpaid_amount']),
        'receivable_orders'          => (int) $recvRow['unpaid_orders'],
    ],
    'new_customers'   => $newCustomersSeries,
    'converted'       => $convertedSeries,
    'total_customers' => $totalCustomersSeries,
    'revenue'         => $revenueSeries,
    'paid'            => $paidSeries,
    'orders'          => $ordersSeries,
    'top_customers'   => $topCustomers,
]);
