import "server-only"

import { requireUser } from "@/src/server/auth/session"
import { getLayerDemoHistorySessionForUser } from "@/src/server/services/layer-demo-history-service"

export async function requireLayerDemoSessionOwner(sessionId: string) {
  const user = await requireUser()
  const ownedSession = sessionId
    ? await getLayerDemoHistorySessionForUser({
        userId: user.id,
        sessionId,
      })
    : null
  if (!ownedSession) {
    return {
      user,
      ownedSession: null,
    }
  }
  return {
    user,
    ownedSession,
  }
}
