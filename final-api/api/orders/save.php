<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';

requireMethod('POST');
if (currentAdmin() !== null) jsonError('Không có quyền truy cập.', 403);
$uid = requireUser()['id'];
$input = requestInput();
$phase = $input['phase'] ?? null;
if (!in_array($phase, ['validate', 'commit'], true)) jsonValidation(['phase' => 'Hãy chọn pha validate hoặc commit.']);

/** Check digits and bounds BEFORE casting; never accept JSON floats/bools. */
function ordersInputInt(mixed $value, int $min, int $max): ?int
{
    if ((!is_int($value) && !is_string($value)) || !preg_match('/^[0-9]+$/D', (string) $value)) return null;
    $digits = ltrim((string) $value, '0');
    if ($digits === '') $digits = '0';
    $bound = (string) $max;
    if (strlen($digits) > strlen($bound) || (strlen($digits) === strlen($bound) && strcmp($digits, $bound) > 0)) return null;
    $number = (int) $digits;
    return $number >= $min ? $number : null;
}

function ordersValidate(array $input, PDO $pdo, int $uid, bool $lock): array
{
    $errors = [];
    $customerId = ordersInputInt($input['customer_id'] ?? null, 1, 2147483647);
    $customer = null;
    if ($customerId === null) {
        $errors['customer_id'] = empty($input['customer_id']) ? 'Hãy chọn khách hàng.' : 'Khách hàng không hợp lệ.';
    } else {
        $stmt = $pdo->prepare('SELECT id, code, name FROM customers WHERE id = :id AND user_id = :uid' . ($lock ? ' FOR UPDATE' : ''));
        $stmt->execute([':id' => $customerId, ':uid' => $uid]);
        $customer = $stmt->fetch();
        if (!$customer) $errors['customer_id'] = 'Khách hàng không hợp lệ.';
    }
    $date = $input['order_date'] ?? '';
    $parsed = is_string($date) && preg_match('/^\d{4}-\d{2}-\d{2}$/D', $date)
        ? DateTimeImmutable::createFromFormat('!Y-m-d', $date, new DateTimeZone('Asia/Ho_Chi_Minh')) : false;
    if ($date === '') $errors['order_date'] = 'Hãy nhập ngày đặt hàng.';
    elseif (!$parsed || $parsed->format('Y-m-d') !== $date || substr($date, 0, 4) < '1000') $errors['order_date'] = 'Ngày đặt hàng không hợp lệ.';
    elseif ($date > (new DateTimeImmutable('now', new DateTimeZone('Asia/Ho_Chi_Minh')))->format('Y-m-d')) {
        $errors['order_date'] = 'Ngày đặt hàng không được sau hôm nay.';
    }
    $product = $input['product_name'] ?? '';
    if (!is_string($product) || !mb_check_encoding($product, 'UTF-8')) $errors['product_name'] = 'Tên sản phẩm không hợp lệ.';
    else {
        $product = trim($product);
        if ($product === '') $errors['product_name'] = 'Hãy nhập tên sản phẩm.';
        elseif (mb_strlen($product) > 200) $errors['product_name'] = 'Không nhập quá 200 ký tự.';
    }
    $quantity = ordersInputInt($input['quantity'] ?? null, 1, 100000);
    $price = ordersInputInt($input['unit_price'] ?? null, 0, 1000000000);
    if ($quantity === null) $errors['quantity'] = !isset($input['quantity']) || $input['quantity'] === ''
        ? 'Hãy nhập số lượng.' : 'Số lượng phải là số nguyên từ 1 đến 100000.';
    if ($price === null) $errors['unit_price'] = !isset($input['unit_price']) || $input['unit_price'] === ''
        ? 'Hãy nhập đơn giá.' : 'Đơn giá phải là số nguyên từ 0 đến 1.000.000.000.';
    // PHP must be 64-bit: max intermediate product is 10^14.
    $total = $quantity !== null && $price !== null ? $quantity * $price : null;
    if ($total !== null && $total > 999999999999) $errors['total_amount'] = 'Thành tiền vượt quá giới hạn cho phép.';
    $status = ordersInputInt($input['payment_status'] ?? null, 1, 4);
    if ($status === null) $errors['payment_status'] = 'Hãy chọn trạng thái thanh toán.';
    $rawPaid = $input['paid_amount'] ?? null;
    $paid = 0;
    if ($status === 2 || ($rawPaid !== null && $rawPaid !== '')) {
        $paid = ordersInputInt($rawPaid, 0, 999999999999);
        if ($paid === null) $errors['paid_amount'] = $rawPaid === null || $rawPaid === ''
            ? 'Hãy nhập số tiền đã thanh toán.' : 'Số tiền đã thanh toán phải là số nguyên hợp lệ.';
    }
    if ($status === 2 && $paid !== null && $total !== null && ($paid <= 0 || $paid >= $total)) {
        $errors['paid_amount'] = 'Số tiền đã thanh toán phải lớn hơn 0 và nhỏ hơn thành tiền.';
    }
    if (in_array($status, [1, 4], true)) $paid = 0;
    if ($status === 3) $paid = $total;
    $note = $input['note'] ?? null;
    if ($note !== null && (!is_string($note) || !mb_check_encoding($note, 'UTF-8'))) $errors['note'] = 'Ghi chú không hợp lệ.';
    elseif ($note !== null && mb_strlen($note) > 1000) $errors['note'] = 'Không nhập quá 1000 ký tự.';

    return [$errors, [
        'customer_id' => $customerId, 'customer_code' => $customer['code'] ?? null, 'customer_name' => $customer['name'] ?? null,
        'order_date' => $date, 'product_name' => $product, 'quantity' => $quantity,
        'unit_price' => (string) $price, 'total_amount' => (string) $total,
        'payment_status' => $status, 'paid_amount' => (string) $paid, 'note' => $note,
    ]];
}

