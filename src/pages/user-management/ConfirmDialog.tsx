import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { Button } from '../../components/kit/Button';
import { Dialog } from '../../components/kit/Overlays';

/** Hộp xác nhận cho thao tác khó hoàn tác. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useTranslation('users');
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onCancel()}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {i18n.t('users:text0')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
