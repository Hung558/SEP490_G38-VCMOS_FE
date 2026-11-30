import { LockOutlined } from '@ant-design/icons';
import styled from 'styled-components';

export interface CageTilePet {
  name: string;
  /** PET-XXXXXX */
  code?: string;
}

interface CageTileProps {
  label: string;
  size: string;
  occupied: boolean;
  /** The pet inside an occupied cage */
  pet?: CageTilePet;
  /** The isolation area: an amber outline */
  isolated?: boolean;
  /** Say "Cách ly" where no section title does (cages without a position) */
  showIsolation?: boolean;
  /** Edit mode: an occupied cage cannot be moved */
  locked?: boolean;
  /** What a click does, read out by screen readers */
  actionLabel: string;
  onClick: () => void;
}

// 01/12, layout as in the user's mock-up: a status dot and the cage label on the
// left, the size in a grey badge on the right, then the pet's name and code. An
// occupied cage has a red bar on its left. The whole tile is the button. The
// font and its sizes are the app's, not the mock-up's.
const Tile = styled.button<{ $occupied: boolean; $isolated: boolean }>`
  container-type: inline-size;
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: 92px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  padding: 10px 12px;
  cursor: pointer;
  font: inherit;
  color: #0f172a;
  text-align: start;
  border-radius: 12px;
  border: 1px solid
    ${p => (p.$occupied ? '#fecaca' : p.$isolated ? '#fde68a' : '#e2e8f0')};
  border-left: ${p => (p.$occupied ? '4px solid #ef4444' : undefined)};
  background: ${p => (p.$occupied ? '#fef2f2' : '#ffffff')};

  &:hover {
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
  }

  &:focus-visible {
    outline: 2px solid #0f766e;
    outline-offset: 2px;
  }

  .tile-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .tile-name {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .tile-dot {
    flex-shrink: 0;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: ${p => (p.$occupied ? '#ef4444' : '#10b981')};
  }

  .tile-label {
    font-weight: 700;
  }

  .tile-size {
    flex-shrink: 0;
    min-width: 28px;
    padding: 0 8px;
    font-size: 12px;
    font-weight: 600;
    text-align: center;
    color: #475569;
    background: #f1f5f9;
    border-radius: 6px;
  }

  .tile-pet {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .tile-label,
  .tile-pet-name,
  .tile-pet-code {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tile-pet-name {
    font-weight: 600;
  }

  .tile-pet-code {
    font-size: 12px;
    color: #64748b;
  }

  /* A narrow column: smaller gaps and text so the label still fits */
  @container (max-width: 150px) {
    .tile-name {
      gap: 6px;
    }

    .tile-dot {
      width: 8px;
      height: 8px;
    }

    .tile-label,
    .tile-pet-name {
      font-size: 13px;
    }

    .tile-size {
      min-width: 0;
      padding: 0 5px;
    }

    .tile-pet-code {
      font-size: 11px;
    }
  }
`;

const CageTile = ({
  label,
  size,
  occupied,
  pet,
  isolated = false,
  showIsolation,
  locked,
  actionLabel,
  onClick,
}: CageTileProps) => {
  const description = [
    `Chuồng ${label}`,
    `cỡ ${size}`,
    showIsolation && 'cách ly',
    occupied ? 'đang có thú' : 'trống',
    pet?.name,
    pet?.code && `mã ${pet.code}`,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Tile
      type="button"
      $occupied={occupied}
      $isolated={isolated}
      onClick={onClick}
      aria-label={`${description}. ${actionLabel}`}
      title={description}
    >
      <span className="tile-top">
        <span className="tile-name">
          <span className="tile-dot" aria-hidden />
          <span className="tile-label">{label}</span>
          {locked && <LockOutlined />}
        </span>
        <span className="tile-size">{size}</span>
      </span>
      {(pet || showIsolation) && (
        <span className="tile-pet">
          {pet && <span className="tile-pet-name">{pet.name}</span>}
          {pet?.code && <span className="tile-pet-code">{pet.code}</span>}
          {showIsolation && <span className="tile-pet-code">Cách ly</span>}
        </span>
      )}
    </Tile>
  );
};

export default CageTile;
