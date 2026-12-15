import { useParams } from 'react-router-dom';
import { ApprovalDetailPanel } from './ApprovalDetailPanel';

export { canDecide, decisionError, validReason } from './ApprovalDetailPanel';

export function ApprovalDetailPage() {
  const { id = '' } = useParams();
  return <ApprovalDetailPanel key={id} id={id} />;
}
