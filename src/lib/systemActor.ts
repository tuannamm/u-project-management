/** Id dạng 'system:<job>' là tác nhân hệ thống, không phải người dùng: không tra danh bạ. */
import i18n from '../i18n';
export const systemActorLabel = () => i18n.t('approvals:text31');

export const isSystemId = (id: string): boolean => id.startsWith('system:');
