-- 邀请注册奖励调整为 24 credits 后的安全补齐 SQL。
-- 只更新系统自动生成的用户邀请码旧默认值，不覆盖渠道码或后台自定义配置。

UPDATE `invitation_codes`
SET
  `inviter_reward_credits` = 24,
  `updated_at` = CURRENT_TIMESTAMP(3)
WHERE
  `owner_user_id` IS NOT NULL
  AND `name` = '用户邀请码'
  AND `inviter_reward_credits` = 8;
