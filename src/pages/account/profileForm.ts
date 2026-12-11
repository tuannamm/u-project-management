import type { ProfilePatch } from '../../api/identityApi';

export const PROFILE_KEYS = ['phoneNumber', 'avatarUrl', 'timezone', 'locale'] as const;
export type ProfileForm = Record<(typeof PROFILE_KEYS)[number], string>;

export type ProfileIssue = 'cannotClear' | 'badUrl';

/** Khớp profile.policy của w-identity: mỗi trường không được rỗng nên chưa thể xoá giá trị đã lưu. */
export function checkProfile(saved: ProfileForm, form: ProfileForm) {
  const patch: ProfilePatch = {};
  const issues: Partial<Record<keyof ProfileForm, ProfileIssue>> = {};
  for (const key of PROFILE_KEYS) {
    const value = form[key].trim();
    if (value === saved[key]) continue;
    if (!value) issues[key] = 'cannotClear';
    else if (key === 'avatarUrl' && !isHttpUrl(value)) issues[key] = 'badUrl';
    else patch[key] = value;
  }
  return { patch, issues };
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}
