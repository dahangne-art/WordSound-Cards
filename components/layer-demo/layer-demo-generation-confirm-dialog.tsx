"use client"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  getLayerDemoBudgetRuleText,
  getLayerDemoSettingsSummary,
} from "@/lib/layer-demo-generation-settings"
import type {
  LayerDemoBudgetSnapshot,
  LayerDemoGenerationSettings,
} from "@/types/layer-demo"

export function LayerDemoGenerationConfirmDialog({
  open,
  settings,
  budget,
  balance,
  confirmDisabled,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  settings: LayerDemoGenerationSettings
  budget: LayerDemoBudgetSnapshot | null
  balance: number
  confirmDisabled?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>确认生成动态图解书</AlertDialogTitle>
          <AlertDialogDescription className="space-y-3 leading-6">
            <span className="block">
              本次设置：{getLayerDemoSettingsSummary(settings)}。预算上限{" "}
              {settings.budgetCapCredits} credits，当前已知预算{" "}
              {budget?.estimatedKnownCredits ?? "待更新"} credits，当前余额{" "}
              {balance} credits。
            </span>
            <span className="block">
              系统会先生成首页并识别可点击物品，识别后按你的设置继续预生成。
              当前显示的是预算上限，不是最终扣费。
            </span>
            <span className="block">
              {getLayerDemoBudgetRuleText()}
              如果识别到更多物品导致预算不足，系统会暂停并让你确认是否继续。
            </span>
            {settings.pregenerationDepth === 3 ? (
              <span className="block rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
                你选择了预生成 3 层。第 3 层数量会随着第 2 层识别结果增加，
                建议保持预算上限充足。
              </span>
            ) : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction disabled={confirmDisabled} onClick={onConfirm}>
            开始生成
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
