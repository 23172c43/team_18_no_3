<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('POST');

$data  = requestInput();
$email = trim((string) ($data['email'] ?? ''));

// --- Validate ---
$errors = [];

if ($email === '') {
    $errors['email'] = 'Hãy nhập email.';
} elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $errors['email'] = 'Email không đúng định dạng.';
}

if ($errors !== []) {
    jsonValidation($errors);
}

// --- Chống gửi liên tục: quá 5 lần trong 10 phút trong cùng phiên ---
$now    = time();
$window = 600; // 10 phút
$limit  = 5;

$attempts = $_SESSION['forgot_attempts'] ?? [];
$attempts = array_values(array_filter(
    is_array($attempts) ? $attempts : [],
    static fn ($at) => is_int($at) && ($now - $at) < $window
));

if (count($attempts) >= $limit) {
    jsonError('Vui lòng thử lại sau.', 429);
}

$attempts[] = $now;
$_SESSION['forgot_attempts'] = $attempts;

// --- Ghi nhận yêu cầu: chỉ user đang hoạt động mới được đánh dấu ---
// Không báo lỗi và không để lộ email có tồn tại hay không.
$stmt = db()->prepare('SELECT id, status FROM users WHERE email = :email LIMIT 1');
$stmt->execute([':email' => $email]);
$user = $stmt->fetch();

if ($user && (int) $user['status'] === 1) {
    db()->prepare(
        'UPDATE users SET reset_requested = 1, reset_requested_at = NOW() WHERE id = :id'
    )->execute([':id' => (int) $user['id']]);
}

jsonSuccess(
    null,
    'Đã ghi nhận yêu cầu. Nếu email đã đăng ký, mật khẩu mới sẽ được gửi tới email sau khi quản trị viên xác nhận.'
);
