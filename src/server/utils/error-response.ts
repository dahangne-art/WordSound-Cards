import { fail } from "@/src/server/utils/http"

export function errorToResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "服务器内部错误"

  if (message === "UNAUTHORIZED") {
    return fail("请先登录", 401)
  }
  if (message === "FORBIDDEN") {
    return fail("无权访问", 403)
  }
  if (message === "ACCOUNT_DISABLED") {
    return fail("账号已被禁用", 403)
  }

  return fail(message || "请求失败", 400)
}
