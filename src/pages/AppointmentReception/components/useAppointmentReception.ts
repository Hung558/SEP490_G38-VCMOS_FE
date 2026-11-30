import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import axios from 'axios';
import { useAuth } from '@/contexts/routerProvider/authContext';
import { normalizeRole } from '@/constants/roles';
import { STORAGE, storage } from '@/lib/storage';
import type {
  AppointmentStatus,
  CageAssignment,
  CheckInAppointmentPayload,
  CreateCageAssignmentPayload,
  CreateWalkInBookingResult,
  RescheduleAppointmentPayload,
  StaffAppointment,
} from '@/types';
import AppointmentOrderService, {
  extractApiError,
  getReservedCage,
  isReceptionCageError,
  isEarlyAppointmentCheckIn,
  isSameDayBookingConflict,
} from '@/services/AppointmentOrderService';
import { describeRescheduleResult } from './rescheduleHelpers';
import type { RescheduleConfirmResult } from './RescheduleModal';
import CageAssignmentService from '@/services/CageAssignmentService';
import { useActiveCageAssignments } from './useActiveCageAssignments';
import { useCageAvailability } from './useCageAvailability';
import { matchesActiveCageAssignment } from './activeCageAssignments';
import { getSelectedReceptionGroup } from './receptionToday';
import type { ReceptionTodayGroup } from './receptionToday';
import { useReceptionToday } from './useReceptionToday';
import { createReceptionAppointmentLoader } from './receptionSorting';

interface StoredUserInfo {
  role?: string;
  systemRole?: string;
  [key: string]: unknown;
}

