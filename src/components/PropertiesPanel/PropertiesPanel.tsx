//rechte Eigenschaftenleiste

import { modelElementLabels } from '../../model';
import type { ModelElementChanges, SelectedModelElement } from '../../model';
import './PropertiesPanel.css';

type PropertiesPanelProps = {
  selectedElement: SelectedModelElement | null;
  onChange: (id: string, changes: ModelElementChanges) => void;
};

function PropertiesPanel({ selectedElement, onChange }: PropertiesPanelProps) {
  const isEditableElement =
    selectedElement?.type === 'actor' ||
    selectedElement?.type === 'market-segment';

  const elementTypeLabel =
    selectedElement?.type === 'actor'
      ? modelElementLabels.Actor
      : modelElementLabels['Market Segment'];
  const isLogicalNode =
    selectedElement?.type === 'and' || selectedElement?.type === 'or';

  return (
    <aside className="properties-panel">
      <h2>Eigenschaften</h2>

      {!selectedElement ? (
        <p>Kein Element ausgewählt.</p>
      ) : isEditableElement ? (
        <div className="properties-form">
          <p className="properties-element-type">{elementTypeLabel}</p>
          <label htmlFor="element-name">Name</label>
          <input
            id="element-name"
            value={selectedElement.label}
            onChange={(event) =>
              onChange(selectedElement.id, { label: event.target.value })
            }
          />
          <label htmlFor="element-description">Beschreibung</label>
          <textarea
            id="element-description"
            value={selectedElement.description}
            onChange={(event) =>
              onChange(selectedElement.id, { description: event.target.value })
            }
            rows={4}
          />
        </div>
      ) : isLogicalNode ? (
        <div className="properties-form">
          <p className="properties-element-type">
            {selectedElement.type === 'and'
              ? modelElementLabels['AND Node']
              : modelElementLabels['OR Node']}
          </p>
          <label htmlFor="logical-node-name">Name</label>
          <input
            id="logical-node-name"
            value={selectedElement.label}
            onChange={(event) =>
              onChange(selectedElement.id, { label: event.target.value })
            }
          />
          <div className="logical-node-properties__counts">
            <p>Eingehende Pfade: {selectedElement.incomingCount ?? 0}</p>
            <p>Ausgehende Pfade: {selectedElement.outgoingCount ?? 0}</p>
          </div>
          <p
            className={
              selectedElement.isComplete
                ? 'logical-node-properties__status logical-node-properties__status--complete'
                : 'logical-node-properties__status logical-node-properties__status--incomplete'
            }
            role="status"
          >
            {selectedElement.isComplete ? 'Vollständig' : 'Unvollständig'}
          </p>
          {selectedElement.validationMessages &&
            selectedElement.validationMessages.length > 0 && (
              <ul className="logical-node-properties__messages">
                {selectedElement.validationMessages.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            )}
          {(selectedElement.type === 'and' || selectedElement.type === 'or') && (
            <button
              type="button"
              aria-pressed={selectedElement.isMirrored === true}
              onClick={() =>
                onChange(selectedElement.id, {
                  isMirrored: selectedElement.isMirrored !== true,
                })
              }
            >
              {selectedElement.isMirrored === true
                ? 'Spiegelung aufheben'
                : 'Horizontal spiegeln'}
            </button>
          )}
          {selectedElement.type === 'or' && (
            <button
              type="button"
              onClick={() =>
                onChange(selectedElement.id, {
                  outputCount: (selectedElement.outputCount ?? 2) + 1,
                })
              }
            >
              {selectedElement.isMirrored === true
                ? 'Eingang hinzufügen'
                : 'Ausgang hinzufügen'}
            </button>
          )}
        </div>
      ) : selectedElement.type === 'value-port' ? (
        <div className="properties-form">
          <p className="properties-element-type">{modelElementLabels['Value Port']}</p>
          <label htmlFor="value-port-direction">Ausrichtung</label>
          <select
            id="value-port-direction"
            value={selectedElement.direction ?? 'toward'}
            onChange={(event) =>
              onChange(selectedElement.id, {
                direction: event.target.value === 'away' ? 'away' : 'toward',
              })
            }
          >
            <option value="toward">Zum Host-Element hin</option>
            <option value="away">Vom Host-Element weg</option>
          </select>
        </div>
      ) : selectedElement.type === 'value-port-connection' ? (
        <div className="properties-form">
          <p className="properties-element-type">Wertport-Verbindung</p>
          <label htmlFor="value-object">Übergebenes Wertobjekt (optional)</label>
          <input
            id="value-object"
            value={selectedElement.valueObject ?? ''}
            onChange={(event) =>
              onChange(selectedElement.id, { valueObject: event.target.value })
            }
          />
        </div>
      ) : (
        <p>Für dieses Element sind keine bearbeitbaren Eigenschaften verfügbar.</p>
      )}
    </aside>
  );
}

export default PropertiesPanel;
