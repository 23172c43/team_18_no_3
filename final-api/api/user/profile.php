<?php
require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('GET', 'POST');
if (currentAdmin() !== null) {
    jsonError('Không có quyền truy cập.', 403);
}
$user = requireUser();
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    jsonSuccess($user);
}

$rawName = $_POST['name'] ?? null;
$name = is_string($rawName) && mb_check_encoding($rawName, 'UTF-8')
    ? preg_replace('/^\s+|\s+$/u', '', $rawName) : '';
$errors = [];
if ($name === '') {
    $errors['name'] = 'Hãy nhập tên hiển thị.';
} elseif (mb_strlen($name, 'UTF-8') > 50) {
    $errors['name'] = 'Không nhập quá 50 ký tự.';
}
$image = null;
$extension = null;
$upload = $_FILES['avatar'] ?? null;
if ($upload !== null && (!is_array($upload) || !isset($upload['error']) || is_array($upload['error']))) {
    $errors['avatar'] = 'Avatar phải là ảnh jpg, jpeg, png hoặc gif.';
} elseif ($upload !== null && $upload['error'] !== UPLOAD_ERR_NO_FILE) {
    $badImage = 'Avatar phải là ảnh jpg, jpeg, png hoặc gif.';
    if (in_array($upload['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)
        || (int) ($upload['size'] ?? 0) > 2 * 1024 * 1024) {
        $errors['avatar'] = 'Avatar không vượt quá 2MB.';
    } elseif ($upload['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($upload['tmp_name'])) {
        $errors['avatar'] = $badImage;
    } else {
        $extension = strtolower(pathinfo($upload['name'], PATHINFO_EXTENSION));
        $allowed = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif'];
        $bytes = file_get_contents($upload['tmp_name']);
        $info = @getimagesizefromstring($bytes);
        $mime = (new finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
        if (strlen($bytes) > 2 * 1024 * 1024) {
            $errors['avatar'] = 'Avatar không vượt quá 2MB.';
        } elseif (!isset($allowed[$extension]) || $mime !== $allowed[$extension]
            || !$info || $info['mime'] !== $mime || str_contains($bytes, '<?')) {
            $errors['avatar'] = $badImage;
        } elseif ($info[0] * $info[1] > 16000000) {
            // Bound decoded memory, not merely compressed upload size.
            $errors['avatar'] = 'Ảnh không vượt quá 16 triệu điểm ảnh.';
        } elseif (!function_exists('imagecreatefromstring')) {
            jsonError('Máy chủ chưa hỗ trợ xử lý ảnh. Vui lòng liên hệ quản trị viên.', 500);
        } else {
            $image = @imagecreatefromstring($bytes);
            if ($image === false) {
                $errors['avatar'] = $badImage;
                $image = null;
            }
            $extension = $extension === 'jpeg' ? 'jpg' : $extension;
        }
    }
}
if ($errors !== []) {
    if ($image !== null) imagedestroy($image);
    jsonValidation($errors);
}

$pdo = db();
$newPath = null;
$committed = false;
try {
    $pdo->beginTransaction();
    $statement = $pdo->prepare('SELECT id, email, name, avatar, status FROM users WHERE id = :id FOR UPDATE');
    $statement->execute(['id' => $user['id']]);
    $row = $statement->fetch();
    if (!$row || (int) $row['status'] !== 1) {
        $pdo->rollBack();
        unset($_SESSION['user']);
        if ($image !== null) imagedestroy($image);
        jsonError('Vui lòng đăng nhập.', 401);
    }
    $directory = realpath(__DIR__ . '/../../web/avatar');
    $oldAvatar = (string) $row['avatar'];
    $avatar = $oldAvatar;
    if ($image !== null) {
        if ($directory === false || !is_writable($directory)) throw new RuntimeException('Avatar directory unavailable');
        $avatar = 'u' . $user['id'] . '_' . bin2hex(random_bytes(16)) . '.' . $extension;
        $path = $directory . DIRECTORY_SEPARATOR . $avatar;
        $stream = @fopen($path, 'x+b');
        if ($stream === false) throw new RuntimeException('Cannot create avatar');
        $newPath = $path;
        try {
            // Re-encode pixels: never move the original upload into the web root.
            imagealphablending($image, false);
            imagesavealpha($image, true);
            $saved = match ($extension) {
                'jpg' => @imagejpeg($image, $stream, 90),
                'png' => @imagepng($image, $stream),
                'gif' => @imagegif($image, $stream),
            };
        } finally {
            fclose($stream);
        }
        imagedestroy($image);
        $image = null;
        // Also reject PHP opening tags in encoded output, including GIF palettes.
        if (!$saved || str_contains(file_get_contents($newPath), '<?')) throw new RuntimeException('Unsafe encoded image');
        $statement = $pdo->prepare('UPDATE users SET name = :name, avatar = :avatar WHERE id = :id AND status = 1');
        $statement->execute(['name' => $name, 'avatar' => $avatar, 'id' => $user['id']]);
    } else {
        $statement = $pdo->prepare('UPDATE users SET name = :name WHERE id = :id AND status = 1');
        $statement->execute(['name' => $name, 'id' => $user['id']]);
    }
    $pdo->commit();
    $committed = true;
    $row['name'] = $name;
    $row['avatar'] = $avatar;
    setSessionUser($row);

    // Only this user's managed files may be removed. Legacy/default names are kept.
    if ($newPath !== null && $oldAvatar !== $avatar && $directory !== false
        && preg_match('/^u' . $user['id'] . '_[a-f0-9]{32}\.(jpg|png|gif)$/D', $oldAvatar)) {
        $oldPath = $directory . DIRECTORY_SEPARATOR . $oldAvatar;
        $statement = $pdo->prepare('SELECT COUNT(*) FROM users WHERE avatar = :avatar');
        $statement->execute(['avatar' => $oldAvatar]);
        if ((int) $statement->fetchColumn() === 0 && !is_link($oldPath)
            && is_file($oldPath) && realpath($oldPath) === $oldPath && !@unlink($oldPath)) {
            error_log('Profile: old avatar cleanup failed.');
        }
    }
    jsonSuccess($_SESSION['user'], 'Đã cập nhật hồ sơ.');
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    if ($image !== null) imagedestroy($image);
    if (!$committed && $newPath !== null && is_file($newPath)) @unlink($newPath);
    error_log('Profile: update or cleanup failed.');
    // A post-commit cleanup failure must not misreport a successful DB update.
    if ($committed) jsonSuccess($_SESSION['user'], 'Đã cập nhật hồ sơ.');
    jsonError('Không thể cập nhật hồ sơ. Vui lòng thử lại.', 500);
}

