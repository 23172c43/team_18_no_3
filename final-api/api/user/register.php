<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';
require_once __DIR__ . '/../../app/common/helpers.php';
require_once __DIR__ . '/../../app/common/mail.php';

requireMethod('POST');

$data  = requestInput();
$phase = (string) ($data['phase'] ?? 'commit');

if (!in_array($phase, ['validate', 'commit'], true)) {
    jsonValidation(['phase' => 'Hãy chọn pha validate hoặc commit.']);
}

$email     = trim((string) ($data['email'] ?? ''));
$password  = (string) ($data['password'] ?? '');
$password2 = (string) ($data['password_confirm'] ?? ($data['password_repeat'] ?? ''));
$name      = trim((string) ($data['name'] ?? ''));

// --- Validate theo đặc tả No3 ---
$errors = [];

if ($email === '') {
    $errors['email'] = 'Hãy nhập email.';
} elseif (mb_strlen($email) > 100) {
    $errors['email'] = 'Không nhập quá 100 ký tự.';
} elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $errors['email'] = 'Email không đúng định dạng.';
}

if ($password === '') {
    $errors['password'] = 'Hãy nhập mật khẩu.';
} elseif (mb_strlen($password) < 8 || mb_strlen($password) > 32) {
    $errors['password'] = 'Mật khẩu từ 8 đến 32 ký tự.';
} elseif (!preg_match('/[A-Za-z]/', $password) || !preg_match('/\d/', $password)) {
    $errors['password'] = 'Mật khẩu phải có cả chữ và số.';
}

if ($password2 === '') {
    $errors['password_confirm'] = 'Hãy nhập lại mật khẩu.';
} elseif ($password !== $password2) {
    $errors['password_confirm'] = 'Mật khẩu nhập lại không khớp.';
}

if ($name === '') {
    $errors['name'] = 'Hãy nhập tên hiển thị.';
} elseif (mb_strlen($name) > 50) {
    $errors['name'] = 'Không nhập quá 50 ký tự.';
}

