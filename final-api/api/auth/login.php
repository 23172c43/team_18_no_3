<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('POST');

$data     = requestInput();
$loginId  = trim((string) ($data['login_id'] ?? ''));
$password = (string) ($data['password'] ?? '');

// --- Validate theo đặc tả No1 ---
$errors = [];

if ($loginId === '') {
    $errors['login_id'] = 'Hãy nhập login id';
} elseif (mb_strlen($loginId) < 4) {
    $errors['login_id'] = 'Hãy nhập login id tối thiểu 4 ký tự';
}

if ($password === '') {
    $errors['password'] = 'Hãy nhập password';
} elseif (mb_strlen($password) < 6) {
    $errors['password'] = 'Hãy nhập mật khẩu tối thiểu 6 ký tự';
}

if ($errors !== []) {
    jsonValidation($errors);
}

// Thông báo dùng chung, không để lộ tài khoản thuộc bảng nào.
$genericError = 'Tài khoản hoặc mật khẩu không đúng.';

// --- Bước 1: LUÔN tìm bảng users trước ---
$stmt = db()->prepare(
    'SELECT id, email, name, avatar, password, status FROM users WHERE email = :login LIMIT 1'
);
$stmt->execute([':login' => $loginId]);
$user = $stmt->fetch();

if ($user) {
    // --- Bước 2: sai mật khẩu thì DỪNG, không thử tiếp admins ---
    if (!password_verify($password, (string) $user['password'])) {
        jsonError($genericError, 401);
    }

    $status = (int) $user['status'];

    if ($status === 0) {
        jsonError('Tài khoản chưa được kích hoạt. Vui lòng kiểm tra email.', 403);
    }

    if ($status === 2) {
        jsonError('Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.', 403);
    }

    if ($status !== 1) {
        jsonError($genericError, 401);
    }

    session_regenerate_id(true);
    // Stamp this login only; session data survives regenerate_id, so set it
    // explicitly instead of inheriting a previous account's timestamp.
    $user['login_at'] = date('Y-m-d H:i');
    setSessionUser($user);

    db()->prepare('UPDATE users SET last_login = NOW() WHERE id = :id')
        ->execute([':id' => (int) $user['id']]);

    $current = currentUser();
    jsonSuccess($current, 'Đăng nhập thành công.');
}

// --- Bước 3: không có trong users -> tìm admins ---
$stmt = db()->prepare(
    'SELECT id, login_id, password FROM admins WHERE login_id = :login AND actived_flag = 1 LIMIT 1'
);
$stmt->execute([':login' => $loginId]);
$admin = $stmt->fetch();

if (!$admin || !password_verify($password, (string) $admin['password'])) {
    jsonError($genericError, 401);
}

session_regenerate_id(true);
$admin['login_at'] = date('Y-m-d H:i');
setSessionAdmin($admin);

jsonSuccess(currentAdmin(), 'Đăng nhập thành công.');
