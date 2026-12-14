<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';
require_once __DIR__ . '/../../app/common/helpers.php';

requireMethod('POST');

if (currentAdmin() !== null) {
    jsonError('Không có quyền truy cập.', 403);
}

$uid = requireUser()['id'];

$preview = $_SESSION['import_preview'] ?? null;
if (!is_array($preview) || (int) ($preview['user_id'] ?? 0) !== $uid || !is_array($preview['rows'] ?? null)) {
    jsonError('Chưa có dữ liệu kiểm tra hoặc phiên import đã hết hạn. Vui lòng chọn tệp lại.', 400);
}

$importable = (int) ($preview['summary']['importable'] ?? 0);
if ($importable <= 0) {
    jsonError('Không có dòng hợp lệ nào để nhập.', 400);
}

$pdo = db();
$inserted = 0;
$updated = 0;
$skipped = 0;
$errors = 0;

try {
    $pdo->beginTransaction();

    $userStmt = $pdo->prepare('SELECT id, status FROM users WHERE id = :uid FOR UPDATE');
    $userStmt->execute([':uid' => $uid]);
    $userRow = $userStmt->fetch();
    if (!$userRow || (int) $userRow['status'] !== 1) {
        throw new RuntimeException('Tài khoản không hợp lệ.');
    }

    $insertStmt = $pdo->prepare(
        'INSERT INTO customers (user_id, code, name, customer_type, email, phone, facebook_url, note, converted_at, created, updated)
         VALUES (:uid, :code, :name, :customer_type, :email, :phone, :facebook_url, :note, :converted_at, NOW(), NOW())'
    );

    $lockCustomerStmt = $pdo->prepare(
        'SELECT id, code, converted_at FROM customers WHERE id = :id AND user_id = :uid FOR UPDATE'
    );

    $updateStmt = $pdo->prepare(
        'UPDATE customers
         SET code = :code, name = :name, customer_type = :customer_type,
             email = :email, phone = :phone, facebook_url = :facebook_url,
             note = :note, converted_at = :converted_at, updated = NOW()
         WHERE id = :id AND user_id = :uid'
    );

    foreach ($preview['rows'] as $row) {
        $status = (string) ($row['status'] ?? 'error');
        $action = (string) ($row['action'] ?? 'error');

        if ($status === 'error') {
            $errors++;
            continue;
        }

        if ($action === 'skip') {
            $skipped++;
            continue;
        }

        $customerType = (int) ($row['customer_type'] ?? 1);
        $rawCode = isset($row['code']) && $row['code'] !== '' ? (string) $row['code'] : null;

        if ($action === 'insert') {
            $code = $rawCode ?? generateCustomerCode($pdo, $uid);
            $convertedAt = $customerType === 2 ? date('Y-m-d H:i:s') : null;

            $insertStmt->execute([
                ':uid'           => $uid,
                ':code'          => $code,
                ':name'          => (string) $row['name'],
                ':customer_type' => $customerType,
                ':email'         => $row['email'] ?? null,
                ':phone'         => $row['phone'] ?? null,
                ':facebook_url'  => $row['facebook_url'] ?? null,
                ':note'          => $row['note'] ?? null,
                ':converted_at'  => $convertedAt,
            ]);
            $inserted++;
            continue;
        }

        if ($action === 'update') {
            $targetId = (int) ($row['duplicate_of']['id'] ?? 0);
            if ($targetId <= 0) {
                throw new RuntimeException('Thiếu ID khách hàng cần cập nhật.');
            }

            $lockCustomerStmt->execute([':id' => $targetId, ':uid' => $uid]);
            $existing = $lockCustomerStmt->fetch();
            if (!$existing) {
                throw new RuntimeException('Không tìm thấy khách hàng cần cập nhật.');
            }

            $code = $rawCode ?? (string) $existing['code'];
            $convertedAt = $customerType === 2
                ? ($existing['converted_at'] ?: date('Y-m-d H:i:s'))
                : null;

            $updateStmt->execute([
                ':id'            => $targetId,
                ':uid'           => $uid,
                ':code'          => $code,
                ':name'          => (string) $row['name'],
                ':customer_type' => $customerType,
                ':email'         => $row['email'] ?? null,
                ':phone'         => $row['phone'] ?? null,
                ':facebook_url'  => $row['facebook_url'] ?? null,
                ':note'          => $row['note'] ?? null,
                ':converted_at'  => $convertedAt,
            ]);
            $updated++;
        }
    }

    $pdo->commit();
    unset($_SESSION['import_preview']);

    jsonSuccess([
        'inserted' => $inserted,
        'updated'  => $updated,
        'skipped'  => $skipped,
        'errors'   => $errors,
    ], 'Nhập dữ liệu khách hàng thành công.');
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('[customers/import_confirm] ' . $e->getMessage());
    jsonError('Nhập dữ liệu thất bại, chưa có dòng nào được lưu.', 400);
}
