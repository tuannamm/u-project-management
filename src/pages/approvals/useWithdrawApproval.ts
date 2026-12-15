import { useEffect, useMemo, useState } from 'react';
import type { ApiClient } from '../../api/apiClient';
import { approvalApi, type ApprovalRequest } from '../../api/approvalApi';

/** Fetches a pending approval request so requester views can show Withdraw when allowed. */
export function usePendingApproval(api: ApiClient, requestId: string | null | undefined, active: boolean) {
  const service = useMemo(() => approvalApi(api), [api]);
  const [approval, setApproval] = useState<ApprovalRequest | null>(null);

  useEffect(() => {
    if (!active || !requestId) {
      setApproval(null);
      return undefined;
    }
    let mounted = true;
    service
      .get(requestId)
      .then((res) => {
        if (mounted) setApproval(res);
      })
      .catch(() => {
        if (mounted) setApproval(null);
      });
    return () => {
      mounted = false;
    };
  }, [service, requestId, active]);

  return {
    approval,
    canWithdraw: Boolean(approval && approval.status === 'pending' && approval.canWithdraw),
    withdraw: () => (requestId ? service.withdraw(requestId) : Promise.resolve(null)),
  };
}
