import { useState } from 'react';
import type { Cage, CageFormValues } from '@/services/CageService';
import { Button, Card, Segmented, Space } from 'antd';
import PageTitle from '@/components/common/PageTitle';
import {
  AppstoreOutlined,
  HistoryOutlined,
  PlusOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { PageWrapper } from './components/styles';
import { useCageManagement } from './components/useCageManagement';
import CageFilters from './components/CageFilters';
import CageTable from './components/CageTable';
import CageDetailModal from './components/CageDetailModal';
import CageFormModal from './components/CageFormModal';
import CageBoard from './components/CageBoard';
import CageBoardActionModal from './components/CageBoardActionModal';
import { useCageBoard } from './components/useCageBoard';
import {
  getAssignmentOrder,
  getOrderPetId,
} from './components/cageBoardHelpers';
import CageAssignmentHistory from './components/CageAssignmentHistory';
import CageSummaryBar from './components/CageSummaryBar';

type CageView = 'board' | 'history' | 'list';

const VIEW_OPTIONS = {
  staff: [
    { value: 'board', label: 'Sơ đồ', icon: <AppstoreOutlined /> },
    {
      value: 'history',
      label: 'Lịch sử phân chuồng',
      icon: <HistoryOutlined />,
    },
  ],
  admin: [
    {
      value: 'list',
      label: 'Danh sách chuồng',
      icon: <UnorderedListOutlined />,
    },
    { value: 'board', label: 'Sơ đồ', icon: <AppstoreOutlined /> },
  ],
};

const PAGE_SIZE = 10;

const CagesPage = () => {
  const state = useCageManagement({ pageSize: PAGE_SIZE });
  const [view, setView] = useState<CageView>('board');
  // Available cage being filled from the board ("Xếp thú cưng")
  const [assigningCage, setAssigningCage] = useState<Cage | null>(null);
  const board = useCageBoard({
    active: view === 'board',
    // GET /cage-assignments is open to clinic staff only (Admin gets 403)
    canSeeAssignments: !state.isAdmin,
    canReadOwner: state.isAdmin || state.isReceptionist,
    isReceptionist: state.isReceptionist,
    isVeterinarian: state.isVeterinarian,
    canAssign: state.canAssign,
  });

  const submitForm = async (values: CageFormValues) => {
    const saved = await state.submitForm(values);
    if (view === 'board') void board.refresh();
    return saved;
  };

  const deleteCage = async (source: 'detail' | 'form') => {
    const deleted = await state.deleteCage(source);
    if (view === 'board' && deleted) void board.refresh();
    return deleted;
  };

  const deleteCages = async (list: Cage[]) => {
    const deleted = await state.deleteCages(list);
    void board.refresh();
    return deleted;
  };

  const openDetail = (id: string) => {
    void state.openDetail(id);
    if (view !== 'board') void board.refresh();
  };

  const cageId = state.detailCage?._id;
  const detailAssignment = board.layout?.cages.find(
    cage => cage._id === cageId
  )?.activeAssignment;
  const detailFallback = cageId
    ? board.assignmentsByCage.get(cageId)
    : undefined;
  const detailOrder = detailFallback
    ? getAssignmentOrder(detailFallback)
    : undefined;
  const occupantKey =
    detailAssignment?.orderId ??
    detailAssignment?.pet?._id ??
    getOrderPetId(detailOrder?.order) ??
    detailOrder?.id;
  const detailOccupant = occupantKey
    ? board.occupants.get(occupantKey)
    : undefined;

  // 01/12: the pet actions of a cage moved from its card into its detail
  const assignFromDetail = () => {
    const cage = state.detailCage;
    if (!cage) return;
    state.closeDetail();
    setAssigningCage(cage);
  };

  const releaseFromDetail = async () => {
    const cage = state.detailCage;
    if (!cage || !detailFallback) return;
    if (await board.releasePet(cage, detailFallback)) state.closeDetail();
  };

  return (
    <PageWrapper>
      <Card>
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          <Space
            style={{ justifyContent: 'space-between', width: '100%' }}
            wrap
          >
            <PageTitle>
              {state.isAdmin ? 'Quản lý chuồng' : 'Sơ đồ chuồng'}
            </PageTitle>
            <Segmented
              aria-label="Kiểu hiển thị"
              value={view}
              onChange={value => setView(value as CageView)}
              options={state.isAdmin ? VIEW_OPTIONS.admin : VIEW_OPTIONS.staff}
            />
          </Space>

          <CageSummaryBar
            refreshKey={`${board.lastUpdated?.getTime() ?? ''}|${state.cages
              .map(cage => `${cage._id}:${cage.status}`)
              .join(',')}`}
          />

          {view === 'board' ? (
            <CageBoard
              layout={board.layout}
              assignmentsByCage={board.assignmentsByCage}
              occupants={board.occupants}
              loaded={board.loaded}
              error={board.error}
              lastUpdated={board.lastUpdated}
              isAdmin={state.isAdmin}
              onCreate={state.openCreateForm}
              onEdit={state.openEditForm}
              onDetail={openDetail}
              onRefresh={() => void board.refresh()}
              onDeleteCages={deleteCages}
              deleting={state.saving}
            />
          ) : view === 'history' ? (
            <CageAssignmentHistory cages={board.cages} />
          ) : (
            <>
              <Space style={{ justifyContent: 'flex-end', width: '100%' }}>
                {state.isAdmin && (
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => state.openCreateForm()}
                  >
                    Thêm chuồng
                  </Button>
                )}
              </Space>

              <CageFilters
                status={state.status}
                size={state.size}
                isIsolated={state.isIsolated}
                sort={state.sort}
                loading={state.loading}
                hasFilters={state.hasFilters}
                onStatusChange={state.handleFilterStatus}
                onSizeChange={state.handleFilterSize}
                onIsolationChange={state.handleFilterIsolated}
                onSortChange={state.handleSort}
                onReset={state.resetFilters}
                onRefresh={state.retryList}
              />

              <CageTable
                cages={state.cages}
                loading={state.loading}
                error={state.listError}
                hasFilters={state.hasFilters}
                page={state.page}
                pageSize={PAGE_SIZE}
                total={state.total}
                isAdmin={state.isAdmin}
                onPageChange={state.setPage}
                onRetry={state.retryList}
                onResetFilters={state.resetFilters}
                onDetail={openDetail}
                onEdit={state.openEditForm}
              />
            </>
          )}
        </Space>
      </Card>

      {state.canAssign && (
        <CageBoardActionModal
          cage={assigningCage}
          submitting={board.mutating}
          ownCasesOnly={!state.isReceptionist}
          loadOrdersWithoutCage={board.loadOrdersWithoutCage}
          loadPetWeight={board.loadPetWeight}
          onAssign={board.assignPet}
          onClose={() => setAssigningCage(null)}
        />
      )}

      <CageDetailModal
        open={state.detailOpen}
        loading={state.detailLoading}
        error={state.detailError}
        cage={state.detailCage}
        assignment={{
          petName: detailAssignment?.pet?.name ?? detailOccupant?.petName,
          petCode: detailAssignment?.pet?.code ?? detailOccupant?.petCode,
          photoUrl: detailOccupant?.photoUrl,
          ownerName: detailOccupant?.ownerName,
          ownerPhone: detailOccupant?.ownerPhone,
          orderCode: detailAssignment?.orderCode ?? detailOrder?.order?.code,
          assignedAt:
            detailAssignment?.assignedAt ?? detailFallback?.assignedAt,
        }}
        deleting={state.saving}
        deleteError={state.detailDeleteError}
        onDelete={state.isAdmin ? () => deleteCage('detail') : undefined}
        onAssign={state.canAssign ? assignFromDetail : undefined}
        onRelease={
          state.detailCage &&
          detailFallback &&
          board.canReleaseCage(state.detailCage)
            ? releaseFromDetail
            : undefined
        }
        releasing={board.mutating}
        onClose={state.closeDetail}
      />

      {state.isAdmin && (
        <CageFormModal
          open={state.formOpen}
          mode={state.formMode}
          editingCage={state.editingCage}
          creatingAt={state.creatingAt}
          onBoard={view === 'board'}
          onDelete={() => deleteCage('form')}
          saving={state.saving}
          fieldErrors={state.formFieldErrors}
          generalError={state.formGeneralError}
          onCancel={state.closeForm}
          onSubmit={submitForm}
        />
      )}
    </PageWrapper>
  );
};

export default CagesPage;
