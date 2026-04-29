"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"

import { ApiError, apiFetch } from "@/lib/api-client"
import type {
  GenerationBillingMode,
  GenerationQualityStatus,
  GenerationVariantGroupPayload,
  StoredImageProvider,
} from "@/types/generator"
import type {
  GenerationRecord,
  GenerationVariantGroup,
  RechargeRecord,
  User,
  WatermarkSettings,
} from "@/types/user"

type AuthState = {
  user: User | null
  balance: number
  generations: GenerationRecord[]
  generationGroups: GenerationVariantGroup[]
  recharges: RechargeRecord[]
  ready: boolean
}

type AuthContextValue = AuthState & {
  login: (
    account: string,
    password: string,
    captcha?: { token: string; answer: string },
  ) => Promise<User>
  register: (input: {
    email: string
    phone: string
    password: string
    verificationCode: string
    name?: string
    inviteCode?: string
  }) => Promise<User>
  logout: () => Promise<void>
  refreshAccount: () => Promise<void>
  refresh: () => Promise<boolean>
  refreshOrders: () => Promise<void>
  refreshGenerations: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const SESSION_NOT_SAVED_MESSAGE =
  "登录成功但浏览器没有保存登录状态，请确认正在使用 HTTPS 域名访问后重试"

type ApiUserPayload = {
  id: string
  email: string
  phone?: string | null
  inviteCode?: string | null
  invitedByUserId?: string | null
  name: string
  role: string
  status: string
  vipTier?: string
  vipExpireAt?: string | null
  createdAt: string
  updatedAt: string
  lastLoginAt?: string | null
  watermark?: {
    institutionName?: string
    logoUrl?: string | null
    enabled?: boolean
    opacity?: number
    version?: number
    updatedAt?: string | null
  }
  featureUsage?: {
    qrDownload?: {
      allowed: boolean
      usedCount: number
      limit: number | null
      remaining: number | null
      unlimited: boolean
      reason?: string
      message?: string
    } | null
  }
  wallet: {
    availableCredits: number
  }
}

type GenerationRecordApiPayload = {
  id?: string
  generationNo?: string
  title?: string
  topic: string
  style: string
  provider?: StoredImageProvider
  imageUrl: string | null
  cost: number
  status: string
  watermarkEnabled?: boolean
  errorMessage?: string | null
  batchNo?: string | null
  batchIndex?: number | null
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number
  variantTotalCostCredits?: number | null
  sourceGenerationId?: string | null
  rootGenerationId?: string | null
  feedbackCaseId?: string | null
  feedbackCaseNo?: string | null
  regenerationIndex?: number
  billingMode?: GenerationBillingMode | string
  qualityStatus?: GenerationQualityStatus | string
  createdAt: string
}

function mapWatermarkSettings(
  watermark: ApiUserPayload["watermark"] | null | undefined,
): WatermarkSettings {
  return {
    institutionName: watermark?.institutionName?.trim() || "",
    logoUrl: watermark?.logoUrl ?? null,
    enabled: Boolean(watermark?.enabled),
    opacity: watermark?.opacity ?? 35,
    version: watermark?.version ?? 1,
    updatedAt: watermark?.updatedAt ?? null,
  }
}

function mapUser(user: ApiUserPayload | null): User | null {
  if (!user) return null

  return {
    id: user.id,
    email: user.email,
    phone: user.phone ?? null,
    inviteCode: user.inviteCode ?? null,
    invitedByUserId: user.invitedByUserId ?? null,
    name: user.name,
    role: user.role === "admin" ? "admin" : "user",
    status: user.status === "disabled" ? "disabled" : "active",
    vipTier: user.vipTier === "super" ? "super" : user.vipTier === "vip" ? "vip" : "free",
    vipExpireAt: user.vipExpireAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt ?? null,
    watermark: mapWatermarkSettings(user.watermark),
    featureUsage: {
      qrDownload: user.featureUsage?.qrDownload ?? null,
    },
  }
}

function mapRechargeRecord(
  input: {
    id: string
    orderNo?: string
    packageId: string | null
    packageName: string
    credits: number
    amount: number
    status: string
    payChannel?: string | null
    paidAt?: string | null
    expiredAt?: string | null
    createdAt: string
  },
  userId: string,
): RechargeRecord {
  return {
    id: input.id,
    orderNo: input.orderNo,
    userId,
    packageId: input.packageId,
    packageName: input.packageName,
    credits: input.credits,
    amount: input.amount,
    status:
      input.status === "paid"
        ? "success"
        : input.status === "pending"
          ? "pending"
          : input.status === "refunded"
            ? "refunded"
            : input.status === "closed"
              ? "closed"
              : "failed",
    payChannel: input.payChannel ?? null,
    paidAt: input.paidAt ?? null,
    expiredAt: input.expiredAt ?? null,
    createdAt: input.createdAt,
  }
}

function mapGenerationRecord(
  input: {
    id?: string
    generationNo?: string
    title?: string
    topic: string
    style: string
    provider?: StoredImageProvider
    imageUrl: string | null
    cost: number
    status: string
    watermarkEnabled?: boolean
    errorMessage?: string | null
    batchNo?: string | null
    batchIndex?: number | null
    variantGroupNo?: string | null
    variantIndex?: number | null
    variantCount?: number
    variantTotalCostCredits?: number | null
    sourceGenerationId?: string | null
    rootGenerationId?: string | null
    feedbackCaseId?: string | null
    feedbackCaseNo?: string | null
    regenerationIndex?: number
    billingMode?: GenerationBillingMode | string
    qualityStatus?: GenerationQualityStatus | string
    createdAt: string
  },
  userId: string,
): GenerationRecord {
  const generationNo = input.generationNo ?? input.id

  return {
    id: input.id ?? generationNo ?? `${userId}-${input.createdAt}-${input.topic}`,
    generationNo,
    userId,
    title: input.title ?? input.topic,
    topic: input.topic,
    style: input.style,
    provider: input.provider,
    imageUrl: input.imageUrl,
    cost: input.cost,
    status:
      input.status === "success"
        ? "success"
        : input.status === "processing"
          ? "processing"
          : input.status === "queued"
            ? "queued"
            : "failed",
    watermarkEnabled: Boolean(input.watermarkEnabled),
    errorMessage: input.errorMessage ?? null,
    batchNo: input.batchNo ?? null,
    batchIndex: input.batchIndex ?? null,
    variantGroupNo: input.variantGroupNo ?? null,
    variantIndex: input.variantIndex ?? null,
    variantCount: input.variantCount ?? 1,
    variantTotalCostCredits: input.variantTotalCostCredits ?? null,
    sourceGenerationId: input.sourceGenerationId ?? null,
    rootGenerationId: input.rootGenerationId ?? null,
    feedbackCaseId: input.feedbackCaseId ?? null,
    feedbackCaseNo: input.feedbackCaseNo ?? null,
    regenerationIndex: input.regenerationIndex ?? 0,
    billingMode: input.billingMode ?? "normal",
    qualityStatus: input.qualityStatus ?? "normal",
    createdAt: input.createdAt,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [balance, setBalance] = useState<number>(0)
  const [generations, setGenerations] = useState<GenerationRecord[]>([])
  const [generationGroups, setGenerationGroups] = useState<GenerationVariantGroup[]>([])
  const [recharges, setRecharges] = useState<RechargeRecord[]>([])
  const [ready, setReady] = useState(false)

  const refreshAccount = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: ApiUserPayload
      }>("/api/me")

      const mapped = mapUser(data.user)
      if (!mapped) {
        throw new Error("用户信息读取失败")
      }

      setUser(mapped)
      setBalance(data.user.wallet.availableCredits)
      setReady(true)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null)
        setBalance(0)
        setRecharges([])
        setGenerations([])
        setGenerationGroups([])
        setReady(true)
        return
      }

      throw (error instanceof Error ? error : new Error("会话刷新失败"))
    }
  }, [])

  const refreshOrders = useCallback(async () => {
    if (!user) {
      setRecharges([])
      return
    }

    const data = await apiFetch<{
      orders: Array<{
        id: string
        orderNo?: string
        packageId: string | null
        packageName: string
        credits: number
        amount: number
        status: string
        payChannel?: string | null
        paidAt?: string | null
        expiredAt?: string | null
        createdAt: string
      }>
    }>("/api/orders")

    setRecharges(data.orders.map((item) => mapRechargeRecord(item, user.id)))
  }, [user])

  const refreshGenerations = useCallback(async () => {
    if (!user) {
      setGenerations([])
      setGenerationGroups([])
      return
    }

    const data = await apiFetch<{
      generations: GenerationRecordApiPayload[]
      generationGroups?: GenerationVariantGroupPayload[]
    }>("/api/generations")

    setGenerations(
      data.generations.map((item) => mapGenerationRecord(item, user.id)),
    )
    setGenerationGroups(data.generationGroups ?? [])
  }, [user])

  const refresh = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: ApiUserPayload
      }>("/api/me")

      const mapped = mapUser(data.user)
      if (!mapped) {
        throw new Error("用户信息读取失败")
      }

      setUser(mapped)
      setBalance(data.user.wallet.availableCredits)
      setReady(true)

      const [ordersResult, generationsResult] = await Promise.allSettled([
        apiFetch<{
          orders: Array<{
            id: string
            orderNo?: string
            packageId: string | null
            packageName: string
            credits: number
            amount: number
            status: string
            payChannel?: string | null
            paidAt?: string | null
            expiredAt?: string | null
            createdAt: string
          }>
        }>("/api/orders"),
        apiFetch<{
          generations: GenerationRecordApiPayload[]
          generationGroups?: GenerationVariantGroupPayload[]
        }>("/api/generations"),
      ])

      if (ordersResult.status === "fulfilled") {
        setRecharges(
          ordersResult.value.orders.map((item: {
            id: string
            orderNo?: string
            packageId: string | null
            packageName: string
            credits: number
            amount: number
            status: string
            payChannel?: string | null
            paidAt?: string | null
            expiredAt?: string | null
            createdAt: string
          }) =>
            mapRechargeRecord(item, mapped.id),
          ),
        )
      } else {
        setRecharges([])
      }

      if (generationsResult.status === "fulfilled") {
        setGenerations(
          generationsResult.value.generations.map((item) =>
            mapGenerationRecord(item, mapped.id),
          ),
        )
        setGenerationGroups(generationsResult.value.generationGroups ?? [])
      } else {
        setGenerations([])
        setGenerationGroups([])
      }

      return true
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null)
        setBalance(0)
        setRecharges([])
        setGenerations([])
        setGenerationGroups([])
        setReady(true)
        return false
      }

      throw (error instanceof Error ? error : new Error("会话刷新失败"))
    }
  }, [])

  const login = useCallback(
    async (
      account: string,
      password: string,
      captcha?: { token: string; answer: string },
    ) => {
      const data = await apiFetch<{
        user: ApiUserPayload
      }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          account,
          password,
          captchaToken: captcha?.token,
          captchaAnswer: captcha?.answer,
        }),
      })

      const mapped = mapUser(data.user)
      if (!mapped) {
        throw new Error("登录失败")
      }

      const sessionReady = await refresh()
      if (!sessionReady) {
        throw new ApiError(SESSION_NOT_SAVED_MESSAGE, 401)
      }

      return mapped
    },
    [refresh],
  )

  const register = useCallback(
    async (input: {
      email: string
      phone: string
      password: string
      verificationCode: string
      name?: string
      inviteCode?: string
    }) => {
      const data = await apiFetch<{
        user: ApiUserPayload
      }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: input.email,
          phone: input.phone,
          password: input.password,
          verificationCode: input.verificationCode,
          name: input.name,
          inviteCode: input.inviteCode,
        }),
      })

      const mapped = mapUser(data.user)
      if (!mapped) {
        throw new Error("注册失败")
      }

      const sessionReady = await refresh()
      if (!sessionReady) {
        throw new ApiError(SESSION_NOT_SAVED_MESSAGE, 401)
      }

      return mapped
    },
    [refresh],
  )

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", {
      method: "POST",
    }).catch(() => null)

    setUser(null)
    setBalance(0)
    setRecharges([])
    setGenerations([])
    setGenerationGroups([])
  }, [])

  useEffect(() => {
    refresh()
      .catch((error) => {
        console.error("[auth] refresh error:", error)
      })
      .finally(() => {
        setReady(true)
      })
  }, [refresh])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      balance,
      generations,
      generationGroups,
      recharges,
      ready,
      login,
      register,
      logout,
      refreshAccount,
      refresh,
      refreshOrders,
      refreshGenerations,
    }),
    [
      user,
      balance,
      generations,
      generationGroups,
      recharges,
      ready,
      login,
      register,
      logout,
      refreshAccount,
      refresh,
      refreshOrders,
      refreshGenerations,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth 必须在 <AuthProvider> 内使用")
  return ctx
}

export function useOptionalAuth() {
  return useContext(AuthContext)
}
