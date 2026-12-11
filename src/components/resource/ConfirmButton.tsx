import { useTranslation } from 'react-i18next';
import { useState, type ReactNode } from 'react';
import { Button } from '../kit/Button';

/** Nút huỷ-không-hoàn-tác: bấm lần một hỏi lại, lần hai mới thực hiện (không dùng window.confirm để dễ truy cập và dễ test). */
export function ConfirmButton({
  children,
  confirmLabel,
  onConfirm,
  disabled,
  variant = 'danger',
}: {
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
  variant?: 'danger' | 'secondary';
}) {
  const { t } = useTranslation('auth');
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button variant={variant} size="sm" disabled={disabled} onClick={() => setAsking(true)}>
        {children}
      </Button>
    );
  }
  return (
    <span role="group" aria-label={t('confirmGroup')} className="confirm">
      <Button
        variant="danger"
        size="sm"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
        {t('no')}
      </Button>
    </span>
  );
}
