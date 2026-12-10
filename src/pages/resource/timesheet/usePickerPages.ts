import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../../api/errorMessage';
import type { ApiClient } from '../../../api/apiClient';
import type { CursorPage } from '../../../api/pagination';

export function usePickerPages<T>(api: ApiClient, path: string | null) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const invalidate = useCallback(() => { generation.current++; }, []);
  const fetchPage = useCallback(async (next: string | null, generationId: number) => {
    if (!path) return;
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ limit: '100' });
    if (next) query.set('cursor', next);
    try {
      const page = await api.get<CursorPage<T>>(`${path}${path.includes('?') ? '&' : '?'}${query}`);
      if (generation.current !== generationId) return;
      setItems(previous => next ? [...previous, ...page.items] : page.items);
      setCursor(page.pageInfo?.hasNext ? page.pageInfo.nextCursor : null);
    } catch (failure) {
      if (generation.current === generationId) setError(errorMessage(failure));
    } finally {
      if (generation.current === generationId) setLoading(false);
    }
  }, [api, path]);
  useEffect(() => {
    const generationId = ++generation.current;
    setItems([]); setCursor(null); setError('');
    if (path) void fetchPage(null, generationId);
    else setLoading(false);
    return invalidate;
  }, [fetchPage, invalidate, path]);
  return { items, cursor, loading, error, loadMore: () => void fetchPage(cursor, generation.current), retry: () => void fetchPage(cursor, generation.current) };
}
