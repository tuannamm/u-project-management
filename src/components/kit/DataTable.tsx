import { isValidElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from './EmptyState';
import { Skeleton } from './Skeleton';

export type Column<T> = {
  key: string;
  header: ReactNode;
  mobileLabel?: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
};

function headerText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(headerText).join(' ').trim();
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode };
    return headerText(props.children);
  }
  return '';
}

/** Styled table: tabular numbers, hairline rows, hover. Stacks into labeled cards under ~640px. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
  loading = false,
  loadingRows = 5,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (r: T) => string;
  caption?: string;
  empty?: ReactNode;
  loading?: boolean;
  loadingRows?: number;
}) {
  const { t } = useTranslation('shared');
  const emptyContent = empty ?? t('noData');
  const labels = columns.map((c) => c.mobileLabel ?? headerText(c.header));

  return (
    <>
      <div className="dtx-table-wrap" aria-busy={loading || undefined}>
        <table className="dtx-table" role="table">
          {caption && <caption className="dtx-sr">{caption}</caption>}
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles */}
          <thead role="rowgroup">
            <tr role="row">
              {columns.map((c) => (
                <th key={c.key} scope="col" role="columnheader" className={c.align === 'right' ? 'dtx-r' : undefined}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles */}
          <tbody role="rowgroup">
            {loading && rows.length === 0
              ? Array.from({ length: loadingRows }, (_, idx) => (
                  <tr key={`sk-${idx}`} role="row" aria-hidden="true">
                    {columns.map((c, ci) => (
                      <td
                        key={c.key}
                        role="cell"
                        data-label={labels[ci]}
                        className={c.align === 'right' ? 'dtx-r' : undefined}
                      >
                        <div className="dtx-table__cell">
                          <Skeleton width={ci === 0 ? '60%' : ci === columns.length - 1 ? '72px' : '80%'} height={14} />
                        </div>
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((r) => (
                  <tr key={rowKey(r)} role="row">
                    {columns.map((c, ci) => {
                      const content = c.render(r);
                      const isEmpty = content === null || content === undefined || content === false;
                      return (
                        <td
                          key={c.key}
                          role="cell"
                          data-label={labels[ci]}
                          data-empty={isEmpty ? '' : undefined}
                          className={c.align === 'right' ? 'dtx-r' : undefined}
                        >
                          <div className="dtx-table__cell">{content}</div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!loading && !rows.length && (isValidElement(emptyContent) ? emptyContent : <EmptyState size="sm" title={emptyContent} />)}
    </>
  );
}
