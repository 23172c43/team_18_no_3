<?php
declare(strict_types=1);
require_once __DIR__ . '/../../app/common/auth.php';
require_once __DIR__ . '/../../app/common/helpers.php';
require_once __DIR__ . '/../../app/common/mail.php';
requireMethod('POST'); requireAdmin();
$input=requestInput();$id=filter_var($input['id']??null,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);$action=$input['action']??'';
if(!$id)jsonValidation(['id'=>'Invalid user ID.']);if(!in_array($action,['lock','unlock','delete','reset'],true))jsonValidation(['action'=>'Invalid user action.']);
try{$pdo=db();$pdo->beginTransaction();$s=$pdo->prepare('SELECT id,email,name,avatar,status FROM users WHERE id=:id FOR UPDATE');$s->execute([':id'=>$id]);$user=$s->fetch();if(!$user){$pdo->rollBack();jsonError('User not found.',404);}
 if($action==='lock'||$action==='unlock'){$status=$action==='lock'?2:1;$s=$pdo->prepare('UPDATE users SET status=:status WHERE id=:id');$s->execute([':status'=>$status,':id'=>$id]);$pdo->commit();jsonSuccess(['id'=>(int)$id,'status'=>$status],$action==='lock'?'User locked.':'User unlocked.');}
 if($action==='delete'){$s=$pdo->prepare('SELECT COUNT(*) FROM customers WHERE user_id=:id');$s->execute([':id'=>$id]);if((int)$s->fetchColumn()>0){$pdo->rollBack();jsonError('Cannot delete a user with customers.',409);} $s=$pdo->prepare('DELETE FROM users WHERE id=:id');$s->execute([':id'=>$id]);$pdo->commit();$avatar=(string)($user['avatar']??'');if($avatar!==''&&basename($avatar)===$avatar){$path=dirname(__DIR__,2).'/web/avatar/'.$avatar;if(is_file($path))@unlink($path);}jsonSuccess(['id'=>(int)$id],'User deleted.');}
 $password=generateRandomPassword(10);$hash=password_hash($password,PASSWORD_DEFAULT);$s=$pdo->prepare('UPDATE users SET password=:password,reset_requested=0,reset_requested_at=NULL WHERE id=:id');$s->execute([':password'=>$hash,':id'=>$id]);$body='<p>Your password has been reset by an administrator.</p><p>Temporary password: <strong>'.htmlspecialchars($password,ENT_QUOTES,'UTF-8').'</strong></p>';
 sendMail((string)$user['email'],(string)$user['name'],'CRM password reset',$body);$pdo->commit();jsonSuccess(['id'=>(int)$id],'Password reset email sent.');
}catch(Throwable $e){if(isset($pdo)&&$pdo->inTransaction())$pdo->rollBack();error_log('[admin/user_action] '.$e->getMessage());jsonError('Unable to process user action.',500);}
