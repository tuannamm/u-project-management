import { render, screen } from '@testing-library/react';
import { Button } from './Button';

describe('Button', () => {
  it('renders an accessible link with children when href is set', () => {
    render(<Button href="/docs">Tài liệu</Button>);
    expect(screen.getByRole('link', { name: 'Tài liệu' })).toHaveAttribute('href', '/docs');
  });

  it('renders an accessible icon/label-only link when aria-label is set', () => {
    render(<Button href="/docs" icon aria-label="Mở tài liệu" />);
    expect(screen.getByRole('link', { name: 'Mở tài liệu' })).toHaveAttribute('href', '/docs');
  });

  it('renders a button with default type="button" when href is omitted', () => {
    render(<Button>Lưu</Button>);
    expect(screen.getByRole('button', { name: 'Lưu' })).toHaveAttribute('type', 'button');
  });
});

// Kiểm tra ở bước typecheck: Button dạng link bắt buộc phải có children hoặc aria-label/aria-labelledby.
export const _linkTypeChecks = {
  withChildren: <Button href="/a">Xem</Button>,
  withAriaLabel: <Button href="/a" aria-label="Xem" />,
  withAriaLabelledBy: <Button href="/a" aria-labelledby="lbl" />,
  // @ts-expect-error link button must provide accessible content
  emptyLink: <Button href="/a" />,
};
