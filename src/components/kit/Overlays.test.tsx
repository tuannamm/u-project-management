import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DatePicker, DateRangePicker } from './DatePicker';
import { Dialog, Drawer } from './Overlays';
import { Select } from './Select';

/** onOpenChange cố ý viết inline: mỗi lần gõ là một callback mới. */
function Harness({ as: Modal = Dialog }: { as?: typeof Dialog | typeof Drawer }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Mở</button>
      <button type="button">Ngoài</button>
      <Modal open={open} onOpenChange={(next) => setOpen(next)} title="Hộp">
        <input aria-label="Tên" value={text} onChange={(e) => setText(e.target.value)} />
        <Select aria-label="Loại" items={[{ value: 'a', label: 'A' }]} />
        <DatePicker aria-label="Ngày" />
        <button type="button">Lưu</button>
      </Modal>
    </>
  );
}

async function openModal() {
  userEvent.click(screen.getByRole('button', { name: 'Mở' }));
  await screen.findByRole('dialog', { name: 'Hộp' });
}

it('keeps focus while typing with an inline onOpenChange', async () => {
  render(<Harness />);
  await openModal();
  const input = screen.getByLabelText('Tên');
  await waitFor(() => expect(input).toHaveFocus());
  userEvent.type(input, 'abc');
  await Promise.resolve(); // microtask focus của lần chạy effect (nếu có) đã xong
  expect(input).toHaveValue('abc');
  expect(input).toHaveFocus();
});

it('wraps Tab and Shift+Tab inside the dialog', async () => {
  render(<Harness />);
  await openModal();
  const input = screen.getByLabelText('Tên');
  const save = screen.getByRole('button', { name: 'Lưu' });
  await waitFor(() => expect(input).toHaveFocus());
  userEvent.tab({ shift: true });
  expect(save).toHaveFocus();
  userEvent.tab();
  expect(input).toHaveFocus();
});

it.each([
  ['Dialog', Dialog],
  ['Drawer', Drawer],
])('%s closes on Escape and returns focus to the opener', async (_name, Modal) => {
  render(<Harness as={Modal} />);
  await openModal();
  userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Hộp' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mở' })).toHaveFocus();
});

it('lets an open Select take Escape before the dialog', async () => {
  render(<Harness />);
  await openModal();
  const combo = screen.getByRole('combobox', { name: 'Loại' });
  userEvent.click(combo);
  userEvent.keyboard('{Escape}');
  expect(combo).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('dialog', { name: 'Hộp' })).toBeInTheDocument();
  userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Hộp' })).not.toBeInTheDocument();
});

it('lets an open DatePicker take Escape without closing the dialog or losing typed input', async () => {
  render(<Harness />);
  await openModal();
  const input = screen.getByLabelText('Tên');
  userEvent.type(input, 'Việc cần làm');

  const trigger = screen.getByRole('button', { name: 'Mở lịch' });
  expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  userEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('dialog', { name: 'Chọn ngày' })).toBeInTheDocument();

  userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Chọn ngày' })).not.toBeInTheDocument();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger).toHaveFocus();
  expect(screen.getByRole('dialog', { name: 'Hộp' })).toBeInTheDocument();
  expect(input).toHaveValue('Việc cần làm');

  userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Hộp' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mở' })).toHaveFocus();
});

it('lets an open DateRangePicker take Escape without closing the dialog', async () => {
  function RangeHarness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Mở</button>
        <Dialog open={open} onOpenChange={setOpen} title="Hộp">
          <DateRangePicker label="Khoảng ngày" />
        </Dialog>
      </>
    );
  }
  render(<RangeHarness />);
  await openModal();
  const trigger = screen.getByRole('button', { name: /Khoảng ngày/ });
  expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
  userEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('dialog', { name: 'Chọn khoảng ngày' })).toBeInTheDocument();

  userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Chọn khoảng ngày' })).not.toBeInTheDocument();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger).toHaveFocus();
  expect(screen.getByRole('dialog', { name: 'Hộp' })).toBeInTheDocument();

  userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'Hộp' })).not.toBeInTheDocument();
});