// --- Kiểm tra avatar (không bắt buộc) ---
$avatarFile = $_FILES['avatar'] ?? null;
$avatarExt  = '';
$hasAvatar  = is_array($avatarFile) && (int) ($avatarFile['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;

if ($hasAvatar) {
    $err = (int) $avatarFile['error'];

    if ($err !== UPLOAD_ERR_OK) {
        $errors['avatar'] = 'Không tải được ảnh lên. Vui lòng thử lại.';
    } elseif ((int) $avatarFile['size'] > 2 * 1024 * 1024) {
        $errors['avatar'] = 'Avatar không vượt quá 2MB.';
    } else {
        $info = @getimagesize($avatarFile['tmp_name']);
        $mime = $info['mime'] ?? '';
        $allowed = [
            'image/jpeg' => 'jpg',
            'image/png'  => 'png',
            'image/gif'  => 'gif',
        ];

        if (!isset($allowed[$mime])) {
            $errors['avatar'] = 'Avatar phải là ảnh jpg, jpeg, png hoặc gif.';
        } else {
            $avatarExt = $allowed[$mime];
        }
    }
}

// --- Kiểm tra trùng email (bỏ qua bản ghi chưa kích hoạt đã quá 24 giờ) ---
$staleUser = null;

if (!isset($errors['email'])) {
    $stmt = db()->prepare(
        'SELECT id, status, avatar, created, (created < NOW() - INTERVAL 1 DAY) AS is_stale
         FROM users WHERE email = :email LIMIT 1'
    );
    $stmt->execute([':email' => $email]);
    $existing = $stmt->fetch();

    if ($existing) {
        $isStale = (int) $existing['status'] === 0 && (int) $existing['is_stale'] === 1;

        if ($isStale) {
            $staleUser = $existing;
        } else {
            $errors['email'] = 'Email đã được đăng ký.';
        }
    }
}

if ($errors !== []) {
    jsonValidation($errors);
}

if ($phase === 'validate') {
    jsonSuccess(null, 'Dữ liệu hợp lệ.');
}

// --- Commit: lưu file avatar, chèn DB, gửi mail ---
$avatarDir = dirname(__DIR__, 2) . '/web/avatar';
$avatarName = '';
$insertedId = null;

try {
    // Bản ghi cũ chưa kích hoạt quá 24h -> dọn trước khi tạo mới
    if ($staleUser !== null) {
        $oldAvatar = (string) ($staleUser['avatar'] ?? '');

        db()->prepare('DELETE FROM users WHERE id = :id AND status = 0')
            ->execute([':id' => (int) $staleUser['id']]);

        if ($oldAvatar !== '' && is_file($avatarDir . '/' . $oldAvatar)) {
            @unlink($avatarDir . '/' . $oldAvatar);
        }
    }

    if ($hasAvatar && $avatarExt !== '') {
        if (!is_dir($avatarDir)) {
            @mkdir($avatarDir, 0775, true);
        }

        $avatarName = uniqid('', true) . '.' . $avatarExt;

        if (!move_uploaded_file($avatarFile['tmp_name'], $avatarDir . '/' . $avatarName)) {
            throw new RuntimeException('Không lưu được ảnh đại diện.');
        }
    }

    $token   = bin2hex(random_bytes(32));
    $expired = date('Y-m-d H:i:s', time() + 86400);

    db()->prepare(
        'INSERT INTO users (email, password, name, avatar, status, activation_token, token_expired, created, updated)
         VALUES (:email, :password, :name, :avatar, 0, :token, :expired, NOW(), NOW())'
    )->execute([
        ':email'    => $email,
        ':password' => password_hash($password, PASSWORD_BCRYPT),
        ':name'     => $name,
        ':avatar'   => $avatarName,
        ':token'    => $token,
        ':expired'  => $expired,
    ]);

    $insertedId = (int) db()->lastInsertId();

    // Gửi mail kích hoạt; thất bại thì xóa bản ghi vừa thêm
    $frontend = rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/');
    $link     = $frontend . '/activate?token=' . $token;
    $safeName = htmlspecialchars($name, ENT_QUOTES, 'UTF-8');

    $body = '<p>Xin chào ' . $safeName . ',</p>'
        . '<p>Bạn vừa đăng ký tài khoản bằng email này. Bấm vào liên kết sau để kích hoạt '
        . '(hiệu lực 24 giờ; quá hạn tài khoản sẽ bị xóa):</p>'
        . '<p><a href="' . htmlspecialchars($link, ENT_QUOTES, 'UTF-8') . '">' . htmlspecialchars($link, ENT_QUOTES, 'UTF-8') . '</a></p>'
        . '<p>Nếu bạn không đăng ký, hãy bỏ qua email này.</p>';

    try {
        sendMail($email, $name, '[Quản lý khách hàng (CRM)] Kích hoạt tài khoản', $body);
    } catch (Throwable $mailError) {
        error_log('[register] gửi mail thất bại: ' . $mailError->getMessage());

        db()->prepare('DELETE FROM users WHERE id = :id')->execute([':id' => $insertedId]);

        if ($avatarName !== '' && is_file($avatarDir . '/' . $avatarName)) {
            @unlink($avatarDir . '/' . $avatarName);
        }

        jsonError('Không gửi được email kích hoạt, vui lòng thử lại sau.', 500);
    }

    jsonSuccess(['email' => $email], 'Đăng ký thành công. Vui lòng kiểm tra email để kích hoạt.');
} catch (Throwable $e) {
    error_log('[register] ' . $e->getMessage());

    if ($avatarName !== '' && is_file($avatarDir . '/' . $avatarName)) {
        @unlink($avatarDir . '/' . $avatarName);
    }

    jsonError('Không thể hoàn tất đăng ký. Vui lòng thử lại.', 500);
}
