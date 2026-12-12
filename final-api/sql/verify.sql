-- Run ONLY in a disposable database named crm_no3_task01a_test* after seed.sql.
-- Routines are test helpers, not part of the application's five-table model.
-- CLI must stop on errors (do not use mysql --force).
DELIMITER $$
CREATE PROCEDURE task01a_assert(IN ok BOOLEAN, IN label_text VARCHAR(128))
BEGIN
    IF ok IS NULL OR NOT ok THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = label_text;
    END IF;
    SELECT CONCAT('PASS: ', label_text) AS result;
END$$

CREATE PROCEDURE task01a_reject(IN statement_text TEXT, IN expected_errno INT)
BEGIN
    DECLARE actual_errno INT DEFAULT 0;
    SET @task01a_stmt = statement_text;
    PREPARE task01a_prepared FROM @task01a_stmt;
    BEGIN
        DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
            GET DIAGNOSTICS CONDITION 1 actual_errno = MYSQL_ERRNO;
        EXECUTE task01a_prepared;
    END;
    DEALLOCATE PREPARE task01a_prepared;
    CALL task01a_assert(actual_errno = expected_errno
        OR (expected_errno = 4025 AND actual_errno = 3819),
        LEFT(CONCAT('reject errno ', expected_errno, ': ', statement_text), 128));
END$$

