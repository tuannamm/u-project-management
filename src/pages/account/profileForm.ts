import type { ProfilePatch } from '../../api/identityApi';

export const PROFILE_KEYS = ['lastName', 'firstName', 'phoneNumber', 'avatarUrl', 'timezone', 'locale'] as const;
export type ProfileForm = Record<(typeof PROFILE_KEYS)[number], string>;

export type ProfileIssue = 'cannotClear' | 'badUrl' | 'required' | 'tooLong' | 'badChars';

/** Khớp profile.policy của w-identity: mỗi trường không được rỗng nên chưa thể xoá giá trị đã lưu. */
export function checkProfile(saved: ProfileForm, form: ProfileForm) {
  const patch: ProfilePatch = {};
  const issues: Partial<Record<keyof ProfileForm, ProfileIssue>> = {};
  for (const key of PROFILE_KEYS) {
    const value = form[key].trim();
    const isName = key === 'firstName' || key === 'lastName';
    if (value === saved[key]) continue;
    if (!value) issues[key] = isName ? 'required' : 'cannotClear';
    else if (isName && value.length > 100) issues[key] = 'tooLong';
    // eslint-disable-next-line no-control-regex
    else if (isName && /[\u0000-\u001f\u007f-\u009f]/.test(form[key])) issues[key] = 'badChars';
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
