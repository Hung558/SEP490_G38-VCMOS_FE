import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Divider,
  Empty,
  Modal,
  Result,
  Segmented,
  Skeleton,
  Space,
  Typography,
} from 'antd';
import { toast } from 'sonner';
import axios from 'axios';
import type { Invoice, PayCashResponse } from '@/types';
import InvoiceService, {
  formatVnd,
  getInvoiceMethodLabel,
  isInvoiceUnpaid,
  MSG_PAYMENT_SUCCESS,
  readInvoiceError,
  readPayosPayment,
} from '@/services/InvoiceService';
import CreateInvoicePanel from './CreateInvoicePanel';
import type { CheckoutOrder } from './CreateInvoicePanel';
import InvoiceDetailView from './InvoiceDetailView';
import InvoicePdfButton from './InvoicePdfButton';
import CashPaymentPanel from './CashPaymentPanel';
import PayosPaymentPanel from './PayosPaymentPanel';

const { Title } = Typography;

type Phase = 'loading' | 'create' | 'invoice' | 'none' | 'error';
type Method = 'cash' | 'payos';

interface CheckoutModalProps {
  open: boolean;
  /** Bill this order (Chờ chủ đón), or show the bill it already has */
  order?: CheckoutOrder | null;
  /** Or open a known bill, e.g. from the invoice list */
  invoiceId?: string | null;
  /** Receptionist: issue and take payment. Admin only reads */
  canPay: boolean;
  onClose: () => void;
  /** A bill was issued or paid: refresh the lists behind */
  onChanged?: () => void;
}

/**
 * SCR-20 thu ngân (nghiệp vụ 4.6, UC-45..47): lập hóa đơn cho đơn "Chờ chủ
 * đón" (thuốc và hàng bán lẻ chọn ở bước lập), thu tiền mặt hoặc thanh toán
 * QR, in biên lai. Hóa đơn đã lập không sửa được nữa, chỉ thanh toán (21/12).
 * Các khung thanh toán luôn được giữ lại khi đổi phương
 * thức, để mã QR đã đưa khách vẫn còn trên màn và vẫn được kiểm tra.
 */