CREATE PROCEDURE task01a_verify()
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;
    CALL task01a_assert(DATABASE() LIKE 'crm\_no3\_task01a\_test%', 'disposable test database guard');
    CALL task01a_assert(@@foreign_key_checks = 1, 'foreign key checks enabled');
    START TRANSACTION;
    CALL task01a_assert((SELECT COUNT(*) FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE') = 5, 'exactly five tables');
    CALL task01a_assert((SELECT COUNT(*) FROM admins) = 1, 'one admin');
    CALL task01a_assert((SELECT CHAR_LENGTH(password) FROM admins WHERE id=1) = 60,
        'admin bcrypt fits specified VARCHAR(64)');
    CALL task01a_assert((SELECT COUNT(*) FROM users) = 4, 'four users');
    CALL task01a_assert((SELECT COUNT(*) FROM customers) = 7, 'seven customers');
    CALL task01a_assert((SELECT COUNT(*) FROM customer_activities) = 5, 'five activities');
    CALL task01a_assert((SELECT COUNT(*) FROM orders) = 8, 'eight orders');
    CALL task01a_assert((SELECT COUNT(DISTINCT status) FROM users) = 3, 'all user statuses');
    CALL task01a_assert((SELECT COUNT(*) FROM users WHERE status = 1 AND reset_requested = 1) = 1,
        'active user requesting reset');
    CALL task01a_assert((SELECT COUNT(*) FROM users WHERE status = 0 AND CHAR_LENGTH(activation_token) = 64
        AND token_expired > NOW()) = 1, 'pending activation with unexpired token');
    CALL task01a_assert((SELECT COUNT(DISTINCT payment_status) FROM orders WHERE user_id = 1) = 4,
        'tenant one has all payment statuses');
    CALL task01a_assert((SELECT COUNT(DISTINCT DATE_FORMAT(order_date, '%Y-%m')) FROM orders
        WHERE user_id = 1) = 6, 'six months of orders');
    CALL task01a_assert((SELECT COUNT(*) FROM orders WHERE order_date > CURDATE()) = 0,
        'seed order dates are not in the future');
    CALL task01a_assert((SELECT COUNT(*) FROM customer_activities WHERE activity_at > NOW()) = 0,
        'seed activity times are not in the future');
    CALL task01a_assert((SELECT COUNT(*) FROM customers WHERE
        (customer_type=1 AND converted_at IS NOT NULL)
        OR (customer_type=2 AND (converted_at IS NULL OR converted_at < created OR converted_at > NOW()))) = 0,
        'seed conversion dates agree with type and creation time');
    CALL task01a_assert((SELECT SUM(total_amount) FROM orders WHERE user_id = 1 AND payment_status <> 4)
        = 13100000, 'tenant one revenue excludes cancelled order');
    CALL task01a_assert((SELECT SUM(paid_amount) FROM orders WHERE user_id = 1) = 9600000,
        'tenant one collected amount');
    CALL task01a_assert((SELECT SUM(total_amount-paid_amount) FROM orders
        WHERE user_id = 1 AND payment_status IN (1, 2)) = 3500000, 'tenant one outstanding debt');
    CALL task01a_assert((SELECT SUM(total_amount) FROM orders WHERE user_id = 2 AND payment_status <> 4)
        = 9000000, 'tenant two independent revenue');
    CALL task01a_assert((SELECT COUNT(*) FROM customers WHERE user_id = 1 AND next_contact_at < CURDATE())
        = 2, 'two overdue customers in tenant one');
    CALL task01a_assert((SELECT COUNT(*) FROM customer_activities a LEFT JOIN customers c
        ON c.id = a.customer_id AND c.user_id = a.user_id WHERE c.id IS NULL) = 0, 'no orphan or cross-owner activities');
    CALL task01a_assert((SELECT COUNT(*) FROM orders o LEFT JOIN customers c
        ON c.id = o.customer_id AND c.user_id = o.user_id WHERE c.id IS NULL) = 0, 'no orphan or cross-owner orders');
    CALL task01a_assert((SELECT COUNT(*) FROM customers c WHERE NOT (c.next_contact_at <=>
        (SELECT a.next_contact_at FROM customer_activities a WHERE a.user_id = c.user_id
         AND a.customer_id = c.id ORDER BY a.activity_at DESC, a.id DESC LIMIT 1))) = 0,
        'cached next contact equals latest activity including NULL');
    CALL task01a_assert((SELECT COUNT(*) FROM customers c JOIN orders o
        ON o.user_id = c.user_id AND o.customer_id = c.id
        WHERE o.payment_status <> 4 AND (c.customer_type <> 2 OR c.converted_at IS NULL)) = 0,
        'all non-cancelled orders belong to converted customers');
    CALL task01a_assert((SELECT customer_type FROM customers WHERE id = 2) = 1,
        'cancelled-only customer remains Lead');
    CALL task01a_assert((SELECT COUNT(*) FROM customers WHERE user_id = 1 AND email IS NULL) = 2,
        'multiple NULL emails permitted within owner');
    CALL task01a_assert((SELECT COUNT(*) FROM customers WHERE user_id = 1 AND phone IS NULL) = 3,
        'multiple NULL phones permitted within owner');
    CALL task01a_assert((SELECT COUNT(*) FROM customers WHERE code = 'KH00001'
        AND email = 'alpha@example.test' AND phone = '0000000001') = 2, 'identifiers reused across owners');

    CALL task01a_reject('UPDATE customers SET code = ''KH00001'' WHERE id = 2', 1062);
    CALL task01a_reject('UPDATE customers SET email = ''alpha@example.test'' WHERE id = 2', 1062);
    CALL task01a_reject('UPDATE customers SET phone = ''0000000001'' WHERE id = 2', 1062);
    CALL task01a_reject('UPDATE orders SET order_code = ''DH000001'' WHERE id = 2', 1062);
    CALL task01a_reject('UPDATE users SET email = ''seller.one@example.test'' WHERE id = 2', 1062);
    CALL task01a_reject('INSERT INTO admins (login_id,password) VALUES (''admin001'',''test'')', 1062);
    CALL task01a_reject('UPDATE orders SET customer_id = 5 WHERE id = 1', 1452);
    CALL task01a_reject('UPDATE orders SET user_id = 2 WHERE id = 3', 1452);
    CALL task01a_reject('UPDATE customer_activities SET customer_id = 5 WHERE id = 1', 1452);
    CALL task01a_reject('UPDATE customer_activities SET user_id = 2 WHERE id = 1', 1452);
    CALL task01a_reject('INSERT INTO orders (user_id,customer_id,order_code,order_date,product_name,quantity,unit_price,total_amount) VALUES (1,5,''REVIEW-CROSS'',CURDATE(),''Cross owner'',1,1,1)', 1452);
    CALL task01a_reject('INSERT INTO customer_activities (user_id,customer_id,activity_type,activity_at,content) VALUES (1,5,1,NOW(),''Cross owner'')', 1452);
    CALL task01a_reject('UPDATE orders SET customer_id = NULL WHERE id = 1', 1048);
    CALL task01a_reject('UPDATE customer_activities SET user_id = NULL WHERE id = 1', 1048);
    CALL task01a_reject('UPDATE customers SET user_id = 999999 WHERE id = 4', 1452);
    CALL task01a_reject('UPDATE orders SET customer_id = 999999 WHERE id = 1', 1452);
    CALL task01a_reject('UPDATE customer_activities SET customer_id = 999999 WHERE id = 1', 1452);
    CALL task01a_reject('DELETE FROM users WHERE id = 1', 1451);
    CALL task01a_reject('DELETE FROM customers WHERE id = 2', 1451);
    CALL task01a_reject('UPDATE customers SET user_id = 2 WHERE id = 3', 1451);
    CALL task01a_reject('UPDATE customers SET email = '''' WHERE id = 4', 4025);
    CALL task01a_reject('UPDATE customers SET phone = '''' WHERE id = 4', 4025);
    CALL task01a_reject('UPDATE customers SET facebook_url = NULL WHERE id = 4', 4025);
    CALL task01a_reject('UPDATE users SET status = 3 WHERE id = 1', 4025);
    CALL task01a_reject('UPDATE admins SET actived_flag = 2 WHERE id = 1', 4025);
    CALL task01a_reject('UPDATE users SET reset_requested = 2 WHERE id = 1', 4025);
    CALL task01a_reject('UPDATE customers SET customer_type = 3 WHERE id = 4', 4025);
    CALL task01a_reject('UPDATE customer_activities SET activity_type = 6 WHERE id = 1', 4025);
    CALL task01a_reject('UPDATE customer_activities SET next_contact_at = activity_at WHERE id = 1', 4025);
    CALL task01a_reject('UPDATE orders SET quantity = 0 WHERE id = 6', 4025);
    CALL task01a_reject('UPDATE orders SET quantity = 100001 WHERE id = 6', 4025);
    CALL task01a_reject('UPDATE orders SET unit_price = -1 WHERE id = 6', 4025);
    CALL task01a_reject('UPDATE orders SET unit_price = 1000000001 WHERE id = 6', 4025);
    CALL task01a_reject('UPDATE orders SET total_amount = 1 WHERE id = 6', 4025);
    CALL task01a_reject('UPDATE orders SET quantity=100000,unit_price=1000000000,total_amount=100000000000000 WHERE id=5', 4025);
    CALL task01a_reject('UPDATE orders SET paid_amount = 1 WHERE id = 5', 4025);
    CALL task01a_reject('UPDATE orders SET paid_amount = 1 WHERE id = 3', 4025);
    CALL task01a_reject('UPDATE orders SET paid_amount = 0 WHERE id = 2', 4025);
    CALL task01a_reject('UPDATE orders SET paid_amount = total_amount WHERE id = 2', 4025);
    CALL task01a_reject('UPDATE orders SET paid_amount = 1 WHERE id = 1', 4025);
    CALL task01a_reject('UPDATE orders SET payment_status = 5 WHERE id = 5', 4025);

    UPDATE orders SET quantity=1000,unit_price=999999999,total_amount=999999999000 WHERE id=5;
    CALL task01a_assert((SELECT total_amount FROM orders WHERE id=5) = 999999999000,
        'large exact decimal amount accepted');
    UPDATE users SET status=1,activation_token='',token_expired=NULL WHERE id=3;
    CALL task01a_assert((SELECT COUNT(*) FROM users WHERE activation_token='') = 4,
        'activation clears token to empty string without UNIQUE collision');
    INSERT INTO customer_activities (user_id,customer_id,activity_type,activity_at,content)
        VALUES (1,4,1,NOW(),'Temporary cascade fixture');
    DELETE FROM customers WHERE id=4;
    CALL task01a_assert((SELECT COUNT(*) FROM customer_activities WHERE user_id=1 AND customer_id=4)=0,
        'customer without orders deletes with cascading activities');
    DELETE FROM users WHERE id=3;
    CALL task01a_assert((SELECT COUNT(*) FROM users WHERE id=3)=0, 'user without customers can be deleted');
    DELETE FROM orders WHERE id=4 OR id=6;
    CALL task01a_assert((SELECT customer_type FROM customers WHERE id=3)=2,
        'deleting all orders does not revert conversion');
    ROLLBACK;
    CALL task01a_assert((SELECT COUNT(*) FROM customers)=7 AND (SELECT COUNT(*) FROM orders)=8
        AND (SELECT COUNT(*) FROM customer_activities)=5 AND (SELECT COUNT(*) FROM users)=4,
        'test mutations rolled back');
    CALL task01a_assert((SELECT total_amount FROM orders WHERE id=5)=1500000
        AND (SELECT status FROM users WHERE id=3)=0
        AND (SELECT customer_type FROM customers WHERE id=3)=2,
        'rollback restored modified values as well as counts');
END$$
DELIMITER ;
CALL task01a_verify();
DROP PROCEDURE task01a_verify;
DROP PROCEDURE task01a_reject;
DROP PROCEDURE task01a_assert;
