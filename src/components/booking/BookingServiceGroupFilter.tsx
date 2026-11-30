import { Radio } from 'antd';
import {
  BOOKING_SERVICE_GROUP_OPTIONS,
  type BookingServiceGroup,
} from './serviceGroups';

interface BookingServiceGroupFilterProps {
  value: BookingServiceGroup;
  onChange: (group: BookingServiceGroup) => void;
  disabled?: boolean;
}

/** Presentation-only filter: changing groups must never reset form values. */
const BookingServiceGroupFilter = ({
  value,
  onChange,
  disabled,
}: BookingServiceGroupFilterProps) => (
  <Radio.Group
    aria-label="Nhóm dịch vụ"
    optionType="button"
    buttonStyle="solid"
    options={BOOKING_SERVICE_GROUP_OPTIONS}
    value={value}
    onChange={event => onChange(event.target.value)}
    disabled={disabled}
    style={{ display: 'flex', flexWrap: 'wrap', marginBottom: 12 }}
  />
);

export default BookingServiceGroupFilter;
