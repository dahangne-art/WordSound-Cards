SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_no` VARCHAR(32) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `name` VARCHAR(100) NULL,
  `avatar_url` VARCHAR(500) NULL,
  `role` VARCHAR(20) NOT NULL DEFAULT 'user',
  `status` VARCHAR(20) NOT NULL DEFAULT 'active',
  `last_login_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_user_no` (`user_no`),
  UNIQUE KEY `uk_users_email` (`email`),
  KEY `idx_users_role_status` (`role`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `credit_packages` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `package_code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `price_fen` INT UNSIGNED NOT NULL,
  `credits` INT UNSIGNED NOT NULL,
  `bonus_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `description` VARCHAR(255) NULL,
  `is_popular` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(20) NOT NULL DEFAULT 'active',
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_credit_packages_code` (`package_code`),
  KEY `idx_credit_packages_status_sort` (`status`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wallets` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `available_credits` INT NOT NULL DEFAULT 0,
  `total_recharged_credits` INT NOT NULL DEFAULT 0,
  `total_consumed_credits` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_wallets_user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_sessions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_token` VARCHAR(128) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `expired_at` DATETIME(3) NOT NULL,
  `last_seen_at` DATETIME(3) NULL,
  `revoked_at` DATETIME(3) NULL,
  `ip` VARCHAR(64) NULL,
  `user_agent` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_sessions_token` (`session_token`),
  KEY `idx_user_sessions_user_id` (`user_id`),
  KEY `idx_user_sessions_expired_at` (`expired_at`),
  KEY `idx_user_sessions_user_revoked_expired` (`user_id`, `revoked_at`, `expired_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `orders` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_no` VARCHAR(32) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `package_id` BIGINT UNSIGNED NOT NULL,
  `package_name_snapshot` VARCHAR(100) NOT NULL,
  `order_type` VARCHAR(30) NOT NULL DEFAULT 'credit_recharge',
  `status` VARCHAR(20) NOT NULL DEFAULT 'pending',
  `amount_fen` INT UNSIGNED NOT NULL,
  `credits` INT UNSIGNED NOT NULL,
  `bonus_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `pay_channel` VARCHAR(30) NOT NULL DEFAULT 'wechat_native',
  `client_ip` VARCHAR(64) NULL,
  `paid_at` DATETIME(3) NULL,
  `expired_at` DATETIME(3) NULL,
  `closed_at` DATETIME(3) NULL,
  `close_reason` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_orders_order_no` (`order_no`),
  KEY `idx_orders_user_id_created_at` (`user_id`, `created_at`),
  KEY `idx_orders_status_created_at` (`status`, `created_at`),
  KEY `idx_orders_pay_channel_status` (`pay_channel`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `generation_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `generation_no` VARCHAR(32) NOT NULL,
  `request_id` VARCHAR(64) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `topic` VARCHAR(255) NOT NULL,
  `style` VARCHAR(50) NOT NULL,
  `provider` VARCHAR(30) NOT NULL DEFAULT 'gemini',
  `cost_credits` INT NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'processing',
  `image_url` VARCHAR(500) NULL,
  `input_payload` JSON NULL,
  `expand_result` JSON NULL,
  `generate_result` JSON NULL,
  `error_message` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_generation_records_generation_no` (`generation_no`),
  UNIQUE KEY `uk_generation_records_request_id` (`request_id`),
  KEY `idx_generation_records_user_id_created_at` (`user_id`, `created_at`),
  KEY `idx_generation_records_status_created_at` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payment_transactions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `payment_no` VARCHAR(32) NOT NULL,
  `order_id` BIGINT UNSIGNED NOT NULL,
  `attempt_no` INT UNSIGNED NOT NULL DEFAULT 1,
  `channel` VARCHAR(30) NOT NULL,
  `out_trade_no` VARCHAR(64) NOT NULL,
  `channel_transaction_no` VARCHAR(128) NULL,
  `prepay_id` VARCHAR(128) NULL,
  `trade_type` VARCHAR(30) NULL,
  `qr_code_url` TEXT NULL,
  `channel_status` VARCHAR(30) NOT NULL DEFAULT 'created',
  `expired_at` DATETIME(3) NULL,
  `request_payload` JSON NULL,
  `response_payload` JSON NULL,
  `paid_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_payment_transactions_payment_no` (`payment_no`),
  UNIQUE KEY `uk_payment_transactions_out_trade_no` (`out_trade_no`),
  UNIQUE KEY `uk_payment_transactions_order_attempt` (`order_id`, `attempt_no`),
  KEY `idx_payment_transactions_order_id` (`order_id`),
  KEY `idx_payment_transactions_channel_tx_no` (`channel_transaction_no`),
  KEY `idx_payment_transactions_channel_status` (`channel`, `channel_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payment_callbacks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` BIGINT UNSIGNED NULL,
  `payment_transaction_id` BIGINT UNSIGNED NULL,
  `channel` VARCHAR(30) NOT NULL,
  `callback_type` VARCHAR(30) NOT NULL DEFAULT 'pay_notify',
  `callback_id` VARCHAR(128) NULL,
  `out_trade_no` VARCHAR(64) NULL,
  `verify_status` VARCHAR(20) NOT NULL,
  `process_status` VARCHAR(20) NOT NULL,
  `headers_json` JSON NULL,
  `body_text` LONGTEXT NOT NULL,
  `parsed_json` JSON NULL,
  `error_message` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `processed_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_payment_callbacks_order_id` (`order_id`),
  KEY `idx_payment_callbacks_payment_tx_id` (`payment_transaction_id`),
  KEY `idx_payment_callbacks_channel_created_at` (`channel`, `created_at`),
  KEY `idx_payment_callbacks_out_trade_no` (`out_trade_no`),
  KEY `idx_payment_callbacks_verify_process` (`verify_status`, `process_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `credit_ledger` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ledger_no` VARCHAR(32) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `change_type` VARCHAR(30) NOT NULL,
  `direction` VARCHAR(10) NOT NULL,
  `credits` INT UNSIGNED NOT NULL,
  `balance_before` INT NOT NULL,
  `balance_after` INT NOT NULL,
  `related_order_id` BIGINT UNSIGNED NULL,
  `related_generation_id` BIGINT UNSIGNED NULL,
  `remark` VARCHAR(255) NULL,
  `operator_user_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_credit_ledger_ledger_no` (`ledger_no`),
  KEY `idx_credit_ledger_user_id_created_at` (`user_id`, `created_at`),
  KEY `idx_credit_ledger_related_order_id` (`related_order_id`),
  KEY `idx_credit_ledger_related_generation_id` (`related_generation_id`),
  KEY `idx_credit_ledger_operator_user_id` (`operator_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_action_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_user_id` BIGINT UNSIGNED NOT NULL,
  `action_type` VARCHAR(50) NOT NULL,
  `target_type` VARCHAR(50) NOT NULL,
  `target_id` BIGINT UNSIGNED NULL,
  `detail_json` JSON NULL,
  `ip` VARCHAR(64) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_admin_action_logs_admin_user_id_created_at` (`admin_user_id`, `created_at`),
  KEY `idx_admin_action_logs_target_type_target_id` (`target_type`, `target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `credit_packages`
(`package_code`, `name`, `price_fen`, `credits`, `bonus_credits`, `description`, `is_popular`, `status`, `sort_order`)
VALUES
('starter_1990', '入门包', 1990, 100, 0, '适合轻度使用', 0, 'active', 10),
('pro_4990', '进阶包', 4990, 300, 30, '常用推荐套餐', 1, 'active', 20),
('max_9900', '高频包', 9900, 700, 100, '适合高频生成', 0, 'active', 30);
