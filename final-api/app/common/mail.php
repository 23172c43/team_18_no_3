<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

/**
 * Gửi 1 email HTML. Thất bại thì ném RuntimeException (dùng cho rollBack ở nơi gọi).
 *
 * MAIL_DRIVER=log  -> ghi ra final-api/batch/log/mail.log thay vì gửi thật (khuyến nghị khi dev)
 * MAIL_DRIVER=smtp -> gửi thật qua PHPMailer (cần chạy composer install để có vendor/)
 */
function sendMail(string $to, string $toName, string $subject, string $htmlBody): void
{
    if (env('MAIL_DRIVER', 'smtp') === 'log') {
        $dir = dirname(__DIR__, 2) . '/batch/log';

        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }

        $line = sprintf(
            "[%s] TO=%s <%s> SUBJECT=%s\n%s\n%s\n",
            date('Y-m-d H:i:s'),
            $toName,
            $to,
            $subject,
            $htmlBody,
            str_repeat('-', 60)
        );

        // Không nuốt lỗi: thư mục có thể không ghi được (vd. Apache chạy user
        // daemon còn thư mục thuộc user khác). Ghi được hay không phải phản ánh
        // đúng cho nơi gọi, vì đặc tả bắt buộc rollBack khi gửi mail thất bại.
        $target = $dir . '/mail.log';
        $written = @file_put_contents($target, $line, FILE_APPEND | LOCK_EX);

        if ($written === false) {
            $error = '[MAIL] Không ghi được ' . $target . '. Hãy cấp quyền ghi cho user chạy PHP (vd. sudo chmod 777 final-api/batch/log) hoặc đổi LOG_MAIL_PATH trong .env.';
            error_log($error);

            throw new RuntimeException($error);
        }

        return;
    }

    $autoload = dirname(__DIR__, 2) . '/vendor/autoload.php';

    if (!is_file($autoload)) {
        throw new RuntimeException('Thiếu vendor/autoload.php - hãy chạy composer install trong final-api/.');
    }

    require_once $autoload;

    $mail = new PHPMailer\PHPMailer\PHPMailer(true);
    $mail->isSMTP();
    $mail->Host       = env('MAIL_HOST', 'smtp.gmail.com');
    $mail->Port       = (int) env('MAIL_PORT', '587');
    $mail->SMTPAuth   = true;
    $mail->Username   = env('MAIL_USERNAME', '');
    $mail->Password   = env('MAIL_PASSWORD', '');
    $mail->SMTPSecure = env('MAIL_ENCRYPTION', 'tls') === 'ssl'
        ? PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS
        : PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
    $mail->CharSet    = 'UTF-8';

    $mail->setFrom(
        env('MAIL_FROM', 'no-reply@example.com'),
        env('MAIL_FROM_NAME', 'Quản lý khách hàng (CRM)')
    );

    $mail->addAddress($to, $toName);
    $mail->isHTML(true);
    $mail->Subject = $subject;
    $mail->Body    = $htmlBody;
    $mail->AltBody = strip_tags(str_replace(['<br>', '<br/>', '</p>'], "\n", $htmlBody));

    try {
        $mail->send();
    } catch (Throwable $e) {
        error_log('[MAIL] ' . $e->getMessage());
        throw new RuntimeException('Không gửi được email.', 0, $e);
    }
}
