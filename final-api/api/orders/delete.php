<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('POST');
if (currentAdmin() !== null) jsonError('Không có quyền truy cập.', 403);
$uid = requireUser()['id'];
$input = requestInput();
$rawId = $input['id'] ?? null;
if ((!is_int($rawId) && !is_string($rawId)) || !preg_match('/^[0-9]{1,10}$/D', (string) $rawId)
    || (int) $rawId < 1 || (int) $rawId > 2147483647) {
    jsonValidation(['id' => 'ID đơn hàng không hợp lệ.']);
}
try {
    $stmt = db()->prepare('DELETE FROM orders WHERE id = :id AND user_id = :uid');
    $stmt->execute([':id' => (int) $rawId, ':uid' => $uid]);
    if ($stmt->rowCount() === 0) jsonError('Không tìm thấy đơn hàng.', 404);
    // No customer update: cancellation/deletion never reverses conversion.
    jsonSuccess(['id' => (int) $rawId], 'Đã xóa đơn hàng.');
} catch (Throwable $e) {
    error_log('[orders/delete] ' . $e->getMessage());
    jsonError('Không thể xóa đơn hàng. Vui lòng thử lại.', 500);
}

