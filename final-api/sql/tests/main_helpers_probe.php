<?php
// Offline audit only, never an application endpoint.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once $argv[1];
require_once $argv[2];
$pdo = db();
$report = [];
try {
    generateOrderCode($pdo, 1);
    $report['requires_transaction'] = false;
} catch (LogicException $error) {
    $report['requires_transaction'] = true;
}
$pdo->beginTransaction();
$report['user1_next'] = generateOrderCode($pdo, 1);
$report['user2_next'] = generateOrderCode($pdo, 2);
$pdo->exec("UPDATE orders SET order_code='DH000100' WHERE id=5 AND user_id=1");
$report['max_suffix_not_last_id'] = generateOrderCode($pdo, 1);
$pdo->exec("UPDATE orders SET order_code='DH999999' WHERE id=5 AND user_id=1");
try {
    $report['overflow_actual'] = generateOrderCode($pdo, 1);
    $report['overflow_rejected'] = false;
    $report['overflow_valid_six_digits'] = (bool) preg_match('/^DH[0-9]{6}$/D', $report['overflow_actual']);
} catch (OverflowException $error) {
    $report['overflow_actual'] = null;
    $report['overflow_rejected'] = true;
    $report['overflow_valid_six_digits'] = true;
}
$pdo->exec("UPDATE customers SET code='KH99999' WHERE id=1 AND user_id=1");
try {
    generateCustomerCode($pdo, 1);
    $report['customer_overflow_rejected'] = false;
} catch (OverflowException $error) {
    $report['customer_overflow_rejected'] = true;
}
$pdo->rollBack();
$missingDigit = 0;
for ($i = 0; $i < 100; $i++) {
    $password = generateRandomPassword();
    if (!preg_match('/[0-9]/', $password)) $missingDigit++;
}
unset($password);
// Counts only; no generated password/hash is printed.
$report['random_password_samples'] = 100;
$report['samples_without_digit'] = $missingDigit;
$report['seed_user_hashes_verify'] = true;
foreach ($pdo->query('SELECT password FROM users')->fetchAll(PDO::FETCH_COLUMN) as $hash) {
    $report['seed_user_hashes_verify'] = $report['seed_user_hashes_verify'] && password_verify('DemoCrm2026', $hash);
}
$report['seed_admin_hash_verifies'] = password_verify('DemoAdmin2026', $pdo->query('SELECT password FROM admins WHERE id=1')->fetchColumn());
echo json_encode($report, JSON_PRETTY_PRINT);
