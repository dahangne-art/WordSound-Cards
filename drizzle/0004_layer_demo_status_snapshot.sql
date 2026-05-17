ALTER TABLE `layer_demo_sessions`
  ADD COLUMN `status_snapshot` JSON NULL AFTER `error_message`,
  ADD COLUMN `retryable_failed_job_count` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `status_snapshot`,
  ADD COLUMN `last_progress_message` VARCHAR(220) NULL AFTER `retryable_failed_job_count`;
