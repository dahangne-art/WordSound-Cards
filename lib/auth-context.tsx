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
import type { StoredImageProvider } from "@/types/generator"
import type {
  GenerationRecord,
  RechargeRecord,
  User,
  WatermarkSettings,
} from "@/types/user"

type AuthState = {
  user: User | null
  balance: number
  generations: GenerationRecord[]
  recharges: RechargeRecord[]
  ready: boolean
}

type AuthContextValue = AuthState & {
  login: (email: string, password: string) => Promise<User>
  register: (input: {
    email: string
    phone: string
    password: string
    verificationCode: string
    name?: string
  }) => Promise<User>
  logout: () => Promise<void>
  refreshAccount: () => Promise<void>
  refresh: () => Promise<void>
  refreshOrders: () => Promise<void>
  refreshGenerations: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

type ApiUserPayload = {
  id: string
  email: string
  phone?: string | null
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
  wallet: {
    availableCredits: number
  }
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
    name: user.name,
    role: user.role === "admin" ? "admin" : "user",
    status: user.status === "disabled" ? "disabled" : "active",
    vipTier: user.vipTier === "super" ? "super" : user.vipTier === "vip" ? "vip" : "free",
    vipExpireAt: user.vipExpireAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt ?? null,
    watermark: mapWatermarkSettings(user.watermark),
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
    id: string
    generationNo?: string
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
    createdAt: string
  },
  userId: string,
): GenerationRecord {
  return {
    id: input.id,
    generationNo: input.generationNo,
    userId,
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
    createdAt: input.createdAt,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [balance, setBalance] = useState<number>(0)
  const [generations, setGenerations] = useState<GenerationRecord[]>([])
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
      return
    }

    const data = await apiFetch<{
      generations: Array<{
        id: string
        generationNo?: string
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
        createdAt: string
      }>
    }>("/api/generations")

    setGenerations(
      data.generations.map((item) => mapGenerationRecord(item, user.id)),
    )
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
          generations: Array<{
            id: string
            generationNo?: string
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
            createdAt: string
          }>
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
          generationsResult.value.generations.map((item: {
            id: string
            generationNo?: string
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
            createdAt: string
          }) =>
            mapGenerationRecord(item, mapped.id),
          ),
        )
      } else {
        setGenerations([])
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null)
        setBalance(0)
        setRecharges([])
        setGenerations([])
        setReady(true)
        return
      }

      throw (error instanceof Error ? error : new Error("会话刷新失败"))
    }
  }, [])

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiFetch<{
        user: ApiUserPayload
      }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
        }),
      })

      const mapped = mapUser(data.user)
      if (!mapped) {
        throw new Error("登录失败")
      }

      setUser(mapped)
      setBalance(data.user.wallet.availableCredits)
      await refresh()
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
        }),
      })

      const mapped = mapUser(data.user)
      if (!mapped) {
        throw new Error("注册失败")
      }

      setUser(mapped)
      setBalance(data.user.wallet.availableCredits)
      setRecharges([])
      setGenerations([])
      await refresh()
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
