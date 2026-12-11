import { Navigate, Route } from 'react-router-dom';
import { AccessPage } from './AccessPage';
import { ProfilePage } from './ProfilePage';

export const accountRoutes = (
  <>
    <Route path="/me/access" element={<AccessPage />} />
    <Route path="/me/profile" element={<ProfilePage />} />
    <Route path="/app" element={<Navigate to="/me/access" replace />} />
  </>
);
