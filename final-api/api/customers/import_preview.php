<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/common/auth.php';
require_once __DIR__ . '/../../app/common/helpers.php';

requireMethod('POST');

if (currentAdmin() !== null) {
    jsonError('Không có quyền truy cập.', 403);
}

$uid = requireUser()['id'];

if (input('action') === 'clear') {
    unset($_SESSION['import_preview']);
    jsonSuccess(null, 'Đã xóa dữ liệu kiểm tra.');
}

$onDuplicate = (string) ($_POST['on_duplicate'] ?? input('on_duplicate', 'skip'));
if (!in_array($onDuplicate, ['skip', 'update'], true)) {
    jsonValidation(['on_duplicate' => 'Lựa chọn xử lý trùng không hợp lệ.']);
}

$file = $_FILES['file'] ?? null;
if (!is_array($file) || (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
    jsonValidation(['file' => 'Hãy chọn tệp CSV.']);
}

$uploadError = (int) ($file['error'] ?? UPLOAD_ERR_OK);
$maxBytes = 2 * 1024 * 1024;

if (in_array($uploadError, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || (int) ($file['size'] ?? 0) > $maxBytes) {
    jsonValidation(['file' => 'Tệp không được quá 2MB.']);
}

if ($uploadError !== UPLOAD_ERR_OK) {
    jsonValidation(['file' => 'Không tải được tệp lên. Vui lòng thử lại.']);
}

$originalName = (string) ($file['name'] ?? '');
$ext = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
if ($ext !== 'csv') {
    jsonValidation(['file' => 'Chỉ nhận tệp .csv.']);
}

$tmpPath = (string) ($file['tmp_name'] ?? '');
if ($tmpPath === '' || !is_readable($tmpPath)) {
    jsonValidation(['file' => 'Không tải được tệp lên. Vui lòng thử lại.']);
}

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = (string) $finfo->file($tmpPath);
$allowedMimes = ['text/csv', 'text/plain', 'application/csv', 'text/x-csv', 'inode/x-empty'];
$raw = file_get_contents($tmpPath);

if (!in_array($mime, $allowedMimes, true) || $raw === false || str_contains($raw, "\0") || !mb_check_encoding($raw, 'UTF-8')) {
    jsonValidation(['file' => 'Chỉ nhận tệp .csv.']);
}

// Bỏ UTF-8 BOM nếu có ở đầu tệp.
if (str_starts_with($raw, "\xEF\xBB\xBF")) {
    $raw = substr($raw, 3);
}

$fp = fopen('php://temp', 'r+');
if ($fp === false) {
    jsonError('Không thể đọc tệp CSV.', 500);
}
fwrite($fp, $raw);
rewind($fp);

$expectedHeader = ['code', 'name', 'type', 'email', 'phone', 'facebook', 'note'];
$header = fgetcsv($fp, 0, ',', '"', '');
if (!is_array($header)) {
    fclose($fp);
    jsonValidation(['file' => 'Dòng tiêu đề không đúng tệp mẫu.']);
}

$normalizedHeader = array_map(static fn ($cell): string => trim((string) $cell), $header);
if ($normalizedHeader !== $expectedHeader) {
    fclose($fp);
    jsonValidation(['file' => 'Dòng tiêu đề không đúng tệp mẫu.']);
}

$rawRows = [];
$lineNumber = 1;
$maxRows = 1000;

while (($cells = fgetcsv($fp, 0, ',', '"', '')) !== false) {
    $lineNumber++;
    $trimmed = array_map(static fn ($cell): string => trim((string) $cell), $cells);
    $nonEmpty = array_filter($trimmed, static fn (string $val): bool => $val !== '');

    if ($nonEmpty === []) {
        continue;
    }

    if (count($rawRows) >= $maxRows) {
        fclose($fp);
        jsonValidation(['file' => 'Tệp không được quá 1000 dòng.']);
    }

    $rawRows[] = [
        'line'  => $lineNumber,
        'cells' => $trimmed,
    ];
}
fclose($fp);

if ($rawRows === []) {
    jsonValidation(['file' => 'Tệp CSV không có dòng dữ liệu nào.']);
}

$stmt = db()->prepare(
    'SELECT id, code, name, email, phone, converted_at FROM customers WHERE user_id = :uid'
);
$stmt->execute([':uid' => $uid]);
$existingCustomers = $stmt->fetchAll();

$dbByCode = [];
$dbByEmail = [];
$dbByPhone = [];

foreach ($existingCustomers as $customer) {
    $dbCode = strtoupper((string) $customer['code']);
    if ($dbCode !== '') {
        $dbByCode[$dbCode] = $customer;
    }

    if (!empty($customer['email'])) {
        $dbByEmail[mb_strtolower((string) $customer['email'])] = $customer;
    }

    if (!empty($customer['phone'])) {
        $dbByPhone[(string) $customer['phone']] = $customer;
    }
}

$rows = [];
$seenCode = [];
$seenEmail = [];
$seenPhone = [];
$seenDbTarget = [];

$validCount = 0;
$duplicateCount = 0;
$errorCount = 0;

foreach ($rawRows as $entry) {
    $line = $entry['line'];
    $cells = $entry['cells'];
    $rowErrors = [];

    if (count($cells) > 7) {
        $extra = array_filter(array_slice($cells, 7), static fn (string $val): bool => $val !== '');
        if ($extra !== []) {
            $rowErrors[] = 'Số cột không khớp với tệp mẫu.';
        }
    }

    $codeRaw = $cells[0] ?? '';
    $name = $cells[1] ?? '';
    $typeRaw = $cells[2] ?? '';
    $emailRaw = $cells[3] ?? '';
    $phoneRaw = $cells[4] ?? '';
    $facebookRaw = $cells[5] ?? '';
    $note = $cells[6] ?? '';

    $codeValid = true;
    if ($codeRaw !== '') {
        if (mb_strlen($codeRaw) > 20) {
            $rowErrors[] = 'Mã khách hàng không quá 20 ký tự.';
            $codeValid = false;
        }
        if (!preg_match('/^[A-Z0-9-]+$/', $codeRaw)) {
            $rowErrors[] = 'Mã chỉ gồm chữ in hoa, số và dấu gạch ngang.';
            $codeValid = false;
        }
    }

    if ($name === '') {
        $rowErrors[] = 'Hãy nhập tên khách hàng.';
    } elseif (mb_strlen($name) > 100) {
        $rowErrors[] = 'Tên khách hàng không quá 100 ký tự.';
    }

    $typeKey = mb_strtolower($typeRaw);
    $customerType = null;
    if ($typeKey === '' || $typeKey === 'lead' || $typeKey === '1') {
        $customerType = 1;
    } elseif ($typeKey === 'customer' || $typeKey === '2') {
        $customerType = 2;
    } else {
        $rowErrors[] = 'Phân loại chỉ nhận lead hoặc customer (hoặc 1, 2).';
    }

    $email = $emailRaw !== '' ? mb_strtolower($emailRaw) : '';
    $emailValid = true;
    if ($email !== '') {
        if (mb_strlen($email) > 100) {
            $rowErrors[] = 'Email không quá 100 ký tự.';
            $emailValid = false;
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $rowErrors[] = 'Email không đúng định dạng.';
            $emailValid = false;
        }
    }

    $phone = null;
    $phoneValid = true;
    if ($phoneRaw !== '') {
        if (!preg_match('/^[\d\s.\-]+$/', $phoneRaw)) {
            $rowErrors[] = 'Số điện thoại phải gồm 10–11 chữ số và bắt đầu bằng 0.';
            $phoneValid = false;
        } else {
            $stripped = preg_replace('/[\s.\-]+/', '', $phoneRaw) ?? '';
            if (!preg_match('/^0\d{9,10}$/', $stripped)) {
                $rowErrors[] = 'Số điện thoại phải gồm 10–11 chữ số và bắt đầu bằng 0.';
                $phoneValid = false;
            } else {
                $phone = $stripped;
            }
        }
    }

    if ($facebookRaw !== '') {
        if (mb_strlen($facebookRaw) > 255) {
            $rowErrors[] = 'Link Facebook không quá 255 ký tự.';
        }
        if (!preg_match('#^https://(www\.)?(facebook\.com|fb\.com)/.+#i', $facebookRaw) || !filter_var($facebookRaw, FILTER_VALIDATE_URL)) {
            $rowErrors[] = 'Link Facebook không hợp lệ.';
        }
    }

    if ($note !== '' && mb_strlen($note) > 1000) {
        $rowErrors[] = 'Ghi chú không quá 1000 ký tự.';
    }

    if ($emailRaw === '' && $phoneRaw === '' && $facebookRaw === '') {
        $rowErrors[] = 'Hãy nhập ít nhất một thông tin liên hệ (email, số điện thoại hoặc Facebook).';
    }

    // Kiểm tra trùng giữa các dòng trong cùng tệp.
    $codeKey = $codeRaw !== '' ? strtoupper($codeRaw) : '';
    if ($codeKey !== '' && $codeValid && isset($seenCode[$codeKey])) {
        $rowErrors[] = "Trùng mã khách hàng với dòng {$seenCode[$codeKey]} trong tệp.";
    }
    if ($email !== '' && $emailValid && isset($seenEmail[$email])) {
        $rowErrors[] = "Trùng email với dòng {$seenEmail[$email]} trong tệp.";
    }
    if ($phone !== null && $phoneValid && isset($seenPhone[$phone])) {
        $rowErrors[] = "Trùng số điện thoại với dòng {$seenPhone[$phone]} trong tệp.";
    }

    $status = 'error';
    $action = 'error';
    $duplicateOf = null;

    if ($rowErrors === []) {
        $matchedTargets = [];
        if ($codeKey !== '' && isset($dbByCode[$codeKey])) {
            $target = $dbByCode[$codeKey];
            $matchedTargets[(int) $target['id']] = $target;
        }
        if ($email !== '' && isset($dbByEmail[$email])) {
            $target = $dbByEmail[$email];
            $matchedTargets[(int) $target['id']] = $target;
        }
        if ($phone !== null && isset($dbByPhone[$phone])) {
            $target = $dbByPhone[$phone];
            $matchedTargets[(int) $target['id']] = $target;
        }

        if (count($matchedTargets) > 1) {
            $rowErrors[] = 'Dòng dữ liệu trùng với nhiều khách hàng khác nhau trong hệ thống.';
        } elseif (count($matchedTargets) === 1) {
            $target = reset($matchedTargets);
            $targetId = (int) $target['id'];

            if (isset($seenDbTarget[$targetId])) {
                $rowErrors[] = "Trùng khách hàng ({$target['code']}) với dòng {$seenDbTarget[$targetId]} trong tệp.";
            } else {
                $status = 'duplicate';
                $action = $onDuplicate === 'update' ? 'update' : 'skip';
                $duplicateOf = [
                    'id'   => $targetId,
                    'code' => (string) $target['code'],
                    'name' => (string) $target['name'],
                ];
                $seenDbTarget[$targetId] = $line;
                $duplicateCount++;
            }
        } else {
            $status = 'valid';
            $action = 'insert';
            $validCount++;
        }
    }

    if ($rowErrors !== []) {
        $errorCount++;
    } else {
        if ($codeKey !== '') {
            $seenCode[$codeKey] = $line;
        }
        if ($email !== '') {
            $seenEmail[$email] = $line;
        }
        if ($phone !== null) {
            $seenPhone[$phone] = $line;
        }
    }

    $rows[] = [
        'line'          => $line,
        'code'          => $codeRaw !== '' ? $codeRaw : null,
        'name'          => $name,
        'customer_type' => $customerType ?? 1,
        'type_display'  => $typeRaw !== '' ? $typeRaw : 'lead',
        'email'         => $email !== '' ? $email : null,
        'phone'         => $phone ?? ($phoneRaw !== '' ? $phoneRaw : null),
        'facebook_url'  => $facebookRaw !== '' ? $facebookRaw : null,
        'note'          => $note !== '' ? $note : null,
        'status'        => $status,
        'action'        => $action,
        'duplicate_of'  => $duplicateOf,
        'errors'        => $rowErrors,
    ];
}

$willInsert = $validCount;
$willUpdate = $onDuplicate === 'update' ? $duplicateCount : 0;
$willSkip = $onDuplicate === 'skip' ? $duplicateCount : 0;

$preview = [
    'user_id'      => $uid,
    'filename'     => $originalName,
    'on_duplicate' => $onDuplicate,
    'summary'      => [
        'total'       => count($rows),
        'valid'       => $validCount,
        'duplicate'   => $duplicateCount,
        'error'       => $errorCount,
        'importable'  => $willInsert + $willUpdate,
        'will_insert' => $willInsert,
        'will_update' => $willUpdate,
        'will_skip'   => $willSkip,
    ],
    'rows' => $rows,
];

$_SESSION['import_preview'] = $preview;

jsonSuccess([
    'filename'     => $preview['filename'],
    'on_duplicate' => $preview['on_duplicate'],
    'summary'      => $preview['summary'],
    'rows'         => $preview['rows'],
], 'Kiểm tra dữ liệu hoàn tất.');
