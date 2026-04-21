import { revokeCurrentSession } from "@/src/server/auth/session"
import { ok } from "@/src/server/utils/http"

export async function POST() {
  await revokeCurrentSession()
  return ok({})
}
