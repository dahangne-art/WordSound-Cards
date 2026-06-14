import {
  bigint,
  datetime,
  index,
  int,
  json,
  longtext,
  mysqlTable,
  primaryKey,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core"

import type { AnnouncementContent } from "@/types/announcement"
import type { GenerationInteractiveMapPayload } from "@/types/generator"

export const users = mysqlTable(
  "users",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    userNo: varchar("user_no", { length: 32 }).notNull(),
    inviteCode: varchar("invite_code", { length: 32 }),
    invitedByUserId: bigint("invited_by_user_id", {
      mode: "number",
      unsigned: true,
    }),
    invitedByInviteCodeId: bigint("invited_by_invite_code_id", {
      mode: "number",
      unsigned: true,
    }),
    email: varchar("email", { length: 191 }).notNull(),
    phone: varchar("phone", { length: 20 }),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    name: varchar("name", { length: 100 }),
    avatarUrl: varchar("avatar_url", { length: 500 }),
    role: varchar("role", { length: 20 }).notNull().default("user"),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    institutionName: varchar("institution_name", { length: 100 }),
    watermarkLogoUrl: varchar("watermark_logo_url", { length: 500 }),
    watermarkEnabled: int("watermark_enabled").notNull().default(0),
    watermarkOpacity: int("watermark_opacity").notNull().default(35),
    watermarkVersion: int("watermark_version").notNull().default(1),
    watermarkUpdatedAt: datetime("watermark_updated_at", {
      mode: "string",
      fsp: 3,
    }),
    vipTier: varchar("vip_tier", { length: 20 }).notNull().default("free"),
    vipExpireAt: datetime("vip_expire_at", { mode: "string", fsp: 3 }),
    lastLoginAt: datetime("last_login_at", { mode: "string", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    userNoUnique: uniqueIndex("uk_users_user_no").on(table.userNo),
    inviteCodeUnique: uniqueIndex("uk_users_invite_code").on(table.inviteCode),
    emailUnique: uniqueIndex("uk_users_email").on(table.email),
    phoneUnique: uniqueIndex("uk_users_phone").on(table.phone),
    invitedByIdx: index("idx_users_invited_by_user").on(table.invitedByUserId),
    roleStatusIdx: index("idx_users_role_status").on(table.role, table.status),
  }),
)

export const creditPackages = mysqlTable(
  "credit_packages",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    packageCode: varchar("package_code", { length: 50 }).notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    priceFen: int("price_fen", { unsigned: true }).notNull(),
    credits: int("credits", { unsigned: true }).notNull(),
    bonusCredits: int("bonus_credits", { unsigned: true }).notNull().default(0),
    description: varchar("description", { length: 255 }),
    isPopular: int("is_popular").notNull().default(0),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    sortOrder: int("sort_order").notNull().default(0),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    codeUnique: uniqueIndex("uk_credit_packages_code").on(table.packageCode),
    statusSortIdx: index("idx_credit_packages_status_sort").on(
      table.status,
      table.sortOrder,
    ),
  }),
)

export const membershipPlans = mysqlTable(
  "membership_plans",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    planCode: varchar("plan_code", { length: 50 }).notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    tier: varchar("tier", { length: 20 }).notNull(),
    priceFen: int("price_fen", { unsigned: true }).notNull(),
    durationDays: int("duration_days", { unsigned: true }).notNull(),
    description: varchar("description", { length: 255 }),
    isPopular: int("is_popular").notNull().default(0),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    sortOrder: int("sort_order").notNull().default(0),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    codeUnique: uniqueIndex("uk_membership_plans_code").on(table.planCode),
    tierStatusSortIdx: index("idx_membership_plans_tier_status_sort").on(
      table.tier,
      table.status,
      table.sortOrder,
    ),
  }),
)

export const wallets = mysqlTable(
  "wallets",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    availableCredits: int("available_credits").notNull().default(0),
    dailyGiftCredits: int("daily_gift_credits").notNull().default(0),
    dailyGiftDate: varchar("daily_gift_date", { length: 10 }),
    totalRechargedCredits: int("total_recharged_credits").notNull().default(0),
    totalConsumedCredits: int("total_consumed_credits").notNull().default(0),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    userUnique: uniqueIndex("uk_wallets_user_id").on(table.userId),
  }),
)

