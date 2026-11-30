import { useEffect, useState } from 'react';
import { Alert, Button, Form, Input, Modal, Select } from 'antd';
import { toast } from 'sonner';
import { extractApiError } from '@/services/AppointmentOrderService';
import RoomService, {
  roomRefId,
  roomRoleLabels,
  type Room,
  type RoomWrite,
} from '@/services/RoomService';
import ServiceService, { type Service } from '@/services/ServiceService';
import StaffService, { getServiceStaffRole } from '@/services/StaffService';
import type { StaffMember } from '@/types';

interface Props {
  room?: Room;
  onClose: () => void;
  onSaved: (room: Room) => void;
}

interface RoomChoices {
  staff: StaffMember[];
  services: Service[];
}

const selectedRoles = (
  choices: RoomChoices,
  staffIds: string[],
  serviceIds: string[]
) =>
  new Set([
    ...choices.staff
      .filter(member => staffIds.includes(member._id))
      .map(member => member.role),
    ...choices.services
      .filter(service => serviceIds.includes(service._id))
      .map(getServiceStaffRole),
  ]);

const loadActiveStaff = async (signal: AbortSignal) => {
  const staff = new Map<string, StaffMember>();
  let page = 1;
  let totalPages: number;
  do {
    const response = await StaffService.listStaff(
      { status: 'Active', limit: 100, page },
      { signal }
    );
    response.items.forEach(member => staff.set(member._id, member));
    totalPages = response.pagination.totalPages;
    page += 1;
  } while (page <= totalPages);
  return [...staff.values()];
};

const sameIds = (first: string[], second: string[]) =>
  first.length === second.length && first.every(id => second.includes(id));

