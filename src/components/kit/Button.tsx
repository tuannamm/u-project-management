import type { ComponentProps, ReactNode } from 'react';
import { cx } from '../cx';

type Common = {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** lg = 19px bold: the only size where brand blue #2582D7 may carry white text. */
  size?: 'sm' | 'md' | 'lg';
  /** Square icon-only button. Always pass aria-label. */
  icon?: boolean;
  children?: ReactNode;
};
type AccessibleContent =
  | { children: ReactNode }
  | { 'aria-label': string }
  | { 'aria-labelledby': string };
type AsButton = Common & ComponentProps<'button'> & { href?: undefined };
type AsLink = Common & ComponentProps<'a'> & { href: string } & AccessibleContent;

export function Button({ variant = 'primary', size = 'md', icon, className, children, ...rest }: AsButton | AsLink) {
  const cls = cx('dtx-btn', `dtx-btn--${variant}`, size !== 'md' && `dtx-btn--${size}`, icon && 'dtx-btn--icon', className);
  if (rest.href !== undefined) {
    const link = rest as Omit<ComponentProps<'a'>, 'children'>;
    return (
      <a className={cls} {...link}>
        {children}
      </a>
    );
  }
  const { type = 'button', ...btn } = rest as Omit<ComponentProps<'button'>, 'children'>;
  return (
    <button type={type} className={cls} {...btn}>
      {children}
    </button>
  );
}
