import { useCallback, useRef } from 'react';
import { ApiError } from '../api/apiClient';

/**
 * Một Idempotency-Key cho mỗi lần mở form tạo: bấm thử lại sau lỗi mạng dùng lại key (server không tạo trùng);
 * gọi `renew()` sau khi thành công hoặc khi nội dung yêu cầu đổi để lần tạo kế tiếp là một thao tác mới.
 */
export function useIdempotencyKey(): { key: () => string; renew: () => void; onError: (failure: unknown) => void } {
  const ref = useRef<string | null>(null);
  const key = useCallback(() => (ref.current ??= crypto.randomUUID()), []);
  const renew = useCallback(() => {
    ref.current = null;
  }, []);
  // IDEMPOTENCY_KEY_USED: key cũ thuộc về bản đã bị xóa mềm; lần bấm kế tiếp phải dùng key mới.
  const onError = useCallback(
    (failure: unknown) => {
      if (failure instanceof ApiError && failure.code === 'IDEMPOTENCY_KEY_USED') renew();
    },
    [renew],
  );
  return { key, renew, onError };
}
