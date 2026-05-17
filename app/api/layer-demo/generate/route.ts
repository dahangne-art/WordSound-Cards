import { fail } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

export async function POST() {
  return fail(
    "请使用 /api/layer-demo/session/create 创建计费生成任务",
    410,
    {
      error: "请使用 /api/layer-demo/session/create 创建计费生成任务",
    },
  )
}