export const userSessions = mysqlTable(
  "user_sessions",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    sessionToken: varchar("session_token", { length: 128 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    expiredAt: datetime("expired_at", { mode: "string", fsp: 3 }).notNull(),
    lastSeenAt: datetime("last_seen_at", { mode: "string", fsp: 3 }),
    revokedAt: datetime("revoked_at", { mode: "string", fsp: 3 }),
    ip: varchar("ip", { length: 64 }),
    userAgent: varchar("user_agent", { length: 500 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    tokenUnique: uniqueIndex("uk_user_sessions_token").on(table.sessionToken),
    userIdx: index("idx_user_sessions_user_id").on(table.userId),
    expireIdx: index("idx_user_sessions_expired_at").on(table.expiredAt),
    userRevokedExpireIdx: index("idx_user_sessions_user_revoked_expired").on(
      table.userId,
      table.revokedAt,
      table.expiredAt,
    ),
  }),
)

export const userFeatureUsages = mysqlTable(
  "user_feature_usages",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    featureKey: varchar("feature_key", { length: 64 }).notNull(),
    usedCount: int("used_count", { unsigned: true }).notNull().default(0),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
    lastUsedAt: datetime("last_used_at", { mode: "string", fsp: 3 }),
  },
  (table) => ({
    userFeatureUnique: uniqueIndex("uk_user_feature_usages_user_feature").on(
      table.userId,
      table.featureKey,
    ),
    userIdx: index("idx_user_feature_usages_user_id").on(table.userId),
  }),
)

export const authAttempts = mysqlTable(
  "auth_attempts",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    scope: varchar("scope", { length: 40 }).notNull(),
    identifier: varchar("identifier", { length: 191 }).notNull(),
    clientIp: varchar("client_ip", { length: 64 }),
    reason: varchar("reason", { length: 50 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    scopeIdentifierCreatedIdx: index("idx_auth_attempts_scope_identifier_created").on(
      table.scope,
      table.identifier,
      table.createdAt,
    ),
    scopeIpCreatedIdx: index("idx_auth_attempts_scope_ip_created").on(
      table.scope,
      table.clientIp,
      table.createdAt,
    ),
  }),
)

export const apiRateEvents = mysqlTable(
  "api_rate_events",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    scope: varchar("scope", { length: 40 }).notNull(),
    identifier: varchar("identifier", { length: 191 }).notNull(),
    clientIp: varchar("client_ip", { length: 64 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    scopeIdentifierCreatedIdx: index("idx_api_rate_events_scope_identifier_created").on(
      table.scope,
      table.identifier,
      table.createdAt,
    ),
    scopeIpCreatedIdx: index("idx_api_rate_events_scope_ip_created").on(
      table.scope,
      table.clientIp,
      table.createdAt,
    ),
  }),
)

export const verificationCodes = mysqlTable(
  "verification_codes",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    purpose: varchar("purpose", { length: 30 }).notNull(),
    targetType: varchar("target_type", { length: 20 }).notNull(),
    target: varchar("target", { length: 191 }).notNull(),
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("sent"),
    attempts: int("attempts", { unsigned: true }).notNull().default(0),
    maxAttempts: int("max_attempts", { unsigned: true }).notNull().default(5),
    clientIp: varchar("client_ip", { length: 64 }),
    userAgent: varchar("user_agent", { length: 500 }),
    sendProvider: varchar("send_provider", { length: 30 }).notNull().default("aliyun_sms"),
    providerRequestId: varchar("provider_request_id", { length: 128 }),
    providerBizId: varchar("provider_biz_id", { length: 128 }),
    errorMessage: varchar("error_message", { length: 500 }),
    expiresAt: datetime("expires_at", { mode: "string", fsp: 3 }).notNull(),
    verifiedAt: datetime("verified_at", { mode: "string", fsp: 3 }),
    consumedAt: datetime("consumed_at", { mode: "string", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    targetPurposeCreatedIdx: index("idx_verification_codes_target_purpose_created").on(
      table.target,
      table.purpose,
      table.createdAt,
    ),
    ipPurposeCreatedIdx: index("idx_verification_codes_ip_purpose_created").on(
      table.clientIp,
      table.purpose,
      table.createdAt,
    ),
    statusExpiresIdx: index("idx_verification_codes_status_expires").on(
      table.status,
      table.expiresAt,
    ),
  }),
)

export const invitationCodes = mysqlTable(
  "invitation_codes",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    code: varchar("code", { length: 32 }).notNull(),
    ownerUserId: bigint("owner_user_id", { mode: "number", unsigned: true }),
    name: varchar("name", { length: 100 }),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    inviteeRewardCredits: int("invitee_reward_credits", { unsigned: true })
      .notNull()
      .default(0),
    inviterRewardCredits: int("inviter_reward_credits", { unsigned: true })
      .notNull()
      .default(0),
    maxUses: int("max_uses", { unsigned: true }),
    usedCount: int("used_count", { unsigned: true }).notNull().default(0),
    startsAt: datetime("starts_at", { mode: "string", fsp: 3 }),
    expiresAt: datetime("expires_at", { mode: "string", fsp: 3 }),
    createdByAdminUserId: bigint("created_by_admin_user_id", {
      mode: "number",
      unsigned: true,
    }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    codeUnique: uniqueIndex("uk_invitation_codes_code").on(table.code),
    ownerIdx: index("idx_invitation_codes_owner_user_id").on(table.ownerUserId),
    statusExpiresIdx: index("idx_invitation_codes_status_expires").on(
      table.status,
      table.expiresAt,
    ),
  }),
)

