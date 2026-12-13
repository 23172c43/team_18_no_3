<?php
declare(strict_types=1);
require_once __DIR__ . '/../../app/common/auth.php';
requireMethod('POST'); if (currentAdmin() !== null) jsonError('Không có quyền truy cập.', 403);
$uid=requireUser()['id']; $id=requestInput()['id']??null;
if ((!is_int($id)&&!is_string($id))||!preg_match('/^[1-9][0-9]*$/D',(string)$id)) jsonValidation(['id'=>'ID khách hàng không hợp lệ.']); $id=(int)$id;
try { $pdo=db(); $pdo->beginTransaction(); $s=$pdo->prepare('SELECT id FROM customers WHERE id=:id AND user_id=:uid FOR UPDATE'); $s->execute([':id'=>$id,':uid'=>$uid]); if(!$s->fetch()){ $pdo->rollBack(); jsonError('Không tìm thấy khách hàng.',404); }
    $s=$pdo->prepare('SELECT 1 FROM orders WHERE customer_id=:id AND user_id=:uid LIMIT 1'); $s->execute([':id'=>$id,':uid'=>$uid]); if($s->fetch()){ $pdo->rollBack(); jsonError('Không thể xóa khách hàng đã có đơn hàng.',400); }
    $s=$pdo->prepare('DELETE FROM customer_activities WHERE customer_id=:id AND user_id=:uid'); $s->execute([':id'=>$id,':uid'=>$uid]); $s=$pdo->prepare('DELETE FROM customers WHERE id=:id AND user_id=:uid'); $s->execute([':id'=>$id,':uid'=>$uid]); $pdo->commit(); jsonSuccess(null,'Đã xóa khách hàng.');
} catch(Throwable $e){if(isset($pdo)&&$pdo->inTransaction())$pdo->rollBack();error_log('[customers/delete] '.$e->getMessage());jsonError('Không thể xóa khách hàng.',500);}

