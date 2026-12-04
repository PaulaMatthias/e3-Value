import { useEffect, useMemo, useRef } from 'react';
import type { Edge, Node } from '@xyflow/react';
import './ModelTableDialog.css';

type Participant = {
  id: string;
  type: 'Akteur' | 'Marktsegment';
  name: string;
};

type ActivityRow = Participant & {
  activityId: string | null;
  activityName: string;
};

type ValueTransferRow = {
  id: string;
  fromParticipant: string;
  fromActivity: string;
  valueObject: string;
  toParticipant: string;
  toActivity: string;
};

type ModelTableDialogProps = {
  nodes: Node[];
  edges: Edge[];
  onClose: () => void;
};

function getNodeLabel(node: Node) {
  return typeof node.data.label === 'string' && node.data.label.trim() !== ''
    ? node.data.label
    : 'Ohne Bezeichnung';
}

function getParticipant(node: Node | undefined): Participant | null {
  if (!node || (node.type !== 'actor' && node.type !== 'market-segment')) {
    return null;
  }

  return {
    id: node.id,
    type: node.type === 'actor' ? 'Akteur' : 'Marktsegment',
    name: getNodeLabel(node),
  };
}

function getActivityForPort(portId: string, nodes: Node[]) {
  const port = nodes.find((node) => node.id === portId);
  if (port?.type !== 'value-port') {
    return null;
  }

  const valueInterface = nodes.find((node) => node.id === port.parentId);
  if (valueInterface?.type !== 'value-interface') {
    return null;
  }

  const activity = nodes.find((node) => node.id === valueInterface.parentId);
  if (
    !activity ||
    (activity.type !== undefined && activity.type !== 'default') ||
    activity.data.kind !== 'value-activity'
  ) {
    return null;
  }

  const participant = getParticipant(
    nodes.find((node) => node.id === activity.parentId),
  );
  return participant
    ? { participant, activityName: getNodeLabel(activity) }
    : null;
}

function getActivityRows(nodes: Node[]): ActivityRow[] {
  const participants = nodes
    .map(getParticipant)
    .filter((participant): participant is Participant => participant !== null);

  return participants.flatMap<ActivityRow>((participant) => {
    const activities = nodes.filter(
      (node) =>
        node.parentId === participant.id &&
        (node.type === undefined || node.type === 'default') &&
        node.data.kind === 'value-activity',
    );

    return activities.length > 0
      ? activities.map((activity) => ({
          ...participant,
          activityId: activity.id,
          activityName: getNodeLabel(activity),
        }))
      : [{ ...participant, activityId: null, activityName: '—' }];
  });
}

function getValueTransferRows(nodes: Node[], edges: Edge[]): ValueTransferRow[] {
  return edges.flatMap((edge) => {
    if (!edge.className?.split(/\s+/).includes('value-port-connection')) {
      return [];
    }

    const from = getActivityForPort(edge.source, nodes);
    const to = getActivityForPort(edge.target, nodes);
    if (!from || !to) {
      return [];
    }

    return [
      {
        id: edge.id,
        fromParticipant: `${from.participant.type}: ${from.participant.name}`,
        fromActivity: from.activityName,
        valueObject:
          typeof edge.label === 'string' && edge.label.trim() !== ''
            ? edge.label
            : 'Ohne Bezeichnung',
        toParticipant: `${to.participant.type}: ${to.participant.name}`,
        toActivity: to.activityName,
      },
    ];
  });
}

function escapeCsvCell(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

function downloadModelCsv(
  activityRows: ActivityRow[],
  valueTransferRows: ValueTransferRow[],
) {
  const rows = [
    [
      'Datensatztyp',
      'Akteurstyp',
      'Akteur/Marktsegment',
      'Wertaktivität',
      'Von',
      'Wertaktivität (von)',
      'Wertobjekt',
      'An',
      'Wertaktivität (an)',
    ],
    ...activityRows.map((row) => [
      'Zugehörigkeit',
      row.type,
      row.name,
      row.activityName,
      '',
      '',
      '',
      '',
      '',
    ]),
    ...valueTransferRows.map((row) => [
      'Wertübergabe',
      '',
      '',
      '',
      row.fromParticipant,
      row.fromActivity,
      row.valueObject,
      row.toParticipant,
      row.toActivity,
    ]),
  ];
  const csv = rows
    .map((row) => row.map(escapeCsvCell).join(';'))
    .join('\r\n');
  const url = URL.createObjectURL(
    new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'e3-value-modell.csv';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ModelTableDialog({ nodes, edges, onClose }: ModelTableDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const { activityRows, valueTransferRows } = useMemo(
    () => ({
      activityRows: getActivityRows(nodes),
      valueTransferRows: getValueTransferRows(nodes, edges),
    }),
    [edges, nodes],
  );

  useEffect(() => {
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="model-table-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="model-table-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-table-title"
      >
        <header className="model-table-dialog__header">
          <div>
            <h2 id="model-table-title">Modellübersicht</h2>
            <p>Akteure, Marktsegmente, Wertaktivitäten und Wertübergaben</p>
          </div>
          <div className="model-table-dialog__actions">
            <button
              type="button"
              onClick={() => downloadModelCsv(activityRows, valueTransferRows)}
            >
              CSV exportieren
            </button>
            <button
              ref={closeButtonRef}
              type="button"
              className="model-table-dialog__close"
              aria-label="Tabellenansicht schließen"
              onClick={onClose}
            >
              Schließen
            </button>
          </div>
        </header>

        <div className="model-table-dialog__content">
          <section aria-labelledby="model-participants-title">
            <h3 id="model-participants-title">Akteure und Marktsegmente</h3>
            <div className="model-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Typ</th>
                    <th scope="col">Akteur/Marktsegment</th>
                    <th scope="col">Wertaktivität</th>
                  </tr>
                </thead>
                <tbody>
                  {activityRows.length > 0 ? (
                    activityRows.map((row, index) => (
                      <tr key={`${row.id}-${row.activityId ?? index}`}>
                        <td>{row.type}</td>
                        <td>{row.name}</td>
                        <td>{row.activityName}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3}>Keine Akteure oder Marktsegmente vorhanden.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="model-transfers-title">
            <h3 id="model-transfers-title">Übergebene Wertobjekte</h3>
            <div className="model-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Von</th>
                    <th scope="col">Wertaktivität</th>
                    <th scope="col">Wertobjekt</th>
                    <th scope="col">An</th>
                    <th scope="col">Wertaktivität</th>
                  </tr>
                </thead>
                <tbody>
                  {valueTransferRows.length > 0 ? (
                    valueTransferRows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.fromParticipant}</td>
                        <td>{row.fromActivity}</td>
                        <td>{row.valueObject}</td>
                        <td>{row.toParticipant}</td>
                        <td>{row.toActivity}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5}>Keine Wertobjekt-Verbindungen vorhanden.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </section>
    </div>
  );
}

export default ModelTableDialog;