export const invitationRecords = mysqlTable(
  "invitation_records",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    recordNo: varchar("record_no", { length: 32 }).notNull(),
    inviteCodeId: bigint("invite_code_id", { mode: "number", unsigned: true }).notNull(),
    inviteCode: varchar("invite_code", { length: 32 }).notNull(),
    inviterUserId: bigint("inviter_user_id", { mode: "number", unsigned: true }),
    inviteeUserId: bigint("invitee_user_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    inviteeRewardCredits: int("invitee_reward_credits", { unsigned: true })
      .notNull()
      .default(0),
    inviterRewardCredits: int("inviter_reward_credits", { unsigned: true })
      .notNull()
      .default(0),
    inviteeLedgerId: bigint("invitee_ledger_id", {
      mode: "number",
      unsigned: true,
    }),
    inviterLedgerId: bigint("inviter_ledger_id", {
      mode: "number",
      unsigned: true,
    }),
    status: varchar("status", { length: 20 }).notNull().default("rewarded"),
    clientIp: varchar("client_ip", { length: 64 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    recordNoUnique: uniqueIndex("uk_invitation_records_record_no").on(
      table.recordNo,
    ),
    inviteeUnique: uniqueIndex("uk_invitation_records_invitee").on(
      table.inviteeUserId,
    ),
    inviterCreatedIdx: index("idx_invitation_records_inviter_created").on(
      table.inviterUserId,
      table.createdAt,
    ),
    codeCreatedIdx: index("idx_invitation_records_code_created").on(
      table.inviteCodeId,
      table.createdAt,
    ),
  }),
)

export const invitationRebateRecords = mysqlTable(
  "invitation_rebate_records",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    recordNo: varchar("record_no", { length: 32 }).notNull(),
    orderId: bigint("order_id", { mode: "number", unsigned: true }).notNull(),
    orderNo: varchar("order_no", { length: 32 }).notNull(),
    inviterUserId: bigint("inviter_user_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    inviteeUserId: bigint("invitee_user_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    baseAmountFen: int("base_amount_fen", { unsigned: true }).notNull(),
    rebateRateBps: int("rebate_rate_bps", { unsigned: true }).notNull(),
    rebateAmountFen: int("rebate_amount_fen", { unsigned: true }).notNull(),
    creditUnitPriceFen: int("credit_unit_price_fen", { unsigned: true }).notNull(),
    rebateCredits: int("rebate_credits", { unsigned: true }).notNull(),
    ledgerId: bigint("ledger_id", { mode: "number", unsigned: true }),
    status: varchar("status", { length: 20 }).notNull().default("rewarded"),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    recordNoUnique: uniqueIndex("uk_invitation_rebate_records_record_no").on(
      table.recordNo,
    ),
    orderUnique: uniqueIndex("uk_invitation_rebate_records_order_id").on(
      table.orderId,
    ),
    inviterCreatedIdx: index("idx_invitation_rebate_records_inviter_created").on(
      table.inviterUserId,
      table.createdAt,
    ),
    inviteeCreatedIdx: index("idx_invitation_rebate_records_invitee_created").on(
      table.inviteeUserId,
      table.createdAt,
    ),
  }),
)

export const redemptionCodes = mysqlTable(
  "redemption_codes",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    code: varchar("code", { length: 64 }).notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    description: varchar("description", { length: 255 }),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    rewardType: varchar("reward_type", { length: 20 }).notNull().default("credits"),
    rewardCredits: int("reward_credits", { unsigned: true }).notNull().default(0),
    rewardVipDays: int("reward_vip_days", { unsigned: true }).notNull().default(0),
    maxUses: int("max_uses", { unsigned: true }),
    usedCount: int("used_count", { unsigned: true }).notNull().default(0),
    perUserLimit: int("per_user_limit", { unsigned: true }).notNull().default(1),
    startsAt: datetime("starts_at", { mode: "string", fsp: 3 }),
    expiresAt: datetime("expires_at", { mode: "string", fsp: 3 }),
    createdByAdminUserId: bigint("created_by_admin_user_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    codeUnique: uniqueIndex("uk_redemption_codes_code").on(table.code),
    statusExpiresIdx: index("idx_redemption_codes_status_expires").on(
      table.status,
      table.expiresAt,
    ),
    createdByIdx: index("idx_redemption_codes_created_by").on(
      table.createdByAdminUserId,
    ),
  }),
)

