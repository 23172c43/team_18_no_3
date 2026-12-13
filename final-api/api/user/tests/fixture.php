<?php
// Offline test helper: never copy this file into the HTTP document root.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$mode = $argv[1];
if ($mode === 'images') {
    $image = imagecreatetruecolor(16, 16);
    imagefill($image, 0, 0, imagecolorallocate($image, 43, 138, 219));
    imagejpeg($image, $argv[2] . '/valid.jpg');
    imagepng($image, $argv[2] . '/valid.png');
    imagegif($image, $argv[2] . '/valid.gif');
    imagedestroy($image);
    exit;
}
require_once $argv[2];
if ($mode === 'hold') {
    db()->beginTransaction();
    db()->query('SELECT id FROM users WHERE id=1 FOR UPDATE');
    echo "LOCKED\n";
    fflush(STDOUT);
    if (trim(fgets(STDIN)) === 'lock') db()->exec('UPDATE users SET status=2 WHERE id=1');
    db()->commit();
} elseif ($mode === 'verify') {
    $input = json_decode(stream_get_contents(STDIN), true);
    $statement = db()->prepare('SELECT password FROM users WHERE id = ?');
    $statement->execute([(int) $input['id']]);
    echo json_encode(password_verify($input['password'], $statement->fetchColumn()));
} elseif ($mode === 'session') {
    ini_set('session.save_path', $argv[3]);
    session_id($argv[4]);
    session_start();
    echo json_encode($_SESSION, JSON_UNESCAPED_UNICODE);
    session_write_close();
} else {
    throw new RuntimeException('Unknown fixture mode');
}
