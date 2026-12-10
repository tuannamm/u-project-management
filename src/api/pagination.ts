export interface PageInfo {
  limit: number;
  hasNext: boolean;
  hasPrev: boolean;
  nextCursor: string | null;
  prevCursor: string | null;
}

export interface CursorPage<T> {
  items: T[];
  pageInfo: PageInfo;
}
