-- CRM No3 / TASK 01A. Import only into a NEW, EMPTY database; see TESTING.md.
-- No DROP, TRUNCATE, CREATE DATABASE or disabled foreign-key checks.
-- Target: XAMPP MariaDB 10.4+ / MySQL 8.0.16+ (enforced CHECK constraints).
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET SESSION time_zone = '+07:00';

CREATE TABLE admins (
    id INT(10) NOT NULL AUTO_INCREMENT,
    login_id VARCHAR(20) NOT NULL,
    -- Confirmed by team lead: PHP bcrypt (60 chars), verified with password_verify().
    password VARCHAR(64) NOT NULL,
    actived_flag INT(1) NOT NULL DEFAULT 1,
    reset_password_token VARCHAR(100) DEFAULT NULL,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_admins_login_id (login_id),
    CONSTRAINT ck_admins_active CHECK (actived_flag IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE users (
    id INT(10) NOT NULL AUTO_INCREMENT,
    email VARCHAR(100) NOT NULL,
    password VARCHAR(255) NOT NULL,
    name VARCHAR(50) NOT NULL,
    avatar VARCHAR(250) NOT NULL DEFAULT '',
    status INT(1) NOT NULL DEFAULT 0,
    activation_token VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
    token_expired DATETIME DEFAULT NULL,
    last_login DATETIME DEFAULT NULL,
    reset_requested INT(1) NOT NULL DEFAULT 0,
    reset_requested_at DATETIME DEFAULT NULL,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    -- Non-unique: activation explicitly clears tokens to '' in No4.
    KEY ix_users_activation (activation_token, status),
    KEY ix_users_status_created (status, created),
    KEY ix_users_reset_created (reset_requested, created),
    CONSTRAINT ck_users_status CHECK (status IN (0, 1, 2)),
    CONSTRAINT ck_users_reset CHECK (reset_requested IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE customers (
    id INT(10) NOT NULL AUTO_INCREMENT,
    user_id INT(10) NOT NULL,
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    customer_type INT(1) NOT NULL DEFAULT 1,
    email VARCHAR(100) DEFAULT NULL,
    phone VARCHAR(11) DEFAULT NULL,
    facebook_url VARCHAR(255) DEFAULT NULL,
    note TEXT DEFAULT NULL,
    next_contact_at DATETIME DEFAULT NULL,
    converted_at DATETIME DEFAULT NULL,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_customers_user_id (user_id, id),
    UNIQUE KEY uq_customers_code (user_id, code),
    UNIQUE KEY uq_customers_email (user_id, email),
    UNIQUE KEY uq_customers_phone (user_id, phone),
    KEY ix_customers_contact (user_id, next_contact_at),
    KEY ix_customers_created (user_id, created),
    KEY ix_customers_converted (user_id, converted_at),
    KEY ix_customers_type (user_id, customer_type),
    CONSTRAINT fk_customers_user FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_customers_type CHECK (customer_type IN (1, 2)),
    -- API normalizes omitted contacts to NULL, never an empty unique identifier.
    CONSTRAINT ck_customers_email CHECK (email IS NULL OR CHAR_LENGTH(TRIM(email)) > 0),
    CONSTRAINT ck_customers_phone CHECK (phone IS NULL OR phone REGEXP '^0[0-9]{9,10}$'),
    CONSTRAINT ck_customers_contact CHECK (
        email IS NOT NULL OR phone IS NOT NULL OR COALESCE(CHAR_LENGTH(TRIM(facebook_url)), 0) > 0
    ),
    CONSTRAINT ck_customers_note CHECK (note IS NULL OR CHAR_LENGTH(note) <= 1000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE customer_activities (
    id INT(10) NOT NULL AUTO_INCREMENT,
    user_id INT(10) NOT NULL,
    customer_id INT(10) NOT NULL,
    activity_type INT(1) NOT NULL,
    activity_at DATETIME NOT NULL,
    content VARCHAR(1000) NOT NULL,
    next_contact_at DATETIME DEFAULT NULL,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY ix_activities_latest (user_id, customer_id, activity_at, id),
    CONSTRAINT fk_activities_user FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_activities_customer FOREIGN KEY (user_id, customer_id)
        REFERENCES customers (user_id, id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT ck_activities_type CHECK (activity_type BETWEEN 1 AND 5),
    CONSTRAINT ck_activities_next CHECK (next_contact_at IS NULL OR next_contact_at > activity_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE orders (
    id INT(10) NOT NULL AUTO_INCREMENT,
    user_id INT(10) NOT NULL,
    customer_id INT(10) NOT NULL,
    order_code VARCHAR(20) NOT NULL,
    order_date DATE NOT NULL,
    product_name VARCHAR(200) NOT NULL,
    quantity INT(6) NOT NULL,
    unit_price DECIMAL(12,0) NOT NULL,
    total_amount DECIMAL(15,0) NOT NULL,
    payment_status INT(1) NOT NULL DEFAULT 1,
    paid_amount DECIMAL(15,0) NOT NULL DEFAULT 0,
    note TEXT DEFAULT NULL,
    updated DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_orders_code (user_id, order_code),
    KEY ix_orders_customer (user_id, customer_id),
    KEY ix_orders_date (user_id, order_date, id),
    KEY ix_orders_payment_date (user_id, payment_status, order_date, id),
    CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_orders_customer FOREIGN KEY (user_id, customer_id)
        REFERENCES customers (user_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_orders_quantity CHECK (quantity BETWEEN 1 AND 100000),
    CONSTRAINT ck_orders_unit_price CHECK (unit_price BETWEEN 0 AND 1000000000),
    CONSTRAINT ck_orders_total CHECK (
        total_amount = quantity * unit_price AND total_amount BETWEEN 0 AND 999999999999
    ),
    CONSTRAINT ck_orders_payment CHECK (
        (payment_status IN (1, 4) AND paid_amount = 0)
        OR (payment_status = 2 AND paid_amount > 0 AND paid_amount < total_amount)
        OR (payment_status = 3 AND paid_amount = total_amount)
    ),
    CONSTRAINT ck_orders_note CHECK (note IS NULL OR CHAR_LENGTH(note) <= 1000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Application transactions own Lead conversion and the cached next_contact_at.
-- APIs must still validate input, normalize contacts, check dates against today,
-- and scope every query to the session user_id. Constraints do not replace auth.

