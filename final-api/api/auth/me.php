<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('GET');

// currentUser() đọc lại users.status từ DB: khác 1 thì tự hủy session.
// currentAdmin() đọc lại admins.actived_flag.
$user  = currentUser();
$admin = currentAdmin();

if ($user !== null) {
    jsonSuccess($user);
}

if ($admin !== null) {
    jsonSuccess($admin);
}

jsonError('Vui lòng đăng nhập.', 401);
