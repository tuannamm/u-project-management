import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/kit/Button';
import { DataTable, type Column } from '../../components/kit/DataTable';

export function ChartViewToggle({
  showTable,
  onToggle,
}: {
  showTable: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation('dashboard');
  return (
    <Button type="button" variant="ghost" size="sm" aria-pressed={showTable} onClick={onToggle}>
      {t(showTable ? 'showChart' : 'showTable')}
    </Button>
  );
}

export function ChartFrame({
  showTable,
  tableCaption,
  columns,
  rows,
  children,
}: {
  showTable: boolean;
  tableCaption: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  children: ReactNode;
}) {
  const tableColumns = useMemo<Column<Array<string | number>>[]>(
    () =>
      columns.map((header, idx) => ({
        key: String(idx),
        header,
        align: idx > 0 ? 'right' : 'left',
        render: (row) => (idx > 0 ? <span className="dtx-num">{row[idx]}</span> : row[idx]),
      })),
    [columns],
  );

  if (!showTable) return <>{children}</>;

  return (
    <DataTable
      caption={tableCaption}
      rows={rows}
      rowKey={(row) => String(row[0])}
      columns={tableColumns}
    />
  );
}
