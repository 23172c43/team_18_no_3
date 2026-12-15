<?php
declare(strict_types=1);
require_once __DIR__ . '/../../app/common/auth.php';
requireMethod('GET');
if (currentAdmin() !== null) jsonError('Không có quyền truy cập.', 403);
$uid = requireUser()['id'];

$requestedId = null;
if (array_key_exists('id', $_GET)) {
    $requestedId = customerQueryInt($_GET['id'], 2147483647);
    if ($requestedId === null) jsonValidation(['id' => 'ID khách hàng không hợp lệ.']);
}

function customerQueryInt(mixed $value, int $max): ?int { if (!is_string($value) || !preg_match('/^[0-9]+$/D', $value)) return null; $digits = ltrim($value, '0') ?: '0'; if ($digits === '0' || strlen($digits) > strlen((string) $max) || (strlen($digits) === strlen((string) $max) && strcmp($digits, (string) $max) > 0)) return null; return (int) $digits; }
function customerQueryDate(mixed $value): bool { if ($value === '') return true; if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}$/D', $value)) return false; $d = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('Asia/Ho_Chi_Minh')); return $d !== false && $d->format('Y-m-d') === $value; }

$errors = [];
$page = customerQueryInt($_GET['page'] ?? '1', 2147483647); $pageSize = customerQueryInt($_GET['page_size'] ?? '10', 20);
if ($page === null) $errors['page'] = 'Trang không hợp lệ.'; if (!in_array($pageSize, [10, 20], true)) $errors['page_size'] = 'Chỉ hỗ trợ 10 hoặc 20 dòng.';
$q = $_GET['q'] ?? ($_GET['search'] ?? ''); $from = $_GET['date_from'] ?? ''; $to = $_GET['date_to'] ?? ''; $needContact = $_GET['need_contact'] ?? ''; if ($needContact === 'true') $needContact = '1'; if ($needContact === 'false') $needContact = '0';
$types = $_GET['customer_type'] ?? ($_GET['type'] ?? []); if (is_string($types)) $types = $types === '' ? [] : explode(',', $types);
if (!is_array($types) || count($types) > 2 || array_diff($types, ['1', '2']) !== []) $errors['customer_type'] = 'Phân loại khách hàng không hợp lệ.';
if (!is_string($q) || !mb_check_encoding($q, 'UTF-8') || mb_strlen($q) > 100) $errors['q'] = 'Từ khóa không hợp lệ.';
if (!customerQueryDate($from)) $errors['date_from'] = 'Ngày bắt đầu không hợp lệ.'; if (!customerQueryDate($to)) $errors['date_to'] = 'Ngày kết thúc không hợp lệ.';
if ($from !== '' && $to !== '' && $from > $to) $errors['date_to'] = 'Ngày kết thúc phải sau ngày bắt đầu.'; if (!in_array((string) $needContact, ['', '0', '1'], true)) $errors['need_contact'] = 'Bộ lọc không hợp lệ.';
if ($errors) jsonValidation($errors);
if ($requestedId !== null) {
    try {
        $stmt = db()->prepare('SELECT id,code,name,customer_type,email,phone,facebook_url,note,next_contact_at,converted_at,created FROM customers WHERE id=:id AND user_id=:uid LIMIT 1');
        $stmt->execute([':id' => $requestedId, ':uid' => $uid]); $customer = $stmt->fetch();
        if (!$customer) jsonError('Không tìm thấy khách hàng.', 404);
        jsonSuccess(['customer' => $customer]);
    } catch (Throwable $e) { error_log('[customers/detail] ' . $e->getMessage()); jsonError('Không thể tải khách hàng.', 500); }
}
$params = [':uid' => $uid]; $where = ['c.user_id = :uid']; $like = '%' . strtr(trim($q), ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
if (trim($q) !== '') { $where[] = "(c.code LIKE :q_code ESCAPE '!' OR c.name LIKE :q_name ESCAPE '!' OR c.email LIKE :q_email ESCAPE '!' OR c.phone LIKE :q_phone ESCAPE '!')"; $params[':q_code'] = $like; $params[':q_name'] = $like; $params[':q_email'] = $like; $params[':q_phone'] = $like; }
if ($types) { $h = []; foreach (array_values($types) as $i => $type) { $h[] = ':type' . $i; $params[':type' . $i] = (int) $type; } $where[] = 'c.customer_type IN (' . implode(',', $h) . ')'; }
if ($from !== '') { $where[] = 'DATE(c.created) >= :date_from'; $params[':date_from'] = $from; } if ($to !== '') { $where[] = 'DATE(c.created) <= :date_to'; $params[':date_to'] = $to; }
if ($needContact === '1') $where[] = "c.next_contact_at IS NOT NULL AND c.next_contact_at <= CONCAT(CURDATE(), ' 23:59:59')";
$whereSql = ' WHERE ' . implode(' AND ', $where); $join = ' FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.user_id = c.user_id AND o.payment_status <> 4';
try {
    $pdo = db(); $stmt = $pdo->prepare('SELECT COUNT(DISTINCT c.id)' . $join . $whereSql); $stmt->execute($params); $total = (int) $stmt->fetchColumn(); $totalPages = max(1, (int) ceil($total / $pageSize)); $page = min($page, $totalPages);
    $stmt = $pdo->prepare('SELECT c.id,c.code,c.name,c.customer_type,c.email,c.phone,c.facebook_url,c.note,c.next_contact_at,c.converted_at,c.created,COUNT(o.id) AS order_count,COALESCE(SUM(o.total_amount),0) AS revenue' . $join . $whereSql . ' GROUP BY c.id ORDER BY c.id DESC LIMIT :limit OFFSET :offset');
    foreach ($params as $key => $value) $stmt->bindValue($key, $value, is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR); $stmt->bindValue(':limit', $pageSize, PDO::PARAM_INT); $stmt->bindValue(':offset', ($page - 1) * $pageSize, PDO::PARAM_INT); $stmt->execute();
    jsonSuccess(['items' => $stmt->fetchAll(), 'pagination' => ['page' => $page, 'page_size' => $pageSize, 'total' => $total, 'total_pages' => $totalPages]]);
} catch (Throwable $e) { error_log('[customers/index] ' . $e->getMessage()); jsonError('Không thể tải danh sách khách hàng.', 500); }

