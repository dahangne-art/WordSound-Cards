import type { PaginationMeta } from "@/types/pagination"

export function normalizePagination(input?: {
  page?: number
  pageSize?: number
  defaultPageSize?: number
  maxPageSize?: number
}) {
  const defaultPageSize = input?.defaultPageSize ?? 20
  const maxPageSize = input?.maxPageSize ?? 100

  const rawPage = input?.page ?? 1
  const rawPageSize = input?.pageSize ?? defaultPageSize
  const page = Number.isFinite(rawPage) ? Math.max(Math.floor(rawPage), 1) : 1
  const pageSize = Number.isFinite(rawPageSize)
    ? Math.min(Math.max(Math.floor(rawPageSize), 1), maxPageSize)
    : defaultPageSize

  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
  }
}

export function parsePaginationParams(
  searchParams: URLSearchParams,
  options?: {
    defaultPageSize?: number
    maxPageSize?: number
    pageParam?: string
    pageSizeParam?: string
  },
) {
  const pageParam = options?.pageParam ?? "page"
  const pageSizeParam = options?.pageSizeParam ?? "pageSize"

  return normalizePagination({
    page: Number(searchParams.get(pageParam) || "1"),
    pageSize: Number(
      searchParams.get(pageSizeParam) || String(options?.defaultPageSize ?? 20),
    ),
    defaultPageSize: options?.defaultPageSize,
    maxPageSize: options?.maxPageSize,
  })
}

export function buildPaginationMeta(input: {
  page: number
  pageSize: number
  total: number
}): PaginationMeta {
  const total = Math.max(Number(input.total) || 0, 0)
  const totalPages = Math.max(Math.ceil(total / input.pageSize), 1)

  return {
    page: input.page,
    pageSize: input.pageSize,
    total,
    totalPages,
    hasPrev: input.page > 1,
    hasNext: input.page < totalPages,
  }
}