const RoomEditor = ({ room, onClose, onSaved }: Props) => {
  const [form] = Form.useForm<RoomWrite>();
  const [choices, setChoices] = useState<RoomChoices>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const role = Form.useWatch('allowedRole', form);
  const selectedStaff = Form.useWatch('staffIds', form);
  const selectedServices = Form.useWatch('serviceIds', form);

  const initial: RoomWrite = {
    name: room?.name ?? '',
    allowedRole: room?.allowedRole ?? null,
    staffIds: room?.staffIds.map(roomRefId) ?? [],
    serviceIds: room?.serviceIds.map(roomRefId) ?? [],
  };

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      loadActiveStaff(signal),
      ServiceService.listServices({ status: 'Active' }, { signal }),
    ])
      .then(([staff, { services }]) => {
        if (!signal.aborted) setChoices({ staff, services });
      })
      .catch(() => {
        if (!signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [revision]);

  const roles =
    choices &&
    selectedRoles(
      choices,
      selectedStaff ?? initial.staffIds,
      selectedServices ?? initial.serviceIds
    );
  const inferredRole = roles?.size === 1 ? [...roles][0] : undefined;
  const effectiveRole = role ?? inferredRole;
  const staff = (choices?.staff ?? []).filter(
    member => !effectiveRole || member.role === effectiveRole
  );
  const services = (choices?.services ?? []).filter(
    service => !effectiveRole || getServiceStaffRole(service) === effectiveRole
  );

  const staffOptions = staff.map(member => ({
    value: member._id,
    label: `${member.fullName} · ${roomRoleLabels[member.role]} · ${member.code}`,
  }));
  const serviceOptions = services.map(service => ({
    value: service._id,
    label: `${service.name} · ${service.code}`,
  }));

  // Keep saved or newly selected choices visible so incompatible ones can be removed.
  for (const id of selectedStaff ?? initial.staffIds) {
    if (staffOptions.some(option => option.value === id)) continue;
    const member =
      choices?.staff.find(item => item._id === id) ??
      room?.staffIds.find(item => typeof item !== 'string' && item._id === id);
    const name = typeof member === 'object' ? member.fullName : id;
    staffOptions.push({ value: id, label: `${name} · Không khả dụng` });
  }
  for (const id of selectedServices ?? initial.serviceIds) {
    if (serviceOptions.some(option => option.value === id)) continue;
    const service =
      choices?.services.find(item => item._id === id) ??
      room?.serviceIds.find(
        item => typeof item !== 'string' && item._id === id
      );
    const name = typeof service === 'object' ? service.name : id;
    serviceOptions.push({ value: id, label: `${name} · Không khả dụng` });
  }

  const save = async (draft: RoomWrite) => {
    if (saving || !choices) return;
    setSaveError(undefined);
    const values: RoomWrite = {
      name: draft.name.trim(),
      allowedRole: draft.allowedRole ?? null,
      staffIds: draft.staffIds ?? [],
      serviceIds: draft.serviceIds ?? [],
    };
    const refsChanged =
      !room ||
      values.allowedRole !== initial.allowedRole ||
      !sameIds(values.staffIds, initial.staffIds) ||
      !sameIds(values.serviceIds, initial.serviceIds);
    if (refsChanged) {
      const draftRoles = selectedRoles(
        choices,
        values.staffIds,
        values.serviceIds
      );
      if (values.allowedRole) draftRoles.add(values.allowedRole);
      if (draftRoles.size > 1) {
        setSaveError(
          'Nhân viên và dịch vụ trong cùng một phòng phải thuộc cùng vai trò. Hãy chọn bác sĩ thú y hoặc nhân viên Spa.'
        );
        return;
      }

      const errors: { name: 'staffIds' | 'serviceIds'; errors: string[] }[] =
        [];
      if (
        values.staffIds.some(id => !staff.some(member => member._id === id))
      ) {
        errors.push({
          name: 'staffIds',
          errors: [
            'Bỏ nhân viên đã ngừng hoạt động hoặc không phù hợp với vai trò của phòng.',
          ],
        });
      }
      if (
        values.serviceIds.some(
          id => !services.some(service => service._id === id)
        )
      ) {
        errors.push({
          name: 'serviceIds',
          errors: [
            'Bỏ dịch vụ đã ngừng hoạt động hoặc không phù hợp với vai trò của phòng.',
          ],
        });
      }
      if (errors.length) {
        form.setFields(errors);
        return;
      }
    }
    setSaving(true);
    try {
      const { data } = room
        ? await RoomService.update(
            room._id,
            refsChanged ? values : { name: values.name }
          )
        : await RoomService.create(values);
      onSaved(data);
      toast.success(
        room ? 'Đã cập nhật phòng chuyên dụng' : 'Đã thêm phòng chuyên dụng'
      );
    } catch (error) {
      const fallback = 'Không thể lưu phòng chuyên dụng. Vui lòng thử lại.';
      const { message, status } = extractApiError(error, fallback);
      if (status === 409) {
        form.setFields([{ name: 'name', errors: ['Tên phòng đã tồn tại.'] }]);
      } else {
        setSaveError(status ? message : fallback);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      title={room ? 'Chỉnh sửa phòng chuyên dụng' : 'Thêm phòng chuyên dụng'}
      okText={room ? 'Lưu thay đổi' : 'Thêm phòng'}
      cancelText="Hủy"
      confirmLoading={saving}
      okButtonProps={{ disabled: !choices }}
      maskClosable={false}
      onCancel={() => {
        if (!saving) onClose();
      }}
      onOk={() => form.submit()}
    >
      {loadFailed && (
        <Alert
          type="error"
          showIcon
          message="Không tải được danh sách nhân viên và dịch vụ."
          action={
            <Button
              size="small"
              onClick={() => {
                setLoadFailed(false);
                setRevision(value => value + 1);
              }}
            >
              Thử lại
            </Button>
          }
        />
      )}
      {saveError && <Alert type="error" showIcon message={saveError} />}
      <Form
        form={form}
        layout="vertical"
        disabled={saving}
        initialValues={initial}
        onFinish={save}
      >
        <Form.Item
          name="name"
          label="Tên phòng"
          rules={[
            { required: true, whitespace: true, message: 'Nhập tên phòng.' },
            {
              min: 2,
              transform: (value: string) => value?.trim(),
              message: 'Tên phòng phải có ít nhất 2 ký tự.',
            },
          ]}
        >
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item
          name="allowedRole"
          label="Vai trò được phép"
          extra={
            !role && inferredRole
              ? `Tự xác định theo lựa chọn hiện tại: ${roomRoleLabels[inferredRole]}.`
              : 'Có thể để trống để hệ thống xác định từ dịch vụ hoặc nhân viên đã chọn.'
          }
          getValueFromEvent={value => value ?? null}
        >
          <Select
            allowClear
            placeholder="Tự xác định"
            options={Object.entries(roomRoleLabels).map(([value, label]) => ({
              value,
              label,
            }))}
          />
        </Form.Item>
        <Form.Item
          name="staffIds"
          label="Nhân viên phụ trách"
          extra="Khi chọn nhân viên, chỉ những người đã chọn được nhận phiếu. Nếu để trống, mọi nhân viên đang hoạt động thuộc vai trò được phép đều có thể nhận."
        >
          <Select
            mode="multiple"
            allowClear
            showSearch
            optionFilterProp="label"
            maxTagCount="responsive"
            loading={!choices && !loadFailed}
            disabled={!choices || saving}
            placeholder="Chọn nhân viên"
            options={staffOptions}
            notFoundContent="Không có nhân viên phù hợp"
          />
        </Form.Item>
        <Form.Item
          name="serviceIds"
          label="Dịch vụ tiếp nhận"
          extra="Hệ thống ưu tiên chuyển phiếu chỉ định của các dịch vụ đã chọn đến phòng này khi phòng hoạt động."
        >
          <Select
            mode="multiple"
            allowClear
            showSearch
            optionFilterProp="label"
            maxTagCount="responsive"
            loading={!choices && !loadFailed}
            disabled={!choices || saving}
            placeholder="Chọn dịch vụ"
            options={serviceOptions}
            notFoundContent="Không có dịch vụ phù hợp"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default RoomEditor;
