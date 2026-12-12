<?php
require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('POST');
if (currentAdmin() !== null) jsonError('Không có quyền truy cập.', 403);
$uid = requireUser()['id'];
header('Cache-Control: no-store');
$input = requestInput();
$passwords = [];
foreach (['current_password', 'new_password', 'confirm_password'] as $field) {
    $value = $input[$field] ?? null;
    $passwords[$field] = is_string($value) && mb_check_encoding($value, 'UTF-8') ? $value : '';
}
['current_password' => $current, 'new_password' => $new, 'confirm_password' => $confirm] = $passwords;
$errors = [];
if ($current === '') $errors['current_password'] = 'Hãy nhập mật khẩu hiện tại.';
if ($new === '') {
    $errors['new_password'] = 'Hãy nhập mật khẩu mới.';
} elseif (mb_strlen($new, 'UTF-8') < 8 || mb_strlen($new, 'UTF-8') > 32) {
    $errors['new_password'] = 'Mật khẩu từ 8 đến 32 ký tự.';
} elseif (!preg_match('/\p{L}/u', $new) || !preg_match('/\p{N}/u', $new)) {
    $errors['new_password'] = 'Mật khẩu phải có cả chữ và số.';
}
if ($confirm === '') {
    $errors['confirm_password'] = 'Hãy nhập lại mật khẩu mới.';
} elseif ($confirm !== $new) {
    $errors['confirm_password'] = 'Mật khẩu nhập lại không khớp.';
}
if ($errors !== []) jsonValidation($errors);

$pdo = db();
try {
    // Argon2id handles all 8–32 Unicode characters without bcrypt's 72-byte truncation.
    $hash = password_hash($new, PASSWORD_ARGON2ID);
    $pdo->beginTransaction();
    $statement = $pdo->prepare('SELECT id, email, name, avatar, password, status FROM users WHERE id = :id FOR UPDATE');
    $statement->execute(['id' => $uid]);
    $row = $statement->fetch();
    if (!$row || (int) $row['status'] !== 1) {
        $pdo->rollBack();
        unset($_SESSION['user']);
        jsonError('Vui lòng đăng nhập.', 401);
    }
    // Re-check the current hash AFTER acquiring the row lock, not a cached auth read.
    if (!password_verify($current, $row['password'])) {
        $pdo->rollBack();
        jsonValidation(['current_password' => 'Mật khẩu hiện tại không đúng.']);
    }
    if (password_verify($new, $row['password'])) {
        $pdo->rollBack();
        jsonValidation(['new_password' => 'Mật khẩu mới phải khác mật khẩu hiện tại.']);
    }
    $statement = $pdo->prepare('UPDATE users SET password = :password WHERE id = :id AND status = 1');
    $statement->execute(['password' => $hash, 'id' => $uid]);
    // Keep the row lock until session rotation succeeds; failures leave DB unchanged.
    if (!session_regenerate_id(true)) throw new RuntimeException('Session rotation failed');
    $pdo->commit();
    setSessionUser($row);
    jsonSuccess(null, 'Đã đổi mật khẩu.');
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    // Never log the exception, input, SQL parameters, password or hash.
    error_log('Profile: password change failed.');
    jsonError('Không thể đổi mật khẩu. Vui lòng thử lại.', 500);
}

