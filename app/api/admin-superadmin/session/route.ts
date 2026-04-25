import {
  getSuperadminSession,
  superadminNoStoreHeaders,
} from "@/src/server/auth/superadmin-session"
import { ok } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

export async function GET() {
  const session = await getSuperadminSession()

  return ok(
    {
      authenticated: Boolean(session),
    },
    { headers: superadminNoStoreHeaders },
  )
}
