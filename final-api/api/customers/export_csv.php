<?php
declare(strict_types=1);
require_once __DIR__ . '/../../app/common/auth.php';
require_once __DIR__ . '/../../app/common/helpers.php';
requireMethod('GET');
if (currentAdmin() !== null) jsonError('Không có quyền truy cập.', 403);
$uid = requireUser()['id']; $rawQ = $_GET['q'] ?? ''; $q = is_string($rawQ) ? trim($rawQ) : ''; $types = $_GET['customer_type'] ?? [];
if (is_string($types)) $types = $types === '' ? [] : explode(',', $types);
if (!is_array($types) || array_diff($types, ['1', '2']) !== []) jsonValidation(['customer_type' => 'Phân loại không hợp lệ.']);
$where = ['c.user_id = :uid']; $params = [':uid' => $uid];
if ($q !== '') { $like = '%' . strtr($q, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%'; $where[] = "(c.code LIKE :code ESCAPE '!' OR c.name LIKE :name ESCAPE '!' OR c.email LIKE :email ESCAPE '!' OR c.phone LIKE :phone ESCAPE '!')"; foreach (['code','name','email','phone'] as $key) $params[':' . $key] = $like; }
if ($types) { $holders=[]; foreach (array_values($types) as $i=>$type) { $holders[]=':type'.$i; $params[':type'.$i]=(int)$type; } $where[]='c.customer_type IN ('.implode(',',$holders).')'; }
if (($_GET['need_contact'] ?? '') === '1') $where[] = "c.next_contact_at IS NOT NULL AND c.next_contact_at <= CONCAT(CURDATE(), ' 23:59:59')";
$rawFrom = $_GET['date_from'] ?? ''; if (is_string($rawFrom) && $rawFrom !== '') { $where[]='DATE(c.created)>=:from_date'; $params[':from_date']=$rawFrom; }
$rawTo = $_GET['date_to'] ?? ''; if (is_string($rawTo) && $rawTo !== '') { $where[]='DATE(c.created)<=:to_date'; $params[':to_date']=$rawTo; }
try { $stmt=db()->prepare('SELECT c.code,c.name,c.customer_type,c.email,c.phone,c.facebook_url,c.note,c.created FROM customers c WHERE '.implode(' AND ',$where).' ORDER BY c.id DESC'); $stmt->execute($params); $rows=$stmt->fetchAll();
    $filename='customers_'.date('Ymd_His').'.csv'; header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="'.$filename.'"'); echo "\xEF\xBB\xBF"; $out=fopen('php://output','wb'); fputcsv($out,['code','name','type','email','phone','facebook','note','created']); foreach($rows as $row) fputcsv($out,array_map('csvSafe',[$row['code'],$row['name'],$row['customer_type'],$row['email'],$row['phone'],$row['facebook_url'],$row['note'],$row['created']])); fclose($out); exit;
} catch(Throwable $e){ error_log('[customers/export] '.$e->getMessage()); jsonError('Không thể xuất CSV.',500); }

