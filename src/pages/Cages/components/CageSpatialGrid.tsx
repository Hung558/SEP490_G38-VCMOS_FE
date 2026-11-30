import { Button, InputNumber, Space } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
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

const GridScroll = styled.div`
  overflow-x: auto;
  max-width: 100%;
  padding: 2px;

  &:focus-visible {
    outline: 2px solid #0f766e;
    border-radius: 6px;
  }
`;

const GridTable = styled.table`
  table-layout: fixed;
  width: 100%;
  border-spacing: 8px;
  text-align: center;

  th {
    color: #475569;
    font-size: 13px;
    font-weight: 600;
  }

  th:first-child {
    width: 58px;
  }

  td {
    height: 116px;
    padding: 0;
    vertical-align: top;
    text-align: start;
  }

  .empty-slot {
    height: 100%;
    min-height: 116px;
    border: 1px dashed #e2e8f0;
    border-radius: 8px;
    background: #f8fafc;
  }

  .filtered-slot {
    background: #f1f5f9;
    border-style: solid;
  }

  .add-slot {
    width: 100%;
    height: 100%;
    min-height: 116px;
    white-space: normal;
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
  const byPosition = new Map(
    grid.cages
      .filter(hasCageCoordinates)
      .map(cage => [`${cage.gridRow}:${cage.gridCol}`, cage])
  );

  return (
    <section aria-label={title}>
      <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
        <h3>{title}</h3>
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
          </Space>
        )}
      </Space>
      {(maxRow > VISIBLE_ROWS || maxCol > VISIBLE_COLUMNS) && (
        <Space wrap size="middle">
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
      <GridScroll
        role="region"
        aria-label={`Lưới ${title.toLowerCase()}`}
        tabIndex={0}
      >
        <GridTable style={{ minWidth: 70 + columns.length * 230 }}>
          <thead>
            <tr>
              <th />
              {columns.map(col => (
                <th key={col} scope="col">
                  Cột {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              return (
                <tr key={row}>
                  <th scope="row">Hàng {row}</th>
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
                            aria-label={`Thêm chuồng vào ô Hàng ${row} - Cột ${col}, ${title.toLowerCase()}`}
                            onClick={() =>
                              onCreate({
                                zone,
                                gridRow: row,
                                gridCol: col,
                                isIsolated,
                              })
                            }
                          >
                            Thêm chuồng
                          </Button>
                        ) : (
                          <div
                            className={
                              cage ? 'empty-slot filtered-slot' : 'empty-slot'
                            }
                            title={
                              cage ? 'Chuồng ngoài bộ lọc' : 'Ô không có chuồng'
                            }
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
    </section>
  );
};

export default CageSpatialGrid;
