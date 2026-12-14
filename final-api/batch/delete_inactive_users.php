<?php
declare(strict_types=1);

/**
 * BATCH - Xóa user chưa kích hoạt quá 1 ngày.
 * Chỉ chạy bằng PHP CLI. Cron: 0 * * * * php /var/www/final-api/batch/delete_inactive_users.php
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('This script can only be run from the command line.');
}

require_once __DIR__ . '/../app/common/db.php';

$logFile = __DIR__ . '/log/delete_inactive_users.log';

/** Ghi 1 dòng nhật ký, không để lỗi ghi log che mất kết quả chính. */
function writeLog(string $file, string $line): void
{
    $dir = dirname($file);

    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }

    @file_put_contents($file, sprintf("%s  %s\n", date('Y-m-d H:i:s'), $line), FILE_APPEND | LOCK_EX);
}

$pdo = db();

try {
    $pdo->beginTransaction();

    // Lấy danh sách trước để biết cần xóa file avatar nào.
    $stmt = $pdo->query(
        "SELECT id, email, avatar FROM users
         WHERE status = 0 AND created < NOW() - INTERVAL 1 DAY"
    );
    $targets = $stmt->fetchAll();

    // Điều kiện status = 0 nằm trong cả DELETE: user kích hoạt đúng lúc batch
    // đang chạy sẽ không bị xóa nhầm.
    $pdo->exec("DELETE FROM users WHERE status = 0 AND created < NOW() - INTERVAL 1 DAY");

    $pdo->commit();

    // Chỉ xóa avatar sau khi commit thành công.
    $avatarDir = dirname(__DIR__) . '/web/avatar';
    foreach ($targets as $row) {
        $avatar = (string) ($row['avatar'] ?? '');

        if ($avatar !== '' && is_file($avatarDir . '/' . $avatar)) {
            @unlink($avatarDir . '/' . $avatar);
        }
    }

    $count = count($targets);
    writeLog($logFile, "deleted {$count} users");

    echo "deleted {$count} users\n";
    exit(0);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }

    error_log('[batch/delete_inactive_users] ' . $e->getMessage());
    writeLog($logFile, 'ERROR ' . $e->getMessage());

    fwrite(STDERR, 'ERROR ' . $e->getMessage() . "\n");
    exit(1);
}
