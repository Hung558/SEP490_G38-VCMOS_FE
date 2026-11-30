import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Divider,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import styled from 'styled-components';
import type {
  Cage,
  CheckInAppointmentPayload,
  OnlineAppointmentService,
  StaffAppointment,
  StaffMember,
} from '@/types';
import {
  APPOINTMENT_NOTE_MAX_LENGTH,
  appendReceptionNote,
  getAppointmentPetName,
  getReservedCage,
  isEarlyAppointmentCheckIn,
  toCheckInFieldPath,
} from '@/services/AppointmentOrderService';
import type { CheckInFieldName } from '@/services/AppointmentOrderService';
import AppointmentServiceService, {
  getAppointmentServiceName,
  getServiceRefCategory,
  getServiceRefId,
} from '@/services/AppointmentServiceService';
import CageService from '@/services/CageService';
import PetService from '@/services/PetService';
import StaffService, { getServiceStaffRole } from '@/services/StaffService';
import { serviceCategoryLabels } from '@/services/ServiceService';
import type { ServiceCategory } from '@/services/ServiceService';
import { getRoleLabel } from '@/constants/roles';
import { receptionCageLabel } from './receptionCages';
import ReceptionStaffPicker from './ReceptionStaffPicker';
import {
  buildCheckInAssignments,
  getCheckInCageChoices,
  getCheckInServices,
  getDefaultCheckInCageId,
  getDefaultCheckInStaffId,
  getReservedCageProblem,
  groupCheckInCageChoices,
} from './checkInHelpers';

const { Text } = Typography;

// SRS MSG24
const MSG24 = 'Không còn chuồng trống phù hợp.';

const SummaryBox = styled.div`
  background: #f8fafc;
  padding: 12px 16px;
  border-radius: 8px;
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 12px;
`;

const AssignRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  gap: 8px 12px;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px dashed #e2e8f0;

  &:last-child {
    border-bottom: none;
  }

  @media (max-width: 576px) {
    grid-template-columns: 1fr;
  }
