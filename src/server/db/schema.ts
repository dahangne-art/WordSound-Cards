import {
  bigint,
  datetime,
  index,
  int,
  json,
  longtext,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core"

export const users = mysqlTable(
  "users",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    userNo: varchar("user_no", { length: 32 }).notNull(),
    email: varchar("email", { length: 191 }).notNull(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    name: varchar("name", { length: 100 }),
    avatarUrl: varchar("avatar_url", { length: 500 }),
    role: varchar("role", { length: 20 }).notNull().default("user"),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    lastLoginAt: datetime("last_login_at", { mode: "string", fsp: 3 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    userNoUnique: uniqueIndex("uk_users_user_no").on(table.userNo),
    emailUnique: uniqueIndex("uk_users_email").on(table.email),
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

export const wallets = mysqlTable(
  "wallets",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    availableCredits: int("available_credits").notNull().default(0),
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

export const orders = mysqlTable(
  "orders",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    orderNo: varchar("order_no", { length: 32 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    packageId: bigint("package_id", { mode: "number", unsigned: true }).notNull(),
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

export const generationRecords = mysqlTable(
  "generation_records",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    generationNo: varchar("generation_no", { length: 32 }).notNull(),
    requestId: varchar("request_id", { length: 64 }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    topic: varchar("topic", { length: 255 }).notNull(),
    style: varchar("style", { length: 50 }).notNull(),
    provider: varchar("provider", { length: 30 }).notNull().default("gemini"),
    costCredits: int("cost_credits").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("processing"),
    imageUrl: varchar("image_url", { length: 500 }),
    inputPayload: json("input_payload").$type<Record<string, unknown> | null>(),
    expandResult: json("expand_result").$type<Record<string, unknown> | null>(),
    generateResult: json("generate_result").$type<Record<string, unknown> | null>(),
    errorMessage: varchar("error_message", { length: 500 }),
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
    statusCreatedIdx: index("idx_generation_records_status_created_at").on(
      table.status,
      table.createdAt,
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
