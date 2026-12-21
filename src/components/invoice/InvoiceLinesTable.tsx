import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Invoice, InvoiceItem } from '@/types';
import { formatVnd } from '@/services/InvoiceService';
import type { PrescriptionNote } from '@/services/InvoiceService';
import { InvoiceLineName, InvoiceTypeTag } from './InvoiceLineParts';

const { Text } = Typography;

interface InvoiceLinesTableProps {
  invoice: Pick<Invoice, 'items' | 'totalAmount'>;
  /** Usage and note of the prescribed medicines, by product id, shown under the name */
  prescriptionNotes?: Record<string, PrescriptionNote[]>;
}

/**
 * H4: the lines keep the name and price of the moment of issue (BR-16). An
 * issued bill is read only (21/12): lines are chosen on the issue screen.
 */
const InvoiceLinesTable = ({
  invoice,
  prescriptionNotes,
}: InvoiceLinesTableProps) => {
  const columns: ColumnsType<InvoiceItem> = [
    {
      title: 'Loại',
      dataIndex: 'type',
      key: 'type',
      width: 130,
      render: (type: string) => <InvoiceTypeTag type={type} />,
    },
    {
      title: 'Tên',
      dataIndex: 'itemNameSnapshot',
      key: 'name',
      render: (name: string, item) => (
        <InvoiceLineName
          name={name}
          notes={
            item.type === 'Product' && item.refId
              ? prescriptionNotes?.[item.refId]
              : undefined
          }
        />
      ),
    },
    {
      title: 'Đơn giá',
      dataIndex: 'unitPriceSnapshot',
      key: 'unitPrice',
      align: 'right',
      width: 120,
      render: (value: number) => formatVnd(value),
    },
    {
      title: 'SL',
      dataIndex: 'quantity',
      key: 'quantity',
      align: 'right',
      width: 60,
    },
    {
      title: 'Thành tiền',
      dataIndex: 'subtotal',
      key: 'subtotal',
      align: 'right',
      width: 130,
      render: (value: number) => <Text strong>{formatVnd(value)}</Text>,
    },
  ];

  return (
    <Table
      size="small"
      rowKey="_id"
      columns={columns}
      dataSource={invoice.items}
      pagination={false}
      scroll={{ x: 560 }}
      summary={() => (
        <Table.Summary.Row>
          <Table.Summary.Cell index={0} colSpan={4} align="right">
            <Text strong>Tổng cộng</Text>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={1} align="right">
            <Text strong style={{ color: '#cf1322', fontSize: 16 }}>
              {formatVnd(invoice.totalAmount)}
            </Text>
          </Table.Summary.Cell>
        </Table.Summary.Row>
      )}
    />
  );
};

export default InvoiceLinesTable;
