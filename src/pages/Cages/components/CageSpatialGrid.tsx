import {
  Button,
  InputNumber,
  Popconfirm,
  Space,
  Tooltip,
  type ButtonProps,
} from 'antd';
import { MinusOutlined, PlusOutlined } from '@ant-design/icons';
import { useState, type ReactNode } from 'react';
import styled from 'styled-components';
import {
  hasCageCoordinates,
  isCageCoordinate,
  type CageGrid,
  type CageLayoutCage,
  type CagePosition,
  type CageStatus,
  type CageZone,
} from '@/services/CageService';

const VISIBLE_ROWS = 12;
const VISIBLE_COLUMNS = 8;
// 01/12: the columns share the width of their card; a column only scrolls
// sideways below MIN_COLUMN px and never grows past MAX_COLUMN px
const ROW_HEADER = 40;
const SPACING = 10;
const MIN_COLUMN = 104;
const MAX_COLUMN = 620;
const tableWidth = (columns: number, column: number) =>
  ROW_HEADER + columns * column + (columns + 2) * SPACING;

const visibleCoordinates = (start: number, end: number, size: number) => [
  ...new Set(
    Array.from(
      { length: Math.min(size, end - start + 1) },
      (_, index) => start + index
    ).filter(coordinate => coordinate <= end)
  ),
];

export interface GridDimensions {
  maxRow: number;
  maxCol: number;
}

// 01/12, as in the user's mock-up: one card per group, amber for isolation
const GridCard = styled.section<{ $isolated: boolean }>`
  min-width: 0;
  margin-top: 16px;
  padding: 12px 4px 4px;
  border: 1px solid ${p => (p.$isolated ? '#fde68a' : '#e2e8f0')};
  border-radius: 12px;
  background: ${p => (p.$isolated ? '#fffdf4' : '#f8fafc')};

  .grid-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    padding: 0 12px;
  }

  .grid-title {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: ${p => (p.$isolated ? '#92400e' : '#334155')};
  }

  .grid-title-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #f59e0b;
  }

  .grid-count {
    margin-inline-start: auto;
    color: ${p => (p.$isolated ? '#b45309' : '#64748b')};
  }

  .grid-window,
  .grid-empty {
    padding: 8px 12px;
  }

  .grid-empty {
    color: #64748b;
  }
`;

const GridScroll = styled.div`
  overflow-x: auto;
  max-width: 100%;

  &:focus-visible {
    outline: 2px solid #0f766e;
    border-radius: 6px;
  }
`;

const GridTable = styled.table`
  table-layout: fixed;
  width: 100%;
  border-spacing: ${SPACING}px;
  text-align: center;

  th {
    color: #64748b;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }

  th:first-child {
    width: ${ROW_HEADER}px;
  }

  /* 1px lets the cell content take the height of its row */
  td {
    height: 1px;
    padding: 0;
    vertical-align: top;
    text-align: start;
  }

  /* A cell without a cage is left blank */
  .empty-slot {
    height: 100%;
    min-height: 92px;
    border-radius: 12px;
  }

  .filtered-slot {
    border: 1px dashed #e2e8f0;
  }

  .add-slot {
    width: 100%;
    height: 100%;
    min-height: 92px;
    border-radius: 12px;
  }
`;

interface Props {
  grid: CageGrid;
  expansion?: GridDimensions;
  title: string;
  zone: CageZone;
  isIsolated: boolean;
  status: CageStatus | 'all';
  editing: boolean;
  renderCage: (cage: CageLayoutCage) => ReactNode;
  onExpand: (dimensions: GridDimensions) => void;
  onCreate: (position: CagePosition) => void;
  /** Deletes the empty cages of a removed row or column */
  onDeleteCages: (cages: CageLayoutCage[]) => Promise<boolean>;
  deleting: boolean;
}

