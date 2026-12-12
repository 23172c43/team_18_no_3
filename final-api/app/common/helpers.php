<?php
declare(strict_types=1);

/** Shared validation, CSV and identifier helpers. */
function normalizePhone(?string $phone): ?string
{
    if ($phone === null || trim($phone) === '') return null;
    $digits = preg_replace('/\D+/', '', trim($phone)) ?? '';
    if (str_starts_with($digits, '84') && strlen($digits) === 11) $digits = '0' . substr($digits, 2);
    return $digits !== '' ? $digits : null;
}

function isValidPhone(?string $phone): bool
{
    $phone = normalizePhone($phone);
    return $phone !== null && (bool) preg_match('/^0\d{9,10}$/', $phone);
}

function csvSafe(?string $value): string
{
    $value = (string) ($value ?? '');
    return $value !== '' && preg_match('/^[=+\-@]/', $value) ? "'" . $value : $value;
}

function sanitizeCsvValue(?string $value): string { return csvSafe($value); }

function generateCustomerCode(PDO $pdo, int $userId): string
{
    return generateScopedCode($pdo, 'customers', 'code', 'KH', 5, $userId);
}

function generateOrderCode(PDO $pdo, int $userId): string
{
    return generateScopedCode($pdo, 'orders', 'order_code', 'DH', 6, $userId);
}

function generateRandomPassword(int $length = 10): string
{
    if ($length < 8) throw new InvalidArgumentException('Mật khẩu ngẫu nhiên phải dài ít nhất 8 ký tự.');
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    $password = '';
    for ($i = 0, $max = strlen($alphabet) - 1; $i < $length; $i++) $password .= $alphabet[random_int(0, $max)];
    return $password;
}

function randomPassword(int $length = 10): string { return generateRandomPassword($length); }

function generateScopedCode(PDO $pdo, string $table, string $column, string $prefix, int $width, int $userId): string
{
    if (!preg_match('/^[a-z_]+$/', $table) || !preg_match('/^[a-z_]+$/', $column)) throw new InvalidArgumentException('Tên bảng hoặc cột không hợp lệ.');
    if (!$pdo->inTransaction()) throw new LogicException('Sinh mã phải được thực hiện trong transaction.');
    // The caller must have started a transaction. Lock all existing scoped codes,
    // then calculate the numeric maximum rather than relying on row/id ordering.
    $stmt = $pdo->prepare("SELECT {$column} FROM {$table} WHERE user_id = :uid AND {$column} LIKE :prefix FOR UPDATE");
    $stmt->execute([':uid' => $userId, ':prefix' => $prefix . '%']);
    $next = 1;
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $existing) {
        if (is_string($existing) && preg_match('/(\d+)$/', $existing, $m)) $next = max($next, (int) $m[1] + 1);
    }
    do {
        $code = $prefix . str_pad((string) $next++, $width, '0', STR_PAD_LEFT);
        $check = $pdo->prepare("SELECT 1 FROM {$table} WHERE user_id = :uid AND {$column} = :code LIMIT 1");
        $check->execute([':uid' => $userId, ':code' => $code]);
    } while ($check->fetchColumn() !== false);
    return $code;
}

