export class ApiError extends Error {
  status: number
  data: unknown

  constructor(message: string, status = 500, data?: unknown) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.data = data
  }
}

export async function apiFetch<T>(
  input: string,
  init?: RequestInit,
): Promise<T> {
  const isFormData =
    typeof FormData !== "undefined" && init?.body instanceof FormData
  const response = await fetch(input, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  })

  const data = (await response.json().catch(() => null)) as
    | (T & { success?: boolean; message?: string })
    | null

  if (!response.ok || (data && data.success === false)) {
    throw new ApiError(
      data?.message || `请求失败 (${response.status})`,
      response.status,
      data,
    )
  }

  if (!data) {
    throw new ApiError("服务器返回为空", response.status)
  }

  return data as T
}
