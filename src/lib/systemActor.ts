/** Id dạng 'system:<job>' là tác nhân hệ thống, không phải người dùng: không tra danh bạ. */
export const SYSTEM_ACTOR_LABEL = 'Hệ thống';

export const isSystemId = (id: string): boolean => id.startsWith('system:');