const CheckoutModal = ({
  open,
  order,
  invoiceId,
  canPay,
  onClose,
  onChanged,
}: CheckoutModalProps) => {
  const [phase, setPhase] = useState<Phase>('loading');
  const [invoice, setInvoice] = useState<Invoice>();
  const [loadError, setLoadError] = useState<string>();
  const [method, setMethod] = useState<Method>('cash');
  const [cashResult, setCashResult] = useState<PayCashResponse>();
  const abortRef = useRef<AbortController | null>(null);

  const orderId = order?._id;

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    setPhase('loading');
    setLoadError(undefined);
    try {
      let found: Invoice | undefined;
      if (invoiceId) {
        found = (await InvoiceService.getById(invoiceId, { signal })).data;
      } else if (orderId) {
        const res = await InvoiceService.list(
          { orderId, limit: 1 },
          { signal }
        );
        found = res.items?.[0];
      }
      if (signal.aborted) return;
      setInvoice(found);
      // Back to the QR the customer may be scanning, when this browser has it
      if (found && canPay && readPayosPayment(found)) setMethod('payos');
      setPhase(found ? 'invoice' : canPay && orderId ? 'create' : 'none');
    } catch (err) {
      if (axios.isCancel(err) || signal.aborted) return;
      setLoadError(readInvoiceError(err, 'Không tải được hóa đơn').message);
      setPhase('error');
    }
  }, [invoiceId, orderId, canPay]);

  useEffect(() => {
    if (!open) return;
    setMethod('cash');
    setCashResult(undefined);
    void load();
    return () => abortRef.current?.abort();
  }, [open, load]);

  const reloadInvoice = useCallback(async () => {
    if (!invoice) return;
    try {
      setInvoice((await InvoiceService.getById(invoice._id)).data);
    } catch {
      // keep the bill on screen; the next action reports the error
    }
  }, [invoice]);

  const handleCreated = (created: Invoice) => {
    setInvoice(created);
    setPhase('invoice');
    toast.success(`Đã lập hóa đơn ${created.code}`);
    onChanged?.();
  };

  const handleCashPaid = (result: PayCashResponse) => {
    setCashResult(result);
    setInvoice(result.data);
    toast.success(MSG_PAYMENT_SUCCESS);
    onChanged?.();
  };

  // The QR transfer was confirmed
  const handleQrPaid = useCallback(
    (paid: Invoice) => {
      setInvoice(paid);
      toast.success(MSG_PAYMENT_SUCCESS);
      onChanged?.();
    },
    [onChanged]
  );

  const canCollect = canPay && isInvoiceUnpaid(invoice);

  const renderInvoice = (bill: Invoice) => (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {bill.paymentStatus === 'Paid' && (
        <Result
          status="success"
          title={cashResult ? MSG_PAYMENT_SUCCESS : 'Hóa đơn đã thanh toán'}
          subTitle={
            cashResult
              ? `Khách đưa ${formatVnd(cashResult.cashReceived)} · Tiền thừa ${formatVnd(cashResult.changeAmount)}`
              : `${getInvoiceMethodLabel(bill.paymentMethod)} · ${formatVnd(bill.totalAmount)}`
          }
          style={{ padding: '8px 0' }}
        />
      )}
      <InvoiceDetailView
        invoice={bill}
        actions={
          <>
            {bill.paymentStatus === 'Paid' && (
              <InvoicePdfButton invoice={bill} mode="print" type="primary" />
            )}
            <InvoicePdfButton invoice={bill} />
          </>
        }
      />
      {canCollect && (
        <>
          <Divider style={{ margin: '4px 0' }} />
          <Title level={5} style={{ margin: 0 }}>
            Thanh toán {formatVnd(bill.totalAmount)}
          </Title>
          <Segmented<Method>
            value={method}
            onChange={setMethod}
            options={[
              { label: 'Tiền mặt', value: 'cash' },
              { label: 'Thanh toán QR', value: 'payos' },
            ]}
          />
          {/* Hidden, not unmounted: a QR shown to the customer keeps its
              countdown and its check while the receptionist looks elsewhere.
              One wrapper, so the hidden panels leave no gap in the Space */}
          <div>
            <div hidden={method !== 'cash'}>
              <CashPaymentPanel
                key={`cash-${bill.totalAmount}`}
                invoice={bill}
                onPaid={handleCashPaid}
                onStale={reloadInvoice}
              />
            </div>
            <div hidden={method !== 'payos'}>
              <PayosPaymentPanel
                key={`payos-${bill._id}-${bill.totalAmount}`}
                invoice={bill}
                active={method === 'payos'}
                onPaid={handleQrPaid}
                onSwitchToCash={() => setMethod('cash')}
              />
            </div>
          </div>
        </>
      )}
      {!canPay && isInvoiceUnpaid(bill) && (
        <Alert
          type="info"
          showIcon
          message="Hóa đơn chưa thanh toán. Lễ tân thu tiền ở màn Tiếp nhận lịch hẹn hoặc Hóa đơn."
        />
      )}
    </Space>
  );

  const title = invoice
    ? `Hóa đơn ${invoice.code}${order ? ` · lịch hẹn ${order.code}` : ''}`
    : order
      ? `Lập hóa đơn · lịch hẹn ${order.code}`
      : 'Hóa đơn';

  return (
    <Modal
      open={open}
      title={title}
      width={860}
      onCancel={onClose}
      footer={<Button onClick={onClose}>Đóng</Button>}
      destroyOnHidden
      maskClosable={false}
    >
      {phase === 'loading' && <Skeleton active paragraph={{ rows: 6 }} />}
      {phase === 'error' && (
        <Alert
          type="error"
          showIcon
          message={loadError}
          action={
            <Button size="small" onClick={() => load()}>
              Thử lại
            </Button>
          }
        />
      )}
      {phase === 'none' && (
        <Empty description="Lịch hẹn này chưa có hóa đơn." />
      )}
      {phase === 'create' && orderId && (
        <CreateInvoicePanel
          orderId={orderId}
          order={order}
          onCreated={handleCreated}
        />
      )}
      {phase === 'invoice' && invoice && renderInvoice(invoice)}
    </Modal>
  );
};

export default CheckoutModal;
