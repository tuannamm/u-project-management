import type { TaskStatus } from '../../../api/resourceApi';
import { today } from '../../../lib/week';

export type AttachmentCategory =
  | 'image'
  | 'pdf'
  | 'word'
  | 'excel'
  | 'powerpoint'
  | 'text'
  | 'csv'
  | 'zip'
  | 'other';

function stripTrailingZero(value: number): string {
  return value.toFixed(1).replace(/\.0$/, '');
}

/** Format byte counts into human-readable sizes such as "61 B", "12.5 KB", or "25 MB". */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${stripTrailingZero(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${stripTrailingZero(mb)} MB`;
  return `${stripTrailingZero(mb / 1024)} GB`;
}

/** Map a MIME type to a display/icon category. */
export function attachmentCategory(mimeType: string): AttachmentCategory {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  if (
    mime === 'application/msword' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'word';
  }
  if (
    mime === 'application/vnd.ms-excel' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return 'excel';
  }
  if (
    mime === 'application/vnd.ms-powerpoint' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return 'powerpoint';
  }
  if (mime === 'text/plain') return 'text';
  if (mime === 'text/csv') return 'csv';
  if (mime === 'application/zip' || mime === 'application/x-zip-compressed') return 'zip';
  return 'other';
}

const CATEGORY_KEY: Record<Exclude<AttachmentCategory, 'other'>, string> = {
  image: 'attachmentTypeImages',
  pdf: 'attachmentTypePdf',
  word: 'attachmentTypeWord',
  excel: 'attachmentTypeExcel',
  powerpoint: 'attachmentTypePowerPoint',
  text: 'attachmentTypeText',
  csv: 'attachmentTypeCsv',
  zip: 'attachmentTypeZip',
};

/** Convert allowed MIME types into deduplicated, human-friendly labels in order of appearance. */
export function formatAllowedTypes(mimeTypes: string[], t: (key: string) => string): string {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const mime of mimeTypes) {
    const category = attachmentCategory(mime);
    const label =
      category === 'other'
        ? mime.split('/')[1]?.toUpperCase() || mime
        : t(CATEGORY_KEY[category]);
    if (!seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  }
  return labels.join(', ');
}

/** Determine whether a task with an ISO YYYY-MM-DD due date is overdue. */
export function isTaskOverdue(
  dueDate: string | null | undefined,
  status: TaskStatus,
  todayDate: string = today(),
): boolean {
  return Boolean(dueDate && status !== 'done' && dueDate < todayDate);
}
