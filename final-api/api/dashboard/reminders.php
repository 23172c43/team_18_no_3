<?php
require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('GET');
if (currentAdmin() !== null) {
    jsonError('Không có quyền truy cập.', 403);
}
$uid = (int) requireUser()['id'];
$zone = new DateTimeZone('Asia/Ho_Chi_Minh');
$today = new DateTimeImmutable('today', $zone);
$cutoff = $today->modify('+1 day')->format('Y-m-d H:i:s');
$pdo = db();

try {
    // DATETIME is Vietnam wall time: never depend on MySQL NOW()/server timezone.
    // All four reads share the first InnoDB consistent snapshot.
    $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    $pdo->beginTransaction();
    $statement = $pdo->prepare('SELECT COUNT(*) AS need_contact_count,
        COALESCE(SUM(next_contact_at < :today), 0) AS overdue_count
        FROM customers WHERE user_id = :uid AND next_contact_at < :cutoff');
    $statement->execute(['today' => $today->format('Y-m-d H:i:s'), 'uid' => $uid, 'cutoff' => $cutoff]);
    $summary = $statement->fetch();
    $statement = $pdo->prepare('SELECT COUNT(*) AS unpaid_order_count,
        COALESCE(SUM(o.total_amount - o.paid_amount), 0) AS unpaid_amount
        FROM orders o JOIN customers c ON c.id = o.customer_id AND c.user_id = o.user_id
        WHERE o.user_id = :uid AND o.payment_status IN (1, 2)');
    $statement->execute(['uid' => $uid]);
    $summary = array_merge($summary, $statement->fetch());

    $statement = $pdo->prepare('SELECT c.id, c.code, c.name, c.next_contact_at,
        (SELECT a.activity_type FROM customer_activities a
         WHERE a.user_id = c.user_id AND a.customer_id = c.id
         ORDER BY a.activity_at DESC, a.id DESC LIMIT 1) AS last_activity_type
        FROM customers c WHERE c.user_id = :uid AND c.next_contact_at < :cutoff
        ORDER BY c.next_contact_at ASC, c.id ASC LIMIT 10');
    $statement->execute(['uid' => $uid, 'cutoff' => $cutoff]);
    $customers = $statement->fetchAll();
    foreach ($customers as &$customer) {
        $contactDay = new DateTimeImmutable(substr($customer['next_contact_at'], 0, 10), $zone);
        $customer['id'] = (int) $customer['id'];
        $customer['last_activity_type'] = $customer['last_activity_type'] === null
            ? null : (int) $customer['last_activity_type'];
        $customer['overdue_days'] = (int) $contactDay->diff($today)->format('%a');
    }
    unset($customer);

    $statement = $pdo->prepare('SELECT o.id, o.order_code, o.customer_id, c.name AS customer_name,
        o.order_date, o.total_amount, o.paid_amount, o.total_amount - o.paid_amount AS remaining
        FROM orders o JOIN customers c ON c.id = o.customer_id AND c.user_id = o.user_id
        WHERE o.user_id = :uid AND o.payment_status IN (1, 2)
        ORDER BY o.order_date ASC, o.id ASC LIMIT 10');
    $statement->execute(['uid' => $uid]);
    $orders = $statement->fetchAll();
    foreach ($orders as &$order) {
        $order['id'] = (int) $order['id'];
        $order['customer_id'] = (int) $order['customer_id'];
        foreach (['total_amount', 'paid_amount', 'remaining'] as $field) {
            $order[$field] = (string) $order[$field];
        }
    }
    unset($order);
    $pdo->commit();
    foreach (['need_contact_count', 'overdue_count', 'unpaid_order_count'] as $field) {
        $summary[$field] = (int) $summary[$field];
    }
    $summary['unpaid_amount'] = (string) $summary['unpaid_amount'];
    jsonSuccess(['summary' => $summary, 'customers' => $customers, 'orders' => $orders]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('Dashboard reminders: ' . $error->getMessage());
    jsonError('Không thể tải nhắc việc. Vui lòng thử lại.', 500);
}

