import { z } from "zod"

import {
  createSuperadminSession,
  isValidSuperadminPassword,
  superadminNoStoreHeaders,
} from "@/src/server/auth/superadmin-session"
import { fail, ok } from "@/src/server/utils/http"

export const dynamic = "force-dynamic"

const schema = z.object({
  password: z.string(),
})

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json())

    if (!isValidSuperadminPassword(body.password)) {
      return fail("口令错误", 401, undefined, {
        headers: superadminNoStoreHeaders,
      })
    }

    await createSuperadminSession()
    return ok({}, { headers: superadminNoStoreHeaders })
  } catch {
    return fail("口令错误", 401, undefined, {
      headers: superadminNoStoreHeaders,
    })
  }
}
