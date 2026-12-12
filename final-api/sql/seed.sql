-- TASK 01A: fictional local demo data, NOT production credentials.
-- Import schema.sql first into a NEW EMPTY database (see TESTING.md).
-- User demo password: DemoCrm2026 (all four users).
-- Generated with PHP password_hash('DemoCrm2026', PASSWORD_BCRYPT).
-- Admin demo: admin001 / DemoAdmin2026.
-- Team lead confirmed password_hash()/password_verify() for admins on 2026-12-12.
-- Explicit PASSWORD_BCRYPT produces 60 chars, fitting admins.password VARCHAR(64).
-- User passwords retain VARCHAR(255) as specified; do not shrink that column.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET SESSION time_zone = '+07:00';
SET @demo_now = NOW();
SET @demo_month = CAST(DATE_FORMAT(@demo_now, '%Y-%m-01') AS DATE);
SET @demo_user_hash = '$2y$10$s6tQaqhB47o9of.Gk65kZOd9yjKLwzridBwKQ2iTiUN/kHOvScBdi';
SET @demo_admin_hash = '$2y$10$opMImyJd61Uz/t6pDvlgzOMjq8vHzlXzHYx7nVnmvT6/.NNfUJ3qK';

-- A plain START TRANSACTION ... COMMIT is insufficient when an importer keeps
-- executing after a failed INSERT. This handler rolls back before rethrowing.
-- Importer needs CREATE ROUTINE / EXECUTE / ALTER ROUTINE on the clean database.
DELIMITER $$
CREATE PROCEDURE task01a_seed()
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;
    START TRANSACTION;

    INSERT INTO admins (id, login_id, password, actived_flag, reset_password_token)
    VALUES (1, 'admin001', @demo_admin_hash, 1, NULL);

    INSERT INTO users
        (id, email, password, name, avatar, status, activation_token, token_expired,
         last_login, reset_requested, reset_requested_at, created)
    VALUES
        (1, 'seller.one@example.test', @demo_user_hash, 'Demo Seller One', '', 1,
         '', NULL, @demo_now - INTERVAL 1 DAY, 0, NULL, @demo_month - INTERVAL 8 MONTH),
        (2, 'seller.two@example.test', @demo_user_hash, 'Demo Seller Two', '', 1,
         '', NULL, @demo_now - INTERVAL 2 DAY, 1, @demo_now - INTERVAL 1 HOUR,
         @demo_month - INTERVAL 7 MONTH),
        (3, 'pending@example.test', @demo_user_hash, 'Demo Pending', '', 0,
         '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
         @demo_now + INTERVAL 23 HOUR, NULL, 0, NULL, @demo_now - INTERVAL 1 HOUR),
        (4, 'locked@example.test', @demo_user_hash, 'Demo Locked', '', 2,
         '', NULL, @demo_now - INTERVAL 3 DAY, 0, NULL, @demo_month - INTERVAL 6 MONTH);

    -- Two tenants deliberately reuse codes, email and phone: valid SaaS isolation.
    -- Phone values are synthetic fixtures; email domains are reserved for testing.
    INSERT INTO customers
        (id, user_id, code, name, customer_type, email, phone, facebook_url, note,
         next_contact_at, converted_at, created)
    VALUES
        (1, 1, 'KH00001', 'Demo Studio Alpha', 2, 'alpha@example.test', '0000000001', NULL,
         'Converted by first non-cancelled order.', @demo_now - INTERVAL 3 DAY,
         @demo_month - INTERVAL 5 MONTH, @demo_month - INTERVAL 6 MONTH),
        (2, 1, 'KH00002', 'Demo Lead Email', 1, 'lead@example.test', NULL, NULL,
         'Lead with only a cancelled order; overdue follow-up.', @demo_now - INTERVAL 1 DAY,
         NULL, @demo_month - INTERVAL 4 MONTH),
        (3, 1, 'KH00003', 'Demo Shop Beta', 2, NULL, '0000000003', NULL,
         'Phone-only customer; fully paid.', NULL, @demo_month - INTERVAL 2 MONTH,
         @demo_month - INTERVAL 3 MONTH),
        (4, 1, 'KH00004', 'Demo Lead Social', 1, NULL, NULL,
         'https://facebook.com/example', 'Social-only lead; no orders.', NULL, NULL,
         @demo_month - INTERVAL 1 MONTH),
        (5, 2, 'KH00001', 'Demo Tenant Two Alpha', 2, 'alpha@example.test', '0000000001', NULL,
         'Same identifiers as tenant one; independent owner.', @demo_now - INTERVAL 2 DAY,
         @demo_month - INTERVAL 3 MONTH, @demo_month - INTERVAL 5 MONTH),
        (6, 2, 'KH00002', 'Demo Tenant Two Lead', 1, NULL, NULL,
         'https://facebook.com/example', 'Second social-only lead.', NULL, NULL,
         @demo_month - INTERVAL 1 MONTH),
        (7, 1, 'KH00005', 'Demo Manual Customer', 2, 'manual@example.test', NULL, NULL,
         'Manually marked customer; no orders required by No7.', NULL,
         @demo_month, @demo_month);

    INSERT INTO customer_activities
        (id, user_id, customer_id, activity_type, activity_at, content, next_contact_at, created)
    VALUES
        (1, 1, 1, 1, @demo_now - INTERVAL 20 DAY, 'Demo initial call.',
         @demo_now - INTERVAL 12 DAY, @demo_now - INTERVAL 20 DAY),
        (2, 1, 1, 2, @demo_now - INTERVAL 10 DAY, 'Demo meeting; latest appointment is overdue.',
         @demo_now - INTERVAL 3 DAY, @demo_now - INTERVAL 10 DAY),
        (3, 1, 2, 3, @demo_now - INTERVAL 5 DAY, 'Demo message; lead still considering.',
         @demo_now - INTERVAL 1 DAY, @demo_now - INTERVAL 5 DAY),
        (4, 1, 3, 4, @demo_now - INTERVAL 4 DAY, 'Demo thank-you email; no next appointment.',
         NULL, @demo_now - INTERVAL 4 DAY),
        (5, 2, 5, 5, @demo_now - INTERVAL 6 DAY, 'Demo tenant-two follow-up.',
         @demo_now - INTERVAL 2 DAY, @demo_now - INTERVAL 6 DAY);

    INSERT INTO orders
        (id, user_id, customer_id, order_code, order_date, product_name, quantity,
         unit_price, total_amount, payment_status, paid_amount, note, created)
    VALUES
        (1, 1, 1, 'DH000001', @demo_month - INTERVAL 5 MONTH, 'Demo website package',
         2, 2500000, 5000000, 3, 5000000, NULL, @demo_month - INTERVAL 5 MONTH),
        (2, 1, 1, 'DH000002', @demo_month - INTERVAL 4 MONTH, 'Demo support package',
         3, 1000000, 3000000, 2, 1000000, 'Outstanding: 2000000.', @demo_month - INTERVAL 4 MONTH),
        (3, 1, 2, 'DH000003', @demo_month - INTERVAL 3 MONTH, 'Demo cancelled design',
         1, 900000, 900000, 4, 0, 'Excluded from revenue; customer remains Lead.',
         @demo_month - INTERVAL 3 MONTH),
        (4, 1, 3, 'DH000004', @demo_month - INTERVAL 2 MONTH, 'Demo annual service',
         1, 3600000, 3600000, 3, 3600000, NULL, @demo_month - INTERVAL 2 MONTH),
        (5, 1, 1, 'DH000005', @demo_month - INTERVAL 1 MONTH, 'Demo training',
         2, 750000, 1500000, 1, 0, 'Outstanding: 1500000.', @demo_month - INTERVAL 1 MONTH),
        (6, 1, 3, 'DH000006', @demo_month, 'Demo free consultation',
         1, 0, 0, 3, 0, 'Valid zero-value fully paid order.', @demo_month),
        (7, 2, 5, 'DH000001', @demo_month - INTERVAL 3 MONTH, 'Demo tenant-two website',
         1, 7000000, 7000000, 3, 7000000, NULL, @demo_month - INTERVAL 3 MONTH),
        (8, 2, 5, 'DH000002', @demo_month - INTERVAL 1 MONTH, 'Demo tenant-two support',
         1, 2000000, 2000000, 2, 500000, 'Outstanding: 1500000.', @demo_month - INTERVAL 1 MONTH);

    COMMIT;
END$$
DELIMITER ;
CALL task01a_seed();
DROP PROCEDURE task01a_seed;

