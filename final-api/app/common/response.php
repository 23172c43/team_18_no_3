<?php
declare(strict_types=1);

/**
 * Chuẩn JSON phản hồi dùng chung cho toàn bộ API.
 *   Thành công: { "success": true,  "message": "", "data": ... }
 *   Lỗi      : { "success": false, "message": "...", "errors": { "field": "..." } }
 *
 * Lưu ý: các file chỉ chứa PHP KHÔNG được có thẻ ?> đóng ở cuối,
 * tránh in ra khoảng trắng trước JSON (React sẽ báo "Unexpected token <").
 */

/** In JSON rồi dừng hẳn request. */
function jsonOut(array $payload, int $status = 200): void
{
    if (!headers_sent()) {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
    }

    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function jsonSuccess(mixed $data = null, string $message = ''): void
{
    jsonOut([
        'success' => true,
        'message' => $message,
        'data'    => $data,
    ]);
}

function jsonError(string $message, int $status = 400, array $errors = []): void
{
    $payload = [
        'success' => false,
        'message' => $message,
    ];

    if ($errors !== []) {
        $payload['errors'] = $errors;
    }

    jsonOut($payload, $status);
}

/**
 * Lỗi validate từng trường, ví dụ: ['email' => 'Email đã được đăng ký.']
 * Luôn trả HTTP 422 để phía React đọc được err.errors.
 */
function jsonValidation(array $errors, string $message = 'Dữ liệu không hợp lệ.'): void
{
    jsonError($message, 422, $errors);
}

/**
 * Đọc input của request: gộp $_POST (FormData) và JSON body.
 * php://input chỉ đọc được 1 lần nên kết quả được cache trong static.
 */
function requestInput(): array
{
    static $data = null;

    if ($data !== null) {
        return $data;
    }

    $data = $_POST;

    $raw = file_get_contents('php://input');
    if ($raw !== false && $raw !== '') {
        $json = json_decode($raw, true);
        if (is_array($json)) {
            $data = array_merge($data, $json);
        }
    }

    return $data;
}

function input(string $key, mixed $default = null): mixed
{
    return requestInput()[$key] ?? $default;
}

/** Chặn method không hợp lệ: requireMethod('POST'). */
function requireMethod(string ...$allowed): void
{
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if (!in_array($method, $allowed, true)) {
        if (!headers_sent()) {
            header('Allow: ' . implode(', ', $allowed));
        }
        jsonError('Phương thức không được hỗ trợ.', 405);
    }
}
