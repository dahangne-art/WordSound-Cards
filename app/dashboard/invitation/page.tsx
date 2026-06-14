"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import { Check, Copy, Gift, Loader2, Users } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PaginationControls } from "@/components/pagination-controls"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { apiFetch } from "@/lib/api-client"
import { GARDENER_BIRD_ASSETS } from "@/lib/brand-assets"
import { formatCurrency, formatDateTime } from "@/lib/format"
import type { PaginationMeta } from "@/types/pagination"

const PAGE_SIZE = 20
const INVITATION_MASCOT_IMAGE = GARDENER_BIRD_ASSETS.invitation

type InvitationSummary = {
  inviteCode: string
  inviteUrl: string
  invitedCount: number
  rewardedCredits: number
  registrationRewardedCredits: number
  rechargeRebateCredits: number
  totalRewardedCredits: number
  records: Array<{
    recordNo: string
    inviteCode: string
    inviteeName: string
    inviteeEmail: string
    inviterRewardCredits: number
    createdAt: string
  }>
  rechargeRebateRecords: Array<{
    recordNo: string
    orderNo: string
    baseAmountFen: number
    rebateAmountFen: number
    rebateCredits: number
    createdAt: string
  }>
  recordsPagination: PaginationMeta
  rechargeRebatePagination: PaginationMeta
}

