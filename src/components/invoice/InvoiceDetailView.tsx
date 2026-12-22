import type { ReactNode } from 'react';
import { Alert, Descriptions, Space, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import type { Invoice } from '@/types';
import {
  getInvoiceMethodLabel,
  getInvoiceOrderCode,
  getInvoiceOwner,
  getInvoicePet,
  getInvoiceRecordOrderId,
  getInvoiceStatusColor,
  getInvoiceStatusLabel,
  isInvoiceUnpaid,
} from '@/services/InvoiceService';
import { useInvoiceVisitRecords } from '@/hooks/useInvoiceVisitRecords';
import MedicalRecordPdfButton from '@/components/medical/MedicalRecordPdfButton';
import InvoiceLinesTable from './InvoiceLinesTable';

const { Text } = Typography;

const formatTime = (value?: string | null) =>
  value ? dayjs(value).format('HH:mm DD/MM/YYYY') : '-';

interface InvoiceDetailViewProps {
  invoice: Invoice;
  /** Hide the owner for the owner's own screens */
  showOwner?: boolean;
  /** Buttons under the lines, e.g. the receipt PDF */
  actions?: ReactNode;
  /** Owner screens: an Unpaid bill is paid at the desk (nghiệp vụ 4.6) */
  payAtCounterHint?: boolean;
}

/** SCR-15 invoice detail: header, lines, total, VNPay or PayOS transaction number */
const InvoiceDetailView = ({
  invoice,
  showOwner = true,
  actions,
  payAtCounterHint = false,
}: InvoiceDetailViewProps) => {
  const pet = getInvoicePet(invoice);
  const owner = getInvoiceOwner(invoice);
  const orderCode = getInvoiceOrderCode(invoice);
  // The bill's booking: its order, or the stay's order for an inpatient bill
  const recordOrderId = getInvoiceRecordOrderId(invoice);
  const { prescriptionNotes } = useInvoiceVisitRecords(invoice);

  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      {payAtCounterHint && isInvoiceUnpaid(invoice) && (
        <Alert
          type="warning"
          showIcon
          message="Hóa đơn chưa thanh toán"
          description="Bạn thanh toán tại quầy lễ tân khi đón bé, bằng tiền mặt hoặc quét mã QR do lễ tân đưa. Thanh toán xong, lịch hẹn chuyển Hoàn tất."
        />
      )}
      <Descriptions
        size="small"
        column={{ xs: 1, sm: 2 }}
        bordered
        items={[
          {
            key: 'code',
            label: 'Số hóa đơn',
            children: <Text strong>{invoice.code}</Text>,
          },
          {
            key: 'status',
            label: 'Trạng thái',
            children: (
              <Tag color={getInvoiceStatusColor(invoice.paymentStatus)}>
                {getInvoiceStatusLabel(invoice.paymentStatus)}
              </Tag>
            ),
          },
          {
            key: 'order',
            label: 'Lịch hẹn',
            children: orderCode || 'Đợt nội trú',
          },
          {
            key: 'pet',
            label: 'Thú cưng',
            children: pet?.name || '-',
          },
          ...(showOwner
            ? [
                {
                  key: 'owner',
                  label: 'Chủ nuôi',
                  children: owner
                    ? `${owner.fullName || '-'}${owner.phone ? ` · ${owner.phone}` : ''}`
                    : '-',
                },
              ]
            : []),
          {
            key: 'issuedAt',
            label: 'Ngày lập',
            children: formatTime(invoice.issuedAt || invoice.createdAt),
          },
          {
            key: 'method',
            label: 'Phương thức',
            children: getInvoiceMethodLabel(invoice.paymentMethod),
          },
          {
            key: 'paidAt',
            label: 'Thanh toán lúc',
            children: formatTime(invoice.paidAt),
          },
          ...(invoice.vnpayTxnRef && invoice.paymentMethod === 'VNPay'
            ? [
                {
                  key: 'txn',
                  label: 'Mã giao dịch VNPay',
                  children: invoice.vnpayTxnRef,
                },
              ]
            : []),
          ...(invoice.payosOrderCode && invoice.paymentMethod === 'PayOS'
            ? [
                {
                  key: 'payos',
                  label: 'Mã giao dịch thanh toán QR',
                  children: String(invoice.payosOrderCode),
                },
              ]
            : []),
        ]}
      />
      <InvoiceLinesTable
        invoice={invoice}
        prescriptionNotes={prescriptionNotes}
      />
      {actions && <Space wrap>{actions}</Space>}
      {/*
        22/12: one visit PDF for the whole booking (exams with their
        paraclinical results, spa, inpatient stay), under the receipt PDF.
        The BE bills only an order or a stay (which has an order), so the
        guard only hides it when the bill came back without either.
        "In phiếu khám" opens the same PDF in a new tab, like "In biên lai"
      */}
      {recordOrderId && (
        <Space wrap>
          <MedicalRecordPdfButton
            mode="print"
            orderId={recordOrderId}
            orderCode={orderCode}
          />
          <MedicalRecordPdfButton
            orderId={recordOrderId}
            orderCode={orderCode}
          />
        </Space>
      )}
    </Space>
  );
};

export default InvoiceDetailView;
