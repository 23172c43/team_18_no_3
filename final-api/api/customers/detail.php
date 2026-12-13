<?php
declare(strict_types=1);
require_once __DIR__ . '/../../app/common/auth.php';
requireMethod('GET'); if (currentAdmin() !== null) jsonError('Không có quyền truy cập.', 403);
$uid=requireUser()['id']; $id=$_GET['id']??null;
if((!is_int($id)&&!is_string($id))||!preg_match('/^[1-9][0-9]*$/D',(string)$id)) jsonValidation(['id'=>'ID khách hàng không hợp lệ.']); $id=(int)$id;
try { $pdo=db(); $s=$pdo->prepare('SELECT id,code,name,customer_type,email,phone,facebook_url,note,next_contact_at,converted_at,created,updated FROM customers WHERE id=:id AND user_id=:uid LIMIT 1'); $s->execute([':id'=>$id,':uid'=>$uid]); $customer=$s->fetch(); if(!$customer) jsonError('Không tìm thấy khách hàng.',404);
    $s=$pdo->prepare('SELECT COUNT(*) AS order_count,COALESCE(SUM(CASE WHEN payment_status<>4 THEN total_amount ELSE 0 END),0) AS revenue,COALESCE(SUM(CASE WHEN payment_status<>4 THEN paid_amount ELSE 0 END),0) AS paid,COALESCE(SUM(CASE WHEN payment_status<>4 THEN total_amount-paid_amount ELSE 0 END),0) AS remaining FROM orders WHERE customer_id=:id AND user_id=:uid'); $s->execute([':id'=>$id,':uid'=>$uid]); $stats=$s->fetch();
    $s=$pdo->prepare('SELECT id,activity_type,activity_at,content,next_contact_at,created FROM customer_activities WHERE customer_id=:id AND user_id=:uid ORDER BY activity_at DESC,id DESC'); $s->execute([':id'=>$id,':uid'=>$uid]); $activities=$s->fetchAll();
    $s=$pdo->prepare('SELECT id,order_code,order_date,product_name,quantity,unit_price,total_amount,payment_status,paid_amount,note FROM orders WHERE customer_id=:id AND user_id=:uid ORDER BY order_date DESC,id DESC'); $s->execute([':id'=>$id,':uid'=>$uid]); $orders=$s->fetchAll();
    $latest=$activities[0]['activity_at']??null; jsonSuccess(['customer'=>$customer,'stats'=>['order_count'=>(int)$stats['order_count'],'revenue'=>(string)$stats['revenue'],'paid'=>(string)$stats['paid'],'remaining'=>(string)$stats['remaining'],'last_activity_at'=>$latest,'next_contact_at'=>$customer['next_contact_at']],'activities'=>$activities,'orders'=>$orders]);
} catch(Throwable $e){error_log('[customers/detail] '.$e->getMessage());jsonError('Không thể tải chi tiết khách hàng.',500);}

