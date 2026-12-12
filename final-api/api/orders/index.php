<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('GET');
if (currentAdmin() !== null) jsonError('Không có quyền truy cập.', 403);
$uid = requireUser()['id'];

function ordersQueryInt(mixed $value, int $max = 2147483647): ?int
{
    if (!is_string($value) || !preg_match('/^[0-9]+$/D', $value)) return null;
    $digits = ltrim($value, '0');
    if ($digits === '' || strlen($digits) > strlen((string) $max)
        || (strlen($digits) === strlen((string) $max) && strcmp($digits, (string) $max) > 0)) return null;
    return (int) $digits;
}

function ordersQueryDate(mixed $value): bool
{
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $value)) return false;
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('Asia/Ho_Chi_Minh'));
    return $date !== false && $date->format('Y-m-d') === $value && substr($value, 0, 4) !== '0000';
}

$errors = [];
$mode = $_GET['mode'] ?? 'list';
if (!in_array($mode, ['list', 'customers'], true)) $errors['mode'] = 'Chế độ tải dữ liệu không hợp lệ.';
$id = null;
if (array_key_exists('id', $_GET)) {
    $id = ordersQueryInt($_GET['id']);
    if ($id === null) $errors['id'] = 'ID đơn hàng không hợp lệ.';
    if ($mode !== 'list') $errors['mode'] = 'Không kết hợp id với chế độ khách hàng.';
}
$page = ordersQueryInt($_GET['page'] ?? '1');
$pageSize = ordersQueryInt($_GET['page_size'] ?? '10', 20);
if ($page === null) $errors['page'] = 'Trang phải là số nguyên dương.';
if (!in_array($pageSize, [10, 20], true)) $errors['page_size'] = 'Chỉ hiển thị 10 hoặc 20 dòng mỗi trang.';
$customer = $_GET['customer'] ?? '';
$product = $_GET['product_name'] ?? '';
foreach (['customer' => [$customer, 100], 'product_name' => [$product, 200]] as $field => [$value, $limit]) {
    if (!is_string($value) || !mb_check_encoding($value, 'UTF-8') || mb_strlen($value) > $limit) {
        $errors[$field] = "Từ khóa không hợp lệ hoặc vượt quá {$limit} ký tự.";
    }
}
$statuses = $_GET['payment_status'] ?? [];
if (is_string($statuses)) $statuses = $statuses === '' ? [] : explode(',', $statuses);
if (!is_array($statuses) || count($statuses) > 4) {
    $errors['payment_status'] = 'Trạng thái thanh toán không hợp lệ.';
} else {
    foreach ($statuses as $status) {
        if (!is_string($status) || !in_array($status, ['1', '2', '3', '4'], true)) {
            $errors['payment_status'] = 'Trạng thái thanh toán không hợp lệ.';
        }
    }
    $statuses = array_values(array_unique($statuses, SORT_REGULAR));
}
$from = $_GET['date_from'] ?? '';
$to = $_GET['date_to'] ?? '';
foreach (['date_from' => $from, 'date_to' => $to] as $field => $date) {
    if ($date !== '' && !ordersQueryDate($date)) $errors[$field] = 'Ngày đặt hàng không hợp lệ.';
}
if (!$errors && $from !== '' && $to !== '' && $from > $to) {
    $errors['date_to'] = 'Ngày đặt từ phải trước hoặc bằng Ngày đặt đến.';
}
if ($errors) jsonValidation($errors);

try {
    $pdo = db();
    $join = ' FROM orders o JOIN customers c ON c.id = o.customer_id AND c.user_id = o.user_id';
    $columns = 'o.*, c.code AS customer_code, c.name AS customer_name';
    if ($id !== null) {
        $stmt = $pdo->prepare("SELECT {$columns}{$join} WHERE o.id = :id AND o.user_id = :uid");
        $stmt->execute([':id' => $id, ':uid' => $uid]);
        $order = $stmt->fetch();
        if (!$order) jsonError('Không tìm thấy đơn hàng.', 404);
        jsonSuccess(['order' => $order]);
    }

    // Escape LIKE metacharacters so searches are literal substrings.
    $like = static fn(string $value): string => '%' . strtr(trim($value), ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
    $params = [':uid' => $uid];
    $where = $mode === 'customers' ? ' WHERE c.user_id = :uid' : ' WHERE o.user_id = :uid';
    if (trim($customer) !== '') {
        $where .= " AND (c.code LIKE :customer_code ESCAPE '!' OR c.name LIKE :customer_name ESCAPE '!')";
        $params[':customer_code'] = $like($customer);
        $params[':customer_name'] = $like($customer);
    }
    if ($mode === 'list') {
        if (trim($product) !== '') {
            $where .= " AND o.product_name LIKE :product ESCAPE '!'";
            $params[':product'] = $like($product);
        }
        if ($statuses) {
            $holders = [];
            foreach ($statuses as $i => $status) {
                $holders[] = ':status' . $i;
                $params[':status' . $i] = (int) $status;
            }
            $where .= ' AND o.payment_status IN (' . implode(',', $holders) . ')';
        }
        if ($from !== '') { $where .= ' AND o.order_date >= :date_from'; $params[':date_from'] = $from; }
        if ($to !== '') { $where .= ' AND o.order_date <= :date_to'; $params[':date_to'] = $to; }
    }
    $pdo->beginTransaction();
    $source = $mode === 'customers' ? ' FROM customers c' : $join;
    $summarySql = $mode === 'customers' ? 'COUNT(*) AS total' :
        'COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN o.payment_status <> 4 THEN o.total_amount ELSE 0 END),0) AS total_amount,
         COALESCE(SUM(o.paid_amount),0) AS paid_amount,
         COALESCE(SUM(CASE WHEN o.payment_status IN (1,2) THEN o.total_amount-o.paid_amount ELSE 0 END),0) AS remaining_amount';
    $stmt = $pdo->prepare('SELECT ' . $summarySql . $source . $where);
    $stmt->execute($params);
    $summary = $stmt->fetch();
    $total = (int) $summary['total'];
    $totalPages = max(1, (int) ceil($total / $pageSize));
    $page = min($page, $totalPages);
    $select = $mode === 'customers' ? 'c.id, c.code, c.name, c.customer_type' : $columns;
    $sort = $mode === 'customers' ? 'c.name ASC, c.id ASC' : 'o.order_date DESC, o.id DESC';
    $stmt = $pdo->prepare("SELECT {$select}{$source}{$where} ORDER BY {$sort} LIMIT :limit OFFSET :offset");
    foreach ($params as $key => $value) $stmt->bindValue($key, $value, is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR);
    $stmt->bindValue(':limit', $pageSize, PDO::PARAM_INT);
    $stmt->bindValue(':offset', ($page - 1) * $pageSize, PDO::PARAM_INT);
    $stmt->execute();
    $items = $stmt->fetchAll();
    $pdo->commit();
    $data = ['items' => $items, 'pagination' => ['page' => $page, 'page_size' => $pageSize, 'total' => $total, 'total_pages' => $totalPages]];
    if ($mode === 'list') $data['totals'] = [
        'total_amount' => (string) $summary['total_amount'],
        'paid_amount' => (string) $summary['paid_amount'],
        'remaining_amount' => (string) $summary['remaining_amount'],
    ];
    jsonSuccess($data);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    error_log('[orders/index] ' . $e->getMessage());
    jsonError('Không thể tải danh sách đơn hàng. Vui lòng thử lại.', 500);
}

