<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

/**
 * Quản lý phiên đăng nhập tách riêng cho admin (bảng admins) và user (bảng users).
 * Đặc tả: mỗi request của user phải đọc lại users.status; khác 1 thì hủy session ngay.
 */

/** Ghi session user. Hủy session admin để 1 trình duyệt không mang 2 quyền. */
function setSessionUser(array $row): void
{
    unset($_SESSION['admin']);

    $_SESSION['user'] = [
        'id'     => (int) $row['id'],
        'email'  => (string) $row['email'],
        'name'   => (string) $row['name'],
        'avatar' => (string) ($row['avatar'] ?? ''),
        'role'   => 'user',
        // Stamped once by login.php; profile/password updates must not move it.
        'login_at' => (string) ($row['login_at'] ?? $_SESSION['user']['login_at'] ?? ''),
    ];
}

/** Ghi session admin. Hủy session user. */
function setSessionAdmin(array $row): void
{
    unset($_SESSION['user']);

    $_SESSION['admin'] = [
        'id'       => (int) $row['id'],
        'login_id' => (string) $row['login_id'],
        'role'     => 'admin',
        // Stamped once by login.php; admins have no last_login column.
        'login_at' => (string) ($row['login_at'] ?? $_SESSION['admin']['login_at'] ?? ''),
    ];
}

/** Đăng xuất hoàn toàn (xóa dữ liệu phiên + cookie PHPSESSID). */
function clearSession(): void
{
    $_SESSION = [];

    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(
            session_name(),
            '',
            time() - 42000,
            $p['path'],
            $p['domain'],
            $p['secure'],
            $p['httponly']
        );
    }

    if (session_status() === PHP_SESSION_ACTIVE) {
        session_destroy();
    }
}

/**
 * User hiện tại, đã đọc lại từ DB.
 * Trả null (và hủy session['user']) nếu không tồn tại hoặc status != 1.
 */
function currentUser(): ?array
{
    if (empty($_SESSION['user']['id'])) {
        return null;
    }

    $stmt = db()->prepare('SELECT id, email, name, avatar, status FROM users WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => (int) $_SESSION['user']['id']]);
    $row = $stmt->fetch();

    if (!$row || (int) $row['status'] !== 1) {
        unset($_SESSION['user']);
        return null;
    }

    return [
        'id'     => (int) $row['id'],
        'email'  => (string) $row['email'],
        'name'   => (string) $row['name'],
        'avatar' => (string) ($row['avatar'] ?? ''),
        'role'   => 'user',
        'login_at' => (string) ($_SESSION['user']['login_at'] ?? ''),
    ];
}

/** Admin hiện tại, đọc lại actived_flag từ DB. */
function currentAdmin(): ?array
{
    if (empty($_SESSION['admin']['id'])) {
        return null;
    }

    $stmt = db()->prepare('SELECT id, login_id, actived_flag FROM admins WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => (int) $_SESSION['admin']['id']]);
    $row = $stmt->fetch();

    if (!$row || (int) $row['actived_flag'] !== 1) {
        unset($_SESSION['admin']);
        return null;
    }

    return [
        'id'       => (int) $row['id'],
        'login_id' => (string) $row['login_id'],
        'role'     => 'admin',
        'login_at' => (string) ($_SESSION['admin']['login_at'] ?? ''),
    ];
}

/**
 * Bắt buộc quyền user. Sai -> trả JSON lỗi và dừng request.
 * Dùng ở đầu mọi API nghiệp vụ: $user = requireUser(); $uid = $user['id'];
 */
function requireUser(): array
{
    $user = currentUser();

    if ($user === null) {
        jsonError('Vui lòng đăng nhập.', 401);
    }

    return $user;
}

/** Bắt buộc quyền admin. */
function requireAdmin(): array
{
    if (empty($_SESSION['admin']['id'])) {
        jsonError('Vui lòng đăng nhập.', 401);
    }

    $admin = currentAdmin();

    if ($admin === null) {
        jsonError('Không có quyền truy cập.', 403);
    }

    return $admin;
}
