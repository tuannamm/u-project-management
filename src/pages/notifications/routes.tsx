import { Route } from 'react-router-dom';
import { NotificationsPage } from './NotificationsPage';

export const notificationRoutes = (
  <Route path="/notifications" element={<NotificationsPage />} />
);
