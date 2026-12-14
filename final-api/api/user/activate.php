<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('GET', 'POST');

$data  = requestInput();
$token = trim((string) ($data['token'] ?? ($_GET['token'] ?? '')));

// Không có token -> không hợp lệ (không phải lỗi hệ thống)
if ($token === '') {
    jsonError('Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.', 400);
}

$stmt = db()->prepare(
    'SELECT id, email, name, status, token_expired
     FROM users WHERE activation_token = :token AND status = 0 LIMIT 1'
);
$stmt->execute([':token' => $token]);
$user = $stmt->fetch();

// Không tìm thấy: sai token / đã kích hoạt / đã bị batch xóa
if (!$user) {
    jsonError('Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.', 400);
}

// Token còn hạn?
$expired = $user['token_expired'] !== null && strtotime((string) $user['token_expired']) < time();

if ($expired) {
    jsonError('Liên kết kích hoạt đã hết hạn. Vui lòng đăng ký lại.', 410);
}

db()->prepare(
    'UPDATE users SET status = 1, activation_token = NULL, token_expired = NULL, updated = NOW()
     WHERE id = :id AND status = 0'
)->execute([':id' => (int) $user['id']]);

jsonSuccess(
    ['email' => $user['email'], 'name' => $user['name']],
    'Kích hoạt tài khoản thành công. Bạn có thể đăng nhập.'
);
