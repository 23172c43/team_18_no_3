<?php
declare(strict_types=1);
require_once __DIR__ . '/../../app/common/auth.php';
require_once __DIR__ . '/../../app/common/helpers.php';
requireMethod('POST'); if (currentAdmin() !== null) jsonError('Không có quyền truy cập.', 403);
$uid = requireUser()['id']; $input = requestInput(); $phase = $input['phase'] ?? null;
if (!in_array($phase, ['validate', 'commit'], true)) jsonValidation(['phase' => 'Pha xử lý không hợp lệ.']);
function customerInputId(mixed $v): ?int { if ((!is_int($v) && !is_string($v)) || !preg_match('/^[0-9]+$/D', (string) $v)) return null; $d = ltrim((string) $v, '0') ?: '0'; return strlen($d) > 10 ? null : (int) $d; }
function customerText(mixed $v, int $max): ?string { if (!is_string($v) || !mb_check_encoding($v, 'UTF-8')) return null; $v = trim($v); return mb_strlen($v) <= $max ? $v : null; }
function validateCustomer(array $in, PDO $pdo, int $uid, ?int $id, bool $lock): array {
    $errors = []; $name = customerText($in['name'] ?? null, 100); if ($name === null || $name === '') $errors['name'] = 'Hãy nhập tên khách hàng.';
    $type = customerInputId($in['customer_type'] ?? ($in['type'] ?? null)); if (!in_array($type, [1, 2], true)) $errors['customer_type'] = 'Phân loại khách hàng không hợp lệ.';
    $email = customerText($in['email'] ?? '', 100); if ($email === null || ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL))) $errors['email'] = 'Email không đúng định dạng.';
    $phone = normalizePhone(is_string($in['phone'] ?? null) ? $in['phone'] : null); if ($phone !== null && !isValidPhone($phone)) $errors['phone'] = 'Số điện thoại phải có 10–11 chữ số và bắt đầu bằng 0.';
    $facebook = customerText($in['facebook_url'] ?? ($in['facebook'] ?? ''), 255); if ($facebook === null || ($facebook !== '' && !filter_var($facebook, FILTER_VALIDATE_URL))) $errors['facebook'] = 'Link Facebook không đúng định dạng.';
    $note = customerText($in['note'] ?? '', 1000); if ($note === null) $errors['note'] = 'Ghi chú không hợp lệ.';
    if (($email === '') && ($phone === null || $phone === '') && ($facebook === '')) $errors['contact'] = 'Cần có ít nhất Email, Số điện thoại hoặc Facebook.';
    $code = customerText($in['code'] ?? '', 20); if ($code === null) $errors['code'] = 'Mã khách hàng không hợp lệ.';
    $existing = null;
    if ($id !== null) { $s = $pdo->prepare('SELECT id,code,converted_at FROM customers WHERE id=:id AND user_id=:uid' . ($lock ? ' FOR UPDATE' : '')); $s->execute([':id'=>$id,':uid'=>$uid]); $existing = $s->fetch(); if (!$existing) $errors['id'] = 'Không tìm thấy khách hàng.'; }
    foreach ([['email', $email], ['phone', $phone], ['code', $code]] as [$field, $value]) { if ($value === null || $value === '') continue; $sql = "SELECT id FROM customers WHERE user_id=:uid AND {$field}=:value" . ($id !== null ? ' AND id<>:id' : '') . ($lock ? ' FOR UPDATE' : '') . ' LIMIT 1'; $p = [':uid'=>$uid,':value'=>$value]; if ($id !== null) $p[':id']=$id; $s=$pdo->prepare($sql); $s->execute($p); if ($s->fetch()) $errors[$field]='Giá trị đã tồn tại trong tài khoản này.'; }
    return [$errors, ['name'=>$name,'customer_type'=>$type,'email'=>$email ?: null,'phone'=>$phone,'facebook_url'=>$facebook ?: null,'note'=>$note ?: null,'code'=>$code ?: null,'existing'=>$existing]];
}
$id = array_key_exists('id', $input) ? customerInputId($input['id']) : null; if (array_key_exists('id', $input) && $id === null) jsonValidation(['id'=>'ID khách hàng không hợp lệ.']);
try {
    $pdo = db(); if ($phase === 'commit') { $pdo->beginTransaction(); $s=$pdo->prepare('SELECT id,status FROM users WHERE id=:uid FOR UPDATE'); $s->execute([':uid'=>$uid]); if (!$s->fetch()) throw new DomainException('Vui lòng đăng nhập.', 401); }
    [$errors, $customer] = validateCustomer($input, $pdo, $uid, $id, $phase === 'commit'); if ($errors) { if ($pdo->inTransaction()) $pdo->rollBack(); jsonValidation($errors); }
    if ($phase === 'validate') { unset($customer['existing']); jsonSuccess(['phase'=>'validate','customer'=>['id'=>$id]+$customer]); }
    $existing=$customer['existing']; unset($customer['existing']); if ($id === null) { $customer['code'] ??= generateCustomerCode($pdo,$uid); $customer['converted_at']=$customer['customer_type']===2?date('Y-m-d H:i:s'):null; $s=$pdo->prepare('INSERT INTO customers (user_id,code,name,customer_type,email,phone,facebook_url,note,converted_at) VALUES (:uid,:code,:name,:customer_type,:email,:phone,:facebook_url,:note,:converted_at)'); }
    else { $customer['code']=$customer['code']??$existing['code']; $customer['converted_at']=$customer['customer_type']===2?($existing['converted_at']?:date('Y-m-d H:i:s')):null; $customer['id']=$id; $s=$pdo->prepare('UPDATE customers SET code=:code,name=:name,customer_type=:customer_type,email=:email,phone=:phone,facebook_url=:facebook_url,note=:note,converted_at=:converted_at WHERE id=:id AND user_id=:uid'); }
    $p=[':uid'=>$uid]; foreach ($customer as $k=>$v) $p[':'.$k]=$v; $s->execute($p); if ($id===null) $id=(int)$pdo->lastInsertId(); $pdo->commit(); jsonSuccess(['phase'=>'commit','customer'=>['id'=>$id]+$customer], $existing?'Đã cập nhật khách hàng.':'Đã tạo khách hàng.');
} catch (DomainException $e) { if (isset($pdo)&&$pdo->inTransaction()) $pdo->rollBack(); jsonError($e->getMessage(),$e->getCode()?:400); } catch (Throwable $e) { if (isset($pdo)&&$pdo->inTransaction()) $pdo->rollBack(); error_log('[customers/save] '.$e->getMessage()); jsonError('Không thể lưu khách hàng.',500); }

