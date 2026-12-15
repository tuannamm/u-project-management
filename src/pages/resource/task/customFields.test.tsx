import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../../../api/apiClient';
import type { FieldDefinition, FieldType } from '../../../api/typesApi';
import { CustomFieldInput } from './CustomFieldInput';
import { InlineDatetimeField } from './InlineTaskFields';
import { serverFieldErrors, validateField, validateFields } from './customFields';

const field = (type: FieldType): FieldDefinition => ({ key: 'field', label: 'Example', type, required: false, defaultValue: null, helpText: null, order: 0, active: true, config: {}, options: [{ value: 'a', label: 'A', active: true }] });

it.each<[FieldType, string | number | boolean | string[], string | number | boolean | string[]]>([
  ['text', 'ok', '   '], ['textarea', 'ok', ' '], ['number', 2, 2.5], ['date', '2024-02-29', '2023-02-29'],
  ['datetime', '2024-02-29T12:00:00Z', '2024-02-30T12:00:00Z'], ['select', 'a', 'b'],
  ['multiselect', ['a'], ['a', 'a']], ['checkbox', false, 'false'], ['user', 'member', 'outsider'],
  ['url', 'https://example.com', 'ftp://example.com'], ['email', 'a@example.com', 'invalid'],
])('validates %s values', (type, valid, invalid) => {
  expect(validateField(field(type), valid, ['member'])).toBeUndefined();
  expect(validateField(field(type), invalid, ['member'])).toBeDefined();
});

it('checks required, numeric bounds, lengths and selection limits', () => {
  expect(validateField({ ...field('checkbox'), required: true }, false, [])).toBeUndefined();
  expect(validateField({ ...field('text'), required: true }, null, [])).toBe('required');
  expect(validateField({ ...field('text'), config: { maxLength: 2 } }, 'abc', [])).toBe('max_length');
  expect(validateField({ ...field('number'), config: { min: 2, max: 5, decimals: 1 } }, 1, [])).toBe('min');
  expect(validateField({ ...field('number'), config: { min: 2, max: 5, decimals: 1 } }, 6, [])).toBe('max');
  expect(validateField({ ...field('multiselect'), config: { minSelected: 2 } }, ['a'], [])).toBe('min_selected');
});

it.each<FieldType>(['text', 'textarea', 'number', 'date', 'datetime', 'select', 'multiselect', 'checkbox', 'user', 'url', 'email'])('renders a labelled %s input', (type) => {
  render(<CustomFieldInput field={field(type)} value={null} onChange={() => {}} />);
  expect(type === 'multiselect' ? screen.getByRole('group', { name: 'Example' }) : screen.getByLabelText('Example')).toBeInTheDocument();
});

it.each<[FieldType, string, string | number]>([['text', 'hello', 'hello'], ['textarea', 'hello', 'hello'], ['number', '12', 12], ['url', 'https://example.com', 'https://example.com'], ['email', 'a@example.com', 'a@example.com']])('updates the %s input', (type, input, expected) => {
  const onChange = jest.fn();
  render(<CustomFieldInput field={field(type)} value={null} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('Example'), { target: { value: input } });
  expect(onChange).toHaveBeenLastCalledWith(expected);
});

it.each<[FieldType, string]>([['select', 'a'], ['user', 'member']])('updates the %s picker', (type, expected) => {
  const onChange = jest.fn();
  render(<CustomFieldInput field={field(type)} value={null} onChange={onChange} participants={[{ value: 'member', label: 'Member' }]} />);
  userEvent.click(screen.getByRole('combobox', { name: 'Example' }));
  userEvent.click(screen.getByRole('option', { name: type === 'user' ? 'Member' : 'A' }));
  expect(onChange).toHaveBeenLastCalledWith(expected);
});

it('updates checkbox, multiselect, date and datetime inputs', () => {
  const onChange = jest.fn();
  const { rerender } = render(<CustomFieldInput field={field('checkbox')} value={null} onChange={onChange} />);
  userEvent.click(screen.getByLabelText('Example'));
  expect(onChange).toHaveBeenLastCalledWith(true);
  rerender(<CustomFieldInput field={field('multiselect')} value={null} onChange={onChange} />);
  userEvent.click(screen.getByLabelText('A'));
  expect(onChange).toHaveBeenLastCalledWith(['a']);
  rerender(<CustomFieldInput field={field('date')} value={null} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('Example'), { target: { value: '29/02/2024' } });
  expect(onChange).toHaveBeenLastCalledWith('2024-02-29');
  rerender(<CustomFieldInput field={field('datetime')} value={null} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('Example'), { target: { value: '29/02/2024' } });
  rerender(<CustomFieldInput field={field('datetime')} value={onChange.mock.calls[onChange.mock.calls.length - 1][0]} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('Example (HH:mm)'), { target: { value: '12:00' } });
  expect(onChange).toHaveBeenLastCalledWith(new Date('2024-02-29T12:00').toISOString());
});

it('maps required and invalid server errors and rejects oversized values', () => {
  expect(serverFieldErrors(new ApiError({ status: 422, code: 'CUSTOM_FIELD_REQUIRED', details: { fields: [{ key: 'one', rule: 'required' }, { key: null, rule: 'total_size' }] } }))).toEqual({ one: 'required' });
  expect(serverFieldErrors(new ApiError({ status: 422, code: 'CUSTOM_FIELD_INVALID', details: { fields: [{ key: 'two', rule: 'format' }] } }))).toEqual({ two: 'invalid' });
  expect(validateFields([], { many: 'é'.repeat(8192) }, []).$size).toBe('total_size');
});


it('round trips inline local datetime values through UTC', async () => {
  const onSave = jest.fn().mockResolvedValue({ ok: true });
  render(<InlineDatetimeField field={field('datetime')} value={new Date('2024-02-29T09:30').toISOString()} display="Existing" editable validate={() => undefined} onSave={onSave} />);
  userEvent.click(screen.getByRole('button', { name: /Example/ }));
  expect(screen.getByLabelText('Example')).toHaveValue('29/02/2024');
  expect(screen.getByLabelText('Example (HH:mm)')).toHaveValue('09:30');
  fireEvent.change(screen.getByLabelText('Example (HH:mm)'), { target: { value: '23:15' } });
  userEvent.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(onSave).toHaveBeenCalledWith(new Date('2024-02-29T23:15').toISOString());
});
