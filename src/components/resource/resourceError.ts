import { errorMessage } from '../../api/errorMessage';

/**
 * Ủy quyền về `errorMessage` dùng chung (giữ export để tương thích các import hiện có).
 */
export function resourceErrorMessage(error: unknown): string {
  return errorMessage(error);
}