`;

export interface CheckInConfirmResult {
  cageError?: string;
  fieldErrors?: Record<string, string>;
}

interface CheckInConfirmModalProps {
  open: boolean;
  appointment: StaffAppointment | null;
  submitting: boolean;
  cageBlockedReason?: string;
  onConfirm: (
    values: CheckInAppointmentPayload
  ) => Promise<CheckInConfirmResult | undefined>;
  onClose: () => void;
}

const CheckInConfirmModal = ({
  appointment,
  ...props
}: CheckInConfirmModalProps) => {
  if (!appointment) return null;
  return (
    <CheckInForm key={appointment._id} appointment={appointment} {...props} />
  );
};

type CheckInFormProps = Omit<CheckInConfirmModalProps, 'appointment'> & {
  appointment: StaffAppointment;
};

interface CheckInFormValues {
  note?: string;
  requiresIsolation?: boolean;
  cageId?: string;
  /** appointmentServiceId -> staff id */
  staff?: Record<string, string | undefined>;
}

const CheckInForm = ({
  open,
  appointment,
  submitting,
  cageBlockedReason,
  onConfirm,
  onClose,
}: CheckInFormProps) => {
  const formId = useId();
  const [form] = Form.useForm<CheckInFormValues>();
  const [earlyCheckInValues, setEarlyCheckInValues] =
    useState<CheckInAppointmentPayload | null>(null);
  const requiresIsolation = Form.useWatch('requiresIsolation', form) === true;
  const cageId = Form.useWatch('cageId', form);
  const [cages, setCages] = useState<Cage[]>([]);
  const [cagesLoaded, setCagesLoaded] = useState(false);
  const [cagesLoading, setCagesLoading] = useState(true);
  const [cageLoadError, setCageLoadError] = useState(false);
  const [services, setServices] = useState<OnlineAppointmentService[]>([]);
  const [servicesError, setServicesError] = useState(false);
  // appointmentServiceId -> staff who can do it and are free at its time
  const [staffByService, setStaffByService] = useState<
    Record<string, StaffMember[]>
  >({});
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffError, setStaffError] = useState(false);
  const pet = appointment.petId;
  const petId = typeof pet === 'string' ? pet : pet?._id;
  const knownWeight =
    typeof pet === 'object' && typeof pet?.weight === 'number'
      ? pet.weight
      : undefined;
  const [petWeight, setPetWeight] = useState(knownWeight);
  const [petNotesText, setPetNotesText] = useState('Đang tải ghi chú hồ sơ…');
  const reserved = getReservedCage(appointment);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  const loadCages = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const signal = controller.signal;
    setCagesLoading(true);
    setCageLoadError(false);
    const petRequest = petId
      ? PetService.getPetById(petId, { signal }).then(result => result.pet)
      : Promise.resolve(undefined);
    void petRequest.then(
      petProfile => {
        if (!signal.aborted) {
          setPetNotesText(
            petProfile?.notes?.trim() ||
              (petProfile
                ? 'Chưa có ghi chú'
                : 'Không tải được ghi chú hồ sơ thú cưng.')
          );
        }
      },
      () => {
        if (!signal.aborted)
          setPetNotesText('Không tải được ghi chú hồ sơ thú cưng.');
      }
    );
    const [cageResult, weightResult] = await Promise.allSettled([
      CageService.listCages({ status: 'Available', limit: 100 }, { signal }),
      knownWeight === undefined
        ? petRequest.then(petProfile => petProfile?.weight)
        : Promise.resolve(knownWeight),
    ]);
    if (signal.aborted) return;
    const list =
      cageResult.status === 'fulfilled'
        ? cageResult.value.data?.items || []
        : [];
    const weight =
      weightResult.status === 'fulfilled' &&
      typeof weightResult.value === 'number'
        ? weightResult.value
        : undefined;
    setCages(list);
    setPetWeight(weight);
    setCageLoadError(cageResult.status === 'rejected');
    setCagesLoading(false);
    setCagesLoaded(true);
    // Start from the cage held at booking when it is still free and fits
    if (!form.getFieldValue('cageId') && !cageBlockedReason) {
      const choices = getCheckInCageChoices(list, {
        reservedCageId: reserved?._id,
        petWeight: weight,
        requiresIsolation: form.getFieldValue('requiresIsolation') === true,
      });
      form.setFieldValue('cageId', getDefaultCheckInCageId(choices));
    }
  }, [cageBlockedReason, form, knownWeight, petId, reserved?._id]);

  useEffect(() => {
    void loadCages();
  }, [loadCages]);

  // Services, then for each one the staff who can do it and are not busy at its
  // time (B2, nghiệp vụ 3.5 / 4.2): no fallback to everyone
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const load = async () => {
      const servicesResult = await Promise.allSettled([
        Array.isArray(appointment.services)
          ? Promise.resolve(appointment.services)
          : AppointmentServiceService.listOrderServices(appointment._id, {
              signal,
            }).then(res => res.data || []),
      ]);
      if (signal.aborted) return;
      const [serviceResult] = servicesResult;
      const open =
        serviceResult.status === 'fulfilled'
          ? getCheckInServices(serviceResult.value)
          : [];
      setServices(open);
      setServicesError(serviceResult.status === 'rejected');
      const lists = await Promise.allSettled(
        open.map(service =>
          StaffService.listAvailableStaff(
            {
              date: appointment.date,
              time: service.scheduledStart || appointment.slotStart,
              serviceId: getServiceRefId(service.serviceId),
              includeWorkload: true,
            },
            { signal }
          )
        )
      );
      if (signal.aborted) return;
      const byService: Record<string, StaffMember[]> = {};
      const defaults: Record<string, string | undefined> = {};
      open.forEach((service, index) => {
        const result = lists[index];
        const available = result.status === 'fulfilled' ? result.value : [];
        byService[service._id] = available;
        const id = getDefaultCheckInStaffId(service);
        // Only pre-select someone who can still take the service at that time
        if (id && available.some(s => s._id === id)) defaults[service._id] = id;
      });
      setStaffByService(byService);
      setStaffError(lists.some(r => r.status === 'rejected'));
      form.setFieldsValue({ staff: defaults });
      setStaffLoading(false);
    };
    void load();
    return () => controller.abort();
  }, [
    appointment._id,
    appointment.date,
    appointment.services,
    appointment.slotStart,
    form,
  ]);

  const choices = getCheckInCageChoices(cages, {
    reservedCageId: reserved?._id,
    petWeight,
    requiresIsolation,
  });
  const reservedProblem =
    cagesLoaded && !cageLoadError && !cageBlockedReason
      ? getReservedCageProblem(reserved, choices, requiresIsolation)
      : undefined;
  const noCageLeft =
    cagesLoaded && !cageLoadError && !cageBlockedReason && choices.length === 0;
  // Nghiệp vụ 4.3: check-in gán chuồng trống. Khi hết chuồng vừa, tạm thời
  // vẫn cho tiếp nhận rồi xếp chuồng sau (quyết định A13 ngày 15/11, sẽ sửa sau)
  const cageRequired = !cageBlockedReason && !noCageLeft;
  const weightUnknown = cagesLoaded && petWeight === undefined;

  const submit = async (values: CheckInFormValues) => {
    if (submitting || earlyCheckInValues) return;

    if (
      values.cageId &&
      (cageBlockedReason ||
        cagesLoading ||
        !getCheckInCageChoices(cages, {
          petWeight,
          requiresIsolation: values.requiresIsolation === true,
        }).some(c => c.cage._id === values.cageId))
    ) {
      form.setFields([
        {
          name: 'cageId',
          errors: [
            cageBlockedReason || 'Chuồng không còn phù hợp. Vui lòng chọn lại.',
          ],
        },
      ]);
      return;
    }
    const payload = {
      cageId: values.cageId,
      requiresIsolation: values.requiresIsolation === true,
      serviceAssignments: buildCheckInAssignments(services, values.staff),
      note: appendReceptionNote(appointment.note, values.note),
    };
    if (isEarlyAppointmentCheckIn(appointment.date, appointment.slotStart)) {
      setEarlyCheckInValues(payload);
      return;
    }
    await sendCheckIn(payload);
  };

  const sendCheckIn = async (payload: CheckInAppointmentPayload) => {
    setEarlyCheckInValues(null);
    const result = await onConfirm(payload);
    if (result) {
      if (result.cageError) {
        form.setFields([
          { name: 'cageId', value: undefined, errors: [result.cageError] },
        ]);
        if (!cageBlockedReason) void loadCages();
      }
      if (result.fieldErrors) {
        const fieldsToSet: Array<{
          name: CheckInFieldName;
          errors: string[];
        }> = [];
        for (const [key, msg] of Object.entries(result.fieldErrors)) {
          const path = toCheckInFieldPath(key);
          if (path && msg) {
            fieldsToSet.push({ name: path, errors: [msg] });
          }
        }
        if (fieldsToSet.length > 0) {
          form.setFields(fieldsToSet);
        }
      }
    }
  };

  const renderServiceRow = (service: OnlineAppointmentService) => {
    const category = getServiceRefCategory(service.serviceId);
    const staff = staffByService[service._id] ?? [];
    // The BE filters by the service's own role; the category is only for the label
    const role = staff[0]?.role ?? getServiceStaffRole({ category });
    const nobodyFree = !staffLoading && !staffError && staff.length === 0;
    return (
      <AssignRow key={service._id}>
        <div>
          <Text strong>
            {service.sequenceNo}. {getAppointmentServiceName(service.serviceId)}
          </Text>
          <div>
            {category && (
              <Tag style={{ marginTop: 4 }}>
                {serviceCategoryLabels[category as ServiceCategory] || category}
              </Tag>
            )}
            {service.scheduledStart && (
              <Text type="secondary">{service.scheduledStart}</Text>
            )}
          </div>
        </div>
        <Form.Item
          name={['staff', service._id]}
          style={{ marginBottom: 0 }}
          extra={
            nobodyFree
              ? `Không có ${getRoleLabel(role).toLowerCase()} nào rảnh ca này. Có thể tiếp nhận trước rồi phân công sau.`
              : undefined
          }
        >
          <ReceptionStaffPicker
            allowClear
            aria-label={`Người phụ trách ${getAppointmentServiceName(service.serviceId)}`}
            placeholder={
              staffLoading
                ? 'Đang tải nhân sự…'
                : `Chọn ${getRoleLabel(role).toLowerCase()}`
            }
            loading={staffLoading}
            staff={staff}
            notFoundContent={
              staffError
                ? 'Chưa tải được nhân sự'
                : 'Hiện không có nhân viên nào rảnh cho dịch vụ này.'
            }
          />
        </Form.Item>
      </AssignRow>
    );
  };

  const formContent = (
    <Form<CheckInFormValues>
      form={form}
      id={formId}
      name={formId}
      layout="vertical"
      disabled={submitting}
      onFinish={submit}
      scrollToFirstError
    >
      <Form.Item
        name="note"
        label="Ghi chú tiếp nhận"
        rules={[
          {
            validator: (_, value?: string) => {
              const note = appendReceptionNote(appointment.note, value);
              if ((note?.trim().length ?? 0) <= APPOINTMENT_NOTE_MAX_LENGTH) {
                return Promise.resolve();
              }
              return Promise.reject(
                new Error(
                  `Ghi chú lịch hẹn, gồm cả ghi chú tiếp nhận, tối đa ${APPOINTMENT_NOTE_MAX_LENGTH} ký tự.`
                )
              );
            },
          },
        ]}
      >
        <Input.TextArea rows={2} />
      </Form.Item>
      <Form.Item
        name="requiresIsolation"
        valuePropName="checked"
        style={{ marginBottom: 8 }}
      >
        <Checkbox
          disabled={Boolean(cageBlockedReason)}
          onChange={() => {
            if (cageId) form.setFieldValue('cageId', undefined);
          }}
        >
          Thú cưng nghi mắc bệnh lây, cần chuồng cách ly
        </Checkbox>
      </Form.Item>
      {reservedProblem && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={reservedProblem}
        />
      )}
      {noCageLeft && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message={MSG24}
          description="Có thể tiếp nhận trước rồi xếp chuồng sau ở Sơ đồ chuồng khi có chuồng trống."
        />
      )}
      <Form.Item
        name="cageId"
        label="Chuồng lưu giữ"
        style={{ marginBottom: 12 }}
        rules={[
          {
            required: cageRequired,
            message: 'Vui lòng chọn chuồng cho thú cưng.',
          },
        ]}
        extra={
          cageBlockedReason ||
          (cageLoadError ? (
            <Space wrap>
              Không tải được danh sách chuồng.
              <Button type="link" size="small" onClick={loadCages}>
                Tải lại chuồng trống
              </Button>
            </Space>
          ) : requiresIsolation ? (
            'Chỉ hiện chuồng bán trú cách ly vừa cân nặng thú cưng.'
          ) : (
            'Chỉ hiện chuồng bán trú trống vừa cân nặng thú cưng.'
          ))
        }
      >
        <Select
          allowClear
          placeholder="Chọn chuồng trống"
          loading={cagesLoading}
          disabled={Boolean(cageBlockedReason) && !cageId}
          // Nghiệp vụ: check-in only uses Bán trú; Nội trú comes with the vet's admission
          options={groupCheckInCageChoices(choices).map(group => ({
            label: group.title,
            title: group.title,
            options: group.choices.map(({ cage }) => ({
              value: cage._id,
              label: receptionCageLabel(cage),
            })),
          }))}
          notFoundContent={
            cagesLoading
              ? 'Đang tải danh sách chuồng…'
              : cageLoadError
                ? 'Chưa tải được chuồng trống'
                : MSG24
          }
        />
      </Form.Item>
      {weightUnknown && !cageBlockedReason && (
        <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          Chưa có cân nặng của thú cưng. Hệ thống sẽ kiểm tra lại cỡ chuồng khi
          check-in.
        </Text>
      )}

      <Divider orientation="left" plain style={{ margin: '4px 0 4px' }}>
        Người phụ trách
      </Divider>
      <Text type="secondary" style={{ display: 'block' }}>
        Dịch vụ có người phụ trách sẽ vào hàng đợi của họ ngay khi check-in. Có
        thể phân công sau ở Chi tiết lịch hẹn.
      </Text>
      {staffLoading && services.length === 0 ? (
        <Spin size="small" style={{ display: 'block', margin: '12px 0' }} />
      ) : servicesError ? (
        <Alert
          type="warning"
          showIcon
          style={{ margin: '8px 0' }}
          message="Không tải được dịch vụ của lịch hẹn. Có thể phân công sau khi check-in."
        />
      ) : services.length === 0 ? (
        <Text type="secondary" style={{ display: 'block', margin: '8px 0' }}>
          Lịch hẹn không có dịch vụ nào cần phân công.
        </Text>
      ) : (
        <div style={{ marginBottom: 12 }}>{services.map(renderServiceRow)}</div>
      )}
    </Form>
  );

  const appointmentDate = appointment.date
    ? dayjs(appointment.date).format('DD/MM/YYYY')
    : '-';
  const appointmentTime = appointment.slotStart
    ? `${appointment.slotStart} · ${appointmentDate}`
    : appointmentDate;
  const bookingNote = appointment.note?.trim();

  return (
    <Modal
      title={
        earlyCheckInValues ? (
          'Xác nhận check-in sớm'
        ) : (
          <Space>
            <CheckCircleOutlined style={{ color: '#1677ff', fontSize: 20 }} />
            <span>Tiếp nhận lịch hẹn</span>
          </Space>
        )
      }
      open={open}
      onCancel={
        earlyCheckInValues ? () => setEarlyCheckInValues(null) : onClose
      }
      onOk={
        earlyCheckInValues
          ? () => void sendCheckIn(earlyCheckInValues)
          : undefined
      }
      okText={earlyCheckInValues ? 'Check-in sớm' : 'Xác nhận Check-in'}
      cancelText={earlyCheckInValues ? 'Quay lại' : 'Hủy bỏ'}
      confirmLoading={submitting}
      okButtonProps={
        earlyCheckInValues
          ? { disabled: submitting }
          : { disabled: submitting, htmlType: 'submit', form: formId }
      }
      cancelButtonProps={{ disabled: submitting }}
      width={640}
      styles={{ body: { maxHeight: '65vh', overflowY: 'auto' } }}
    >
      {earlyCheckInValues && (
        <Alert
          type="warning"
          showIcon
          message="Lịch hẹn chưa đến giờ khám"
          description={
            <>
              Lịch hẹn <strong>{appointment.code}</strong> được đặt vào{' '}
              <strong>{appointmentTime}</strong> (giờ Việt Nam).
              {!appointment.slotStart && ' Lịch hẹn chưa có giờ cụ thể.'} Bạn có
              muốn check-in sớm cho lịch hẹn này?
            </>
          }
        />
      )}
      <div hidden={Boolean(earlyCheckInValues)}>
        <SummaryBox>
          <Text type="secondary">Mã lịch hẹn</Text>
          <Text strong style={{ color: '#0958d9' }}>
            {appointment.code}
          </Text>
          <Text type="secondary">Thú cưng</Text>
          <Text strong>{getAppointmentPetName(appointment.petId)}</Text>
          <Text type="secondary">Lịch hẹn</Text>
          <Text strong>{appointmentTime}</Text>
          <Text type="secondary">Chuồng giữ chỗ</Text>
          <Text strong>
            {reserved
              ? `${reserved.label} (cỡ ${reserved.size}${reserved.isIsolated ? ', cách ly' : ''})`
              : 'Chưa có'}
          </Text>
        </SummaryBox>

        <div
          style={{
            margin: '12px 0',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          }}
        >
          <Text strong>Ghi chú hồ sơ thú cưng</Text>
          <div>
            <Text type="secondary">{petNotesText}</Text>
          </div>
          {bookingNote && (
            <>
              <Text strong>
                {appointment.isOnline
                  ? 'Ghi chú của chủ nuôi khi đặt lịch'
                  : 'Ghi chú khi đặt lịch'}
              </Text>
              <div>
                <Text type="secondary">{bookingNote}</Text>
              </div>
            </>
          )}
        </div>

        {formContent}
      </div>
    </Modal>
  );
};

export default CheckInConfirmModal;
