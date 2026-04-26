CREATE TABLE IF NOT EXISTS `announcements` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `announcement_no` varchar(32) NOT NULL,
  `title` varchar(160) NOT NULL,
  `summary` varchar(255) DEFAULT NULL,
  `content_json` json NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'draft',
  `priority` int NOT NULL DEFAULT 0,
  `require_ack` int NOT NULL DEFAULT 1,
  `starts_at` datetime(3) DEFAULT NULL,
  `ends_at` datetime(3) DEFAULT NULL,
  `published_at` datetime(3) DEFAULT NULL,
  `created_by_admin_user_id` bigint unsigned NOT NULL,
  `updated_by_admin_user_id` bigint unsigned DEFAULT NULL,
  `created_at` datetime(3) NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_announcements_no` (`announcement_no`),
  KEY `idx_announcements_status_window` (`status`, `starts_at`, `ends_at`),
  KEY `idx_announcements_priority_published` (`priority`, `published_at`),
  KEY `idx_announcements_created_by` (`created_by_admin_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `announcement_reads` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `announcement_id` bigint unsigned NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `read_at` datetime(3) NOT NULL,
  `ip` varchar(64) DEFAULT NULL,
  `user_agent` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_announcement_reads_user` (`announcement_id`, `user_id`),
  KEY `idx_announcement_reads_user_read` (`user_id`, `read_at`),
  KEY `idx_announcement_reads_announcement_read` (`announcement_id`, `read_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