const CageSpatialGrid = ({
  grid,
  expansion,
  title,
  zone,
  isIsolated,
  status,
  editing,
  renderCage,
  onExpand,
  onCreate,
  onDeleteCages,
  deleting,
}: Props) => {
  const [firstRow, setFirstRow] = useState(1);
  const [firstColumn, setFirstColumn] = useState(1);
  const maxRow = Math.max(
    isCageCoordinate(grid.maxRow) ? grid.maxRow : 1,
    expansion?.maxRow ?? 1
  );
  const maxCol = Math.max(
    isCageCoordinate(grid.maxCol) ? grid.maxCol : 1,
    expansion?.maxCol ?? 1
  );
  const rowStart = Math.min(firstRow, maxRow);
  const colStart = Math.min(firstColumn, maxCol);
  const rows = visibleCoordinates(rowStart, maxRow, VISIBLE_ROWS);
  const columns = visibleCoordinates(colStart, maxCol, VISIBLE_COLUMNS);
  const placed = grid.cages.filter(hasCageCoordinates);
  const byPosition = new Map(
    placed.map(cage => [`${cage.gridRow}:${cage.gridCol}`, cage])
  );
  const available = grid.cages.filter(c => c.status === 'Available').length;
  // Nothing to draw yet: say so, except in edit mode where cages are added
  const blank = !editing && (!grid.maxRow || !grid.maxCol);

  // 01/12: "Xóa hàng / cột" take off the last line of the map. Empty cages in it
  // are deleted after a confirmation; a line with a pet in it stays.
  const removeLine = (line: 'row' | 'column') => {
    const last = line === 'row' ? maxRow : maxCol;
    const name = `Xóa ${line === 'row' ? 'hàng' : 'cột'} ${last}`;
    const cages = placed.filter(
      cage => (line === 'row' ? cage.gridRow : cage.gridCol) === last
    );
    const labels = (list: CageLayoutCage[]) =>
      list.map(cage => cage.label).join(', ');
    const shrink = () =>
      onExpand(
        line === 'row'
          ? { maxRow: last - 1, maxCol }
          : { maxRow, maxCol: last - 1 }
      );
    const button = (props: ButtonProps) => (
      <Button size="small" icon={<MinusOutlined />} {...props}>
        {name}
      </Button>
    );
    const occupied = cages.filter(cage => cage.status === 'Occupied');
    if (occupied.length) {
      return (
        <Tooltip title={`Không xóa được: ${labels(occupied)} đang có thú.`}>
          {button({ disabled: true })}
        </Tooltip>
      );
    }
    if (!cages.length) return button({ disabled: last <= 1, onClick: shrink });
    return (
      <Popconfirm
        title={`${name}?`}
        description={`Xóa ${cages.length} chuồng trống: ${labels(cages)}. Lịch đang giữ chỗ các chuồng này sẽ mất chỗ giữ.`}
        okText="Xóa"
        cancelText="Không"
        okButtonProps={{ danger: true }}
        onConfirm={async () => {
          if (await onDeleteCages(cages)) shrink();
        }}
      >
        {button({ danger: true, loading: deleting })}
      </Popconfirm>
    );
  };

  return (
    <GridCard $isolated={isIsolated} aria-label={title}>
      <div className="grid-head">
        <h3 className="grid-title">
          {isIsolated && <span className="grid-title-dot" aria-hidden />}
          {title}
        </h3>
        {editing && (
          <Space wrap>
            <Button
              size="small"
              icon={<PlusOutlined />}
              disabled={maxRow >= Number.MAX_SAFE_INTEGER}
              onClick={() => {
                onExpand({ maxRow: maxRow + 1, maxCol });
                if (maxRow >= VISIBLE_ROWS)
                  setFirstRow(maxRow + 2 - VISIBLE_ROWS);
              }}
            >
              Thêm hàng
            </Button>
            {removeLine('row')}
            <Button
              size="small"
              icon={<PlusOutlined />}
              disabled={maxCol >= Number.MAX_SAFE_INTEGER}
              onClick={() => {
                onExpand({ maxRow, maxCol: maxCol + 1 });
                if (maxCol >= VISIBLE_COLUMNS)
                  setFirstColumn(maxCol + 2 - VISIBLE_COLUMNS);
              }}
            >
              Thêm cột
            </Button>
            {removeLine('column')}
          </Space>
        )}
        <span className="grid-count">
          {available}/{grid.cages.length} trống
        </span>
      </div>
      {!blank && (maxRow > VISIBLE_ROWS || maxCol > VISIBLE_COLUMNS) && (
        <Space wrap size="middle" className="grid-window">
          {maxRow > VISIBLE_ROWS && (
            <label>
              Hàng bắt đầu{' '}
              <InputNumber
                min={1}
                max={maxRow}
                precision={0}
                value={rowStart}
                onChange={value => {
                  if (isCageCoordinate(value))
                    setFirstRow(Math.min(value, maxRow));
                }}
              />
            </label>
          )}
          {maxCol > VISIBLE_COLUMNS && (
            <label>
              Cột bắt đầu{' '}
              <InputNumber
                min={1}
                max={maxCol}
                precision={0}
                value={colStart}
                onChange={value => {
                  if (isCageCoordinate(value))
                    setFirstColumn(Math.min(value, maxCol));
                }}
              />
            </label>
          )}
          <span>
            Hàng {rowStart}–{rows.at(-1)}/{maxRow} · Cột {colStart}–
            {columns.at(-1)}/{maxCol}
          </span>
        </Space>
      )}
      {blank ? (
        <div className="grid-empty">Chưa có chuồng trên sơ đồ</div>
      ) : (
        <GridScroll
          role="region"
          aria-label={`Lưới ${title.toLowerCase()}`}
          tabIndex={0}
        >
          <GridTable
            style={{
              minWidth: tableWidth(columns.length, MIN_COLUMN),
              maxWidth: tableWidth(columns.length, MAX_COLUMN),
            }}
          >
            <thead>
              <tr>
                <th />
                {columns.map(col => (
                  <th key={col} scope="col" aria-label={`Cột ${col}`}>
                    C{col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(row => {
                return (
                  <tr key={row}>
                    <th scope="row" aria-label={`Hàng ${row}`}>
                      H{row}
                    </th>
                    {columns.map(col => {
                      const cage = byPosition.get(`${row}:${col}`);
                      return (
                        <td key={col}>
                          {cage &&
                          (status === 'all' || cage.status === status) ? (
                            renderCage(cage)
                          ) : editing && !cage ? (
                            <Button
                              className="add-slot"
                              type="dashed"
                              icon={<PlusOutlined />}
                              title="Thêm chuồng"
                              aria-label={`Thêm chuồng vào ô Hàng ${row} - Cột ${col}, ${title.toLowerCase()}`}
                              onClick={() =>
                                onCreate({
                                  zone,
                                  gridRow: row,
                                  gridCol: col,
                                  isIsolated,
                                })
                              }
                            />
                          ) : (
                            <div
                              className={
                                cage ? 'empty-slot filtered-slot' : 'empty-slot'
                              }
                              title={cage ? 'Chuồng ngoài bộ lọc' : undefined}
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </GridTable>
        </GridScroll>
      )}
    </GridCard>
  );
};

export default CageSpatialGrid;
