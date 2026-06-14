ALTER TABLE `wallets`
  ADD COLUMN IF NOT EXISTS `daily_gift_credits` INT NOT NULL DEFAULT 0 AFTER `available_credits`,
  ADD COLUMN IF NOT EXISTS `daily_gift_date` VARCHAR(10) NULL AFTER `daily_gift_credits`;

ALTER TABLE `credit_ledger`
  ADD COLUMN IF NOT EXISTS `daily_gift_credits` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `credits`,
  ADD COLUMN IF NOT EXISTS `permanent_credits` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `daily_gift_credits`,
  ADD COLUMN IF NOT EXISTS `daily_gift_date` VARCHAR(10) NULL AFTER `permanent_credits`;
