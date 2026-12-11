<?php
declare(strict_types=1);

require_once __DIR__ . '/response.php';

/**
 * Đọc final-api/.env đúng 1 lần (không cần thư viện ngoài).
 * Hỗ trợ: KEY=value, KEY="value có khoảng trắng", dòng # comment, BOM đầu tệp.
 */
function env(string $key, ?string $default = null): ?string
{
    static $vars = null;

    if ($vars === null) {
        $vars = [];
        $path = dirname(__DIR__, 2) . '/.env';

        if (is_readable($path)) {
            $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];

            foreach ($lines as $line) {
                $line = trim($line);

                if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) {
                    continue;
                }

                [$k, $v] = explode('=', $line, 2);
                $k = trim($k);
                $v = trim($v);

                // Bỏ BOM ở key đầu tiên của tệp
                $k = ltrim($k, "\xEF\xBB\xBF");

                // Bỏ nháy bao ngoài: MAIL_FROM_NAME="Quản lý khách hàng (CRM)"
                $len = strlen($v);
                if ($len >= 2 && ($v[0] === '"' || $v[0] === "'") && str_ends_with($v, $v[0])) {
                    $v = substr($v, 1, -1);
                }

                $vars[$k] = $v;
            }
        }
    }

    return $vars[$key] ?? $default;
}

date_default_timezone_set(env('APP_TIMEZONE', 'Asia/Ho_Chi_Minh') ?: 'Asia/Ho_Chi_Minh');

/** Kết nối PDO dùng chung (singleton). */
function db(): PDO
{
    static $pdo = null;

    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        env('DB_HOST', '127.0.0.1'),
        env('DB_PORT', '3306'),
        env('DB_NAME', 'crm_no3')
    );

    try {
        $pdo = new PDO($dsn, env('DB_USER', 'root') ?? '', env('DB_PASS', '') ?? '', [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION, // lỗi ném exception, không trả false
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,                  // LIMIT/OFFSET phải là INT thật
            PDO::ATTR_STRINGIFY_FETCHES  => false,                  // số trả về là số, không phải chuỗi
        ]);
    } catch (PDOException $e) {
        error_log('[DB] ' . $e->getMessage());

        if (PHP_SAPI === 'cli') {
            fwrite(STDERR, "Không kết nối được cơ sở dữ liệu: {$e->getMessage()}\n");
            exit(1);
        }

        jsonError('Không kết nối được cơ sở dữ liệu.', 500);
    }

    return $pdo;
}

/**
 * Bắt mọi exception chưa xử lý -> luôn trả JSON, không để HTML lọt về React
 * (triệu chứng: "Unexpected token '<'" rất khó lần nguyên nhân).
 */
set_exception_handler(static function (Throwable $e): void {
    error_log('[UNCAUGHT] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());

    if (PHP_SAPI === 'cli') {
        fwrite(STDERR, 'Lỗi: ' . $e->getMessage() . "\n");
        exit(1);
    }

    jsonError('Đã xảy ra lỗi hệ thống.', 500);
});

/**
 * Thử GHI THẬT vào thư mục. Không tin is_writable(): trên vài cấu hình
 * (ACL, container, btrfs subvolume) nó trả true nhưng ghi vẫn bị từ chối.
 */
function dirWritable(string $dir): bool
{
    if (!is_dir($dir)) {
        return false;
    }

    $probe = rtrim($dir, '/\\') . '/.w_' . bin2hex(random_bytes(4)) . '.tmp';
    $ok = @file_put_contents($probe, 'x') !== false;

    if ($ok) {
        @unlink($probe);
    }

    return $ok;
}

/**
 * Chọn thư mục lưu session còn ghi được.
 * Mặc định của XAMPP (/opt/lampp/temp) đôi khi không ghi được với user thường
 * => session âm thầm không lưu => đăng nhập xong F5 là mất phiên.
 * Trả null nếu thư mục hiện tại đã dùng được (không cần đổi).
 */
function sessionSavePath(): ?string
{
    $current = rtrim(session_save_path(), '/\\');

    if ($current !== '' && dirWritable($current)) {
        return null;
    }

    $candidates = [];

    $configured = env('SESSION_SAVE_PATH');
    if ($configured !== null && $configured !== '') {
        $candidates[] = $configured;
    }

    $candidates[] = rtrim(sys_get_temp_dir(), '/\\') . '/crm_no3_sessions';
    $candidates[] = dirname(__DIR__, 2) . '/runtime/sessions';

    foreach ($candidates as $dir) {
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }

        if (dirWritable($dir)) {
            return $dir;
        }
    }

    error_log('[SESSION] Không tìm được thư mục ghi session. Hãy đặt SESSION_SAVE_PATH trong .env.');

    return null;
}

/**
 * Khởi động session cho MỌI request web ngay tại đây.
 * Lý do: nếu để từng file api tự gọi session_start(), kiểu gì cũng có file quên
 * => login ghi session xong me.php không đọc được => bị đá về /login.
 * PHP CLI (batch, cron) thì bỏ qua.
 */
if (PHP_SAPI !== 'cli' && session_status() === PHP_SESSION_NONE) {
    $savePath = sessionSavePath();
    if ($savePath !== null) {
        session_save_path($savePath);
    }

    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure'   => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    ]);

    session_start();
}
