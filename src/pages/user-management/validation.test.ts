import { emailError, roleKeyError, roleNameError, usernameError } from './validation';

it('requires a non-blank username and role name', () => {
  expect(usernameError('  ')).toBeDefined();
  expect(usernameError('an')).toBeUndefined();
  expect(roleNameError('')).toBeDefined();
  expect(roleNameError('Biên tập')).toBeUndefined();
});

it('checks the email shape', () => {
  expect(emailError('')).toBe('Nhập email.');
  expect(emailError('an@dtx')).toBe('Email không đúng định dạng.');
  expect(emailError(' an@dtx.vn ')).toBeUndefined();
});

it('follows the backend role key rule', () => {
  expect(roleKeyError('editor-2')).toBeUndefined();
  for (const bad of ['', 'a', 'Editor', '2fa', 'a_b', 'a'.repeat(51)]) expect(roleKeyError(bad)).toBeDefined();
});
