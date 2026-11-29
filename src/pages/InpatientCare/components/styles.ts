import styled from 'styled-components';

export const DischargeFilters = styled.div`
  margin-bottom: 16px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  min-width: 0;

  .ant-input-affix-wrapper {
    width: 340px;
    max-width: 100%;
  }
  .ant-picker {
    max-width: 100%;
  }
  .ant-segmented {
    max-width: 100%;
    overflow-x: auto;
  }
  .ant-segmented-group {
    width: max-content;
  }
  @media (max-width: 575px) {
    .ant-input-affix-wrapper,
    .ant-picker {
      width: 100%;
    }
  }
`;
