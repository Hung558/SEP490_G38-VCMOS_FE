import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Typography,
  type FormInstance,
} from 'antd';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  PlusOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { toast } from 'sonner';
import type {
  AppointmentServiceStatus,
  CompleteConsultationResponse,
  MedicalRecord,
} from '@/types';
import type { Product } from '@/services/ProductService';
import MedicalRecordService, {
  DURATION_DAYS_MAX,
  DURATION_DAYS_MIN,
  PRESCRIPTION_TEXT_MAX,
  SOAP_FIELDS,
  SOAP_LOCKED_FIELD,
  SOAP_TEXT_MAX,
  buildCompleteMedicalRecordPayload,
  buildMedicalRecordPayload,
  buildMedicalRecordRequest,
  findDuplicatePrescriptionIndex,
  findMissingSoapFields,
  getDuplicatePrescriptionMessage,
  getMedicalRecordImageUrls,
  getPrescriptionProductKey,
  recordToFormValues,
  toMedicalRecordFieldPath,
  type MedicalRecordFormValues,
  type PrescriptionRow,
} from '@/services/MedicalRecordService';
import { extractApiError } from '@/services/AppointmentServiceService';
import { MSG_PET_WEIGHT, isValidPetWeight } from '@/constants/pet';
import {
  ModalFooterBar,
  SectionBlock,
  ServiceRowCard,
} from '../../AppointmentReception/components/styles';
import ExamImagesField from './ExamImagesField';

/** BE error keys about the exam photos, shown under the photo picker */
const IMAGE_ERROR_KEYS = ['images', 'imageUrls'];

const { Text } = Typography;

const PRODUCT_CATEGORY_LABELS: Record<string, string> = {
  Medicine: 'Thuốc',
  Vaccine: 'Vaccine',
};

