import "server-only"

import { eq } from "drizzle-orm"

import { DAILY_LOGIN_GIFT_CREDITS } from "@/src/server/config/business"
import { db } from "@/src/server/db"
import { wallets } from "@/src/server/db/schema"
import {
  applyWalletChange,
  ensureWallet,
} from "@/src/server/services/wallet-service"
import { nowIso, todayBeijingDate } from "@/src/server/utils/time"

type Executor = any

export async function markDailyLoginGiftHandledForToday(
  userId: number,
  executor: Executor = db,
) {
  await ensureWallet(userId, executor)

  await executor
    .update(wallets)
    .set({
      dailyGiftCredits: 0,
      dailyGiftDate: todayBeijingDate(),
      updatedAt: nowIso(),
    })
    .where(eq(wallets.userId, userId))
}

export async function grantDailyLoginGiftIfNeeded(
  userId: number,
  executor: Executor = db,
) {
  const today = todayBeijingDate()

  const grantInTransaction = async (tx: Executor) => {
    await ensureWallet(userId, tx)

    const [wallet] = await tx
      .select()
      .from(wallets)
      .where(eq(wallets.userId, userId))
      .limit(1)
      .for("update")

    if (!wallet) {
      throw new Error("钱包初始化失败")
    }

    if (wallet.dailyGiftDate === today) {
      return {
        granted: false,
        expiredCredits: 0,
        grantedCredits: 0,
        dailyGiftDate: today,
      }
    }

    const expiredCredits = Math.min(
      Math.max(0, wallet.dailyGiftCredits ?? 0),
      Math.max(0, wallet.availableCredits),
    )

    if (expiredCredits > 0) {
      await applyWalletChange(tx, {
        userId,
        changeType: "daily_login_gift_expire",
        direction: "out",
        credits: expiredCredits,
        bucketPolicy: "daily_gift",
        dailyGiftDate: wallet.dailyGiftDate,
        setDailyGiftDate: wallet.dailyGiftDate,
        remark: "每日赠送 AI 点未使用部分过期",
      })
    }

    await applyWalletChange(tx, {
      userId,
      changeType: "daily_login_gift",
      direction: "in",
      credits: DAILY_LOGIN_GIFT_CREDITS,
      bucketPolicy: "daily_gift",
      dailyGiftDate: today,
      setDailyGiftDate: today,
      remark: "每日登录赠送 AI 点",
    })

    return {
      granted: true,
      expiredCredits,
      grantedCredits: DAILY_LOGIN_GIFT_CREDITS,
      dailyGiftDate: today,
    }
  }

  if (typeof executor.transaction === "function") {
    return executor.transaction(grantInTransaction)
  }

  return grantInTransaction(executor)
}