export const useAppointmentReception = () => {
  const { user } = useAuth();
  const storedUser = storage.getLocalStorage<StoredUserInfo>(STORAGE.USER_INFO);
  const effectiveUser =
    user || (storedUser && typeof storedUser === 'object' ? storedUser : null);
  const role = normalizeRole(effectiveUser?.role || effectiveUser?.systemRole);
  const isAdmin = role === 'Admin';
  const isReceptionist = role === 'Receptionist';

  // Tabs: appointments, shared calendar (SCR-17), customer lookup. Cage work lives on
  // the cage board (/cages); rows here only offer a shortcut to place or view a cage.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const activeTab =
    requestedTab === 'schedule' || requestedTab === 'lookup'
      ? requestedTab
      : 'appointments';
  const setActiveTab = (tab: 'appointments' | 'schedule' | 'lookup') => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (tab === 'appointments') next.delete('tab');
      else next.set('tab', tab);
      return next;
    });
  };
  // Bumped after every change the shared calendar (SCR-17) shows
  const [scheduleRevision, setScheduleRevision] = useState(0);
  // Receptionists and Admins share counters for the current filter scope.
  const showsToday = isReceptionist || isAdmin;
  const cageAvailability = useCageAvailability(
    showsToday,
    activeTab === 'appointments',
    scheduleRevision
  );
  const [filterStatus, setFilterStatus] = useState<AppointmentStatus>();
  const [filterIsOnline, setFilterIsOnline] = useState<boolean>();
  const [filterCode, setFilterCode] = useState<string>();
  // Undefined uses the role default; {} explicitly removes the date filter.
  const [dateFilter, setDateFilter] = useState<{
    from?: string;
    to?: string;
  }>();
  const today = useReceptionToday(showsToday, activeTab === 'appointments', {
    dateFilter,
    defaultToday: isReceptionist,
    code: filterCode,
    isOnline: filterIsOnline,
  });
  const defaultDate = isReceptionist ? today.date : undefined;
  const filterFrom = today.from;
  const filterTo = today.to;
  const selectedTodayGroup = getSelectedReceptionGroup(filterStatus);
  const refreshToday = today.refresh;

  const {
    activeCageByOrderId,
    activeCageError,
    activeCageLoading,
    fetchActiveCages,
    recordActiveCage,
  } = useActiveCageAssignments(
    isReceptionist,
    activeTab === 'appointments' || activeTab === 'schedule'
  );

  // Walk-in modal (Receptionist only); the phone is pre-filled from the lookup tab
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInPhone, setWalkInPhone] = useState<string | undefined>();

  // "Đặt lịch khám" on the home page links here with ?walkin=new. Open the form
  // once and drop the param, so a reload or back does not reopen it.
  useEffect(() => {
    if (!isReceptionist || !searchParams.has('walkin')) return;
    setWalkInPhone(undefined);
    setWalkInOpen(true);
    setSearchParams(
      prev => {
        const next = new URLSearchParams(prev);
        next.delete('walkin');
        return next;
      },
      { replace: true }
    );
  }, [isReceptionist, searchParams, setSearchParams]);

  // Appointments List State
  const [appointments, setAppointments] = useState<StaffAppointment[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [listRevision, setListRevision] = useState(0);

  const hasFilters = Boolean(
    filterStatus ||
      filterIsOnline !== undefined ||
      (filterCode && filterCode.trim()) ||
      filterFrom !== defaultDate ||
      filterTo !== defaultDate
  );

  // Detail Modal State
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] =
    useState<StaffAppointment | null>(null);

  // Check-In Modal State (Receptionist only)
  const [earlyCheckInTarget, setEarlyCheckInTarget] =
    useState<StaffAppointment | null>(null);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkInTarget, setCheckInTarget] = useState<StaffAppointment | null>(
    null
  );
  const [checkInSubmitting, setCheckInSubmitting] = useState(false);
  const checkInPendingRef = useRef(false);

  // Cancel Appointment State (Receptionist only)
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<StaffAppointment | null>(
    null
  );
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [serviceRefreshTrigger, setServiceRefreshTrigger] = useState(0);

  // Reschedule (Receptionist, Booked orders only, BE 30/11)
  const [rescheduleTarget, setRescheduleTarget] =
    useState<StaffAppointment | null>(null);
  const [rescheduleSubmitting, setRescheduleSubmitting] = useState(false);
  const reschedulePendingRef = useRef(false);

  // Cage detail ("Xem chuồng") and per-row cage assignment (Receptionist only)
  const [selectedAssignment, setSelectedAssignment] =
    useState<CageAssignment | null>(null);
  const [assignmentDetailOpen, setAssignmentDetailOpen] = useState(false);
  const [assignmentDetailLoading, setAssignmentDetailLoading] = useState(false);
  const [assignmentDetailError, setAssignmentDetailError] = useState<
    string | null
  >(null);
  const [createAssignmentOpen, setCreateAssignmentOpen] = useState(false);
  const [createAssignmentSubmitting, setCreateAssignmentSubmitting] =
    useState(false);
  const [targetAppointmentForCage, setTargetAppointmentForCage] =
    useState<StaffAppointment | null>(null);

  // Request race-condition guards
  const appointmentRequestIdRef = useRef(0);
  const appointmentAbortRef = useRef<AbortController | null>(null);

  const assignmentDetailRequestIdRef = useRef(0);
  const assignmentDetailAbortRef = useRef<AbortController | null>(null);

  // Ref tracking currently opened appointment in detail modal for real-time synchronization
  const selectedAppointmentRef = useRef<StaffAppointment | null>(null);

  const loadAppointments = useMemo(
    () =>
      createReceptionAppointmentLoader(
        AppointmentOrderService.listStaffAppointments
      ),
    []
  );

  // Fetch appointments list
  const fetchAppointments = useCallback(async () => {
    if (appointmentAbortRef.current) {
      appointmentAbortRef.current.abort();
    }
    const controller = new AbortController();
    appointmentAbortRef.current = controller;
    const currentReqId = ++appointmentRequestIdRef.current;

    setLoading(true);
    setListError(null);

    try {
      const res = await loadAppointments(
        {
          status: filterStatus,
          isOnline: filterIsOnline,
          code: filterCode,
          from: filterFrom,
          to: filterTo,
          page,
          limit,
        },
        { signal: controller.signal, revision: listRevision }
      );

      if (
        controller.signal.aborted ||
        currentReqId !== appointmentRequestIdRef.current
      )
        return;

      const items = res.data || [];
      setAppointments(items);
      setTotal(res.pagination?.total || 0);

      // Synchronize selectedAppointment if detail modal is open
      const currentSelected = selectedAppointmentRef.current;
      if (currentSelected) {
        const matched = items.find(a => a._id === currentSelected._id);
        if (matched) setSelectedAppointment(matched);
        else if (currentSelected.code) {
          // One lookup only when the open appointment is no longer on this page.
          void AppointmentOrderService.listStaffAppointments(
            { code: currentSelected.code, page: 1, limit: 1 },
            { signal: controller.signal }
          )
            .then(response => {
              if (
                controller.signal.aborted ||
                selectedAppointmentRef.current !== currentSelected
              )
                return;
              const fresh = response.data?.find(
                item => item._id === currentSelected._id
              );
              if (fresh) setSelectedAppointment(fresh);
            })
            .catch(() => {
              // Keep the open detail if its refresh fails.
            });
        }
      }
    } catch (err: unknown) {
      if (
        axios.isCancel(err) ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        return;
      }
      if (
        controller.signal.aborted ||
        currentReqId !== appointmentRequestIdRef.current
      )
        return;

      const { message } = extractApiError(
        err,
        'Không thể tải danh sách lịch hẹn'
      );
      setListError(message);
      setAppointments([]);
      setTotal(0);
      toast.error(message);
    } finally {
      if (
        !controller.signal.aborted &&
        currentReqId === appointmentRequestIdRef.current
      ) {
        setLoading(false);
      }
    }
  }, [
    loadAppointments,
    listRevision,
    filterStatus,
    filterIsOnline,
    filterCode,
    filterFrom,
    filterTo,
    page,
    limit,
  ]);

  useEffect(() => {
    fetchAppointments();
    return () => {
      if (appointmentAbortRef.current) {
        appointmentAbortRef.current.abort();
      }
    };
  }, [fetchAppointments, listRevision]);

  const refreshAppointmentList = useCallback(() => {
    // A mutation may finish after filters changed; let the effect use the latest query.
    setListRevision(current => current + 1);
    setScheduleRevision(current => current + 1);
    void fetchActiveCages(true);
    refreshToday();
  }, [fetchActiveCages, refreshToday]);

  // Filter actions
  const handleFilterIsOnline = (isOnline?: boolean) => {
    setFilterIsOnline(isOnline);
    setPage(1);
  };

  const handleFilterCode = (code?: string) => {
    setFilterCode(code);
    setPage(1);
  };

  const handleFilterDateRange = (from?: string, to?: string) => {
    setDateFilter({ from, to });
    setPage(1);
  };

  const resetFilters = () => {
    setFilterStatus(undefined);
    setFilterIsOnline(undefined);
    setFilterCode(undefined);
    setDateFilter(undefined);
    setPage(1);
  };

  const selectTodayGroup = (status: ReceptionTodayGroup['status']) => {
    if (!showsToday) return;
    setFilterStatus(status);
    setPage(1);
  };

  const handlePageChange = (newPage: number, newLimit: number) => {
    setPage(newPage);
    setLimit(newLimit);
  };

  // Detail Modal
  const openDetail = (appointment: StaffAppointment) => {
    selectedAppointmentRef.current = appointment;
    setSelectedAppointment(appointment);
    setDetailOpen(true);
  };

  const closeDetail = () => {
    selectedAppointmentRef.current = null;
    setDetailOpen(false);
    setSelectedAppointment(null);
  };

  // Checkout (nghiệp vụ 4.6, SCR-20): bill a Wait Owner order or show its bill
  const [checkoutTarget, setCheckoutTarget] = useState<StaffAppointment | null>(
    null
  );
  const openCheckout = (appointment: StaffAppointment) =>
    setCheckoutTarget(appointment);
  const closeCheckout = () => setCheckoutTarget(null);

  // Check-In Actions (Receptionist only)
  const openCheckIn = (appointment: StaffAppointment) => {
    if (!isReceptionist || appointment.derivedStatus !== 'Booked') return;
    if (isEarlyAppointmentCheckIn(appointment.date)) {
      setEarlyCheckInTarget(appointment);
      return;
    }
    setEarlyCheckInTarget(null);
    setCheckInTarget(appointment);
    setCheckInOpen(true);
  };

  const closeEarlyCheckIn = () => setEarlyCheckInTarget(null);
  const continueEarlyCheckIn = () => {
    if (!isReceptionist || earlyCheckInTarget?.derivedStatus !== 'Booked')
      return;
    setCheckInTarget(earlyCheckInTarget);
    setEarlyCheckInTarget(null);
    setCheckInOpen(true);
  };

  const closeCheckIn = () => {
    if (checkInSubmitting) return;
    setCheckInOpen(false);
    setCheckInTarget(null);
  };

  const checkInCageBlockedReason =
    checkInTarget && activeCageByOrderId.has(checkInTarget._id)
      ? 'Lịch hẹn này đã có chuồng. Có thể tiếp nhận mà không phân thêm chuồng.'
      : activeCageLoading || activeCageError
        ? 'Chưa kiểm tra được chuồng hiện tại của lịch hẹn. Nếu tiếp nhận ngay, hệ thống dùng chuồng đã giữ chỗ (nếu có).'
        : undefined;

  const confirmCheckIn = async (
    values: CheckInAppointmentPayload
  ): Promise<
    { cageError?: string; fieldErrors?: Record<string, string> } | undefined
  > => {
    if (!checkInTarget || !isReceptionist || checkInPendingRef.current) return;
    if (values.cageId && checkInCageBlockedReason)
      return { cageError: checkInCageBlockedReason };

    checkInPendingRef.current = true;
    setCheckInSubmitting(true);
    try {
      const res = await AppointmentOrderService.checkInAppointment(
        checkInTarget._id,
        values
      );
      const savedCage = res.data?.cageAssignment;
      // Without a choice the BE places the pet in the cage reserved at booking
      const expectedCageId =
        values.cageId || getReservedCage(checkInTarget)?._id;
      const cageConfirmed =
        expectedCageId &&
        matchesActiveCageAssignment(
          savedCage,
          checkInTarget._id,
          expectedCageId
        );
      if (cageConfirmed) {
        recordActiveCage(savedCage);
      }
      if (values.cageId && !cageConfirmed) {
        toast.warning(
          'Đã tiếp nhận lịch hẹn nhưng chưa xác nhận phân chuồng. Vui lòng kiểm tra lại.'
        );
      } else {
        toast.success(res.message || 'Tiếp nhận lịch hẹn thành công');
      }
      setCheckInOpen(false);
      setCheckInTarget(null);
      // Refresh current page to preserve page and filters
      refreshAppointmentList();
    } catch (err: unknown) {
      const { message, status, fieldErrors } = extractApiError(
        err,
        'Tiếp nhận lịch hẹn thất bại'
      );
      if (values.cageId && isReceptionCageError(status, message, fieldErrors)) {
        refreshAppointmentList();
        return {
          cageError:
            fieldErrors.cageId || fieldErrors.requiresIsolation || message,
          fieldErrors,
        };
      }
      toast.error(message);
      // If 409 conflict or 404 not found, refresh page to reflect server reality
      if (status === 409 || status === 404) {
        setCheckInOpen(false);
        setCheckInTarget(null);
        refreshAppointmentList();
      }
    } finally {
      checkInPendingRef.current = false;
      setCheckInSubmitting(false);
    }
  };

  // Cancel Appointment Actions (Receptionist only)
  const openCancel = (appointment: StaffAppointment) => {
    if (
      !isReceptionist ||
      !['Booked', 'CheckedIn'].includes(appointment.derivedStatus)
    ) {
      return;
    }
    setCancelTarget(appointment);
    setCancelOpen(true);
  };

  const closeCancel = () => {
    if (cancelSubmitting) return;
    setCancelOpen(false);
    setCancelTarget(null);
  };

  const confirmCancel = async (reason: string) => {
    if (!cancelTarget || !isReceptionist || cancelSubmitting) return;

    setCancelSubmitting(true);
    try {
      const res = await AppointmentOrderService.cancelAppointment(
        cancelTarget._id,
        { reason }
      );
      toast.success(res.message || 'Hủy lịch hẹn thành công');
      setCancelOpen(false);
      setCancelTarget(null);
      refreshAppointmentList();
      if (selectedAppointmentRef.current?._id === cancelTarget._id) {
        setServiceRefreshTrigger(count => count + 1);
      }
    } catch (err: unknown) {
      const { message, status } = extractApiError(err, 'Hủy lịch hẹn thất bại');
      toast.error(message);
      if (status === 409 || status === 404) {
        setCancelOpen(false);
        setCancelTarget(null);
        refreshAppointmentList();
        if (selectedAppointmentRef.current?._id === cancelTarget._id) {
          setServiceRefreshTrigger(count => count + 1);
        }
      }
    } finally {
      setCancelSubmitting(false);
    }
  };

  // Reschedule Actions (Receptionist only): a Booked order to another day or time
  const openReschedule = (appointment: StaffAppointment) => {
    if (!isReceptionist || appointment.derivedStatus !== 'Booked') return;
    setRescheduleTarget(appointment);
  };

  const closeReschedule = () => {
    if (reschedulePendingRef.current) return;
    setRescheduleTarget(null);
  };

  const finishReschedule = (orderId: string) => {
    setRescheduleTarget(null);
    refreshAppointmentList();
    // The open detail shows the services' new times too
    if (selectedAppointmentRef.current?._id === orderId) {
      setServiceRefreshTrigger(count => count + 1);
    }
  };

  const confirmReschedule = async (
    payload: RescheduleAppointmentPayload
  ): Promise<RescheduleConfirmResult | undefined> => {
    const target = rescheduleTarget;
    if (!target || !isReceptionist || reschedulePendingRef.current) return;

    reschedulePendingRef.current = true;
    setRescheduleSubmitting(true);
    try {
      const res = await AppointmentOrderService.rescheduleAppointment(
        target._id,
        payload
      );
      const result = describeRescheduleResult(target, {
        ...payload,
        reservedCageId: res.data?.reservedCageId,
      });
      const title = res.message || 'Đổi lịch hẹn thành công';
      if (result.cageWarning) {
        toast.warning(title, {
          description: `${result.text} ${result.cageWarning}`,
        });
      } else {
        toast.success(title, { description: result.text });
      }
      finishReschedule(target._id);
    } catch (err: unknown) {
      const { message, status, fieldErrors } = extractApiError(
        err,
        'Đổi lịch hẹn thất bại'
      );
      // The pet has another active order that day: pick another day
      if (isSameDayBookingConflict(status, message)) {
        return { dateError: message };
      }
      if (
        status === 400 &&
        (fieldErrors.date || fieldErrors.slotStart || fieldErrors.slotEnd)
      ) {
        return {
          dateError: fieldErrors.date,
          slotError: fieldErrors.slotStart || fieldErrors.slotEnd,
        };
      }
      toast.error(message);
      // Checked in, cancelled or gone meanwhile: show what the server has
      if (status === 409 || status === 404) finishReschedule(target._id);
    } finally {
      reschedulePendingRef.current = false;
      setRescheduleSubmitting(false);
    }
  };

  // Cage Assignment Actions (Receptionist only)
  const openCreateAssignment = (appointment?: StaffAppointment) => {
    if (!isReceptionist) return;
    setTargetAppointmentForCage(appointment || null);
    setCreateAssignmentOpen(true);
  };

  const closeCreateAssignment = () => {
    if (createAssignmentSubmitting) return;
    setCreateAssignmentOpen(false);
    setTargetAppointmentForCage(null);
  };

  const handleCreateAssignment = async (data: CreateCageAssignmentPayload) => {
    if (!isReceptionist || createAssignmentSubmitting) return;
    // POST /cage-assignments does not reject an order that already holds a cage,
    // so a second submit would occupy two cages for one pet.
    if (activeCageByOrderId.has(data.orderId)) {
      toast.error(
        'Lịch hẹn này đã được phân chuồng. Hãy giải phóng chuồng cũ trước khi phân chuồng khác.'
      );
      return;
    }

    setCreateAssignmentSubmitting(true);
    try {
      const res = await CageAssignmentService.createCageAssignment(data);
      toast.success(res.message || 'Phân công chuồng thành công');
      setCreateAssignmentOpen(false);
      setTargetAppointmentForCage(null);
      recordActiveCage(res.data);
      void fetchActiveCages(true);
      setScheduleRevision(current => current + 1);
    } catch (err: unknown) {
      const { message, status } = extractApiError(
        err,
        'Phân công chuồng thất bại'
      );
      toast.error(message);
      // 409: the cage was taken meanwhile, reload which orders hold a cage
      if (status === 409) void fetchActiveCages(true);
    } finally {
      setCreateAssignmentSubmitting(false);
    }
  };

  const openAssignmentDetail = async (assignment: CageAssignment) => {
    setSelectedAssignment(assignment);
    setAssignmentDetailOpen(true);
    setAssignmentDetailLoading(true);
    setAssignmentDetailError(null);

    if (assignmentDetailAbortRef.current) {
      assignmentDetailAbortRef.current.abort();
    }
    const controller = new AbortController();
    assignmentDetailAbortRef.current = controller;
    const currentReqId = ++assignmentDetailRequestIdRef.current;

    try {
      const res = await CageAssignmentService.getCageAssignment(
        assignment._id,
        { signal: controller.signal }
      );
      if (currentReqId !== assignmentDetailRequestIdRef.current) return;
      if (res?.data) {
        setSelectedAssignment(res.data);
      }
    } catch (err: unknown) {
      if (
        axios.isCancel(err) ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        return;
      }
      if (currentReqId !== assignmentDetailRequestIdRef.current) return;
      const { message } = extractApiError(
        err,
        'Không thể tải chi tiết phân công chuồng'
      );
      setAssignmentDetailError(message);
      toast.error(message);
    } finally {
      if (currentReqId === assignmentDetailRequestIdRef.current) {
        setAssignmentDetailLoading(false);
      }
    }
  };

  const closeAssignmentDetail = () => {
    if (assignmentDetailAbortRef.current) {
      assignmentDetailAbortRef.current.abort();
    }
    setAssignmentDetailOpen(false);
    setSelectedAssignment(null);
    setAssignmentDetailLoading(false);
    setAssignmentDetailError(null);
  };

  // Walk-in Actions (Receptionist only)
  const openWalkIn = (phone?: string) => {
    if (!isReceptionist) return;
    setWalkInPhone(phone);
    setWalkInOpen(true);
  };

  const closeWalkIn = () => {
    setWalkInOpen(false);
  };

  // File 1: after a 201 close the modal and reload the appointments and their cages,
  // so the new walk-in and its cage show up at once
  const handleWalkInCreated = (result: CreateWalkInBookingResult) => {
    setWalkInOpen(false);
    recordActiveCage(result.cageAssignment);
    refreshAppointmentList();
  };

  return {
    isAdmin,
    isReceptionist,
    showsToday,
    activeTab,
    setActiveTab,
    scheduleRevision,
    cageAvailability,
    // Appointments
    appointments,
    total,
    page,
    limit,
    loading,
    listError,
    hasFilters,
    filterStatus,
    filterIsOnline,
    filterCode,
    filterFrom,
    filterTo,
    handleFilterIsOnline,
    handleFilterCode,
    handleFilterDateRange,
    resetFilters,
    handlePageChange,
    refreshAppointmentList,
    today,
    selectedTodayGroup,
    selectTodayGroup,
    activeCageByOrderId,
    activeCageError,
    activeCageLoading,
    fetchActiveCages,
    // Detail
    detailOpen,
    selectedAppointment,
    openDetail,
    closeDetail,
    // Checkout
    checkoutTarget,
    openCheckout,
    closeCheckout,
    // Check-In
    earlyCheckInTarget,
    closeEarlyCheckIn,
    continueEarlyCheckIn,
    checkInOpen,
    checkInTarget,
    checkInSubmitting,
    checkInCageBlockedReason,
    openCheckIn,
    closeCheckIn,
    confirmCheckIn,
    // Cancel (Receptionist)
    cancelOpen,
    cancelTarget,
    serviceRefreshTrigger,
    cancelSubmitting,
    openCancel,
    closeCancel,
    confirmCancel,
    // Reschedule (Receptionist)
    rescheduleTarget,
    rescheduleSubmitting,
    openReschedule,
    closeReschedule,
    confirmReschedule,
    // Cage detail and per-row cage assignment
    selectedAssignment,
    assignmentDetailOpen,
    assignmentDetailLoading,
    assignmentDetailError,
    openAssignmentDetail,
    closeAssignmentDetail,
    createAssignmentOpen,
    createAssignmentSubmitting,
    targetAppointmentForCage,
    openCreateAssignment,
    closeCreateAssignment,
    handleCreateAssignment,
    // Walk-in
    walkInOpen,
    walkInPhone,
    openWalkIn,
    closeWalkIn,
    handleWalkInCreated,
  };
};
