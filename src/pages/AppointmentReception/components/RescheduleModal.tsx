import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  DatePicker,
  Form,
  Modal,
  Select,
  Space,
  Typography,
} from 'antd';
import { CalendarOutlined } from '@ant-design/icons';
import axios from 'axios';
import dayjs from 'dayjs';
import styled from 'styled-components';
import type {
  OnlineAppointmentService,
  RescheduleAppointmentPayload,
  StaffAppointment,
} from '@/types';
import { getAppointmentPetName } from '@/services/AppointmentOrderService';
import AppointmentServiceService, {
  extractApiError,
  getAppointmentServiceName,
  getClinicBookingSlots,
  getVietnamTodayString,
} from '@/services/AppointmentServiceService';
import { ModalFooterBar } from './styles';
import {
  buildRescheduleRequest,
  checkReschedule,
  formatRescheduleWindow,
  getRescheduleBlockReason,
  getRescheduleDuration,
  getRescheduledServices,
} from './rescheduleHelpers';

const { Text } = Typography;

const SummaryBox = styled.div`
  background: #f8fafc;
  padding: 12px 16px;
  border-radius: 8px;
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 12px;
  margin-bottom: 16px;
`;

export interface RescheduleConfirmResult {
  dateError?: string;
  slotError?: string;
}

interface RescheduleModalProps {
  appointment: StaffAppointment | null;
  submitting: boolean;
  onConfirm: (
    payload: RescheduleAppointmentPayload
  ) => Promise<RescheduleConfirmResult | undefined>;
  onClose: () => void;
}

/** DL1 (30/11): the receptionist moves an appointment that is not checked in */
const RescheduleModal = ({
  appointment,
  submitting,
  onConfirm,
  onClose,
}: RescheduleModalProps) => {
  if (!appointment) return null;
  return (
    <Modal
      open
      title={
        <Space>
          <CalendarOutlined style={{ color: '#1677ff', fontSize: 20 }} />
          <span>Đổi lịch hẹn</span>
        </Space>
      }
      onCancel={onClose}
      footer={null}
      maskClosable={!submitting}
      closable={!submitting}
      destroyOnHidden
      width={560}
    >
      <RescheduleForm
        key={appointment._id}
        appointment={appointment}
        submitting={submitting}
        onConfirm={onConfirm}
        onClose={onClose}
      />
    </Modal>
  );
};

type RescheduleFormProps = Omit<RescheduleModalProps, 'appointment'> & {
  appointment: StaffAppointment;
};

