import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DateRangePicker, type DateRange } from './DatePicker';

const last: { value: DateRange | null } = { value: null };
function Harness({ initial = { from: null, to: null } }: { initial?: DateRange }) {
  const [v, setV] = useState<DateRange>(initial);
  return <DateRangePicker label="Khoảng" value={v} onValueChange={r => { last.value = r; setV(r); }} />;
}
const trigger = () => screen.getByRole('button', { name: /Khoảng/ });
// Day cells expose their ISO date only through data-date (aria-labels are locale-long).
const day = (iso: string) => document.querySelector(`[data-date="${iso}"]`) as HTMLElement; // eslint-disable-line testing-library/no-node-access
const ym = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

beforeEach(() => { last.value = null; });

test('two clicks still commit a full range', () => {
  render(<Harness />);
  userEvent.click(trigger());
  userEvent.click(day(`${ym}-05`));
  userEvent.click(day(`${ym}-10`));
  expect(last.value).toEqual({ from: `${ym}-05`, to: `${ym}-10` });
  expect(screen.queryByRole('dialog', { name: 'Chọn khoảng ngày' })).not.toBeInTheDocument();
});

test('commits only From, shows it, and clears it', () => {
  render(<Harness />);
  userEvent.click(trigger());
  userEvent.click(day(`${ym}-05`));
  userEvent.click(screen.getByRole('button', { name: 'Chỉ từ ngày này' }));
  expect(last.value).toEqual({ from: `${ym}-05`, to: null });
  expect(trigger()).toHaveTextContent(/^Từ 05\//);
  userEvent.click(trigger());
  userEvent.click(screen.getByRole('button', { name: 'Xoá' }));
  expect(last.value).toEqual({ from: null, to: null });
});

test('commits only To, shows it, and clears it (Clear is enabled for a To-only value)', () => {
  render(<Harness />);
  userEvent.click(trigger());
  userEvent.click(day(`${ym}-10`));
  userEvent.click(screen.getByRole('button', { name: 'Chỉ đến ngày này' }));
  expect(last.value).toEqual({ from: null, to: `${ym}-10` });
  expect(trigger()).toHaveTextContent(/^Đến 10\//);
  userEvent.click(trigger());
  expect(screen.getByRole('button', { name: 'Xoá' })).toBeEnabled();
  userEvent.click(screen.getByRole('button', { name: 'Xoá' }));
  expect(last.value).toEqual({ from: null, to: null });
});

test('one-sided options appear only after the first click and are keyboard reachable', () => {
  render(<Harness />);
  userEvent.click(trigger());
  expect(screen.queryByRole('button', { name: 'Chỉ từ ngày này' })).not.toBeInTheDocument();
  userEvent.click(day(`${ym}-05`));
  const only = screen.getByRole('button', { name: 'Chỉ từ ngày này' });
  only.focus();
  userEvent.keyboard('{Enter}');
  expect(last.value).toEqual({ from: `${ym}-05`, to: null });
  expect(trigger()).toHaveFocus();
});

test('keeps the popup inside a narrow viewport', () => {
  const rect = { left: 27, right: 323, top: 0, bottom: 0, width: 296, height: 0, x: 27, y: 0, toJSON: () => ({}) };
  const spy = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect as DOMRect);
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 320 });
  try {
    render(<Harness />);
    userEvent.click(trigger());
    // 323 → 312 (8px margin): shifted 11px left.
    // eslint-disable-next-line testing-library/no-node-access
    expect(document.querySelector<HTMLElement>('.dtx-select-positioner')!.style.transform).toBe('translateX(-11px)');
  } finally { spy.mockRestore(); delete (document.documentElement as unknown as { clientWidth?: number }).clientWidth; }
});
