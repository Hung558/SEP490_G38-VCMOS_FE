import { InputNumber, List, Space, Typography } from 'antd';
import styled from 'styled-components';
import { PRESCRIPTION_QUANTITY_MAX } from '@/services/InvoiceService';
import type { PrescribedProduct } from '@/services/InvoiceService';

const Row = styled(List.Item)`
  align-items: flex-start !important;
  gap: 12px;

  .prescription-details {
    min-width: 0;
    flex: 1;
    overflow-wrap: anywhere;
  }
  .prescription-directions {
    white-space: pre-wrap;
  }
  .ant-list-item-extra {
    flex-shrink: 0;
    margin-inline-start: 0;
  }
  @media (max-width: 576px) {
    flex-direction: column;
    align-items: stretch !important;
  }
`;

interface Props {
  product: PrescribedProduct;
  quantity: number;
  onQuantityChange: (quantity: number) => void;
}

const PrescriptionInvoiceRow = ({
  product,
  quantity,
  onQuantityChange,
}: Props) => (
  <Row
    extra={
      <Space>
        <Typography.Text type="secondary">Số lượng</Typography.Text>
        <InputNumber
          min={0}
          max={PRESCRIPTION_QUANTITY_MAX}
          precision={0}
          value={quantity}
          aria-label={`Số lượng ${product.name}`}
          onChange={value => onQuantityChange(value ?? 0)}
          style={{ width: 90 }}
        />
      </Space>
    }
  >
    <Space direction="vertical" size={4} className="prescription-details">
      <Typography.Text strong>{product.name}</Typography.Text>
      {product.directions.map((direction, index) => (
        <Typography.Text key={index} className="prescription-directions">
          <strong>
            {product.lines > 1 ? `Đơn ${index + 1}: ` : 'Hướng dẫn sử dụng: '}
          </strong>
          {direction}
        </Typography.Text>
      ))}
      {product.lines > 1 && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Được kê ở {product.lines} dòng đơn thuốc. Mỗi dòng được tính với số
          lượng đã nhập này.
        </Typography.Text>
      )}
    </Space>
  </Row>
);

export default PrescriptionInvoiceRow;
