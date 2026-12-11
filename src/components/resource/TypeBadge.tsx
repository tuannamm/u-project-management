import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TypeIcon, TypeRef } from '../../api/typesApi';
import { Badge } from '../kit/Badge';
import {
  IconActivity, IconAlertTriangle, IconCalendar, IconCheckSquare, IconCircle, IconClipboardCheck, IconClock,
  IconFolderKanban, IconInfo, IconPencil, IconSend, IconStamp, IconUsers,
} from '../kit/icons';

const ICONS: Record<TypeIcon, typeof IconCircle> = {
  folder: IconFolderKanban,
  'check-square': IconCheckSquare,
  clock: IconClock,
  clipboard: IconClipboardCheck,
  stamp: IconStamp,
  activity: IconActivity,
  users: IconUsers,
  calendar: IconCalendar,
  send: IconSend,
  pencil: IconPencil,
  info: IconInfo,
  alert: IconAlertTriangle,
};

export function typeIcon(name: TypeIcon): ReactNode {
  const Icon = ICONS[name] ?? IconCircle;
  return <Icon size={14} aria-hidden="true" />;
}

/** Nhãn loại: màu + icon + tên (không dựa vào màu đơn thuần). */
export function TypeBadge({ type }: { type?: Pick<TypeRef, 'name' | 'color' | 'icon'> | null }) {
  const { t } = useTranslation('shared');
  if (!type) return <span className="hint">{t('untyped')}</span>;
  return (
    <Badge size="sm" tone={type.color} icon={typeIcon(type.icon)}>
      {type.name}
    </Badge>
  );
}
