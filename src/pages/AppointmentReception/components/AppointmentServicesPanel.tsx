import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Empty,
  Select,
  Skeleton,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  FileTextOutlined,
  PlusOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import axios from 'axios';
import dayjs from 'dayjs';
import { toast } from 'sonner';
import MedicalRecordModal from '@/components/medical/MedicalRecordModal';
import CancelReasonModal from '@/components/appointment/CancelReasonModal';
import { isMedicalServiceCategory } from '@/services/MedicalRecordService';
import { readReceptionIntake } from '@/services/AppointmentOrderService';
import type {
  OnlineAppointmentService,
  StaffAppointment,
  StaffMember,
} from '@/types';
import AppointmentServiceService, {
  canSubmitAssignment,
  extractApiError,
  getAppointmentServiceName,
  getAppointmentServiceStaffName,
  getAppointmentServiceStatusColor,
  getAppointmentServiceStatusLabel,
  getAssignStaffBlockReason,
  getServiceRefCategory,
  getServiceRefId,
  getStaffRefId,
  isPetAtClinicOrder,
  isQueueingOrder,
} from '@/services/AppointmentServiceService';
import {
  canReceptionCancelAppointment,
  canReceptionCancelService,
} from '@/services/AppointmentOrderService';
import StaffService, {
  formatStaffOption,
  getRequiredStaffRole,
  getServiceStaffRole,
} from '@/services/StaffService';
import { pickSpecialtyAssignment } from '@/services/StaffService/specialty';
import ServiceService, {
  serviceCategoryLabels,
} from '@/services/ServiceService';
import type {
  Service as CatalogService,
  ServiceCategory,
} from '@/services/ServiceService';
import { getRoleLabel } from '@/constants/roles';
import { OrderServiceCard } from './styles';
import { isReceptionSpecialtyRoutingEnabled } from './receptionIntakeFeature';

import BookingServiceGroupFilter from '@/components/booking/BookingServiceGroupFilter';
import {
  BOOKING_SERVICE_GROUP_EMPTY_MESSAGE,
  filterBookingServices,
  type BookingServiceGroup,
} from '@/components/booking/serviceGroups';

const { Text } = Typography;

// SRS MSG23
const MSG23 = 'Hiện không có nhân viên nào rảnh cho dịch vụ này.';

const usesSpecialtyRouting = (item: OnlineAppointmentService) =>
  isReceptionSpecialtyRoutingEnabled &&
  getRequiredStaffRole(getServiceRefCategory(item.serviceId)) ===
    'Veterinarian';

const getSpecialtyStatus = (
  routing: ReturnType<typeof pickSpecialtyAssignment>,
  selectedSpecialty?: string
): string | undefined => {
  if (!routing.hasVeterinarians) return MSG23;
  if (routing.specialties.length === 0) {
    return 'Danh sách bác sĩ chưa có thông tin chuyên môn.';
  }
  if (!selectedSpecialty)
    return 'Chọn chuyên môn của ca khám trước khi chọn bác sĩ.';
  if (routing.staff.length === 0)
    return 'Không có bác sĩ phù hợp với chuyên môn đã chọn.';
};

const isAbort = (err: unknown) =>
  axios.isCancel(err) ||
  (err instanceof DOMException && err.name === 'AbortError');

interface AppointmentServicesPanelProps {
  appointment: StaffAppointment;
  /** Chỉ Lễ tân được phân công; Admin chỉ xem */
  canAssign: boolean;
  onUpdated?: () => void;
  onCancelAppointment?: (appointment: StaffAppointment) => void;
  refreshTrigger?: number;
}

