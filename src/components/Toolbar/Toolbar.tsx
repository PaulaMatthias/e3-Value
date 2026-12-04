//Linke Werkzeugleiste

import type { DragEvent, RefObject } from 'react';
import {
  MODEL_ELEMENT_DRAG_TYPE,
  modelElementLabels,
  modelElementTypes,
} from '../../model';
import './Toolbar.css';

type ToolbarProps = {
  trashRef: RefObject<HTMLDivElement | null>;
  trashIsActive: boolean;
  placementType: 'AND Node' | 'OR Node' | null;
  onLogicalToolClick: (elementType: 'AND Node' | 'OR Node') => void;
  canUndo: boolean;
  onUndo: () => void;
};

function LogicalNodeIcon({ type }: { type: 'and' | 'or' }) {
  return (
    <svg
      className="toolbar-logical-icon"
      viewBox="-4 0 44 26"
      aria-hidden="true"
    >
      {type === 'and' ? (
        <>
          <line x1="18" y1="0" x2="18" y2="26" />
          <circle cx="0" cy="6" r="3.5" />
          <circle cx="0" cy="20" r="3.5" />
          <circle cx="36" cy="13" r="3.5" />
        </>
      ) : (
        <>
          <line x1="0" y1="13" x2="14.4" y2="13" />
          <line x1="14.4" y1="13" x2="36" y2="6" />
          <line x1="14.4" y1="13" x2="36" y2="20" />
          <circle cx="0" cy="13" r="3.5" />
          <circle cx="36" cy="6" r="3.5" />
          <circle cx="36" cy="20" r="3.5" />
        </>
      )}
    </svg>
  );
}

function Toolbar({
  trashRef,
  trashIsActive,
  placementType,
  onLogicalToolClick,
  canUndo,
  onUndo,
}: ToolbarProps) {
  const handleDragStart = (
    event: DragEvent<HTMLButtonElement>,
    elementType: (typeof modelElementTypes)[number],
  ) => {
    event.dataTransfer.setData(MODEL_ELEMENT_DRAG_TYPE, elementType);
    event.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <aside className="toolbar">
      <button
        type="button"
        className="toolbar-undo"
        aria-label="Rückgängig"
        title="Rückgängig"
        disabled={!canUndo}
        onClick={onUndo}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 14 4 9l5-5M4 9h9a7 7 0 0 1 0 14h-2" />
        </svg>
      </button>
      <h2>e3-Value Editor</h2>

      <div className="toolbar-section">
        <h3>Modellierungselemente</h3>
        <p className="toolbar-hint">Elemente auf die Zeichenfläche ziehen</p>

        {modelElementTypes.map((elementType) => (
          <button
            key={elementType}
            draggable
            onDragStart={(event) => handleDragStart(event, elementType)}
            onClick={() => {
              if (elementType === 'AND Node' || elementType === 'OR Node') {
                onLogicalToolClick(elementType);
              }
            }}
            aria-pressed={placementType === elementType}
            className={placementType === elementType ? 'toolbar-button--active' : undefined}
            title={
              elementType === 'AND Node' || elementType === 'OR Node'
                ? 'Anklicken und anschließend auf der Zeichenfläche platzieren'
                : 'Auf die Zeichenfläche ziehen'
            }
          >
            {(elementType === 'AND Node' || elementType === 'OR Node') && (
              <LogicalNodeIcon type={elementType === 'AND Node' ? 'and' : 'or'} />
            )}
            <span>{modelElementLabels[elementType]}</span>
          </button>
        ))}
      </div>

      <div
        ref={trashRef}
        className={`toolbar-trash${trashIsActive ? ' toolbar-trash--active' : ''}`}
        role="status"
        aria-live="polite"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" />
        </svg>
        <span>{trashIsActive ? 'Hier loslassen' : 'Papierkorb'}</span>
      </div>
    </aside>
  );
}

export default Toolbar;
