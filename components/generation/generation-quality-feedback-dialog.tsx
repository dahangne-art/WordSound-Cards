"use client"

import { useEffect, useMemo, useState } from "react"
import { Loader2, RotateCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ApiError, apiFetch } from "@/lib/api-client"
import type {
  GenerationFeedbackCasePayload,
  GenerationFeedbackEventPayload,
  GenerationFeedbackProblemType,
} from "@/types/generator"

export type FeedbackGenerationPayload = {
  id: string
  generationNo: string
  topic: string
  style: string
  provider?: string
  imageUrl: string | null
  cost: number
  status: string
  errorMessage?: string | null
  watermarkEnabled?: boolean
  regenerationIndex?: number
}

type FeedbackResponse = {
  case: GenerationFeedbackCasePayload
  event: GenerationFeedbackEventPayload | null
  nextAction: "regenerating" | "contact_required" | "already_processing"
  generation: FeedbackGenerationPayload | null
  didRefund: boolean
}

const PROBLEM_OPTIONS: Array<{
  value: GenerationFeedbackProblemType
  label: string
}> = [
  { value: "label_error", label: "文字标注错误" },
  { value: "spelling_error", label: "英文拼写错误" },
  { value: "translation_error", label: "中文解释错误" },
  { value: "scene_mismatch", label: "画面不符合场景" },
  { value: "layout_issue", label: "排版遮挡或文字不清" },
  { value: "other", label: "其他" },
]

const ACKNOWLEDGEMENT_TEXT = "我已知晓"

