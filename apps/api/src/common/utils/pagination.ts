import type { PaginationMeta } from '@wa-crm/shared-types';

export interface PageQuery {
  page: number;
  pageSize: number;
}

export function paginationArgs(query: PageQuery): { skip: number; take: number } {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}

export function paginationMeta(total: number, query: PageQuery): PaginationMeta {
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.pageSize);
  return {
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages,
    hasNext: query.page < totalPages,
    hasPrevious: query.page > 1,
  };
}
