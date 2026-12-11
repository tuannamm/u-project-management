import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';
import { IconChevronRight } from './icons';
import { visibleCrumbs } from './trail';

export type BreadcrumbItem = {
  label: string;
  href?: string;
  onClick?: () => void;
  icon?: ReactNode;
};

export type BreadcrumbProps = {
  items: BreadcrumbItem[];
  maxItems?: number;
  'aria-label'?: string;
  className?: string;
};

function Crumb({ item, current }: { item: BreadcrumbItem; current: boolean }) {
  const body = (
    <>
      {item.icon && (
        <span className="dtx-crumbs__icon" aria-hidden="true">
          {item.icon}
        </span>
      )}
      <span className="dtx-crumbs__text">{item.label}</span>
    </>
  );
  if (current) {
    return (
      <span className="dtx-crumbs__item" aria-current="page" title={item.label}>
        {body}
      </span>
    );
  }
  if (item.href !== undefined) {
    return (
      <a
        className="dtx-crumbs__item dtx-crumbs__link"
        href={item.href}
        title={item.label}
        onClick={
          item.onClick
            ? (e) => {
                e.preventDefault();
                item.onClick!();
              }
            : undefined
        }
      >
        {body}
      </a>
    );
  }
  if (item.onClick) {
    return (
      <button type="button" className="dtx-crumbs__item dtx-crumbs__link" title={item.label} onClick={item.onClick}>
        {body}
      </button>
    );
  }
  return (
    <span className="dtx-crumbs__item" title={item.label}>
      {body}
    </span>
  );
}

/** Where this page sits: root -> ... -> current page. */
export function Breadcrumb({ items, maxItems = 4, 'aria-label': label, className }: BreadcrumbProps) {
  const { t } = useTranslation('shared');
  const [expanded, setExpanded] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const shown = expanded ? items.map((_, i) => i) : visibleCrumbs(items.length, maxItems);
  const hidden = items.length - shown.filter((i) => i !== null).length;

  useEffect(() => {
    if (expanded) list.current?.querySelectorAll<HTMLElement>('li')[1]?.querySelector<HTMLElement>('a, button')?.focus();
  }, [expanded]);
  useEffect(() => setExpanded(false), [items.length]);

  return (
    <nav aria-label={label ?? t('breadcrumb')} className={cx('dtx-crumbs', className)} data-expanded={expanded ? '' : undefined}>
      <ol ref={list}>
        {shown.map((i, k) => (
          <li key={i ?? 'gap'}>
            {k > 0 && <IconChevronRight className="dtx-crumbs__sep" aria-hidden="true" />}
            {i === null ? (
              <button
                type="button"
                className="dtx-crumbs__item dtx-crumbs__link dtx-crumbs__more"
                aria-label={t('showHidden', { count: hidden })}
                onClick={() => setExpanded(true)}
              >
                …
              </button>
            ) : (
              <Crumb item={items[i]} current={i === items.length - 1} />
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
