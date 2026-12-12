import { Route } from 'react-router-dom';
import { RequirePermission } from '../../permissions/RequirePermission';
import { DeadLettersPage } from './DeadLettersPage';

export const dlqRoutes = <Route path="/dead-letters" element={<RequirePermission permission="dlq:manage"><DeadLettersPage /></RequirePermission>} />;
