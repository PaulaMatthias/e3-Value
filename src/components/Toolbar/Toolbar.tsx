//Linke Werkzeugleiste

import { useRef } from 'react';
import type { DragEvent, RefObject } from 'react';
import {
  MODEL_ELEMENT_DRAG_TYPE,
  modelElementLabels,
  modelElementTypes,
} from '../../model';
import type { ModelElementType } from '../../model';
import type { LocalSaveStatus } from '../../storage/localWorkspaceStorage';
import './Toolbar.css';

type ToolbarProps = {
  trashRef: RefObject<HTMLDivElement | null>;
  trashIsActive: boolean;
  placementType: 'AND Node' | 'OR Node' | null;
  onLogicalToolClick: (elementType: 'AND Node' | 'OR Node') => void;
  canUndo: boolean;
  onUndo: () => void;
  onOpenModelTable: () => void;
  onImportModelFile: (file: File) => void;
  onExportModelJson: () => void;
  onExportPng: () => void;
  isExportingPng: boolean;
  onSaveNow: () => void;
  canSaveLocally: boolean;
  localSaveStatus: LocalSaveStatus;
  localSaveError?: string;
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

function ModelElementIcon({ elementType }: { elementType: ModelElementType }) {
  if (elementType === 'AND Node' || elementType === 'OR Node') {
    return <LogicalNodeIcon type={elementType === 'AND Node' ? 'and' : 'or'} />;
  }

  const icon = (() => {
    switch (elementType) {
      case 'Actor':
        return (
          <rect
            x="1"
            y="2"
            width="34"
            height="22"
            fill="#f3f6f9"
            stroke="#53677d"
            strokeWidth="2"
          />
        );
      case 'Value Activity':
        return (
          <>
            <rect
              x="1"
              y="3"
              width="34"
              height="20"
              rx="4"
              fill="#fff"
              stroke="#000"
              strokeWidth="1.5"
            />
            <line x1="9" y1="13" x2="27" y2="13" stroke="#000" strokeWidth="1.5" />
          </>
        );
      case 'Value Port':
        return <polygon points="4,3 33,13 4,23" fill="#000" />;
      case 'Value Interface':
        return (
          <>
            <rect
              x="1"
              y="4"
              width="34"
              height="17"
              rx="8"
              fill="#f6c6d4"
              stroke="#000"
              strokeWidth="2"
            />
            <circle cx="18" cy="23" r="3.5" fill="#000" />
          </>
        );
      case 'Market Segment':
        return (
          <>
            <rect
              x="1"
              y="1"
              width="27"
              height="20"
              fill="#f3f6f9"
              stroke="#53677d"
              strokeWidth="1.5"
            />
            <rect
              x="4"
              y="4"
              width="27"
              height="20"
              fill="#f3f6f9"
              stroke="#53677d"
              strokeWidth="1.5"
            />
            <rect
              x="7"
              y="7"
              width="27"
              height="18"
              fill="#f3f6f9"
              stroke="#53677d"
              strokeWidth="1.5"
            />
          </>
        );
      case 'Start Stimulus':
        return <circle cx="18" cy="13" r="10" fill="#e53935" stroke="#000" strokeWidth="2" />;
      case 'Stop Stimulus':
        return (
          <>
            <circle cx="18" cy="13" r="11" fill="#e53935" stroke="#000" strokeWidth="2" />
            <circle cx="18" cy="13" r="7.5" fill="#fff" />
            <circle cx="18" cy="13" r="5.5" fill="#e53935" stroke="#000" strokeWidth="1.5" />
          </>
        );
    }
  })();

  return (
    <svg
      className="toolbar-element-icon"
      viewBox="0 0 36 26"
      aria-hidden="true"
    >
      {icon}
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
  onOpenModelTable,
  onImportModelFile,
  onExportModelJson,
  onExportPng,
  isExportingPng,
  onSaveNow,
  canSaveLocally,
  localSaveStatus,
  localSaveError,
}: ToolbarProps) {
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const handleDragStart = (
    event: DragEvent<HTMLButtonElement>,
    elementType: (typeof modelElementTypes)[number],
  ) => {
    event.dataTransfer.setData(MODEL_ELEMENT_DRAG_TYPE, elementType);
    event.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <aside className="toolbar">
      <div className="toolbar-history-actions">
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
        <button
          type="button"
          className="toolbar-save"
          aria-label="Jetzt lokal speichern"
          title="Jetzt lokal speichern"
          disabled={!canSaveLocally || localSaveStatus === 'saving'}
          onClick={onSaveNow}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-8h8v8" />
          </svg>
        </button>
        <button
          type="button"
          className="toolbar-import"
          aria-label="JSON-Modell importieren"
          title="JSON-Modell importieren"
          onClick={() => importFileInputRef.current?.click()}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 15V3m0 0L7 8m5-5 5 5M4 13v7h16v-7" />
          </svg>
        </button>
      </div>
      <div className="toolbar-history-actions toolbar-export-actions">
        <button
          type="button"
          className="toolbar-export"
          aria-label="JSON-Modell exportieren"
          title="JSON-Modell exportieren"
          onClick={onExportModelJson}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3v12m0 0 5-5m-5 5-5-5M4 17v4h16v-4" />
          </svg>
        </button>
        <button
          type="button"
          className="toolbar-png-export"
          aria-label="PNG-Bild exportieren"
          title={isExportingPng ? 'PNG-Bild wird erstellt…' : 'PNG-Bild exportieren'}
          disabled={isExportingPng}
          onClick={onExportPng}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <path d="m21 15-5-5L5 21" />
          </svg>
        </button>
      </div>
      <input
        ref={importFileInputRef}
        className="toolbar-file-input"
        type="file"
        accept=".json,application/json"
        aria-label="JSON-Modell auswählen"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) {
            onImportModelFile(file);
          }
          event.currentTarget.value = '';
        }}
      />
      <h2>e3-Value Editor</h2>
      <button
        type="button"
        className="toolbar-table"
        onClick={onOpenModelTable}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="1" />
          <path d="M3 9h18M3 14h18M9 4v16M15 4v16" />
        </svg>
        <span>Tabellenansicht</span>
      </button>

      <div className="toolbar-section">
        <h3>Modellierungselemente</h3>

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
            <ModelElementIcon elementType={elementType} />
            <span>{modelElementLabels[elementType]}</span>
          </button>
        ))}
      </div>

      <div
        className={`toolbar-save-status toolbar-save-status--${localSaveStatus}`}
        role="status"
        aria-live="polite"
      >
        {localSaveStatus === 'loading'
          ? 'Lokale Daten werden geladen…'
          : localSaveStatus === 'ready'
            ? 'Automatisches Speichern aktiv'
            : localSaveStatus === 'saving'
              ? 'Änderungen werden lokal gespeichert…'
              : localSaveStatus === 'saved'
                ? 'Lokal gespeichert'
                : `Lokales Speichern fehlgeschlagen: ${localSaveError ?? 'Unbekannter Fehler'}`}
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
