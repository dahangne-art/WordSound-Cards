import { fail } from "@/src/server/utils/http"

export async function POST(req: Request) {
  await req.body?.cancel().catch(() => null)
  return fail("请使用 /api/generations 创建计费生图任务", 410)
}
