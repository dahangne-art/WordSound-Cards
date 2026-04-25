import {
  clearSuperadminSession,
  superadminNoStoreHeaders,
} from "@/src/server/auth/superadmin-session"
import { ok } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

export async function POST() {
  await clearSuperadminSession()
  return ok({}, { headers: superadminNoStoreHeaders })
}
