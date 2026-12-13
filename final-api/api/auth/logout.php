<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('POST');

// Hủy đúng phiên đang có (user hoặc admin) rồi xóa cookie PHPSESSID.
clearSession();

jsonSuccess(null, 'Đã đăng xuất.');