interface SoapFormProps {
  appointmentServiceId: string;
  record: MedicalRecord | null;
  petWeight?: number | null;
  /** Thuốc và vaccine đang Active (BR-16) */
  products: Product[];
  productsError: boolean;
  serviceStatus: AppointmentServiceStatus;
  /** Sub-tasks of this exam still Pending/InProgress (MSG26); undefined when unknown */
  openSubtasks?: number;
  onSaved: (record: MedicalRecord) => void;
  onCompleted: (result: CompleteConsultationResponse) => void;
  /** Kiểm tra lại trạng thái mà không đặt lại form đang nhập. */
  onConflict: () => Promise<void>;
  /** Whether the form has unsaved changes; false again when it unmounts */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Form bệnh án SOAP và đơn thuốc; mount khi đã có dữ liệu nên mỗi lần mở là giá trị mới */
const SoapForm = ({
  appointmentServiceId,
  record,
  petWeight,
  products,
  productsError,
  serviceStatus,
  openSubtasks,
  onSaved,
  onCompleted,
  onConflict,
  onDirtyChange,
}: SoapFormProps) => {
  const [form] = Form.useForm<MedicalRecordFormValues>();
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const writing = useRef(false);
  const [serverError, setServerError] = useState<{
    message: string;
    details: string[];
  } | null>(null);
  // Exam photos: new ones go up and removed ones are deleted only on save
  const [newImages, setNewImages] = useState<File[]>([]);
  const [removedImages, setRemovedImages] = useState<string[]>([]);
  const [imageError, setImageError] = useState<string>();
  // The picker keeps its own copy of a selection error; a new picker for each
  // save drops it, so only the answer to this save is shown
  const [pickerKey, setPickerKey] = useState(0);

  const canComplete = serviceStatus === 'InProgress';
  const editable = canComplete || serviceStatus === 'Done';
  const busy = saving || completing;

  const savedImages = record?.imageUrls || [];
  const keptImageCount = savedImages.filter(
    url => !removedImages.includes(url)
  ).length;
  const shownImages = getMedicalRecordImageUrls(record).filter(
    url => !removedImages.includes(url)
  );
  const imageChanges = {
    savedUrls: savedImages,
    removedUrls: removedImages,
    newFiles: newImages,
  };
  const resetImageErrors = () => {
    setImageError(undefined);
    setPickerKey(key => key + 1);
  };
  const clearImageChanges = () => {
    setNewImages([]);
    setRemovedImages([]);
    setImageError(undefined);
  };

  // Ask before leaving the tab with unsaved notes
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // The exam page keeps the visit PDF from printing an older saved version
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  // Active medicines and vaccines, plus the ones already prescribed that are no
  // longer sold, so a saved line never shows a bare id
  const productOptions = useMemo(() => {
    const options = products.map(p => ({
      value: p._id,
      label: `${p.name} (${p.unit}) · ${PRODUCT_CATEGORY_LABELS[p.category] || p.category}`,
      disabled: false,
    }));
    const known = new Set(products.map(p => p._id));
    for (const p of record?.prescriptions || []) {
      const id = String(p.productId);
      if (!known.has(id)) {
        known.add(id);
        options.push({
          value: id,
          label: `${p.productNameSnapshot || 'Thuốc'} (đã ngừng kinh doanh)`,
          disabled: true,
        });
      }
    }
    return options;
  }, [products, record]);

  // A duplicate is judged against the other lines, so when the chosen medicines
  // change (pick, add, remove a line) every line is checked again: the error
  // on line 2 clears as soon as line 1 changes or is removed
  const lastProductKey = useRef<string | null>(null);
  const recheckDuplicateProducts = (rows?: PrescriptionRow[]) => {
    const key = getPrescriptionProductKey(rows);
    if (key === lastProductKey.current) return;
    lastProductKey.current = key;
    const anyForm = form as FormInstance;
    const names = (rows || []).flatMap((row, index) => {
      const path = ['prescriptions', index, 'productId'];
      return row?.productId || anyForm.getFieldError(path).length > 0
        ? [path]
        : [];
    });
    if (names.length > 0) anyForm.validateFields(names).catch(() => {});
  };

  const applyServerError = async (err: unknown, fallback: string) => {
    const { message, statusCode, fieldErrors } = extractApiError(err, fallback);
    const details: string[] = [];
    const fields: { name: (string | number)[]; errors: string[] }[] = [];
    for (const [key, fieldMessage] of Object.entries(fieldErrors || {})) {
      if (IMAGE_ERROR_KEYS.includes(key)) {
        setImageError(fieldMessage);
        continue;
      }
      const path = toMedicalRecordFieldPath(key);
      if (path) fields.push({ name: path, errors: [fieldMessage] });
      else details.push(fieldMessage);
    }
    // Paths come from BE error keys, so they are not typed against the form
    if (fields.length > 0) (form as FormInstance).setFields(fields);
    setServerError({ message, details });
    toast.error(message);
    if (statusCode === 409 || statusCode === 404 || statusCode === 403) {
      try {
        await onConflict();
      } catch {
        // A failed status check must not hide the original error or reset input.
      }
    }
  };

  const handleSave = async () => {
    if (!editable || writing.current) return;
    writing.current = true;
    let values: MedicalRecordFormValues;
    try {
      values = await form.validateFields();
    } catch {
      writing.current = false;
      return;
    }
    setSaving(true);
    setServerError(null);
    resetImageErrors();
    try {
      const saved = await MedicalRecordService.saveDraft(
        appointmentServiceId,
        buildMedicalRecordRequest(
          buildMedicalRecordPayload(values),
          imageChanges
        )
      );
      setDirty(false);
      clearImageChanges();
      toast.success('Đã lưu nháp bệnh án');
      onSaved(saved);
    } catch (err: unknown) {
      await applyServerError(err, 'Không thể lưu nháp bệnh án');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  const askComplete = async () => {
    if (!canComplete || writing.current) return;
    let values: MedicalRecordFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const missing = findMissingSoapFields(values);
    if (missing.length > 0) {
      form.setFields(
        missing.map(key => ({
          name: key,
          errors: ['Bắt buộc nhập khi hoàn tất ca khám'],
        }))
      );
      toast.error(
        'Vui lòng nhập đủ kết quả khám lâm sàng, chẩn đoán và phác đồ điều trị trước khi hoàn tất ca khám.'
      );
      return;
    }
    if (writing.current) return;
    setConfirmOpen(true);
  };

  const handleComplete = async () => {
    if (!canComplete || !confirmOpen || writing.current) return;
    writing.current = true;
    setCompleting(true);
    setServerError(null);
    resetImageErrors();
    try {
      const payload = buildCompleteMedicalRecordPayload(
        form.getFieldsValue(true)
      );
      const result = await MedicalRecordService.completeConsultation(
        appointmentServiceId,
        buildMedicalRecordRequest(payload, imageChanges)
      );
      setDirty(false);
      clearImageChanges();
      setConfirmOpen(false);
      toast.success('Đã hoàn tất ca khám');
      onCompleted(result);
    } catch (err: unknown) {
      setConfirmOpen(false);
      await applyServerError(err, 'Không thể hoàn tất ca khám');
    } finally {
      writing.current = false;
      setCompleting(false);
    }
  };

  return (
    <>
      {serviceStatus === 'Done' && (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 16 }}
          message="Ca khám đã hoàn tất."
          description="Bệnh án vẫn sửa và lưu được cho tới khi lễ tân thu tiền."
        />
      )}

      <Form
        form={form}
        layout="vertical"
        initialValues={recordToFormValues(record, petWeight)}
        disabled={!editable || busy}
        onValuesChange={(_, all) => {
          setDirty(true);
          recheckDuplicateProducts(all.prescriptions);
        }}
      >
        <SectionBlock>
          <div className="section-title">
            <span className="section-step">1</span>
            Bệnh án
          </div>
          <Row gutter={12}>
            {SOAP_FIELDS.map(field =>
              field.key === SOAP_LOCKED_FIELD ? (
                // BE 04d3d72 fills S from the order note only (the owner's booking
                // note or the walk-in note) and ignores any change, so it is read-only
                <Col xs={24} lg={12} key={field.key}>
                  <Form.Item
                    name={field.key}
                    label={field.label}
                    extra="Hệ thống tự điền từ ghi chú của lịch hẹn; không sửa được."
                  >
                    <Input.TextArea
                      rows={4}
                      readOnly
                      aria-readonly
                      placeholder="Khách chưa khai triệu chứng khi đặt lịch hay lúc tiếp nhận."
                      style={{ backgroundColor: '#f8fafc' }}
                    />
                  </Form.Item>
                </Col>
              ) : (
                <Col xs={24} lg={12} key={field.key}>
                  <Form.Item
                    name={field.key}
                    label={field.label}
                    rules={[
                      {
                        max: SOAP_TEXT_MAX,
                        message: `Tối đa ${SOAP_TEXT_MAX} ký tự`,
                      },
                    ]}
                  >
                    <Input.TextArea
                      rows={4}
                      maxLength={SOAP_TEXT_MAX}
                      showCount
                      placeholder={field.placeholder}
                    />
                  </Form.Item>
                </Col>
              )
            )}
          </Row>
          <Row gutter={12}>
            <Col xs={24} lg={16}>
              <Form.Item
                name="notes"
                label="Ghi chú thêm"
                rules={[
                  {
                    max: SOAP_TEXT_MAX,
                    message: `Tối đa ${SOAP_TEXT_MAX} ký tự`,
                  },
                ]}
              >
                <Input.TextArea
                  rows={2}
                  maxLength={SOAP_TEXT_MAX}
                  showCount
                  placeholder="Dặn dò theo dõi tại nhà, lịch tái khám..."
                />
              </Form.Item>
            </Col>
            <Col xs={24} lg={8}>
              <Form.Item
                name="weight"
                label="Cân nặng đo tại phòng khám"
                extra="Lưu bệnh án sẽ cập nhật cân nặng trong hồ sơ thú cưng."
                // No min/max on the input: antd would silently clamp the value
                rules={[
                  {
                    validator: (_, value) =>
                      isValidPetWeight(value)
                        ? Promise.resolve()
                        : Promise.reject(new Error(MSG_PET_WEIGHT)),
                  },
                ]}
              >
                <InputNumber
                  style={{ width: '100%' }}
                  step={0.1}
                  precision={1}
                  addonAfter="kg"
                  placeholder="Ví dụ: 8.8"
                />
              </Form.Item>
            </Col>
          </Row>
          <ExamImagesField
            pickerKey={pickerKey}
            savedUrls={shownImages}
            keptCount={keptImageCount}
            newFiles={newImages}
            disabled={!editable || busy}
            error={imageError}
            onRemoveSaved={url => {
              if (writing.current) return;
              setRemovedImages(current => [...current, url]);
              setImageError(undefined);
              setDirty(true);
            }}
            onNewFilesChange={files => {
              if (writing.current) return;
              setNewImages(files);
              setDirty(true);
            }}
            onError={error => {
              if (!writing.current) setImageError(error);
            }}
          />
        </SectionBlock>

        <SectionBlock>
          <div className="section-title">
            <span className="section-step">2</span>
            Đơn thuốc
          </div>
          {productsError && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              message="Không tải được danh mục thuốc, chưa thể kê thêm thuốc mới."
            />
          )}
          <Form.List name="prescriptions">
            {(fields, { add, remove }) => (
              <>
                {fields.length === 0 && (
                  <Text
                    type="secondary"
                    style={{ display: 'block', marginBottom: 12 }}
                  >
                    Chưa kê thuốc nào.
                  </Text>
                )}
                {fields.map(field => (
                  <ServiceRowCard key={field.key}>
                    <Row gutter={12}>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name={[field.name, 'productId']}
                          label={`Thuốc ${field.name + 1}`}
                          rules={[
                            { required: true, message: 'Vui lòng chọn thuốc' },
                            ({ getFieldValue }) => ({
                              validator: () => {
                                const first = findDuplicatePrescriptionIndex(
                                  getFieldValue('prescriptions'),
                                  field.name
                                );
                                return first < 0
                                  ? Promise.resolve()
                                  : Promise.reject(
                                      new Error(
                                        getDuplicatePrescriptionMessage(first)
                                      )
                                    );
                              },
                            }),
                          ]}
                        >
                          <Select
                            showSearch
                            optionFilterProp="label"
                            placeholder="Chọn thuốc hoặc vaccine"
                            options={productOptions}
                            notFoundContent="Không có thuốc đang kinh doanh"
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={12} md={6}>
                        <Form.Item
                          name={[field.name, 'dosage']}
                          label="Liều mỗi lần"
                          rules={[
                            {
                              required: true,
                              whitespace: true,
                              message: 'Nhập liều lượng',
                            },
                            {
                              max: PRESCRIPTION_TEXT_MAX,
                              message: `Tối đa ${PRESCRIPTION_TEXT_MAX} ký tự`,
                            },
                          ]}
                        >
                          <Input placeholder="1 viên" />
                        </Form.Item>
                      </Col>
                      <Col xs={12} md={6}>
                        <Form.Item
                          name={[field.name, 'durationDays']}
                          label="Số ngày dùng"
                          rules={[
                            {
                              validator: (_, value) =>
                                Number.isInteger(value) &&
                                value >= DURATION_DAYS_MIN &&
                                value <= DURATION_DAYS_MAX
                                  ? Promise.resolve()
                                  : Promise.reject(
                                      new Error(
                                        `Số nguyên từ ${DURATION_DAYS_MIN} đến ${DURATION_DAYS_MAX}`
                                      )
                                    ),
                            },
                          ]}
                        >
                          <InputNumber
                            style={{ width: '100%' }}
                            precision={0}
                            placeholder="5"
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name={[field.name, 'frequency']}
                          label="Tần suất"
                          rules={[
                            {
                              required: true,
                              whitespace: true,
                              message: 'Nhập tần suất dùng',
                            },
                            {
                              max: PRESCRIPTION_TEXT_MAX,
                              message: `Tối đa ${PRESCRIPTION_TEXT_MAX} ký tự`,
                            },
                          ]}
                        >
                          <Input placeholder="2 lần/ngày sau ăn" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name={[field.name, 'instructions']}
                          label="Hướng dẫn (không bắt buộc)"
                          rules={[
                            {
                              max: PRESCRIPTION_TEXT_MAX,
                              message: `Tối đa ${PRESCRIPTION_TEXT_MAX} ký tự`,
                            },
                          ]}
                        >
                          <Input placeholder="Nghiền nhỏ trộn thức ăn mềm" />
                        </Form.Item>
                      </Col>
                    </Row>
                    {editable && (
                      <div
                        className="row-footer"
                        style={{ justifyContent: 'flex-end' }}
                      >
                        <Button
                          type="text"
                          danger
                          size="small"
                          icon={<DeleteOutlined />}
                          onClick={() => {
                            remove(field.name);
                            setDirty(true);
                            recheckDuplicateProducts(
                              form.getFieldValue('prescriptions')
                            );
                          }}
                        >
                          Bỏ thuốc này
                        </Button>
                      </div>
                    )}
                  </ServiceRowCard>
                ))}
                {editable && (
                  <Button
                    type="dashed"
                    block
                    icon={<PlusOutlined />}
                    disabled={productsError && productOptions.length === 0}
                    onClick={() => {
                      add({ durationDays: 1 });
                      setDirty(true);
                    }}
                    style={{ marginBottom: 12 }}
                  >
                    Thêm thuốc
                  </Button>
                )}
              </>
            )}
          </Form.List>
        </SectionBlock>
      </Form>

      {serverError && (
        <Alert
          type="error"
          showIcon
          message={serverError.message}
          description={
            serverError.details.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {serverError.details.map((detail, index) => (
                  <li key={`${index}-${detail}`}>{detail}</li>
                ))}
              </ul>
            ) : undefined
          }
        />
      )}