export default function InvitationPage() {
  const [summary, setSummary] = useState<InvitationSummary | null>(null)
  const [recordsPage, setRecordsPage] = useState(1)
  const [rebatePage, setRebatePage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [copying, setCopying] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function loadInvitation(
    nextRecordsPage = recordsPage,
    nextRebatePage = rebatePage,
  ) {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({
        recordsPage: String(nextRecordsPage),
        rebatePage: String(nextRebatePage),
        pageSize: String(PAGE_SIZE),
      })
      const data = await apiFetch<{ invitation: InvitationSummary }>(
        `/api/me/invitation?${params.toString()}`,
      )
      if (
        data.invitation.records.length === 0 &&
        nextRecordsPage > 1 &&
        data.invitation.recordsPagination.total > 0
      ) {
        const previousPage = nextRecordsPage - 1
        setRecordsPage(previousPage)
        await loadInvitation(previousPage, nextRebatePage)
        return
      }
      if (
        data.invitation.rechargeRebateRecords.length === 0 &&
        nextRebatePage > 1 &&
        data.invitation.rechargeRebatePagination.total > 0
      ) {
        const previousPage = nextRebatePage - 1
        setRebatePage(previousPage)
        await loadInvitation(nextRecordsPage, previousPage)
        return
      }
      setSummary(data.invitation)
    } catch (err) {
      setError(err instanceof Error ? err.message : "邀请信息加载失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadInvitation()
  }, [])

  async function copyInviteUrl() {
    if (!summary?.inviteUrl) return
    setCopying(true)
    setCopied(false)
    try {
      await navigator.clipboard.writeText(summary.inviteUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch (err) {
      setError(err instanceof Error ? err.message : "复制失败")
    } finally {
      setCopying(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          邀请有礼
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          邀请朋友一起使用园丁AI。邀请一个人注册送 24 个 AI 点；被邀请好友充值后，你可获得其实付金额
          20% 对应的 AI 点返还。
        </p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          正在加载邀请信息…
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {summary ? (
        <>
          <section className="overflow-hidden rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-muted-foreground">
                  我的邀请码
                </div>
                <div className="mt-3 font-mono text-4xl font-semibold tracking-widest">
                  {summary.inviteCode}
                </div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  园丁鸟已经帮你把邀请链接准备好，分享给朋友或老师即可获得奖励。
                </p>
              </div>

              <div
                className="pointer-events-none relative h-28 w-28 shrink-0 self-center overflow-hidden rounded-[1.6rem] border border-[#eadcc7] bg-[#fffdf7] shadow-[0_20px_52px_-38px_rgba(44,33,25,0.78)] md:h-32 md:w-32"
                aria-hidden="true"
              >
                <Image
                  src={INVITATION_MASCOT_IMAGE}
                  alt=""
                  fill
                  sizes="(min-width: 768px) 128px, 112px"
                  className="object-cover"
                />
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-3 md:flex-row">
              <Input
                readOnly
                value={summary.inviteUrl}
                className="font-mono text-xs"
              />
              <Button
                type="button"
                className="shrink-0"
                disabled={copying}
                onClick={() => void copyInviteUrl()}
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4" />
                    已复制
                  </>
                ) : copying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    复制中
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    复制链接
                  </>
                )}
              </Button>
            </div>
          </section>

          <div className="grid gap-4 md:grid-cols-4">
            <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Users className="h-4 w-4" />
                已邀请人数
              </div>
              <div className="mt-3 font-serif text-4xl font-semibold tabular-nums">
                {summary.invitedCount}
              </div>
            </section>
            <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Gift className="h-4 w-4" />
                总邀请收益
              </div>
              <div className="mt-3 font-serif text-4xl font-semibold tabular-nums">
                {summary.totalRewardedCredits}
                <span className="ml-1 text-sm text-muted-foreground">AI 点</span>
              </div>
            </section>
            <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Gift className="h-4 w-4" />
                注册奖励
              </div>
              <div className="mt-3 font-serif text-4xl font-semibold tabular-nums">
                {summary.registrationRewardedCredits}
                <span className="ml-1 text-sm text-muted-foreground">AI 点</span>
              </div>
            </section>
            <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Gift className="h-4 w-4" />
                充值返点
              </div>
              <div className="mt-3 font-serif text-4xl font-semibold tabular-nums">
                {summary.rechargeRebateCredits}
                <span className="ml-1 text-sm text-muted-foreground">AI 点</span>
              </div>
            </section>
          </div>

          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>被邀请用户</TableHead>
                  <TableHead>邀请码</TableHead>
                  <TableHead>奖励</TableHead>
                  <TableHead>时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.records.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      暂无邀请记录
                    </TableCell>
                  </TableRow>
                ) : (
                  summary.records.map((record) => (
                    <TableRow key={record.recordNo}>
                      <TableCell>
                        <div className="font-medium">{record.inviteeName}</div>
                        <div className="text-xs text-muted-foreground">
                          {record.inviteeEmail}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {record.inviteCode}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        +{record.inviterRewardCredits} AI 点
                      </TableCell>
                      <TableCell>{formatDateTime(record.createdAt)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            <PaginationControls
              pagination={summary.recordsPagination}
              disabled={loading}
              onPageChange={(nextPage) => {
                setRecordsPage(nextPage)
                void loadInvitation(nextPage, rebatePage)
              }}
            />
          </section>

          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>来源订单</TableHead>
                  <TableHead>实付金额</TableHead>
                  <TableHead>返点金额</TableHead>
                  <TableHead>到账</TableHead>
                  <TableHead>时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.rechargeRebateRecords.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      暂无充值返点记录
                    </TableCell>
                  </TableRow>
                ) : (
                  summary.rechargeRebateRecords.map((record) => (
                    <TableRow key={record.recordNo}>
                      <TableCell className="font-mono text-xs">
                        {record.orderNo}
                      </TableCell>
                      <TableCell>
                        {formatCurrency(record.baseAmountFen / 100)}
                      </TableCell>
                      <TableCell>
                        {formatCurrency(record.rebateAmountFen / 100)}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        +{record.rebateCredits} AI 点
                      </TableCell>
                      <TableCell>{formatDateTime(record.createdAt)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            <PaginationControls
              pagination={summary.rechargeRebatePagination}
              disabled={loading}
              onPageChange={(nextPage) => {
                setRebatePage(nextPage)
                void loadInvitation(recordsPage, nextPage)
              }}
            />
          </section>
        </>
      ) : null}
    </div>
  )
}
