import type { ReactNode } from 'react';
import { Space, Tag, Typography } from 'antd';
import { getInvoiceItemTypeLabel } from '@/services/InvoiceService';
import type { PrescriptionNote } from '@/services/InvoiceService';

const { Text } = Typography;

const TYPE_COLORS: Record<string, string> = {
  Service: 'blue',
  Product: 'gold',
  InpatientDay: 'purple',
};

const NOTE_STYLE = {
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
} as const;

/** "Loại" cell of a bill line, on the issue screen and on the issued bill */
export const InvoiceTypeTag = ({ type }: { type: string }) => (
  <Tag color={TYPE_COLORS[type] || 'default'}>
    {getInvoiceItemTypeLabel(type)}
  </Tag>
);

interface InvoiceLineNameProps {
  name: ReactNode;
  /** Usage and note of a prescribed medicine, one entry per prescription row */
  notes?: PrescriptionNote[];
  /** One more grey line under the name */
  extra?: ReactNode;
}

/** "Tên" cell: the name, then "Hướng dẫn sử dụng" and "Ghi chú" of a medicine */
export const InvoiceLineName = ({
  name,
  notes,
  extra,
}: InvoiceLineNameProps) => {
  if (!notes?.length && !extra) return <>{name}</>;
  return (
    <Space direction="vertical" size={2}>
      <span>{name}</span>
      {notes?.map((line, index) => {
        const which = notes.length > 1 ? ` (đơn ${index + 1})` : '';
        return (
          <Space key={index} direction="vertical" size={0}>
            <Text type="secondary" style={NOTE_STYLE}>
              <strong>Hướng dẫn sử dụng{which}:</strong> {line.usage}
            </Text>
            {line.note && (
              <Text type="secondary" style={NOTE_STYLE}>
                <strong>Ghi chú{which}:</strong> {line.note}
              </Text>
            )}
          </Space>
        );
      })}
      {extra && (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {extra}
        </Text>
      )}
    </Space>
  );
};