const RescheduleForm = ({
  appointment,
  submitting,
  onConfirm,
  onClose,
}: RescheduleFormProps) => {
  const today = getVietnamTodayString();
  const initialDate =
    appointment.date && appointment.date >= today
      ? appointment.date
      : undefined;
  const initialSlot = appointment.slotStart || undefined;
  const [date, setDate] = useState(initialDate);
  const [slotStart, setSlotStart] = useState(initialSlot);
  // Refreshed when the day changes or the time list opens, so past times lock
  const [clock, setClock] = useState(() => new Date());
  const listedServices = appointment.services;
  const [services, setServices] = useState<
    OnlineAppointmentService[] | undefined
  >(() =>
    Array.isArray(listedServices)
      ? getRescheduledServices(listedServices)
      : undefined
  );
  const [servicesError, setServicesError] = useState<string>();
  const [reload, setReload] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<RescheduleConfirmResult>({});

  // The schedule tab and customer lookup may open an order without its services
  useEffect(() => {
    if (Array.isArray(listedServices)) return;
    const controller = new AbortController();
    setServicesError(undefined);
    AppointmentServiceService.listOrderServices(appointment._id, {
      signal: controller.signal,
    })
      .then(res => {
        if (!controller.signal.aborted)
          setServices(getRescheduledServices(res.data || []));
      })
      .catch((err: unknown) => {
        if (axios.isCancel(err) || controller.signal.aborted) return;
        setServicesError(
          extractApiError(err, 'Không tải được dịch vụ của lịch hẹn').message
        );
      });
    return () => controller.abort();
  }, [appointment._id, listedServices, reload]);

  const totalDuration = services ? getRescheduleDuration(services) : 0;
  const blockReason = services
    ? getRescheduleBlockReason(appointment.derivedStatus, services.length)
    : undefined;
  const slotOptions = useMemo(
    () => (date ? getClinicBookingSlots(date, totalDuration, clock) : []),
    [date, totalDuration, clock]
  );
  const check = checkReschedule(
    appointment,
    { date, slotStart },
    totalDuration,
    clock
  );
  // Errors show once the receptionist changes something or tries to save
  const showErrors =
    submitted || date !== initialDate || slotStart !== initialSlot;
  const dateError =
    serverErrors.dateError || (showErrors ? check.dateError : undefined);
  const slotError =
    serverErrors.slotError ||
    (showErrors && !check.dateError ? check.slotError : undefined);
  const noSlotLeft =
    Boolean(date) &&
    slotOptions.length > 0 &&
    slotOptions.every(slot => slot.disabled);
  const ready = Boolean(services) && !blockReason;

  const submit = async () => {
    if (submitting || !ready) return;
    setSubmitted(true);
    setServerErrors({});
    const payload = buildRescheduleRequest({ date, slotStart }, check);
    if (!payload) return;
    const result = await onConfirm(payload);
    if (result) setServerErrors(result);
  };

  return (
    <>
      <SummaryBox>
        <Text type="secondary">Mã lịch hẹn</Text>
        <Text strong style={{ color: '#0958d9' }}>
          {appointment.code}
        </Text>
        <Text type="secondary">Thú cưng</Text>
        <Text strong>{getAppointmentPetName(appointment.petId)}</Text>
        <Text type="secondary">Lịch hiện tại</Text>
        <Text strong>
          {formatRescheduleWindow(
            appointment.date,
            appointment.slotStart,
            appointment.slotEnd
          )}
        </Text>
        <Text type="secondary">Dịch vụ</Text>
        <Text>
          {services
            ? `${services
                .map(service => getAppointmentServiceName(service.serviceId))
                .join(', ')} (${totalDuration} phút)`
            : servicesError
              ? 'Chưa tải được'
              : 'Đang tải…'}
        </Text>
      </SummaryBox>

      {servicesError && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message={servicesError}
          action={
            <Button size="small" onClick={() => setReload(n => n + 1)}>
              Thử lại
            </Button>
          }
        />
      )}
      {blockReason && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={blockReason}
        />
      )}

      <Form layout="vertical" component={false} disabled={submitting || !ready}>
        <Form.Item
          label="Ngày hẹn mới"
          required
          style={{ marginBottom: 12 }}
          validateStatus={dateError ? 'error' : undefined}
          help={dateError}
        >
          <DatePicker
            value={date ? dayjs(date) : null}
            onChange={value => {
              setDate(value ? value.format('YYYY-MM-DD') : undefined);
              setClock(new Date());
              setServerErrors({});
            }}
            disabledDate={current =>
              Boolean(current) && current.isBefore(dayjs(today), 'day')
            }
            format="DD/MM/YYYY"
            placeholder="Chọn ngày hẹn mới"
            aria-label="Ngày hẹn mới"
            style={{ width: '100%' }}
          />
        </Form.Item>
        <Form.Item
          label="Giờ hẹn mới"
          required
          style={{ marginBottom: 12 }}
          validateStatus={slotError ? 'error' : undefined}
          help={
            slotError ||
            (noSlotLeft
              ? 'Ngày này không còn khung giờ phù hợp. Hãy chọn ngày khác.'
              : undefined)
          }
          extra={
            check.slotEnd && !slotError
              ? `Dự kiến ${slotStart} – ${check.slotEnd} (${totalDuration} phút)`
              : undefined
          }
        >
          <Select
            value={slotStart}
            onChange={value => {
              setSlotStart(value);
              setServerErrors({});
            }}
            onOpenChange={open => {
              if (open) setClock(new Date());
            }}
            options={slotOptions}
            disabled={!date}
            placeholder={date ? 'Chọn giờ hẹn' : 'Chọn ngày trước'}
            aria-label="Giờ hẹn mới"
            virtual={false}
          />
        </Form.Item>
      </Form>

      <ModalFooterBar style={{ alignItems: 'center' }}>
        {ready && check.unchanged && (
          <Text type="secondary" style={{ marginRight: 'auto' }}>
            Chọn ngày hoặc giờ khác với lịch hiện tại.
          </Text>
        )}
        <Button onClick={onClose} disabled={submitting}>
          Hủy bỏ
        </Button>
        <Button
          type="primary"
          loading={submitting}
          disabled={!ready || check.unchanged}
          onClick={submit}
        >
          Đổi lịch
        </Button>
      </ModalFooterBar>
    </>
  );
};

export default RescheduleModal;
