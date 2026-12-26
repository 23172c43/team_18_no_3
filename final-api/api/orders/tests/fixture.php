<?php
declare(strict_types=1);

// Offline CLI test helper. Never copied into the HTTP document root by the runner.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
[$script, $mode, $authPath, $sessionDir, $role, $id] = $argv;
require_once $authPath;
if ($mode === 'hold') {
    db()->beginTransaction();
    $stmt = db()->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE');
    $stmt->execute([(int) $id]);
    echo "LOCKED\n";
    fflush(STDOUT);
    fgets(STDIN);
    db()->commit();
    exit;
}
if ($mode !== 'session') throw new RuntimeException('Unknown test mode');
ini_set('session.save_path', $sessionDir);
session_id(bin2hex(random_bytes(16)));
session_start();
$stmt = db()->prepare($role === 'admin' ? 'SELECT * FROM admins WHERE id = ?' : 'SELECT * FROM users WHERE id = ?');
$stmt->execute([(int) $id]);
$row = $stmt->fetch();
if (!$row) throw new RuntimeException('Missing fixture account');
$row['login_at'] = date('Y-m-d H:i');
if ($role === 'admin') setSessionAdmin($row); else setSessionUser($row);
$cookie = 'PHPSESSID=' . session_id();
session_write_close();
echo $cookie;
