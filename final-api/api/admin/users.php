<?php
declare(strict_types=1);
require_once __DIR__ . '/../../app/common/auth.php';
requireMethod('GET');
requireAdmin();
$q = trim((string)($_GET['q'] ?? $_GET['search'] ?? ''));
$status = (string)($_GET['status'] ?? '');
$reset = (string)($_GET['reset_requested'] ?? '');
$page = filter_var($_GET['page'] ?? '1', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 1;
$pageSize = (int)($_GET['page_size'] ?? 10);
if (!in_array($pageSize, [10, 20], true)) jsonValidation(['page_size' => 'Page size must be 10 or 20.']);
if ($status !== '' && !in_array($status, ['0', '1', '2'], true)) jsonValidation(['status' => 'Invalid status.']);
if ($reset !== '' && !in_array($reset, ['0', '1'], true)) jsonValidation(['reset_requested' => 'Invalid reset filter.']);
if (mb_strlen($q) > 100) jsonValidation(['q' => 'Search text is too long.']);
try {
    $pdo = db(); $where = []; $params = [];
    if ($q !== '') { $where[] = '(u.email LIKE :q OR u.name LIKE :q)'; $params[':q'] = '%' . $q . '%'; }
    if ($status !== '') { $where[] = 'u.status = :status'; $params[':status'] = (int)$status; }
    if ($reset !== '') { $where[] = 'u.reset_requested = :reset_requested'; $params[':reset_requested'] = (int)$reset; }
    $whereSql = $where ? ' WHERE ' . implode(' AND ', $where) : '';
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM users u' . $whereSql); $stmt->execute($params); $total = (int)$stmt->fetchColumn();
    $totalPages = max(1, (int)ceil($total / $pageSize)); $page = min($page, $totalPages); $offset = ($page - 1) * $pageSize;
    $stmt = $pdo->prepare('SELECT u.id,u.email,u.name,u.avatar,u.status,u.reset_requested,u.reset_requested_at,u.last_login,u.created,(SELECT COUNT(*) FROM customers c WHERE c.user_id=u.id) AS customer_count FROM users u' . $whereSql . ' ORDER BY u.id DESC LIMIT :limit OFFSET :offset');
    foreach ($params as $key => $value) $stmt->bindValue($key, $value, is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR);
    $stmt->bindValue(':limit', $pageSize, PDO::PARAM_INT); $stmt->bindValue(':offset', $offset, PDO::PARAM_INT); $stmt->execute();
    $stmt = $pdo->query('SELECT COUNT(*) AS total, SUM(status=1) AS active, SUM(status=0) AS pending, SUM(status=2) AS locked, SUM(reset_requested=1) AS reset_requested FROM users');
    $summary = $stmt->fetch() ?: [];
    jsonSuccess(['items' => $stmt = (function() use ($pdo,$params,$pageSize,$offset,$whereSql) { $s=$pdo->prepare('SELECT u.id,u.email,u.name,u.avatar,u.status,u.reset_requested,u.reset_requested_at,u.last_login,u.created,(SELECT COUNT(*) FROM customers c WHERE c.user_id=u.id) AS customer_count FROM users u'.$whereSql.' ORDER BY u.id DESC LIMIT :limit OFFSET :offset'); foreach($params as $key=>$value)$s->bindValue($key,$value,is_int($value)?PDO::PARAM_INT:PDO::PARAM_STR);$s->bindValue(':limit',$pageSize,PDO::PARAM_INT);$s->bindValue(':offset',$offset,PDO::PARAM_INT);$s->execute();return $s->fetchAll();})(), 'summary' => array_map('intval', $summary), 'pagination' => ['page'=>$page,'page_size'=>$pageSize,'total'=>$total,'total_pages'=>$totalPages]]);
} catch (Throwable $e) { error_log('[admin/users] ' . $e->getMessage()); jsonError('Unable to load users.', 500); }
