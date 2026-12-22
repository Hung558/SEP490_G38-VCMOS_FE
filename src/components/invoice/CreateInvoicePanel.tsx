import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Descriptions,
  InputNumber,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import type { ColumnsType } from 'antd/es/table';
import { DeleteOutlined, FileDoneOutlined } from '@ant-design/icons';
import axios from 'axios';
import { toast } from 'sonner';
import type {
  Invoice,
  InvoiceProductLine,
  OnlineAppointmentService,
  StaffAppointment,
} from '@/types';
import {
  getAppointmentOwnerName,
  getAppointmentOwnerPhone,
  getAppointmentPetName,
  getAppointmentStatusColor,
  getAppointmentStatusLabel,
} from '@/services/AppointmentOrderService';
import AppointmentServiceService, {
  getServiceRefCategory,
} from '@/services/AppointmentServiceService';
import MedicalRecordService, {
  isMedicalServiceCategory,
} from '@/services/MedicalRecordService';
import InvoiceService, {
  addProductLine,
  addToPrescribedQuantity,
  buildCreateInvoicePayload,
  buildInvoiceDraft,
  collectBillableSubtasks,
  collectPrescribedProducts,
  collectPrescriptionNotes,
  formatVnd,
  isStillAdmittedError,
  PRESCRIPTION_QUANTITY_MAX,
  readInvoiceError,
  RETAIL_QUANTITY_MAX,
} from '@/services/InvoiceService';
import type {
  BillableSubtask,
  DraftInvoiceLine,
  PrescribedProduct,
  PrescriptionNote,
} from '@/services/InvoiceService';
import ProductService from '@/services/ProductService';
import type { Product } from '@/services/ProductService';
import ServiceService from '@/services/ServiceService';
import SubtaskRequestService from '@/services/SubtaskRequestService';
import ProductPicker from './ProductPicker';
import { InvoiceLineName, InvoiceTypeTag } from './InvoiceLineParts';

const isLoadFailure = (result: PromiseSettledResult<unknown>) =>
  result.status === 'rejected' &&
  !axios.isCancel(result.reason) &&
  (result.reason as { response?: { status?: number } })?.response?.status !==
    404;

const { Text } = Typography;

const getServiceName = (service: OnlineAppointmentService) =>
  typeof service.serviceId === 'object' ? service.serviceId.name : 'Dịch vụ';

const getServicePrice = (service: OnlineAppointmentService) =>
  typeof service.serviceId === 'object'
    ? service.serviceId.basePrice
    : undefined;

/** The order row the checkout was opened from (reception or invoices page) */
export type CheckoutOrder = { _id: string; code: string } & Partial<
  Pick<
    StaffAppointment,
    | 'petId'
    | 'ownerId'
    | 'date'
    | 'slotStart'
    | 'slotEnd'
    | 'derivedStatus'
    | 'checkedInAt'
  >
>;

interface CreateInvoicePanelProps {
  orderId: string;
  /** Shown at the top like the issued bill: visit, pet, owner and phone */
  order?: CheckoutOrder | null;
  onCreated: (invoice: Invoice) => void;
}

const formatVisit = (order: CheckoutOrder) => {
  if (!order.date) return '-';
  const day = dayjs(order.date).format('DD/MM/YYYY');
  if (!order.slotStart) return day;
  return `${day} · ${order.slotStart}${order.slotEnd ? ` - ${order.slotEnd}` : ''}`;
};

const OrderSummary = ({ order }: { order: CheckoutOrder }) => {
  const phone = getAppointmentOwnerPhone(order.ownerId);
  return (
    <Descriptions
      size="small"
      column={{ xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 }}
      bordered
      styles={{ label: { whiteSpace: 'nowrap' } }}
      items={[
        {
          key: 'code',
          label: 'Lịch hẹn',
          children: <Text strong>{order.code}</Text>,
        },
        {
          key: 'status',
          label: 'Trạng thái',
          children: order.derivedStatus ? (
            <Tag color={getAppointmentStatusColor(order.derivedStatus)}>
              {getAppointmentStatusLabel(order.derivedStatus)}
            </Tag>
          ) : (
            '-'
          ),
        },
        { key: 'visit', label: 'Ngày hẹn', children: formatVisit(order) },
        {
          key: 'checkedIn',
          label: 'Tiếp nhận lúc',
          children: order.checkedInAt
            ? dayjs(order.checkedInAt).format('HH:mm DD/MM/YYYY')
            : '-',
        },
        {
          key: 'pet',
          label: 'Thú cưng',
          children: order.petId ? getAppointmentPetName(order.petId) : '-',
        },
        {
          key: 'owner',
          label: 'Chủ nuôi',
          children: order.ownerId
            ? `${getAppointmentOwnerName(order.ownerId)}${phone !== '-' ? ` · ${phone}` : ''}`
            : '-',
        },
      ]}
    />
  );
};

