import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/kit/Alert';
import { Button } from '../../components/kit/Button';
import { Dialog } from '../../components/kit/Overlays';

export function TemporaryPasswordDialog({ password, sessionsRevoked = true, onClose }: { password: string; sessionsRevoked?: boolean; onClose: () => void }) {
  const { t } = useTranslation('users');
  const [copyStatus, setCopyStatus] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopyStatus(t('passwordCopied'));
    } catch {
      setCopyStatus(t('passwordCopyFailed'));
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t('temporaryPasswordTitle')}
      description={t('temporaryPasswordWarning')}
      footer={<Button onClick={onClose}>{t('passwordClose')}</Button>}>
      {!sessionsRevoked && <Alert tone="warn" title={t('sessionsNotRevoked')} />}
      <p><code>{password}</code></p>
      <Button variant="secondary" onClick={() => void copy()}>{t('passwordCopy')}</Button>
      <span role="status"> {copyStatus}</span>
    </Dialog>
  );
}