$id = null;
if (array_key_exists('id', $input) && $input['id'] !== null) {
    $id = ordersInputInt($input['id'], 1, 2147483647);
    if ($id === null) jsonValidation(['id' => 'ID đơn hàng không hợp lệ.']);
}
if (PHP_INT_SIZE < 8) jsonError('Máy chủ chưa hỗ trợ tính tiền an toàn.', 500);

try {
    $pdo = db();
    $pdo->exec("SET time_zone = '+07:00'");
    if ($phase === 'commit') {
        $pdo->beginTransaction();
        // Stable lock even when a tenant has zero orders. Every Orders save
        // locks user -> order -> customer, and holds the lock through commit.
        $stmt = $pdo->prepare('SELECT id, status FROM users WHERE id = :uid FOR UPDATE');
        $stmt->execute([':uid' => $uid]);
        $owner = $stmt->fetch();
        if (!$owner || (int) $owner['status'] !== 1) throw new DomainException('Vui lòng đăng nhập.', 401);
    }
    $existing = null;
    if ($id !== null) {
        $stmt = $pdo->prepare('SELECT id, order_code FROM orders WHERE id = :id AND user_id = :uid' . ($phase === 'commit' ? ' FOR UPDATE' : ''));
        $stmt->execute([':id' => $id, ':uid' => $uid]);
        $existing = $stmt->fetch();
        if (!$existing) throw new DomainException('Không tìm thấy đơn hàng.', 404);
    }
    [$errors, $order] = ordersValidate($input, $pdo, $uid, $phase === 'commit');
    if ($errors) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        jsonValidation($errors);
    }
    if ($phase === 'validate') {
        jsonSuccess(['phase' => 'validate', 'order' => ['id' => $id, 'order_code' => $existing['order_code'] ?? null] + $order]);
    }
    $code = $existing['order_code'] ?? null;
    if ($id === null) {
        // Local allocation enforces six-digit exhaustion under the user lock.
        // Shared helper integration must preserve both guarantees (see TASK 06).
        $stmt = $pdo->prepare("SELECT COALESCE(MAX(CAST(SUBSTRING(order_code,3) AS UNSIGNED)),0)
            FROM orders WHERE user_id = :uid AND order_code REGEXP '^DH[0-9]{6}$'");
        $stmt->execute([':uid' => $uid]);
        $next = (int) $stmt->fetchColumn() + 1;
        if ($next > 999999) throw new DomainException('Đã hết mã đơn hàng DH gồm 6 chữ số.', 400);
        $code = 'DH' . str_pad((string) $next, 6, '0', STR_PAD_LEFT);
    }
    if ($order['payment_status'] !== 4) {
        $stmt = $pdo->prepare('UPDATE customers SET customer_type = 2, converted_at = NOW()
            WHERE id = :id AND user_id = :uid AND customer_type = 1');
        $stmt->execute([':id' => $order['customer_id'], ':uid' => $uid]);
    }
    $params = [':uid' => $uid];
    foreach (['customer_id', 'order_date', 'product_name', 'quantity', 'unit_price', 'total_amount', 'payment_status', 'paid_amount', 'note'] as $field) {
        $params[':' . $field] = $order[$field];
    }
    if ($id === null) {
        $params[':order_code'] = $code;
        $stmt = $pdo->prepare('INSERT INTO orders (user_id, customer_id, order_code, order_date, product_name,
            quantity, unit_price, total_amount, payment_status, paid_amount, note)
            VALUES (:uid,:customer_id,:order_code,:order_date,:product_name,:quantity,:unit_price,:total_amount,:payment_status,:paid_amount,:note)');
    } else {
        $params[':id'] = $id;
        $stmt = $pdo->prepare('UPDATE orders SET customer_id=:customer_id, order_date=:order_date, product_name=:product_name,
            quantity=:quantity, unit_price=:unit_price, total_amount=:total_amount, payment_status=:payment_status,
            paid_amount=:paid_amount, note=:note WHERE id=:id AND user_id=:uid');
    }
    $stmt->execute($params);
    $created = $id === null;
    if ($created) $id = (int) $pdo->lastInsertId();
    $pdo->commit();
    jsonSuccess(['phase' => 'commit', 'order' => ['id' => $id, 'order_code' => $code] + $order],
        $created ? 'Đã tạo đơn hàng.' : 'Đã cập nhật đơn hàng.');
} catch (DomainException $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    jsonError($e->getMessage(), $e->getCode());
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    error_log('[orders/save] ' . $e->getMessage());
    jsonError('Không thể lưu đơn hàng. Vui lòng thử lại.', 500);
}

