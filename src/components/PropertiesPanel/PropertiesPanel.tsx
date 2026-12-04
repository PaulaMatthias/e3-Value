//rechte Eigenschaftenleiste

import { modelElementLabels } from '../../model';
import type {
  ModelElementChanges,
  SelectedModelElement,
  ValuePortArrangement,
} from '../../model';
import './PropertiesPanel.css';

type PropertiesPanelProps = {
  selectedElement: SelectedModelElement | null;
  onChange: (id: string, changes: ModelElementChanges) => void;
  onArrangeValuePorts: (interfaceId: string, arrangement: ValuePortArrangement) => void;
  onToggleVisibility: () => void;
};

function PropertiesPanel({
  selectedElement,
  onChange,
  onArrangeValuePorts,
  onToggleVisibility,
}: PropertiesPanelProps) {
  const isEditableElement =
    selectedElement?.type === 'actor' ||
    selectedElement?.type === 'market-segment';
  const isValueActivity = selectedElement?.type === 'value-activity';

  const elementTypeLabel =
    selectedElement?.type === 'actor'
      ? modelElementLabels.Actor
      : modelElementLabels['Market Segment'];
  const isLogicalNode =
    selectedElement?.type === 'and' || selectedElement?.type === 'or';

  return (
    <aside className="properties-panel" id="properties-panel">
      <header className="properties-panel__header">
        <h2>Eigenschaften</h2>
        <button
          type="button"
          className="properties-panel__toggle"
          aria-label="Eigenschaften ausblenden"
          aria-controls="properties-panel"
          aria-expanded={true}
          title="Eigenschaften ausblenden"
          onClick={onToggleVisibility}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
      </header>

      {!selectedElement ? (
        <p>Kein Element ausgewählt.</p>
      ) : isValueActivity ? (
        <div className="properties-form">
          <p className="properties-element-type">
            {modelElementLabels['Value Activity']}
          </p>
          <label htmlFor="value-activity-name">Name</label>
          <input
            id="value-activity-name"
            value={selectedElement.label}
            onChange={(event) =>
              onChange(selectedElement.id, { label: event.target.value })
            }
          />
        </div>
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
      ) : selectedElement.type === 'value-interface' ? (
        <div className="properties-form">
          <p className="properties-element-type">
            {modelElementLabels['Value Interface']}
          </p>
          <p>
            Ausrichtung:{' '}
            {selectedElement.orientation === 'horizontal'
              ? 'Horizontal'
              : 'Vertikal'}
          </p>
          <p>Wertports: {selectedElement.valuePortCount ?? 0}</p>
          <button
            type="button"
            disabled={(selectedElement.valuePortCount ?? 0) === 0}
            onClick={() =>
              onArrangeValuePorts(selectedElement.id, 'evenly-spaced')
            }
          >
            {selectedElement.orientation === 'horizontal'
              ? 'Wertports horizontal gleichmäßig verteilen'
              : 'Wertports vertikal gleichmäßig verteilen'}
          </button>
          <button
            type="button"
            disabled={(selectedElement.valuePortCount ?? 0) === 0}
            onClick={() =>
              onArrangeValuePorts(
                selectedElement.id,
                'center-between-long-sides',
              )
            }
          >
            {selectedElement.orientation === 'horizontal'
              ? 'Wertports zwischen Ober- und Unterseite zentrieren'
              : 'Wertports zwischen den Längsseiten zentrieren'}
          </button>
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
