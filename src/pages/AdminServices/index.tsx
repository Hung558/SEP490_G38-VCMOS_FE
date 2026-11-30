import { Button, Card, Space, Tabs } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import PageTitle from '@/components/common/PageTitle';
import ServiceFilters from './components/ServiceFilters';
import ServiceTable from './components/ServiceTable';
import ServiceFormModal from './components/ServiceFormModal';
import ServiceDetailModal from './components/ServiceDetailModal';
import ServiceSummaryBar from './components/ServiceSummaryBar';
import { useServiceManagement } from './components/useServiceManagement';
import RoomManagement from './components/RoomManagement';
import { PageWrapper } from './components/styles';

const PAGE_SIZE = 10;

const ServiceManagement = () => {
  const state = useServiceManagement({ pageSize: PAGE_SIZE });

  return (
    <>
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={state.openCreateForm}
          >
            Thêm dịch vụ
          </Button>
        </Space>

        <ServiceSummaryBar
          summary={state.summary}
          failed={state.summaryFailed}
          onRetry={state.retrySummary}
        />

        <ServiceFilters
          searchDraft={state.searchDraft}
          category={state.category}
          status={state.status}
          loading={state.loading}
          onSearchChange={state.handleSearchChange}
          onSearchSubmit={state.applySearch}
          onCategoryChange={state.handleCategoryChange}
          onStatusChange={state.handleStatusChange}
          onReset={state.resetFilters}
          onRefresh={state.refreshAll}
        />

        <ServiceTable
          services={state.services}
          loading={state.loading}
          error={state.listError}
          hasFilters={state.hasFilters}
          page={state.page}
          pageSize={PAGE_SIZE}
          statusPendingId={state.statusPendingId}
          onPageChange={state.setPage}
          onRetry={state.retryList}
          onDetail={state.openDetail}
          onEdit={state.openEditForm}
          onChangeStatus={state.changeStatus}
        />
      </Space>

      <ServiceFormModal
        open={state.formOpen}
        editingService={state.editingService}
        loading={state.formLoading}
        saving={state.saving}
        fieldErrors={state.formFieldErrors}
        onCancel={state.closeForm}
        onSubmit={state.submitForm}
      />

      <ServiceDetailModal
        open={state.detailOpen}
        service={state.detailService}
        loading={state.detailLoading}
        error={state.detailError}
        onRetry={state.retryDetail}
        onClose={state.closeDetail}
      />
    </>
  );
};

const AdminServicesPage = () => (
  <PageWrapper>
    <Card>
      <PageTitle>Quản lý dịch vụ</PageTitle>
      <Tabs
        items={[
          {
            key: 'services',
            label: 'Danh sách dịch vụ',
            children: <ServiceManagement />,
          },
          {
            key: 'rooms',
            label: 'Quản lý phòng chuyên dụng',
            children: <RoomManagement />,
          },
        ]}
      />
    </Card>
  </PageWrapper>
);

export default AdminServicesPage;
