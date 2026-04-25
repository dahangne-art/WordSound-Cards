SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_no` VARCHAR(32) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `phone` VARCHAR(20) NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `name` VARCHAR(100) NULL,
  `avatar_url` VARCHAR(500) NULL,
  `role` VARCHAR(20) NOT NULL DEFAULT 'user',
  `status` VARCHAR(20) NOT NULL DEFAULT 'active',
  `institution_name` VARCHAR(100) NULL,
  `watermark_logo_url` VARCHAR(500) NULL,
  `watermark_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `watermark_opacity` INT NOT NULL DEFAULT 35,
  `watermark_version` INT NOT NULL DEFAULT 1,
  `watermark_updated_at` DATETIME(3) NULL,
  `vip_tier` VARCHAR(20) NOT NULL DEFAULT 'free',
  `vip_expire_at` DATETIME(3) NULL,
  `last_login_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_user_no` (`user_no`),
  UNIQUE KEY `uk_users_email` (`email`),
  UNIQUE KEY `uk_users_phone` (`phone`),
  KEY `idx_users_role_status` (`role`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `phone` VARCHAR(20) NULL AFTER `email`,
  ADD COLUMN IF NOT EXISTS `institution_name` VARCHAR(100) NULL AFTER `status`,
  ADD COLUMN IF NOT EXISTS `watermark_logo_url` VARCHAR(500) NULL AFTER `institution_name`,
  ADD COLUMN IF NOT EXISTS `watermark_enabled` TINYINT(1) NOT NULL DEFAULT 0 AFTER `watermark_logo_url`,
  ADD COLUMN IF NOT EXISTS `watermark_opacity` INT NOT NULL DEFAULT 35 AFTER `watermark_enabled`,
  ADD COLUMN IF NOT EXISTS `watermark_version` INT NOT NULL DEFAULT 1 AFTER `watermark_opacity`,
  ADD COLUMN IF NOT EXISTS `watermark_updated_at` DATETIME(3) NULL AFTER `watermark_version`,
  ADD COLUMN IF NOT EXISTS `vip_tier` VARCHAR(20) NOT NULL DEFAULT 'free' AFTER `status`,
  ADD COLUMN IF NOT EXISTS `vip_expire_at` DATETIME(3) NULL AFTER `vip_tier`;

ALTER TABLE `users`
  ADD UNIQUE KEY IF NOT EXISTS `uk_users_phone` (`phone`);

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

CREATE TABLE IF NOT EXISTS `membership_plans` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `plan_code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `tier` VARCHAR(20) NOT NULL,
  `price_fen` INT UNSIGNED NOT NULL,
  `duration_days` INT UNSIGNED NOT NULL,
  `description` VARCHAR(255) NULL,
  `is_popular` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(20) NOT NULL DEFAULT 'active',
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_membership_plans_code` (`plan_code`),
  KEY `idx_membership_plans_tier_status_sort` (`tier`, `status`, `sort_order`)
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

CREATE TABLE IF NOT EXISTS `verification_codes` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purpose` VARCHAR(30) NOT NULL,
  `target_type` VARCHAR(20) NOT NULL,
  `target` VARCHAR(191) NOT NULL,
  `code_hash` VARCHAR(64) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'sent',
  `attempts` INT UNSIGNED NOT NULL DEFAULT 0,
  `max_attempts` INT UNSIGNED NOT NULL DEFAULT 5,
  `client_ip` VARCHAR(64) NULL,
  `user_agent` VARCHAR(500) NULL,
  `send_provider` VARCHAR(30) NOT NULL DEFAULT 'aliyun_sms',
  `provider_request_id` VARCHAR(128) NULL,
  `provider_biz_id` VARCHAR(128) NULL,
  `error_message` VARCHAR(500) NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `verified_at` DATETIME(3) NULL,
  `consumed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_verification_codes_target_purpose_created` (`target`, `purpose`, `created_at`),
  KEY `idx_verification_codes_ip_purpose_created` (`client_ip`, `purpose`, `created_at`),
  KEY `idx_verification_codes_status_expires` (`status`, `expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `orders` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_no` VARCHAR(32) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `package_id` BIGINT UNSIGNED NULL,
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

ALTER TABLE `orders`
  MODIFY COLUMN `package_id` BIGINT UNSIGNED NULL;

CREATE TABLE IF NOT EXISTS `generation_batches` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `batch_no` VARCHAR(32) NOT NULL,
  `request_id` VARCHAR(64) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `style` VARCHAR(50) NOT NULL,
  `provider` VARCHAR(30) NOT NULL DEFAULT 'gemini',
  `watermark_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `total_count` INT UNSIGNED NOT NULL,
  `queued_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `processing_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `success_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `failed_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_cost_credits` INT UNSIGNED NOT NULL,
  `refunded_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `status` VARCHAR(20) NOT NULL DEFAULT 'queued',
  `input_payload` JSON NULL,
  `started_at` DATETIME(3) NULL,
  `completed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_generation_batches_batch_no` (`batch_no`),
  UNIQUE KEY `uk_generation_batches_user_request` (`user_id`, `request_id`),
  KEY `idx_generation_batches_user_created` (`user_id`, `created_at`),
  KEY `idx_generation_batches_status_updated` (`status`, `updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `generation_batches`
  ADD COLUMN IF NOT EXISTS `watermark_enabled` TINYINT(1) NOT NULL DEFAULT 0 AFTER `provider`;

CREATE TABLE IF NOT EXISTS `generation_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `generation_no` VARCHAR(32) NOT NULL,
  `request_id` VARCHAR(64) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `batch_id` BIGINT UNSIGNED NULL,
  `batch_index` INT UNSIGNED NULL,
  `topic` VARCHAR(255) NOT NULL,
  `style` VARCHAR(50) NOT NULL,
  `provider` VARCHAR(30) NOT NULL DEFAULT 'gemini',
  `cost_credits` INT NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'processing',
  `image_url` VARCHAR(500) NULL,
  `watermark_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `watermarked_image_url` VARCHAR(500) NULL,
  `watermark_render_version` INT NULL,
  `watermark_rendered_at` DATETIME(3) NULL,
  `input_payload` JSON NULL,
  `expand_result` JSON NULL,
  `generate_result` JSON NULL,
  `error_message` VARCHAR(500) NULL,
  `download_file_name` VARCHAR(180) NULL,
  `queued_at` DATETIME(3) NULL,
  `started_at` DATETIME(3) NULL,
  `completed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_generation_records_generation_no` (`generation_no`),
  UNIQUE KEY `uk_generation_records_request_id` (`request_id`),
  KEY `idx_generation_records_user_id_created_at` (`user_id`, `created_at`),
  KEY `idx_generation_records_batch_index` (`batch_id`, `batch_index`),
  KEY `idx_generation_records_status_created_at` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `generation_records`
  ADD COLUMN IF NOT EXISTS `batch_id` BIGINT UNSIGNED NULL AFTER `user_id`,
  ADD COLUMN IF NOT EXISTS `batch_index` INT UNSIGNED NULL AFTER `batch_id`,
  ADD COLUMN IF NOT EXISTS `watermark_enabled` TINYINT(1) NOT NULL DEFAULT 0 AFTER `image_url`,
  ADD COLUMN IF NOT EXISTS `watermarked_image_url` VARCHAR(500) NULL AFTER `watermark_enabled`,
  ADD COLUMN IF NOT EXISTS `watermark_render_version` INT NULL AFTER `watermarked_image_url`,
  ADD COLUMN IF NOT EXISTS `watermark_rendered_at` DATETIME(3) NULL AFTER `watermark_render_version`,
  ADD COLUMN IF NOT EXISTS `download_file_name` VARCHAR(180) NULL AFTER `error_message`,
  ADD COLUMN IF NOT EXISTS `queued_at` DATETIME(3) NULL AFTER `download_file_name`,
  ADD COLUMN IF NOT EXISTS `started_at` DATETIME(3) NULL AFTER `queued_at`,
  ADD COLUMN IF NOT EXISTS `completed_at` DATETIME(3) NULL AFTER `started_at`;

ALTER TABLE `generation_records`
  ADD KEY IF NOT EXISTS `idx_generation_records_batch_index` (`batch_id`, `batch_index`);

CREATE TABLE IF NOT EXISTS `generation_batch_exports` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `export_no` VARCHAR(32) NOT NULL,
  `batch_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'processing',
  `file_url` VARCHAR(500) NULL,
  `file_size` INT UNSIGNED NULL,
  `item_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `watermark_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `watermark_version` INT NULL,
  `error_message` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_generation_batch_exports_export_no` (`export_no`),
  KEY `idx_generation_batch_exports_batch_created` (`batch_id`, `created_at`),
  KEY `idx_generation_batch_exports_user_created` (`user_id`, `created_at`),
  KEY `idx_generation_batch_exports_status_updated` (`status`, `updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `generation_batch_exports`
  ADD COLUMN IF NOT EXISTS `watermark_enabled` TINYINT(1) NOT NULL DEFAULT 0 AFTER `item_count`,
  ADD COLUMN IF NOT EXISTS `watermark_version` INT NULL AFTER `watermark_enabled`;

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

CREATE TABLE IF NOT EXISTS `membership_grants` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `grant_no` VARCHAR(32) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `order_id` BIGINT UNSIGNED NOT NULL,
  `membership_plan_id` BIGINT UNSIGNED NOT NULL,
  `tier_before` VARCHAR(20) NOT NULL,
  `tier_after` VARCHAR(20) NOT NULL,
  `expire_at_before` DATETIME(3) NULL,
  `expire_at_after` DATETIME(3) NULL,
  `remark` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_membership_grants_grant_no` (`grant_no`),
  KEY `idx_membership_grants_user_id_created_at` (`user_id`, `created_at`),
  KEY `idx_membership_grants_order_id` (`order_id`),
  KEY `idx_membership_grants_plan_id` (`membership_plan_id`)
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

INSERT INTO `membership_plans`
(`plan_code`, `name`, `tier`, `price_fen`, `duration_days`, `description`, `is_popular`, `status`, `sort_order`)
VALUES
('vip_monthly_1800', 'VIP 月卡', 'vip', 1800, 30, '18 元/月，赠送 200 credits，约 25 次生图，并解锁机构水印。', 1, 'active', 10)
ON DUPLICATE KEY UPDATE
  `name` = VALUES(`name`),
  `tier` = VALUES(`tier`),
  `price_fen` = VALUES(`price_fen`),
  `duration_days` = VALUES(`duration_days`),
  `description` = VALUES(`description`),
  `is_popular` = VALUES(`is_popular`),
  `status` = VALUES(`status`),
  `sort_order` = VALUES(`sort_order`);

UPDATE `membership_plans`
SET `status` = 'inactive', `updated_at` = CURRENT_TIMESTAMP(3)
WHERE `plan_code` IN ('vip_monthly_9900', 'super_monthly_19900');