/**
 * H3 (UC-45): dịch vụ đã xong, chỉ định (sub-task) đã xong có gắn dịch vụ trong
 * danh mục và thuốc đã kê do BE tự gom; ở đây hiện trước cho lễ tân xem, cùng
 * dạng bảng với hóa đơn đã lập (21/12): đơn giá, số lượng, thành tiền, tạm
 * tính, hướng dẫn và ghi chú của thuốc. Bệnh án không lưu số lượng thuốc, nên
 * lễ tân nhập ở đây; hóa đơn đã lập không sửa được nữa.
 */
const CreateInvoicePanel = ({
  orderId,
  order,
  onCreated,
}: CreateInvoicePanelProps) => {
  const [loading, setLoading] = useState(true);
  const [loadWarning, setLoadWarning] = useState<string>();
  const [doneServices, setDoneServices] = useState<OnlineAppointmentService[]>(
    []
  );
  const [subtasks, setSubtasks] = useState<BillableSubtask[]>([]);
  const [prescribed, setPrescribed] = useState<PrescribedProduct[]>([]);
  const [rxNotes, setRxNotes] = useState<Record<string, PrescriptionNote[]>>(
    {}
  );
  const [rxPrices, setRxPrices] = useState<Record<string, number>>({});
  const [rxQuantities, setRxQuantities] = useState<Record<string, number>>({});
  const [retail, setRetail] = useState<InvoiceProductLine[]>([]);
  const [retailProducts, setRetailProducts] = useState<Record<string, Product>>(
    {}
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; admitted: boolean }>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setLoadWarning(undefined);
    (async () => {
      try {
        const res = await AppointmentServiceService.listOrderServices(orderId, {
          signal,
        });
        const done = (res.data || []).filter(s => s.status === 'Done');
        // Only medical services have a SOAP record (grooming has none); a 404
        // still means "no record" for a medical service closed without one
        const medical = done.filter(s =>
          isMedicalServiceCategory(getServiceRefCategory(s.serviceId))
        );
        const [records, subtaskLists] = await Promise.all([
          Promise.allSettled(
            medical.map(s =>
              MedicalRecordService.getByService(s._id, { signal })
            )
          ),
          // The BE only bills sub-tasks of Done services
          Promise.allSettled(
            done.map(s => SubtaskRequestService.listForService(s._id, signal))
          ),
        ]);
        if (signal.aborted) return;
        const found = records.flatMap(r =>
          r.status === 'fulfilled' ? [r.value] : []
        );
        const allSubtasks = subtaskLists.flatMap(r =>
          r.status === 'fulfilled' ? r.value.data || [] : []
        );
        const products = collectPrescribedProducts(found);
        let billable = collectBillableSubtasks(allSubtasks);
        // The sub-task list leaves out prices: read them from the catalog.
        // Medicines are billed at the product's price at issue time.
        // Without them the lines still show, priced "theo danh mục".
        const [catalog, productResults] = await Promise.all([
          billable.length
            ? ServiceService.listServices(undefined, { signal }).catch(
                () => undefined
              )
            : Promise.resolve(undefined),
          Promise.allSettled(
            products.map(p =>
              ProductService.getProduct(p.productId, { signal })
            )
          ),
        ]);
        if (signal.aborted) return;
        if (catalog) {
          billable = collectBillableSubtasks(
            allSubtasks,
            Object.fromEntries((catalog.services || []).map(s => [s._id, s]))
          );
        }
        const prices: Record<string, number> = {};
        productResults.forEach((result, index) => {
          const price =
            result.status === 'fulfilled'
              ? result.value.data?.unitPrice
              : undefined;
          if (typeof price === 'number')
            prices[products[index].productId] = price;
        });
        setDoneServices(done);
        setSubtasks(billable);
        setPrescribed(products);
        setRxNotes(collectPrescriptionNotes(found, orderId));
        setRxPrices(prices);
        setRxQuantities({});
        const warnings = [
          records.some(isLoadFailure) &&
            'Không tải được một phần đơn thuốc. Hóa đơn chỉ tính thuốc đã được nhập số lượng lớn hơn 0.',
          subtaskLists.some(isLoadFailure) &&
            'Không tải được một phần chỉ định đã làm. Hệ thống vẫn tự tính các chỉ định đã hoàn thành có trong danh mục dịch vụ.',
        ].filter(Boolean);
        if (warnings.length) setLoadWarning(warnings.join(' '));
      } catch (err) {
        if (axios.isCancel(err) || signal.aborted) return;
        setLoadWarning(
          `${readInvoiceError(err, 'Không tải được dịch vụ của lịch hẹn').message}. Bạn vẫn lập được hóa đơn cho các dịch vụ đã hoàn thành. Thuốc chưa nhập số lượng sẽ không được tính.`
        );
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [orderId]);

  const addRetail = (product: Product, quantity: number) => {
    // 22/12: a medicine the vet prescribed in this visit is added to its
    // prescription line, so the bill never lists the same medicine twice
    const merged = addToPrescribedQuantity(
      rxQuantities,
      prescribed,
      product._id,
      quantity
    );
    if (merged) {
      setRxQuantities(merged.quantities);
      const name = `${product.name} (${product.unit})`;
      if (merged.capped)
        toast.warning(
          `${name} là thuốc bác sĩ đã kê: đã cộng vào dòng kê đơn, số lượng tối đa ${PRESCRIPTION_QUANTITY_MAX}.`
        );
      else
        toast.success(
          `${name} là thuốc bác sĩ đã kê: đã cộng thêm ${Math.trunc(quantity)} vào dòng kê đơn, số lượng nay là ${merged.quantity}.`
        );
      return;
    }
    setRetailProducts(current => ({ ...current, [product._id]: product }));
    setRetail(current => addProductLine(current, product._id, quantity));
  };

  const setRetailQuantity = (productId: string, quantity: number) =>
    setRetail(current =>
      current.map(line =>
        line.productId === productId ? { ...line, quantity } : line
      )
    );

  const removeRetail = (productId: string) =>
    setRetail(current => current.filter(line => line.productId !== productId));

  const submit = async () => {
    setSubmitting(true);
    setError(undefined);
    try {
      const res = await InvoiceService.create(
        buildCreateInvoicePayload({
          orderId,
          prescriptionQuantities: prescribed.map(p => ({
            productId: p.productId,
            quantity: rxQuantities[p.productId] ?? 0,
          })),
          retailItems: retail,
        })
      );
      onCreated(res.data);
    } catch (err) {
      const { message } = readInvoiceError(err, 'Không lập được hóa đơn');
      setError({ message, admitted: isStillAdmittedError(message) });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Skeleton active paragraph={{ rows: 5 }} />;

  const { lines, total } = buildInvoiceDraft({
    services: doneServices.map(service => ({
      id: service._id,
      name: getServiceName(service),
      price: getServicePrice(service),
      category: getServiceRefCategory(service.serviceId),
    })),
    prescribed,
    prescriptionQuantities: rxQuantities,
    prescriptionPrices: rxPrices,
    subtasks,
    retail: retail.map(line => {
      const product = retailProducts[line.productId];
      return {
        ...line,
        name: product ? `${product.name} (${product.unit})` : line.productId,
        unitPrice: product?.unitPrice,
      };
    }),
  });

  const lineExtra = (line: DraftInvoiceLine) => {
    if (line.source === 'prescription' && line.rows > 1)
      return `Được kê ở ${line.rows} dòng đơn thuốc. Mỗi dòng được tính với số lượng đã nhập.`;
    if (line.source === 'subtask')
      return 'Chỉ định bác sĩ giao thêm trong lúc khám, tính như một dịch vụ.';
    return undefined;
  };

  const columns: ColumnsType<DraftInvoiceLine> = [
    {
      title: 'Loại',
      dataIndex: 'type',
      key: 'type',
      width: 130,
      render: (type: string) => <InvoiceTypeTag type={type} />,
    },
    {
      title: 'Tên',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, line) => (
        <InvoiceLineName
          name={name}
          notes={line.productId ? rxNotes[line.productId] : undefined}
          extra={lineExtra(line)}
        />
      ),
    },
    {
      title: 'Đơn giá',
      dataIndex: 'unitPrice',
      key: 'unitPrice',
      align: 'right',
      width: 120,
      render: (value: number | undefined, line) =>
        value !== undefined ? (
          formatVnd(value)
        ) : (
          <Text type="secondary">{line.priceLabel}</Text>
        ),
    },
    {
      title: 'SL',
      dataIndex: 'quantity',
      key: 'quantity',
      align: 'right',
      width: 96,
      render: (quantity: number, line) => {
        if (line.source === 'prescription' && line.productId) {
          const id = line.productId;
          return (
            <InputNumber
              min={0}
              max={PRESCRIPTION_QUANTITY_MAX}
              precision={0}
              value={quantity}
              aria-label={`Số lượng ${line.name}`}
              onChange={value =>
                setRxQuantities(current => ({ ...current, [id]: value ?? 0 }))
              }
              style={{ width: 80 }}
            />
          );
        }
        if (line.source === 'retail' && line.productId) {
          const id = line.productId;
          return (
            <InputNumber
              min={1}
              max={RETAIL_QUANTITY_MAX}
              precision={0}
              value={quantity}
              aria-label={`Số lượng ${line.name}`}
              onChange={value => setRetailQuantity(id, value || 1)}
              style={{ width: 80 }}
            />
          );
        }
        return quantity;
      },
    },
    {
      title: 'Thành tiền',
      dataIndex: 'subtotal',
      key: 'subtotal',
      align: 'right',
      width: 120,
      render: (value: number | null, line) => {
        if (line.source === 'prescription' && line.quantity <= 0)
          return <Text type="secondary">Không tính</Text>;
        if (value === null) return <Text type="secondary">-</Text>;
        return <Text strong>{formatVnd(value)}</Text>;
      },
    },
    {
      title: '',
      key: 'remove',
      width: 48,
      render: (_, line) =>
        line.source === 'retail' && line.productId ? (
          <Button
            size="small"
            type="text"
            danger
            icon={<DeleteOutlined />}
            aria-label={`Bỏ ${line.name}`}
            onClick={() => removeRetail(line.productId as string)}
          />
        ) : null,
    },
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {order && <OrderSummary order={order} />}
      {loadWarning && <Alert type="warning" showIcon message={loadWarning} />}

      <div>
        <Table
          size="small"
          rowKey="key"
          columns={columns}
          dataSource={lines}
          pagination={false}
          scroll={{ x: 640 }}
          locale={{ emptyText: 'Không thấy dịch vụ đã hoàn thành.' }}
          summary={() => (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0} colSpan={4} align="right">
                <Text strong>Tạm tính</Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={1} align="right">
                <Text strong style={{ color: '#cf1322', fontSize: 16 }}>
                  {formatVnd(total)}
                </Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={2} />
            </Table.Summary.Row>
          )}
        />
        {prescribed.length === 0 && (
          <Text
            type="secondary"
            style={{ display: 'block', marginTop: 6, fontSize: 12 }}
          >
            Lịch hẹn này không có thuốc kê đơn.
          </Text>
        )}
      </div>

      <div>
        <Text strong>Thêm sản phẩm bán tại quầy</Text>
        <div style={{ marginTop: 8 }}>
          <ProductPicker onAdd={addRetail} />
        </div>
        <Text
          type="secondary"
          style={{ display: 'block', marginTop: 6, fontSize: 12 }}
        >
          Giá chốt theo danh mục lúc lập hóa đơn. Thuốc để số lượng 0 thì không
          tính. Thêm thuốc bác sĩ đã kê thì số lượng được cộng vào dòng kê đơn,
          không thêm dòng mới. Nếu bé có đợt nội trú đã xuất viện, hệ thống tự
          tính thêm tiền nội trú theo ngày. Lập xong, hóa đơn không sửa được
          nữa: kiểm tra kỹ số lượng trước khi lập.
        </Text>
      </div>

      {error && (
        <Alert
          type={error.admitted ? 'warning' : 'error'}
          showIcon
          message={
            error.admitted ? 'Bé đang nằm viện' : 'Không lập được hóa đơn'
          }
          description={
            error.admitted
              ? `${error.message}. Bác sĩ cho xuất viện xong thì lập lại hóa đơn.`
              : error.message
          }
        />
      )}

      <Button
        type="primary"
        size="large"
        block
        icon={<FileDoneOutlined />}
        loading={submitting}
        onClick={submit}
      >
        Lập hóa đơn
      </Button>
    </Space>
  );
};

export default CreateInvoicePanel;