      {editable && (
        <ModalFooterBar>
          {dirty && (
            <Text type="warning" style={{ alignSelf: 'center' }}>
              Có thay đổi chưa lưu
            </Text>
          )}
          <Button
            icon={<SaveOutlined />}
            loading={saving}
            disabled={busy}
            onClick={handleSave}
          >
            Lưu nháp
          </Button>
          {canComplete && Boolean(openSubtasks) && (
            <Text type="danger" role="alert">
              Còn {openSubtasks} phiếu chỉ định chưa hoàn tất. Vui lòng hoàn
              thiện bệnh án và đóng mọi sub-task trước khi hoàn tất.
            </Text>
          )}
          {canComplete && (
            <Button
              type="primary"
              disabled={busy || Boolean(openSubtasks)}
              onClick={askComplete}
            >
              Hoàn tất ca khám
            </Button>
          )}
        </ModalFooterBar>
      )}

      <Modal
        title={
          <Space>
            <CheckCircleOutlined style={{ color: '#0d9488' }} />
            <span>Hoàn tất ca khám?</span>
          </Space>
        }
        open={confirmOpen && canComplete}
        onCancel={() => !completing && setConfirmOpen(false)}
        onOk={handleComplete}
        okText="Hoàn tất"
        cancelText="Quay lại"
        confirmLoading={completing}
        destroyOnHidden
        width={540}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Text>
            Bệnh án, ảnh khám và đơn thuốc sẽ được lưu cùng lúc với bước này.
          </Text>
          <Text>
            Dịch vụ chuyển sang Hoàn tất. Khi mọi dịch vụ của lịch hẹn đã xong,
            lịch hẹn chuyển sang Chờ chủ đón để lễ tân thu tiền.
          </Text>

          {/* Nghiệp vụ 4.5: lễ tân xếp bé vào chuồng chờ chủ đón */}
          <Text>
            Sau khi hoàn tất, lễ tân sẽ xếp bé vào chuồng chờ chủ đón.
          </Text>
        </Space>
      </Modal>
    </>
  );
};

export default SoapForm;
