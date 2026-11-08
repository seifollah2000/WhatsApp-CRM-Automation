import { paginationArgs, paginationMeta } from './pagination';

describe('pagination utilities', () => {
  describe('paginationArgs', () => {
    it('converts a 1-based page into Prisma skip/take', () => {
      expect(paginationArgs({ page: 1, pageSize: 20 })).toEqual({ skip: 0, take: 20 });
      expect(paginationArgs({ page: 3, pageSize: 25 })).toEqual({ skip: 50, take: 25 });
    });
  });

  describe('paginationMeta', () => {
    it('computes totals for a middle page', () => {
      expect(paginationMeta(95, { page: 2, pageSize: 20 })).toEqual({
        page: 2,
        pageSize: 20,
        total: 95,
        totalPages: 5,
        hasNext: true,
        hasPrevious: true,
      });
    });

    it('handles the first and last pages', () => {
      expect(paginationMeta(40, { page: 1, pageSize: 20 })).toMatchObject({
        hasNext: true,
        hasPrevious: false,
      });
      expect(paginationMeta(40, { page: 2, pageSize: 20 })).toMatchObject({
        hasNext: false,
        hasPrevious: true,
      });
    });

    it('reports zero pages for an empty result set', () => {
      expect(paginationMeta(0, { page: 1, pageSize: 20 })).toMatchObject({
        totalPages: 0,
        hasNext: false,
        hasPrevious: false,
      });
    });
  });
});
