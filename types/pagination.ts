export type PaginationMeta = {
  page: number
  pageSize: number
  total: number
  totalPages: number
  hasPrev: boolean
  hasNext: boolean
}

export type PaginatedResult<T> = {
  items: T[]
  pagination: PaginationMeta
}
