-- Food Ordering 004: schema. Idempotent: safe to run many times.
-- Every table name carries the owner code 004 (course rule).
-- Touches ONLY *_004_tb tables (the remote database is shared).

CREATE TABLE IF NOT EXISTS category_004_tb (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug        VARCHAR(40)  NOT NULL,
  name        VARCHAR(60)  NOT NULL,
  sort_order  SMALLINT     NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_category_004_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS food_004_tb (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug          VARCHAR(60)  NOT NULL,
  category_id   INT UNSIGNED NOT NULL,
  name          VARCHAR(80)  NOT NULL,
  description   VARCHAR(200) NOT NULL DEFAULT '',
  price_satang  INT UNSIGNED NOT NULL,
  image_path    VARCHAR(200) NOT NULL,
  is_available  TINYINT(1)   NOT NULL DEFAULT 1,
  sort_order    SMALLINT     NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_food_004_slug (slug),
  KEY ix_food_004_category (category_id),
  CONSTRAINT fk_food_004_category FOREIGN KEY (category_id) REFERENCES category_004_tb (id),
  CONSTRAINT ck_food_004_price CHECK (price_satang > 0 AND price_satang <= 10000000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Daily queue counter: gapless, unique queue numbers under concurrency.
CREATE TABLE IF NOT EXISTS order_counter_004_tb (
  order_date  DATE         NOT NULL,
  last_seq    INT UNSIGNED NOT NULL,
  PRIMARY KEY (order_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_004_tb (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_date       DATE         NOT NULL,
  queue_seq        INT UNSIGNED NOT NULL,
  order_no         VARCHAR(10)  NOT NULL,
  customer_name    VARCHAR(40)  NOT NULL,
  total_satang     INT UNSIGNED NOT NULL,
  status           ENUM('Pending','Preparing','Ready','Completed') NOT NULL DEFAULT 'Pending',
  order_type       ENUM('DineIn','Takeaway') NOT NULL DEFAULT 'DineIn',
  tracking_token   CHAR(43)     NOT NULL,
  idempotency_key  CHAR(36)     NOT NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  preparing_at     DATETIME(3)  NULL,
  ready_at         DATETIME(3)  NULL,
  completed_at     DATETIME(3)  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_order_004_queue (order_date, queue_seq),
  UNIQUE KEY uq_order_004_token (tracking_token),
  UNIQUE KEY uq_order_004_idem (idempotency_key),
  KEY ix_order_004_status (status, created_at),
  CONSTRAINT ck_order_004_total CHECK (total_satang > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_item_004_tb (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id           BIGINT UNSIGNED NOT NULL,
  food_id            INT UNSIGNED NOT NULL,
  food_name          VARCHAR(80)  NOT NULL,
  unit_price_satang  INT UNSIGNED NOT NULL,
  qty                SMALLINT UNSIGNED NOT NULL,
  line_total_satang  INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY ix_order_item_004_order (order_id),
  CONSTRAINT fk_order_item_004_order FOREIGN KEY (order_id) REFERENCES order_004_tb (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_item_004_food FOREIGN KEY (food_id) REFERENCES food_004_tb (id),
  CONSTRAINT ck_order_item_004_qty CHECK (qty BETWEEN 1 AND 20),
  CONSTRAINT ck_order_item_004_line CHECK (line_total_satang = unit_price_satang * qty)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_status_log_004_tb (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id     BIGINT UNSIGNED NOT NULL,
  from_status  ENUM('Pending','Preparing','Ready','Completed') NULL,
  to_status    ENUM('Pending','Preparing','Ready','Completed') NOT NULL,
  changed_by   VARCHAR(40)  NOT NULL,
  changed_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_status_log_004_order (order_id),
  CONSTRAINT fk_status_log_004_order FOREIGN KEY (order_id) REFERENCES order_004_tb (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vendor_004_tb (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username       VARCHAR(40)  NOT NULL,
  password_hash  VARCHAR(100) NOT NULL,
  created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_vendor_004_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Login throttling: 5 failures per username or IP within 15 minutes locks login.
CREATE TABLE IF NOT EXISTS login_attempt_004_tb (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  username      VARCHAR(40)  NOT NULL,
  ip            VARCHAR(45)  NOT NULL,
  success       TINYINT(1)   NOT NULL,
  attempted_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_login_attempt_004_user (username, attempted_at),
  KEY ix_login_attempt_004_ip (ip, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Server-side record of each vendor login, so logout really ends that session (the JWT alone cannot be revoked).
CREATE TABLE IF NOT EXISTS vendor_session_004_tb (
  id          CHAR(43)        NOT NULL,
  vendor_id   BIGINT UNSIGNED NOT NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at  DATETIME(3)     NOT NULL,
  revoked_at  DATETIME(3)     NULL,
  PRIMARY KEY (id),
  KEY ix_vendor_session_004_exp (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
