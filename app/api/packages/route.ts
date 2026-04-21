import { listPublicPackages } from "@/src/server/services/package-service"
import { errorToResponse } from "@/src/server/utils/error-response"
import { ok } from "@/src/server/utils/http"

export async function GET() {
  try {
    const packages = await listPublicPackages()
    return ok({ packages })
  } catch (error) {
    return errorToResponse(error)
  }
}