function createRequestId() {
  const raw =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`

  return raw.replace(/[^a-z0-9]/gi, "").slice(0, 48)
}

export function GenerationQualityFeedbackDialog({
  open,
  generationNo,
  defaultEmail,
  defaultPhone,
  onOpenChange,
  onRegenerationCreated,
  onContactSubmitted,
}: {
  open: boolean
  generationNo?: string | null
  defaultEmail?: string | null
  defaultPhone?: string | null
  onOpenChange: (open: boolean) => void
  onRegenerationCreated?: (
    generation: FeedbackGenerationPayload,
    context: {
      didRefund: boolean
      feedbackCase: GenerationFeedbackCasePayload
    },
  ) => void
  onContactSubmitted?: () => void
}) {
  const [problemType, setProblemType] =
    useState<GenerationFeedbackProblemType>("label_error")
  const [problemNote, setProblemNote] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submittingContact, setSubmittingContact] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resultCase, setResultCase] =
    useState<GenerationFeedbackCasePayload | null>(null)
  const [contactMode, setContactMode] = useState(false)
  const [email, setEmail] = useState(defaultEmail ?? "")
  const [phone, setPhone] = useState(defaultPhone ?? "")
  const [notifyChannel, setNotifyChannel] = useState<"sms" | "email" | "both">(
    defaultEmail && defaultPhone ? "both" : defaultEmail ? "email" : "sms",
  )
  const [contactNote, setContactNote] = useState("")
  const [submittedContact, setSubmittedContact] = useState(false)
  const [acknowledgementInput, setAcknowledgementInput] = useState("")
  const [pendingAcknowledgement, setPendingAcknowledgement] = useState<{
    generation: FeedbackGenerationPayload
    didRefund: boolean
    feedbackCase: GenerationFeedbackCasePayload
  } | null>(null)

  const contactInvalid = useMemo(
    () => !email.trim() && !phone.trim(),
    [email, phone],
  )
  const acknowledgementConfirmed =
    acknowledgementInput.trim() === ACKNOWLEDGEMENT_TEXT

  useEffect(() => {
    if (!open) {
      setProblemType("label_error")
      setProblemNote("")
      setSubmitting(false)
      setSubmittingContact(false)
      setError(null)
      setResultCase(null)
      setContactMode(false)
      setSubmittedContact(false)
      setContactNote("")
      setAcknowledgementInput("")
      setPendingAcknowledgement(null)
      setEmail(defaultEmail ?? "")
      setPhone(defaultPhone ?? "")
      setNotifyChannel(defaultEmail && defaultPhone ? "both" : defaultEmail ? "email" : "sms")
    }
  }, [defaultEmail, defaultPhone, open])

  async function submitFeedback() {
    if (!generationNo || submitting) return

    setSubmitting(true)
    setError(null)
    try {
      const data = await apiFetch<FeedbackResponse>(
        `/api/generations/${generationNo}/quality-feedback`,
        {
          method: "POST",
          body: JSON.stringify({
            problemType,
            problemNote,
            requestId: createRequestId(),
          }),
        },
      )

      setResultCase(data.case)
      if (data.nextAction === "contact_required") {
        setContactMode(true)
        return
      }

      if (data.generation) {
        setPendingAcknowledgement({
          generation: data.generation,
          didRefund: data.didRefund,
          feedbackCase: data.case,
        })
        return
      }
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "登录状态已失效，请重新登录"
          : err instanceof Error
            ? err.message
            : "反馈提交失败",
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function submitContact() {
    if (!resultCase || contactInvalid || submittingContact) return

    setSubmittingContact(true)
    setError(null)
    try {
      await apiFetch(`/api/generation-feedback-cases/${resultCase.caseNo}/contact`, {
        method: "POST",
        body: JSON.stringify({
          email,
          phone,
          notifyChannel,
          note: contactNote,
        }),
      })
      setSubmittedContact(true)
      onContactSubmitted?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : "联系方式提交失败")
    } finally {
      setSubmittingContact(false)
    }
  }

  function confirmAcknowledgement() {
    if (!pendingAcknowledgement || !acknowledgementConfirmed) return

    onRegenerationCreated?.(pendingAcknowledgement.generation, {
      didRefund: pendingAcknowledgement.didRefund,
      feedbackCase: pendingAcknowledgement.feedbackCase,
    })
    setPendingAcknowledgement(null)
    setAcknowledgementInput("")
    onOpenChange(false)
  }

  function handleOpenChange(nextOpen: boolean) {
    if (pendingAcknowledgement && !nextOpen) return
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {pendingAcknowledgement
              ? "已成功提交"
              : contactMode
                ? "这个场景我们已经记录在案"
                : "确认这张图片有误？"}
          </DialogTitle>
          <DialogDescription>
            {pendingAcknowledgement
              ? "你的图片问题反馈已成功提交，新的生成结果可以在「生成记录」里查看。"
              : contactMode
                ? "当前场景已达到 5 次自动重新生成上限。最初消耗的 credits 已经退回，处理完成后我们会按你留下的方式通知。"
                : "这个场景最初消耗的 credits 只退回一次；本次会记录质量反馈，并免费为你重新生成。每个场景最多可自动重新生成 5 次。"}
          </DialogDescription>
        </DialogHeader>

        {pendingAcknowledgement ? (
          <div className="space-y-3">
            <div className="rounded-[8px] border border-destructive/30 bg-destructive/5 px-3 py-3 text-sm leading-6 text-muted-foreground">
              如果后台检测到恶意申请退回 credits、虚假反馈、重复提交无效反馈等行为，平台将对账号进行限制，严重情况将封号处理。
            </div>
            <Input
              value={acknowledgementInput}
              onChange={(event) => setAcknowledgementInput(event.target.value)}
              placeholder={`请输入：${ACKNOWLEDGEMENT_TEXT}`}
            />
            <p className="text-xs text-muted-foreground">
              输入“{ACKNOWLEDGEMENT_TEXT}”后即可确认。
            </p>
          </div>
        ) : contactMode ? (
          <div className="space-y-3">
            {submittedContact ? (
              <div className="rounded-[8px] border border-border bg-secondary/40 px-3 py-3 text-sm text-muted-foreground">
                已记录，处理完成后会通知你。
              </div>
            ) : (
              <>
                <Input
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="手机号"
                />
                <Input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="邮箱"
                />
                <Select
                  value={notifyChannel}
                  onValueChange={(value) =>
                    setNotifyChannel(value as "sms" | "email" | "both")
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="通知方式" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sms">短信通知</SelectItem>
                    <SelectItem value="email">邮件通知</SelectItem>
                    <SelectItem value="both">短信和邮件都通知</SelectItem>
                  </SelectContent>
                </Select>
                <Textarea
                  value={contactNote}
                  onChange={(event) => setContactNote(event.target.value)}
                  placeholder="可以补充说明哪里有问题"
                  rows={3}
                />
                {contactInvalid ? (
                  <p className="text-xs text-destructive">
                    请至少留下手机号或邮箱。
                  </p>
                ) : null}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <Select
              value={problemType}
              onValueChange={(value) =>
                setProblemType(value as GenerationFeedbackProblemType)
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="选择问题类型" />
              </SelectTrigger>
              <SelectContent>
                {PROBLEM_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Textarea
              value={problemNote}
              onChange={(event) => setProblemNote(event.target.value)}
              placeholder="可选：请说明具体哪里错了"
              rows={4}
            />
          </div>
        )}

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <DialogFooter>
          {pendingAcknowledgement ? (
            <Button
              disabled={!acknowledgementConfirmed}
              onClick={confirmAcknowledgement}
            >
              确定
            </Button>
          ) : submittedContact ? (
            <Button onClick={() => onOpenChange(false)}>知道了</Button>
          ) : contactMode ? (
            <Button
              disabled={contactInvalid || submittingContact}
              onClick={() => void submitContact()}
            >
              {submittingContact ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              提交反馈
            </Button>
          ) : (
            <Button disabled={submitting} onClick={() => void submitFeedback()}>
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCw className="h-4 w-4" />
              )}
              确认并免费重新生成
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