export const redemptionRecords = mysqlTable(
  "redemption_records",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    recordNo: varchar("record_no", { length: 32 }).notNull(),
    redemptionCodeId: bigint("redemption_code_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    code: varchar("code", { length: 64 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    rewardCredits: int("reward_credits", { unsigned: true }).notNull().default(0),
    rewardVipDays: int("reward_vip_days", { unsigned: true }).notNull().default(0),
    ledgerId: bigint("ledger_id", { mode: "number", unsigned: true }),
    membershipGrantId: bigint("membership_grant_id", {
      mode: "number",
      unsigned: true,
    }),
    requestId: varchar("request_id", { length: 64 }),
    clientIp: varchar("client_ip", { length: 64 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    recordNoUnique: uniqueIndex("uk_redemption_records_record_no").on(
      table.recordNo,
    ),
    requestUnique: uniqueIndex("uk_redemption_records_user_code_request").on(
      table.userId,
      table.redemptionCodeId,
      table.requestId,
    ),
    userCreatedIdx: index("idx_redemption_records_user_created").on(
      table.userId,
      table.createdAt,
    ),
    codeCreatedIdx: index("idx_redemption_records_code_created").on(
      table.redemptionCodeId,
      table.createdAt,
    ),
  }),
)

export const orders = mysqlTable(
  "orders",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    orderNo: varchar("order_no", { length: 32 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    packageId: bigint("package_id", { mode: "number", unsigned: true }),
    packageNameSnapshot: varchar("package_name_snapshot", { length: 100 }).notNull(),
    orderType: varchar("order_type", { length: 30 })
      .notNull()
      .default("credit_recharge"),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    amountFen: int("amount_fen", { unsigned: true }).notNull(),
    credits: int("credits", { unsigned: true }).notNull(),
    bonusCredits: int("bonus_credits", { unsigned: true }).notNull().default(0),
    payChannel: varchar("pay_channel", { length: 30 })
      .notNull()
      .default("wechat_native"),
    clientIp: varchar("client_ip", { length: 64 }),
    paidAt: datetime("paid_at", { mode: "string", fsp: 3 }),
    expiredAt: datetime("expired_at", { mode: "string", fsp: 3 }),
    closedAt: datetime("closed_at", { mode: "string", fsp: 3 }),
    closeReason: varchar("close_reason", { length: 255 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    orderUnique: uniqueIndex("uk_orders_order_no").on(table.orderNo),
    userCreatedIdx: index("idx_orders_user_id_created_at").on(
      table.userId,
      table.createdAt,
    ),
    statusCreatedIdx: index("idx_orders_status_created_at").on(
      table.status,
      table.createdAt,
    ),
    payChannelStatusIdx: index("idx_orders_pay_channel_status").on(
      table.payChannel,
      table.status,
    ),
  }),
)

export const generationBatches = mysqlTable(
  "generation_batches",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    batchNo: varchar("batch_no", { length: 32 }).notNull(),
    requestId: varchar("request_id", { length: 64 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    title: varchar("title", { length: 120 }).notNull(),
    generationType: varchar("generation_type", { length: 30 })
      .notNull()
      .default("vocab_card"),
    style: varchar("style", { length: 50 }).notNull(),
    provider: varchar("provider", { length: 30 }).notNull().default("gemini"),
    watermarkEnabled: int("watermark_enabled").notNull().default(0),
    totalCount: int("total_count", { unsigned: true }).notNull(),
    queuedCount: int("queued_count", { unsigned: true }).notNull().default(0),
    processingCount: int("processing_count", { unsigned: true }).notNull().default(0),
    successCount: int("success_count", { unsigned: true }).notNull().default(0),
    failedCount: int("failed_count", { unsigned: true }).notNull().default(0),
    totalCostCredits: int("total_cost_credits", { unsigned: true }).notNull(),
    refundedCredits: int("refunded_credits", { unsigned: true }).notNull().default(0),
    status: varchar("status", { length: 20 }).notNull().default("queued"),
    inputPayload: json("input_payload").$type<Record<string, unknown> | null>(),
    startedAt: datetime("started_at", { mode: "string", fsp: 3 }),
    completedAt: datetime("completed_at", { mode: "string", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    batchNoUnique: uniqueIndex("uk_generation_batches_batch_no").on(table.batchNo),
    requestUserUnique: uniqueIndex("uk_generation_batches_user_request").on(
      table.userId,
      table.requestId,
    ),
    userCreatedIdx: index("idx_generation_batches_user_created").on(
      table.userId,
      table.createdAt,
    ),
    statusUpdatedIdx: index("idx_generation_batches_status_updated").on(
      table.status,
      table.updatedAt,
    ),
    typeCreatedIdx: index("idx_generation_batches_type_created").on(
      table.generationType,
      table.createdAt,
    ),
  }),
)

export const generationRecords = mysqlTable(
  "generation_records",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    generationNo: varchar("generation_no", { length: 32 }).notNull(),
    requestId: varchar("request_id", { length: 64 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    batchId: bigint("batch_id", { mode: "number", unsigned: true }),
    batchIndex: int("batch_index", { unsigned: true }),
    variantGroupNo: varchar("variant_group_no", { length: 32 }),
    variantIndex: int("variant_index", { unsigned: true }),
    variantCount: int("variant_count", { unsigned: true }).notNull().default(1),
    variantTotalCostCredits: int("variant_total_cost_credits", {
      unsigned: true,
    }),
    sourceGenerationId: bigint("source_generation_id", {
      mode: "number",
      unsigned: true,
    }),
    rootGenerationId: bigint("root_generation_id", {
      mode: "number",
      unsigned: true,
    }),
    feedbackCaseId: bigint("feedback_case_id", {
      mode: "number",
      unsigned: true,
    }),
    regenerationIndex: int("regeneration_index", { unsigned: true })
      .notNull()
      .default(0),
    billingMode: varchar("billing_mode", { length: 30 })
      .notNull()
      .default("normal"),
    qualityStatus: varchar("quality_status", { length: 30 })
      .notNull()
      .default("normal"),
    generationType: varchar("generation_type", { length: 30 })
      .notNull()
      .default("vocab_card"),
    topic: text("topic").notNull(),
    style: varchar("style", { length: 50 }).notNull(),
    provider: varchar("provider", { length: 30 }).notNull().default("gemini"),
    costCredits: int("cost_credits").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("processing"),
    imageUrl: varchar("image_url", { length: 500 }),
    watermarkEnabled: int("watermark_enabled").notNull().default(0),
    watermarkedImageUrl: varchar("watermarked_image_url", { length: 500 }),
    watermarkRenderVersion: int("watermark_render_version"),
    watermarkRenderedAt: datetime("watermark_rendered_at", {
      mode: "string",
      fsp: 3,
    }),
    inputPayload: json("input_payload").$type<Record<string, unknown> | null>(),
    expandResult: json("expand_result").$type<Record<string, unknown> | null>(),
    generateResult: json("generate_result").$type<Record<string, unknown> | null>(),
    interactiveMap:
      json("interactive_map").$type<GenerationInteractiveMapPayload | null>(),
    errorMessage: varchar("error_message", { length: 500 }),
    downloadFileName: varchar("download_file_name", { length: 180 }),
    queuedAt: datetime("queued_at", { mode: "string", fsp: 3 }),
    startedAt: datetime("started_at", { mode: "string", fsp: 3 }),
    completedAt: datetime("completed_at", { mode: "string", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    generationNoUnique: uniqueIndex("uk_generation_records_generation_no").on(
      table.generationNo,
    ),
    requestIdUnique: uniqueIndex("uk_generation_records_request_id").on(
      table.requestId,
    ),
    userCreatedIdx: index("idx_generation_records_user_id_created_at").on(
      table.userId,
      table.createdAt,
    ),
    batchIndexIdx: index("idx_generation_records_batch_index").on(
      table.batchId,
      table.batchIndex,
    ),
    variantGroupIdx: index("idx_generation_records_variant_group").on(
      table.userId,
      table.variantGroupNo,
      table.variantIndex,
    ),
    sourceGenerationIdx: index("idx_generation_records_source_generation").on(
      table.sourceGenerationId,
    ),
    rootGenerationIdx: index("idx_generation_records_root_generation").on(
      table.rootGenerationId,
    ),
    feedbackCaseIdx: index("idx_generation_records_feedback_case").on(
      table.feedbackCaseId,
    ),
    statusCreatedIdx: index("idx_generation_records_status_created_at").on(
      table.status,
      table.createdAt,
    ),
    typeCreatedIdx: index("idx_generation_records_type_created").on(
      table.generationType,
      table.createdAt,
    ),
  }),
)

export const promptGalleryItems = mysqlTable(
  "prompt_gallery_items",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    slug: varchar("slug", { length: 160 }).notNull(),
    source: varchar("source", { length: 80 }).notNull(),
    sourceExternalId: varchar("source_external_id", { length: 80 }),
    model: varchar("model", { length: 80 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),
    prompt: longtext("prompt").notNull(),
    translatedPrompt: longtext("translated_prompt"),
    language: varchar("language", { length: 20 }).notNull().default("zh"),
    authorName: varchar("author_name", { length: 120 }),
    authorLink: varchar("author_link", { length: 500 }),
    sourceLink: varchar("source_link", { length: 500 }),
    license: varchar("license", { length: 80 }),
    needReferenceImages: int("need_reference_images").notNull().default(0),
    featured: int("featured").notNull().default(0),
    status: varchar("status", { length: 30 }).notNull().default("draft"),
    sortOrder: int("sort_order").notNull().default(0),
    metadataJson: json("metadata_json").$type<Record<string, unknown> | null>(),
    publishedAt: datetime("published_at", { mode: "string", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    slugUnique: uniqueIndex("uk_prompt_gallery_items_slug").on(table.slug),
    sourceExternalUnique: uniqueIndex("uk_prompt_gallery_source_external").on(
      table.source,
      table.sourceExternalId,
    ),
    statusFeaturedSortIdx: index("idx_prompt_gallery_status_featured_sort").on(
      table.status,
      table.featured,
      table.sortOrder,
    ),
    modelStatusIdx: index("idx_prompt_gallery_model_status").on(
      table.model,
      table.status,
    ),
    createdIdx: index("idx_prompt_gallery_created").on(table.createdAt),
  }),
)

export const promptGalleryImages = mysqlTable(
  "prompt_gallery_images",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    itemId: bigint("item_id", { mode: "number", unsigned: true }).notNull(),
    imageUrl: varchar("image_url", { length: 800 }).notNull(),
    localImageUrl: varchar("local_image_url", { length: 800 }),
    width: int("width", { unsigned: true }),
    height: int("height", { unsigned: true }),
    alt: varchar("alt", { length: 300 }),
    sortOrder: int("sort_order").notNull().default(0),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    itemSortIdx: index("idx_prompt_gallery_images_item_sort").on(
      table.itemId,
      table.sortOrder,
    ),
  }),
)

export const promptGalleryCategories = mysqlTable(
  "prompt_gallery_categories",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    slug: varchar("slug", { length: 120 }).notNull(),
    title: varchar("title", { length: 120 }).notNull(),
    groupKey: varchar("group_key", { length: 40 }).notNull(),
    parentId: bigint("parent_id", { mode: "number", unsigned: true }),
    sortOrder: int("sort_order").notNull().default(0),
    status: varchar("status", { length: 30 }).notNull().default("active"),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    slugUnique: uniqueIndex("uk_prompt_gallery_categories_slug").on(table.slug),
    groupSortIdx: index("idx_prompt_gallery_categories_group_sort").on(
      table.groupKey,
      table.sortOrder,
    ),
  }),
)

export const promptGalleryItemCategories = mysqlTable(
  "prompt_gallery_item_categories",
  {
    itemId: bigint("item_id", { mode: "number", unsigned: true }).notNull(),
    categoryId: bigint("category_id", { mode: "number", unsigned: true }).notNull(),
  },
  (table) => ({
    pk: primaryKey({
      columns: [table.itemId, table.categoryId],
      name: "pk_prompt_gallery_item_categories",
    }),
    categoryIdx: index("idx_prompt_gallery_item_categories_category").on(
      table.categoryId,
    ),
  }),
)

export const layerDemoSessions = mysqlTable(
  "layer_demo_sessions",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    sessionId: varchar("session_id", { length: 80 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    prompt: text("prompt").notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    previewImageUrl: varchar("preview_image_url", { length: 500 }),
    status: varchar("status", { length: 30 }).notNull().default("queued"),
    rootNodeId: varchar("root_node_id", { length: 80 }),
    nodeCount: int("node_count", { unsigned: true }).notNull().default(0),
    hotspotCount: int("hotspot_count", { unsigned: true }).notNull().default(0),
    maxDepth: int("max_depth", { unsigned: true }).notNull().default(3),
    storageRoot: varchar("storage_root", { length: 500 }),
    errorMessage: varchar("error_message", { length: 500 }),
    statusSnapshot: json("status_snapshot"),
    retryableFailedJobCount: int("retryable_failed_job_count", {
      unsigned: true,
    })
      .notNull()
      .default(0),
    lastProgressMessage: varchar("last_progress_message", { length: 220 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    sessionIdUnique: uniqueIndex("uk_layer_demo_sessions_session_id").on(
      table.sessionId,
    ),
    userUpdatedIdx: index("idx_layer_demo_sessions_user_updated").on(
      table.userId,
      table.updatedAt,
    ),
    userStatusIdx: index("idx_layer_demo_sessions_user_status").on(
      table.userId,
      table.status,
    ),
  }),
)

export const generationFeedbackCases = mysqlTable(
  "generation_feedback_cases",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    caseNo: varchar("case_no", { length: 32 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    rootGenerationId: bigint("root_generation_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    latestGenerationId: bigint("latest_generation_id", {
      mode: "number",
      unsigned: true,
    }),
    topic: text("topic").notNull(),
    normalizedTopic: varchar("normalized_topic", { length: 255 }).notNull(),
    sceneKey: varchar("scene_key", { length: 64 }).notNull(),
    promptHash: varchar("prompt_hash", { length: 64 }),
    style: varchar("style", { length: 50 }).notNull(),
    provider: varchar("provider", { length: 30 }).notNull(),
    aspectRatio: varchar("aspect_ratio", { length: 20 }).notNull().default("16:9"),
    status: varchar("status", { length: 30 }).notNull().default("auto_regenerating"),
    autoRegenerationAttemptCount: int("auto_regeneration_attempt_count", {
      unsigned: true,
    })
      .notNull()
      .default(0),
    autoRegenerationSuccessCount: int("auto_regeneration_success_count", {
      unsigned: true,
    })
      .notNull()
      .default(0),
    maxAutoRegenerations: int("max_auto_regenerations", { unsigned: true })
      .notNull()
      .default(5),
    refundedCredits: int("refunded_credits", { unsigned: true })
      .notNull()
      .default(0),
    refundedAt: datetime("refunded_at", { mode: "string", fsp: 3 }),
    contactEmail: varchar("contact_email", { length: 191 }),
    contactPhone: varchar("contact_phone", { length: 20 }),
    notifyChannel: varchar("notify_channel", { length: 20 }),
    notifyStatus: varchar("notify_status", { length: 30 }).default("not_required"),
    followupNote: varchar("followup_note", { length: 1000 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
    lastReportedAt: datetime("last_reported_at", { mode: "string", fsp: 3 }),
    resolvedAt: datetime("resolved_at", { mode: "string", fsp: 3 }),
    closedAt: datetime("closed_at", { mode: "string", fsp: 3 }),
  },
  (table) => ({
    caseNoUnique: uniqueIndex("uk_generation_feedback_cases_case_no").on(
      table.caseNo,
    ),
    rootGenerationUnique: uniqueIndex(
      "uk_generation_feedback_cases_root_generation",
    ).on(table.rootGenerationId),
    userCreatedIdx: index("idx_generation_feedback_cases_user_created").on(
      table.userId,
      table.createdAt,
    ),
    statusUpdatedIdx: index("idx_generation_feedback_cases_status_updated").on(
      table.status,
      table.updatedAt,
    ),
    sceneKeyIdx: index("idx_generation_feedback_cases_scene_key").on(
      table.sceneKey,
    ),
    promptHashIdx: index("idx_generation_feedback_cases_prompt_hash").on(
      table.promptHash,
    ),
    lastReportedIdx: index("idx_generation_feedback_cases_last_reported").on(
      table.lastReportedAt,
    ),
  }),
)

export const generationFeedbackEvents = mysqlTable(
  "generation_feedback_events",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    eventNo: varchar("event_no", { length: 32 }).notNull(),
    caseId: bigint("case_id", { mode: "number", unsigned: true }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    reportedGenerationId: bigint("reported_generation_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    createdGenerationId: bigint("created_generation_id", {
      mode: "number",
      unsigned: true,
    }),
    requestId: varchar("request_id", { length: 128 }),
    eventType: varchar("event_type", { length: 30 }).notNull().default("user_report"),
    feedbackRound: int("feedback_round", { unsigned: true }).notNull().default(1),
    problemType: varchar("problem_type", { length: 50 }),
    problemNote: varchar("problem_note", { length: 1000 }),
    imageUrlSnapshot: varchar("image_url_snapshot", { length: 500 }),
    topicSnapshot: text("topic_snapshot").notNull(),
    inputPayloadSnapshot: json("input_payload_snapshot").$type<Record<string, unknown> | null>(),
    expandResultSnapshot: json("expand_result_snapshot").$type<Record<string, unknown> | null>(),
    promptSnapshot: longtext("prompt_snapshot"),
    generateResultSummary: json("generate_result_summary").$type<Record<string, unknown> | null>(),
    provider: varchar("provider", { length: 30 }),
    model: varchar("model", { length: 100 }),
    upstream: varchar("upstream", { length: 50 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    eventNoUnique: uniqueIndex("uk_generation_feedback_events_event_no").on(
      table.eventNo,
    ),
    caseCreatedIdx: index("idx_generation_feedback_events_case_created").on(
      table.caseId,
      table.createdAt,
    ),
    userCreatedIdx: index("idx_generation_feedback_events_user_created").on(
      table.userId,
      table.createdAt,
    ),
    reportedGenerationIdx: index(
      "idx_generation_feedback_events_reported_generation",
    ).on(table.reportedGenerationId),
    createdGenerationIdx: index(
      "idx_generation_feedback_events_created_generation",
    ).on(table.createdGenerationId),
    problemTypeIdx: index("idx_generation_feedback_events_problem_type").on(
      table.problemType,
    ),
    eventTypeIdx: index("idx_generation_feedback_events_event_type").on(
      table.eventType,
    ),
  }),
)

export const generationBatchExports = mysqlTable(
  "generation_batch_exports",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    exportNo: varchar("export_no", { length: 32 }).notNull(),
    batchId: bigint("batch_id", { mode: "number", unsigned: true }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("processing"),
    fileUrl: varchar("file_url", { length: 500 }),
    fileSize: int("file_size", { unsigned: true }),
    itemCount: int("item_count", { unsigned: true }).notNull().default(0),
    exportMode: varchar("export_mode", { length: 30 }).notNull().default("all_success"),
    watermarkEnabled: int("watermark_enabled").notNull().default(0),
    watermarkVersion: int("watermark_version"),
    errorMessage: varchar("error_message", { length: 500 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    exportNoUnique: uniqueIndex("uk_generation_batch_exports_export_no").on(
      table.exportNo,
    ),
    batchCreatedIdx: index("idx_generation_batch_exports_batch_created").on(
      table.batchId,
      table.createdAt,
    ),
    userCreatedIdx: index("idx_generation_batch_exports_user_created").on(
      table.userId,
      table.createdAt,
    ),
    statusUpdatedIdx: index("idx_generation_batch_exports_status_updated").on(
      table.status,
      table.updatedAt,
    ),
  }),
)

export const paymentTransactions = mysqlTable(
  "payment_transactions",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    paymentNo: varchar("payment_no", { length: 32 }).notNull(),
    orderId: bigint("order_id", { mode: "number", unsigned: true }).notNull(),
    attemptNo: int("attempt_no", { unsigned: true }).notNull().default(1),
    channel: varchar("channel", { length: 30 }).notNull(),
    outTradeNo: varchar("out_trade_no", { length: 64 }).notNull(),
    channelTransactionNo: varchar("channel_transaction_no", { length: 128 }),
    prepayId: varchar("prepay_id", { length: 128 }),
    tradeType: varchar("trade_type", { length: 30 }),
    qrCodeUrl: text("qr_code_url"),
    channelStatus: varchar("channel_status", { length: 30 })
      .notNull()
      .default("created"),
    expiredAt: datetime("expired_at", { mode: "string", fsp: 3 }),
    requestPayload: json("request_payload").$type<Record<string, unknown> | null>(),
    responsePayload: json("response_payload").$type<Record<string, unknown> | null>(),
    paidAt: datetime("paid_at", { mode: "string", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    paymentNoUnique: uniqueIndex("uk_payment_transactions_payment_no").on(
      table.paymentNo,
    ),
    outTradeNoUnique: uniqueIndex("uk_payment_transactions_out_trade_no").on(
      table.outTradeNo,
    ),
    orderAttemptUnique: uniqueIndex("uk_payment_transactions_order_attempt").on(
      table.orderId,
      table.attemptNo,
    ),
    orderIdx: index("idx_payment_transactions_order_id").on(table.orderId),
    channelTxnIdx: index("idx_payment_transactions_channel_tx_no").on(
      table.channelTransactionNo,
    ),
    channelStatusIdx: index("idx_payment_transactions_channel_status").on(
      table.channel,
      table.channelStatus,
    ),
  }),
)

export const paymentCallbacks = mysqlTable(
  "payment_callbacks",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    orderId: bigint("order_id", { mode: "number", unsigned: true }),
    paymentTransactionId: bigint("payment_transaction_id", {
      mode: "number",
      unsigned: true,
    }),
    channel: varchar("channel", { length: 30 }).notNull(),
    callbackType: varchar("callback_type", { length: 30 })
      .notNull()
      .default("pay_notify"),
    callbackId: varchar("callback_id", { length: 128 }),
    outTradeNo: varchar("out_trade_no", { length: 64 }),
    verifyStatus: varchar("verify_status", { length: 20 }).notNull(),
    processStatus: varchar("process_status", { length: 20 }).notNull(),
    headersJson: json("headers_json").$type<Record<string, string> | null>(),
    bodyText: longtext("body_text").notNull(),
    parsedJson: json("parsed_json").$type<Record<string, unknown> | null>(),
    errorMessage: varchar("error_message", { length: 500 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    processedAt: datetime("processed_at", { mode: "string", fsp: 3 }),
  },
  (table) => ({
    orderIdx: index("idx_payment_callbacks_order_id").on(table.orderId),
    paymentTxIdx: index("idx_payment_callbacks_payment_tx_id").on(
      table.paymentTransactionId,
    ),
    channelCreatedIdx: index("idx_payment_callbacks_channel_created_at").on(
      table.channel,
      table.createdAt,
    ),
    outTradeNoIdx: index("idx_payment_callbacks_out_trade_no").on(
      table.outTradeNo,
    ),
    verifyProcessIdx: index("idx_payment_callbacks_verify_process").on(
      table.verifyStatus,
      table.processStatus,
    ),
  }),
)

export const creditLedger = mysqlTable(
  "credit_ledger",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    ledgerNo: varchar("ledger_no", { length: 32 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    changeType: varchar("change_type", { length: 30 }).notNull(),
    direction: varchar("direction", { length: 10 }).notNull(),
    credits: int("credits", { unsigned: true }).notNull(),
    dailyGiftCredits: int("daily_gift_credits", { unsigned: true })
      .notNull()
      .default(0),
    permanentCredits: int("permanent_credits", { unsigned: true })
      .notNull()
      .default(0),
    dailyGiftDate: varchar("daily_gift_date", { length: 10 }),
    balanceBefore: int("balance_before").notNull(),
    balanceAfter: int("balance_after").notNull(),
    relatedOrderId: bigint("related_order_id", { mode: "number", unsigned: true }),
    relatedGenerationId: bigint("related_generation_id", {
      mode: "number",
      unsigned: true,
    }),
    remark: varchar("remark", { length: 255 }),
    operatorUserId: bigint("operator_user_id", { mode: "number", unsigned: true }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    ledgerNoUnique: uniqueIndex("uk_credit_ledger_ledger_no").on(table.ledgerNo),
    userCreatedIdx: index("idx_credit_ledger_user_id_created_at").on(
      table.userId,
      table.createdAt,
    ),
    orderIdx: index("idx_credit_ledger_related_order_id").on(table.relatedOrderId),
    generationIdx: index("idx_credit_ledger_related_generation_id").on(
      table.relatedGenerationId,
    ),
    operatorIdx: index("idx_credit_ledger_operator_user_id").on(
      table.operatorUserId,
    ),
  }),
)

export const membershipGrants = mysqlTable(
  "membership_grants",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    grantNo: varchar("grant_no", { length: 32 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    orderId: bigint("order_id", { mode: "number", unsigned: true }),
    membershipPlanId: bigint("membership_plan_id", { mode: "number", unsigned: true }),
    sourceType: varchar("source_type", { length: 30 }).notNull().default("order"),
    sourceId: bigint("source_id", { mode: "number", unsigned: true }),
    durationDays: int("duration_days", { unsigned: true }),
    tierBefore: varchar("tier_before", { length: 20 }).notNull(),
    tierAfter: varchar("tier_after", { length: 20 }).notNull(),
    expireAtBefore: datetime("expire_at_before", { mode: "string", fsp: 3 }),
    expireAtAfter: datetime("expire_at_after", { mode: "string", fsp: 3 }),
    remark: varchar("remark", { length: 255 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    grantNoUnique: uniqueIndex("uk_membership_grants_grant_no").on(table.grantNo),
    userCreatedIdx: index("idx_membership_grants_user_id_created_at").on(
      table.userId,
      table.createdAt,
    ),
    orderIdx: index("idx_membership_grants_order_id").on(table.orderId),
    planIdx: index("idx_membership_grants_plan_id").on(table.membershipPlanId),
    sourceIdx: index("idx_membership_grants_source").on(
      table.sourceType,
      table.sourceId,
    ),
  }),
)

export const announcements = mysqlTable(
  "announcements",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    announcementNo: varchar("announcement_no", { length: 32 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    summary: varchar("summary", { length: 255 }),
    contentJson: json("content_json").$type<AnnouncementContent>().notNull(),
    status: varchar("status", { length: 20 }).notNull().default("draft"),
    priority: int("priority").notNull().default(0),
    requireAck: int("require_ack").notNull().default(1),
    startsAt: datetime("starts_at", { mode: "string", fsp: 3 }),
    endsAt: datetime("ends_at", { mode: "string", fsp: 3 }),
    publishedAt: datetime("published_at", { mode: "string", fsp: 3 }),
    createdByAdminUserId: bigint("created_by_admin_user_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    updatedByAdminUserId: bigint("updated_by_admin_user_id", {
      mode: "number",
      unsigned: true,
    }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    noUnique: uniqueIndex("uk_announcements_no").on(table.announcementNo),
    statusWindowIdx: index("idx_announcements_status_window").on(
      table.status,
      table.startsAt,
      table.endsAt,
    ),
    priorityPublishedIdx: index("idx_announcements_priority_published").on(
      table.priority,
      table.publishedAt,
    ),
    createdByIdx: index("idx_announcements_created_by").on(
      table.createdByAdminUserId,
    ),
  }),
)

export const announcementReads = mysqlTable(
  "announcement_reads",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    announcementId: bigint("announcement_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    readAt: datetime("read_at", { mode: "string", fsp: 3 }).notNull(),
    ip: varchar("ip", { length: 64 }),
    userAgent: varchar("user_agent", { length: 500 }),
  },
  (table) => ({
    userUnique: uniqueIndex("uk_announcement_reads_user").on(
      table.announcementId,
      table.userId,
    ),
    userReadIdx: index("idx_announcement_reads_user_read").on(
      table.userId,
      table.readAt,
    ),
    announcementReadIdx: index("idx_announcement_reads_announcement_read").on(
      table.announcementId,
      table.readAt,
    ),
  }),
)

export const adminActionLogs = mysqlTable(
  "admin_action_logs",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    adminUserId: bigint("admin_user_id", { mode: "number", unsigned: true }).notNull(),
    actionType: varchar("action_type", { length: 50 }).notNull(),
    targetType: varchar("target_type", { length: 50 }).notNull(),
    targetId: bigint("target_id", { mode: "number", unsigned: true }),
    detailJson: json("detail_json").$type<Record<string, unknown> | null>(),
    ip: varchar("ip", { length: 64 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    adminCreatedIdx: index("idx_admin_action_logs_admin_user_id_created_at").on(
      table.adminUserId,
      table.createdAt,
    ),
    targetIdx: index("idx_admin_action_logs_target_type_target_id").on(
      table.targetType,
      table.targetId,
    ),
  }),
)