/** Dịch vụ của một lịch hẹn và người phụ trách (SCR-16) */
const AppointmentServicesPanel = ({
  appointment,
  canAssign,
  onUpdated,
  onCancelAppointment,
  refreshTrigger,
}: AppointmentServicesPanelProps) => {
  const [items, setItems] = useState<OnlineAppointmentService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Staff on duty on the appointment's date, and every active staff member as
  // the fallback for a role nobody is scheduled for (file 2: "không vướng lịch")
  // B2: staff who can do the service being edited and are free at its time
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const staffAbortRef = useRef<AbortController | null>(null);
  const [recordServiceId, setRecordServiceId] = useState<string | null>(null);
  const [staffError, setStaffError] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState<string>();
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>();
  const [savingId, setSavingId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Cancel Service State
  const [serviceToCancel, setServiceToCancel] =
    useState<OnlineAppointmentService | null>(null);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  // 28/11: the receptionist adds a service to the order (owners no longer can)
  const [adding, setAdding] = useState(false);
  const [catalog, setCatalog] = useState<CatalogService[]>([]);
  const [serviceGroup, setServiceGroup] =
    useState<BookingServiceGroup>('medical');
  const visibleServices = filterBookingServices(catalog, serviceGroup);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState(false);
  const [newServiceId, setNewServiceId] = useState<string>();
  const newService = catalog.find(service => service._id === newServiceId);
  const [addSubmitting, setAddSubmitting] = useState(false);
  const catalogAbortRef = useRef<AbortController | null>(null);

  const orderId = appointment._id;
  const orderStatus = appointment.derivedStatus;
  const orderBlockReason = getAssignStaffBlockReason(undefined, orderStatus);
  const hasIntake =
    isReceptionSpecialtyRoutingEnabled &&
    Boolean(readReceptionIntake(appointment.intake));
  const specialtyAssignment = isReceptionSpecialtyRoutingEnabled
    ? pickSpecialtyAssignment(staff, staff, selectedSpecialty)
    : undefined;

  const handleConfirmCancelService = async (reason: string) => {
    if (
      !canAssign ||
      !serviceToCancel ||
      cancelSubmitting ||
      !canReceptionCancelService(orderStatus, serviceToCancel)
    )
      return;
    setCancelSubmitting(true);
    try {
      const res = await AppointmentServiceService.cancelAppointmentService(
        serviceToCancel._id,
        { reason }
      );
      toast.success(res.message || 'Đã hủy dịch vụ thành công');
      setServiceToCancel(null);
      fetchServices();
      onUpdated?.();
    } catch (err: unknown) {
      const { message, statusCode } = extractApiError(
        err,
        'Hủy dịch vụ thất bại'
      );
      toast.error(message);
      if (statusCode === 409 || statusCode === 404) {
        setServiceToCancel(null);
        fetchServices();
        onUpdated?.();
      }
    } finally {
      setCancelSubmitting(false);
    }
  };

  const fetchServices = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await AppointmentServiceService.listOrderServices(orderId, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return undefined;
      const list = res.data || [];
      setItems(list);
      return list;
    } catch (err: unknown) {
      if (isAbort(err)) return undefined;
      setError(
        extractApiError(err, 'Không thể tải danh sách dịch vụ của lịch hẹn')
          .message
      );
      return undefined;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    fetchServices();
    return () => abortRef.current?.abort();
  }, [fetchServices, orderStatus, refreshTrigger]);

  const orderDate = appointment.date;

  useEffect(() => () => staffAbortRef.current?.abort(), []);

  // Nghiệp vụ 4.2: only the staff who can do this service and did not report busy
  // for its shift (BE f19060f), never everyone as a fallback
  const loadStaffFor = (item: OnlineAppointmentService) => {
    staffAbortRef.current?.abort();
    const controller = new AbortController();
    staffAbortRef.current = controller;
    setStaff([]);
    setStaffError(false);
    setStaffLoading(true);
    StaffService.listAvailableStaff(
      {
        date: orderDate,
        time: item.scheduledStart || appointment.slotStart,
        serviceId: getServiceRefId(item.serviceId),
      },
      { signal: controller.signal }
    )
      .then(list => {
        if (!controller.signal.aborted) setStaff(list);
      })
      .catch((err: unknown) => {
        if (!isAbort(err) && !controller.signal.aborted) setStaffError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setStaffLoading(false);
      });
  };

  const startEditing = (item: OnlineAppointmentService) => {
    setEditingId(item._id);
    setSelectedSpecialty(undefined);
    setSelectedStaffId(
      usesSpecialtyRouting(item)
        ? undefined
        : getStaffRefId(item.assignedStaffId)
    );
    loadStaffFor(item);
  };

  const stopEditing = () => {
    staffAbortRef.current?.abort();
    setEditingId(null);
    setSelectedStaffId(undefined);
    setSelectedSpecialty(undefined);
    setStaffLoading(false);
  };

  // 28/11: the pet is at the clinic (checked in, not paid yet): the receptionist
  // adds a service, then assigns it; a Chờ chủ đón order goes back to Đang thực hiện
  const canAddService = canAssign && isPetAtClinicOrder(orderStatus);

  const loadCatalog = () => {
    catalogAbortRef.current?.abort();
    const controller = new AbortController();
    catalogAbortRef.current = controller;
    setCatalogLoading(true);
    setCatalogError(false);
    ServiceService.listServices(
      { status: 'Active' },
      { signal: controller.signal }
    )
      .then(res => {
        if (controller.signal.aborted) return;
        setCatalog((res.services || []).filter(s => s.status === 'Active'));
      })
      .catch((err: unknown) => {
        if (!isAbort(err) && !controller.signal.aborted) setCatalogError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCatalogLoading(false);
      });
  };

  useEffect(() => () => catalogAbortRef.current?.abort(), []);

  const openAddService = () => {
    stopEditing();
    setNewServiceId(undefined);
    setServiceGroup('medical');
    setAdding(true);
    if (catalog.length === 0) loadCatalog();
  };

  const closeAddService = () => {
    setAdding(false);
    setNewServiceId(undefined);
  };

  const submitAddService = async () => {
    if (
      !canAddService ||
      !newServiceId ||
      newService?.status !== 'Active' ||
      catalogLoading ||
      catalogError ||
      addSubmitting
    )
      return;
    setAddSubmitting(true);
    try {
      const res = await AppointmentServiceService.addServiceToOrder({
        orderId,
        serviceId: newServiceId,
      });
      const nextOrderStatus = res.data?.orderStatus ?? orderStatus;
      const created = res.data?.appointmentService;
      // The BE puts the new service right after the order's last one (28/11)
      const window = created?.scheduledStart
        ? ` lúc ${created.scheduledStart}${created.scheduledEnd ? ` - ${created.scheduledEnd}` : ''}`
        : '';
      toast.success(
        orderStatus === 'WaitOwner' && nextOrderStatus === 'InProgress'
          ? `Đã thêm dịch vụ${window}, lịch hẹn chuyển sang Đang thực hiện. Hãy phân công người phụ trách.`
          : `Đã thêm dịch vụ${window}. Hãy phân công người phụ trách.`
      );
      closeAddService();
      // Open the staff picker on the new service, then let the page reload the
      // order (its status may have changed)
      const list = await fetchServices();
      const added = list?.find(
        item => item._id === res.data?.appointmentService?._id
      );
      if (added && !getAssignStaffBlockReason(added.status, nextOrderStatus))
        startEditing(added);
      onUpdated?.();
    } catch (err: unknown) {
      const { message, statusCode } = extractApiError(
        err,
        'Không thể thêm dịch vụ vào lịch hẹn'
      );
      toast.error(message);
      // The order changed elsewhere (paid, billed, cancelled): show the server state
      if (statusCode === 404 || statusCode === 409) {
        closeAddService();
        fetchServices();
        onUpdated?.();
      }
    } finally {
      setAddSubmitting(false);
    }
  };

  const submitAssignment = async (
    item: OnlineAppointmentService,
    staffId?: string
  ) => {
    const category = getServiceRefCategory(item.serviceId);
    if (
      !staffId ||
      savingId ||
      !canAssign ||
      editingId !== item._id ||
      !category ||
      staffLoading ||
      staffError ||
      !canSubmitAssignment(item, orderStatus, staffId)
    ) {
      return;
    }
    const eligibleStaff = usesSpecialtyRouting(item)
      ? hasIntake && specialtyAssignment?.staff
      : staff;
    if (!eligibleStaff || !eligibleStaff.some(person => person._id === staffId))
      return;
    setSavingId(item._id);
    try {
      const res = await AppointmentServiceService.assignStaff(
        item._id,
        staffId
      );
      setItems(prev => prev.map(s => (s._id === item._id ? res.data : s)));
      toast.success(res.message || 'Phân công nhân sự cho dịch vụ thành công');
      stopEditing();
      onUpdated?.();
    } catch (err: unknown) {
      const { message, statusCode } = extractApiError(
        err,
        'Phân công nhân sự thất bại'
      );
      toast.error(message);
      // The service or the appointment changed elsewhere: show what the server has
      if (statusCode === 404 || statusCode === 409) {
        stopEditing();
        fetchServices();
      }
    } finally {
      setSavingId(null);
    }
  };

  const renderAssignControls = (item: OnlineAppointmentService) => {
    if (!canAssign || getAssignStaffBlockReason(item.status, orderStatus)) {
      return null;
    }

    const category = getServiceRefCategory(item.serviceId);
    if (!category) {
      return (
        <Text type="warning">
          Chưa xác định được loại dịch vụ để phân công đúng vai trò.
        </Text>
      );
    }
    const currentStaffId = getStaffRefId(item.assignedStaffId);
    const specialtyRouting = usesSpecialtyRouting(item)
      ? specialtyAssignment
      : undefined;

    if (specialtyRouting && !hasIntake) {
      return (
        <Text type="warning" style={{ display: 'block', marginTop: 6 }}>
          Cần có phiếu tiếp nhận đã lưu để phân công hoặc chuyển ca khám.
        </Text>
      );
    }

    if (editingId === item._id) {
      // The BE filtered by the service's own role; the category is for the label
      const role =
        staff[0]?.role ??
        getServiceStaffRole({
          category,
          requiredRole: (item.serviceId as { requiredRole?: string | null })
            ?.requiredRole,
        });
      const options = specialtyRouting ? specialtyRouting.staff : staff;
      const specialtyStatus = specialtyRouting
        ? getSpecialtyStatus(specialtyRouting, selectedSpecialty)
        : undefined;
      const eligibleSelection =
        !staffLoading &&
        !staffError &&
        options.some(s => s._id === selectedStaffId);
      return (
        <>
          {specialtyRouting && (
            <div className="assign-row">
              <Select
                autoFocus
                aria-label="Chuyên môn của ca khám"
                placeholder="Chọn chuyên môn của ca khám"
                showSearch
                allowClear
                optionFilterProp="label"
                value={selectedSpecialty}
                loading={staffLoading}
                disabled={
                  staffLoading ||
                  staffError ||
                  savingId === item._id ||
                  specialtyRouting.specialties.length === 0
                }
                onChange={value => {
                  setSelectedSpecialty(value);
                  setSelectedStaffId(undefined);
                }}
                options={specialtyRouting.specialties}
              />
            </div>
          )}
          <div className="assign-row">
            <Select
              autoFocus={!specialtyRouting}
              aria-label={
                role === 'Groomer'
                  ? 'Nhân viên spa phụ trách'
                  : 'Bác sĩ phụ trách'
              }
              showSearch
              optionFilterProp="label"
              loading={staffLoading}
              value={eligibleSelection ? selectedStaffId : undefined}
              disabled={
                staffLoading ||
                staffError ||
                (Boolean(specialtyRouting) && !selectedSpecialty) ||
                options.length === 0 ||
                savingId === item._id
              }
              onChange={setSelectedStaffId}
              placeholder={
                role === 'Groomer' ? 'Chọn nhân viên spa' : 'Chọn bác sĩ thú y'
              }
              notFoundContent={
                staffLoading ? 'Đang tải...' : (specialtyStatus ?? MSG23)
              }
              options={options.map(s => ({
                value: s._id,
                label: formatStaffOption(s),
              }))}
            />
            <Button
              type="primary"
              loading={savingId === item._id}
              disabled={
                !eligibleSelection ||
                !canSubmitAssignment(item, orderStatus, selectedStaffId)
              }
              onClick={() => submitAssignment(item, selectedStaffId)}
            >
              Lưu
            </Button>
            <Button onClick={stopEditing} disabled={savingId === item._id}>
              Hủy
            </Button>
          </div>
          {staffError && (
            <Text type="danger" style={{ display: 'block', marginTop: 6 }}>
              Không tải được danh sách nhân sự.
            </Text>
          )}
          {!staffLoading &&
            !staffError &&
            (specialtyStatus ||
              (!specialtyRouting && options.length === 0)) && (
              <Text type="warning" style={{ display: 'block', marginTop: 6 }}>
                {specialtyStatus ?? MSG23}
              </Text>
            )}
        </>
      );
    }

    return (
      <div className="assign-row">
        <Button
          size="small"
          disabled={Boolean(savingId)}
          onClick={() => startEditing(item)}
        >
          {currentStaffId ? 'Đổi người phụ trách' : 'Phân công'}
        </Button>
      </div>
    );
  };

  const renderItem = (item: OnlineAppointmentService) => {
    const category = getServiceRefCategory(item.serviceId);
    const assigned =
      item.assignedStaffId && typeof item.assignedStaffId === 'object'
        ? item.assignedStaffId
        : null;

    return (
      <OrderServiceCard key={item._id}>
        <div className="service-head">
          <Space wrap size={6}>
            <Text strong>
              {item.sequenceNo}. {getAppointmentServiceName(item.serviceId)}
            </Text>
            {category && (
              <Tag>
                {serviceCategoryLabels[category as ServiceCategory] || category}
              </Tag>
            )}
            {item.isEmergency && <Tag color="red">Cấp cứu</Tag>}
          </Space>
          <Tag color={getAppointmentServiceStatusColor(item.status)}>
            {getAppointmentServiceStatusLabel(
              item.status,
              getServiceRefCategory(item.serviceId)
            )}
          </Tag>
        </div>

        <div className="service-meta">
          {(item.scheduledStart || item.scheduledEnd) && (
            <span>
              <Text type="secondary">Khung giờ: </Text>
              <Text strong>
                {item.scheduledStart || ''}
                {item.scheduledEnd ? ` - ${item.scheduledEnd}` : ''}
              </Text>
            </span>
          )}
          <span>
            <Text type="secondary">Phụ trách: </Text>
            {item.assignedStaffId ? (
              <Text>
                {getAppointmentServiceStaffName(item.assignedStaffId)}
                {assigned?.role ? ` (${getRoleLabel(assigned.role)})` : ''}
              </Text>
            ) : (
              <Text type="warning">Chưa phân công</Text>
            )}
          </span>
          {item.preferredStaffId && (
            <span>
              <Text type="secondary">Khách mong muốn: </Text>
              {getAppointmentServiceStaffName(item.preferredStaffId)}
            </span>
          )}
          {item.status === 'Cancelled' && item.cancelReason && (
            <div style={{ marginTop: 4, fontSize: 12.5, color: '#ff4d4f' }}>
              <span>Lý do hủy: {item.cancelReason}</span>
              {item.cancelledAt && (
                <span style={{ color: '#8c8c8c', marginLeft: 6 }}>
                  ({dayjs(item.cancelledAt).format('HH:mm DD/MM/YYYY')})
                </span>
              )}
            </div>
          )}
        </div>

        {renderAssignControls(item)}

        <div
          style={{
            display: 'flex',
            gap: 12,
            marginTop: 6,
            alignItems: 'center',
          }}
        >
          {isMedicalServiceCategory(category) &&
            (item.status === 'InProgress' || item.status === 'Done') && (
              <Button
                type="link"
                size="small"
                icon={<FileTextOutlined />}
                style={{ padding: 0 }}
                onClick={() => setRecordServiceId(item._id)}
              >
                Xem bệnh án
              </Button>
            )}

          {canAssign && canReceptionCancelService(orderStatus, item) && (
            <Button
              type="link"
              size="small"
              danger
              style={{ padding: 0 }}
              onClick={() => setServiceToCancel(item)}
            >
              Hủy dịch vụ
            </Button>
          )}
        </div>
      </OrderServiceCard>
    );
  };

  return (
    <div style={{ marginTop: 20 }}>
      <Space style={{ marginBottom: 8 }}>
        <TeamOutlined style={{ color: '#1677ff' }} />
        <Text strong>Dịch vụ và người phụ trách</Text>
        {canAssign &&
          onCancelAppointment &&
          orderStatus === 'CheckedIn' &&
          !loading &&
          !error &&
          canReceptionCancelAppointment(orderStatus, items) && (
            <Button
              size="small"
              danger
              onClick={() => onCancelAppointment(appointment)}
            >
              Hủy hẹn
            </Button>
          )}
      </Space>

      {canAssign && !orderBlockReason && (
        <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          {isQueueingOrder(orderStatus)
            ? 'Khách đã check-in: dịch vụ được phân công sẽ vào hàng đợi của người phụ trách ngay.'
            : 'Đổi người phụ trách cho dịch vụ chưa bắt đầu.'}
        </Text>
      )}
      {canAssign && orderBlockReason && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message={orderBlockReason}
        />
      )}

      {loading ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : error ? (
        <Alert
          type="error"
          showIcon
          message={error}
          action={
            <Button size="small" onClick={fetchServices}>
              Thử lại
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Lịch hẹn chưa có dịch vụ nào"
        />
      ) : (
        items.map(renderItem)
      )}

      {canAddService &&
        !loading &&
        !error &&
        (adding ? (
          <OrderServiceCard>
            <Text strong>Thêm dịch vụ vào lịch hẹn</Text>
            <div style={{ marginTop: 12 }}>
              <BookingServiceGroupFilter
                value={serviceGroup}
                onChange={setServiceGroup}
                disabled={addSubmitting}
              />
            </div>
            <div className="assign-row">
              <Select
                autoFocus
                aria-label="Dịch vụ cần thêm"
                placeholder="Chọn dịch vụ"
                showSearch
                optionFilterProp="label"
                loading={catalogLoading}
                disabled={catalogLoading || catalogError || addSubmitting}
                value={newServiceId}
                onChange={setNewServiceId}
                notFoundContent={
                  catalogLoading
                    ? 'Đang tải...'
                    : BOOKING_SERVICE_GROUP_EMPTY_MESSAGE
                }
                labelRender={({ label }) =>
                  newService
                    ? `${newService.name} · ${serviceCategoryLabels[newService.category]}`
                    : label
                }
                options={visibleServices.map(service => ({
                  value: service._id,
                  label: `${service.name} · ${
                    serviceCategoryLabels[service.category] || service.category
                  }`,
                }))}
              />
              <Button
                type="primary"
                loading={addSubmitting}
                disabled={
                  catalogLoading ||
                  catalogError ||
                  newService?.status !== 'Active'
                }
                onClick={submitAddService}
              >
                Thêm
              </Button>
              <Button onClick={closeAddService} disabled={addSubmitting}>
                Hủy
              </Button>
            </div>
            {catalogError && (
              <Text type="danger" style={{ display: 'block', marginTop: 6 }}>
                Không tải được danh sách dịch vụ.{' '}
                <Button type="link" size="small" onClick={loadCatalog}>
                  Thử lại
                </Button>
              </Text>
            )}
          </OrderServiceCard>
        ) : (
          <Button
            icon={<PlusOutlined />}
            disabled={Boolean(savingId)}
            onClick={openAddService}
          >
            Thêm dịch vụ
          </Button>
        ))}

      <MedicalRecordModal
        appointmentServiceId={recordServiceId}
        onClose={() => setRecordServiceId(null)}
      />

      {serviceToCancel && (
        <CancelReasonModal
          open={Boolean(serviceToCancel)}
          title="Hủy dịch vụ trong lịch hẹn"
          warningText="Dịch vụ này sẽ bị hủy và rút khỏi hàng đợi của nhân sự (nếu có)."
          targetDescription={
            <div>
              Dịch vụ: #{serviceToCancel.sequenceNo}.{' '}
              <strong>
                {getAppointmentServiceName(serviceToCancel.serviceId)}
              </strong>
            </div>
          }
          confirmLoading={cancelSubmitting}
          onCancel={() => setServiceToCancel(null)}
          onConfirm={handleConfirmCancelService}
        />
      )}
    </div>
  );
};

export default AppointmentServicesPanel;
