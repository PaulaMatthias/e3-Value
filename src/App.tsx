//verbindet die drei Hauptbereiche

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Edge, Node } from '@xyflow/react';
import Toolbar from './components/Toolbar/Toolbar';
import ModelCanvas from './components/Canvas/ModelCanvas';
import ModelTableDialog from './components/ModelTableDialog/ModelTableDialog';
import PropertiesPanel from './components/PropertiesPanel/PropertiesPanel';
import {
  arrangeValuePorts,
  getLogicalNodeDimensions,
  getLogicalNodePortCounts,
  initialNodes,
  resizeModelNodes,
} from './model';
import type {
  ModelElementChanges,
  SelectedModelElement,
  ValuePortArrangement,
} from './model';
import {
  createEmptyE3ValueModel,
  exportE3ValueModelAsJSON,
  importE3ValueModelFromJSON,
  isValueActivityLabelPosition,
} from './types/model';
import type { E3ValueModel, ValueActivity } from './types/model';
import { createE3ValueModelFromWorkspace } from './modelExport';
import { createWorkspaceFromE3ValueModel } from './modelImport';
import {
  loadLocalWorkspace,
  saveLocalWorkspace,
} from './storage/localWorkspaceStorage';
import type {
  LocalSaveStatus,
  LocalWorkspace,
} from './storage/localWorkspaceStorage';

import './App.css';

type EditorSnapshot = {
  nodes: Node[];
  edges: Edge[];
  model: E3ValueModel;
  selectedElement: SelectedModelElement | null;
};

function createValueActivityModelElement(
  node: Node,
  nodes: Node[],
  name: string,
): ValueActivity | null {
  if (node.data.kind !== 'value-activity' || !node.parentId) {
    return null;
  }

  const parent = nodes.find((candidate) => candidate.id === node.parentId);
  if (parent?.type !== 'actor' && parent?.type !== 'market-segment') {
    return null;
  }

  return {
    id: node.id,
    name,
    description:
      typeof node.data.description === 'string' ? node.data.description : '',
    position: {
      x: node.position.x + parent.position.x,
      y: node.position.y + parent.position.y,
    },
    type: 'valueActivity',
    germanName: 'Wertaktivität',
    englishName: 'Value Activity',
    graphic: 'roundedRectangle',
    ...(isValueActivityLabelPosition(node.data.labelPosition)
      ? { labelPosition: node.data.labelPosition }
      : {}),
    performedBy:
      parent.type === 'actor'
        ? { ownerType: 'actor', ownerId: parent.id }
        : { ownerType: 'marketSegment', ownerId: parent.id },
  };
}

function App() {
  const trashRef = useRef<HTMLDivElement>(null);
  const [trashIsActive, setTrashIsActive] = useState(false);
  const [selectedElement, setSelectedElement] = useState<SelectedModelElement | null>(null);
  const [isPropertiesPanelVisible, setIsPropertiesPanelVisible] = useState(true);
  const [nodes, setNodes] = useState<Node[]>(initialNodes);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [placementType, setPlacementType] = useState<'AND Node' | 'OR Node' | null>(null);
  const [isModelTableOpen, setIsModelTableOpen] = useState(false);
  const [isWorkspaceReady, setIsWorkspaceReady] = useState(false);
  const [isPersistenceEnabled, setIsPersistenceEnabled] = useState(false);
  const [localSaveStatus, setLocalSaveStatus] = useState<LocalSaveStatus>('loading');
  const [localSaveError, setLocalSaveError] = useState<string>();
  const [modelFileError, setModelFileError] = useState<string>();
  const [isExportingPng, setIsExportingPng] = useState(false);
  const pngExporterRef = useRef<(() => Promise<void>) | null>(null);
  const [model, setModel] = useState<E3ValueModel>(() => {
    const emptyModel = createEmptyE3ValueModel('e3-Value Modell');
    return {
      ...emptyModel,
      dependencyGraphs: [
        {
          id: crypto.randomUUID(),
          name: 'Abhängigkeiten',
          nodeIds: [],
          connections: [],
        },
      ],
    };
  });
  const [canUndo, setCanUndo] = useState(false);
  const undoHistoryRef = useRef<EditorSnapshot[]>([]);
  const autosaveTimeoutRef = useRef<number | null>(null);
  const currentSnapshotRef = useRef<EditorSnapshot>({
    nodes,
    edges,
    model,
    selectedElement,
  });
  const lastRecordedSnapshotRef = useRef<EditorSnapshot | null>(null);

  useEffect(() => {
    currentSnapshotRef.current = { nodes, edges, model, selectedElement };
  }, [edges, model, nodes, selectedElement]);

  useEffect(() => {
    let isActive = true;
    loadLocalWorkspace()
      .then((workspace) => {
        if (!isActive) {
          return;
        }
        if (workspace) {
          const snapshot = {
            nodes: workspace.nodes,
            edges: workspace.edges,
            model: workspace.model,
            selectedElement: null,
          };
          setNodes(workspace.nodes);
          setEdges(workspace.edges);
          setModel(workspace.model);
          currentSnapshotRef.current = snapshot;
          undoHistoryRef.current = [];
          lastRecordedSnapshotRef.current = null;
          setCanUndo(false);
        }
        setIsPersistenceEnabled(true);
        setIsWorkspaceReady(true);
        setLocalSaveStatus('ready');
      })
      .catch((error: unknown) => {
        if (!isActive) {
          return;
        }
        console.error('Der lokale Modellstand konnte nicht geladen werden.', error);
        setLocalSaveError(
          error instanceof Error ? error.message : String(error),
        );
        setLocalSaveStatus('error');
        setIsWorkspaceReady(true);
      });

    return () => {
      isActive = false;
    };
  }, []);

  const persistWorkspace = useCallback((workspace: LocalWorkspace) => {
    setLocalSaveStatus('saving');
    setLocalSaveError(undefined);
    void saveLocalWorkspace(workspace).then(
      () => setLocalSaveStatus('saved'),
      (error: unknown) => {
        console.error('Der lokale Modellstand konnte nicht gespeichert werden.', error);
        setLocalSaveError(
          error instanceof Error ? error.message : String(error),
        );
        setLocalSaveStatus('error');
      },
    );
  }, []);

  const saveWorkspaceNow = useCallback(() => {
    if (!isWorkspaceReady || !isPersistenceEnabled) {
      return;
    }

    if (autosaveTimeoutRef.current !== null) {
      window.clearTimeout(autosaveTimeoutRef.current);
      autosaveTimeoutRef.current = null;
    }
    persistWorkspace({ nodes, edges, model });
  }, [edges, isPersistenceEnabled, isWorkspaceReady, model, nodes, persistWorkspace]);

  useEffect(() => {
    if (!isWorkspaceReady || !isPersistenceEnabled) {
      return;
    }

    const workspace = { nodes, edges, model };
    autosaveTimeoutRef.current = window.setTimeout(() => {
      autosaveTimeoutRef.current = null;
      persistWorkspace(workspace);
    }, 500);

    return () => {
      if (autosaveTimeoutRef.current !== null) {
        window.clearTimeout(autosaveTimeoutRef.current);
        autosaveTimeoutRef.current = null;
      }
    };
  }, [edges, isPersistenceEnabled, isWorkspaceReady, model, nodes, persistWorkspace]);

  const recordUndo = useCallback(() => {
    const snapshot = currentSnapshotRef.current;
    if (lastRecordedSnapshotRef.current === snapshot) {
      return;
    }

    undoHistoryRef.current.push(snapshot);
    if (undoHistoryRef.current.length > 100) {
      undoHistoryRef.current.shift();
    }
    lastRecordedSnapshotRef.current = snapshot;
    setCanUndo(true);
  }, []);

  const undo = useCallback(() => {
    const snapshot = undoHistoryRef.current.pop();
    if (!snapshot) {
      return;
    }

    currentSnapshotRef.current = snapshot;
    lastRecordedSnapshotRef.current = null;
    setNodes(snapshot.nodes);
    setEdges(snapshot.edges);
    setModel(snapshot.model);
    setSelectedElement(snapshot.selectedElement);
    setCanUndo(undoHistoryRef.current.length > 0);
  }, []);

  const openModelTable = useCallback(() => setIsModelTableOpen(true), []);
  const closeModelTable = useCallback(() => setIsModelTableOpen(false), []);
  const registerPngExporter = useCallback(
    (exporter: (() => Promise<void>) | null) => {
      pngExporterRef.current = exporter;
    },
    [],
  );
  const handleExportPng = useCallback(async () => {
    const exportPng = pngExporterRef.current;
    if (!exportPng) {
      setModelFileError('PNG-Export fehlgeschlagen: Die Zeichenfläche ist noch nicht bereit.');
      return;
    }

    setIsExportingPng(true);
    try {
      await exportPng();
      setModelFileError(undefined);
    } catch (error) {
      console.error('Das PNG-Bild konnte nicht exportiert werden.', error);
      setModelFileError(
        `PNG-Export fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setIsExportingPng(false);
    }
  }, []);
  const handleImportModelFile = useCallback(
    async (file: File) => {
      let workspace: ReturnType<typeof createWorkspaceFromE3ValueModel>;
      try {
        const importedModel = importE3ValueModelFromJSON(await file.text());
        workspace = createWorkspaceFromE3ValueModel(importedModel);
      } catch (error) {
        console.error('Das JSON-Modell konnte nicht importiert werden.', error);
        setModelFileError(
          `JSON-Import fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`,
        );
        return;
      }

      if (
        !window.confirm(
          'Das importierte Modell ersetzt den aktuellen Modellstand. Fortfahren?',
        )
      ) {
        return;
      }

      recordUndo();
      setNodes(workspace.nodes);
      setEdges(workspace.edges);
      setModel(workspace.model);
      setSelectedElement(null);
      setPlacementType(null);
      setIsModelTableOpen(false);
      setModelFileError(undefined);
    },
    [recordUndo],
  );
  const handleExportModelJson = useCallback(() => {
    try {
      const exportModel = createE3ValueModelFromWorkspace(model, nodes, edges);
      const file = new Blob([exportE3ValueModelAsJSON(exportModel)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'e3-value-modell.json';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setModelFileError(undefined);
    } catch (error) {
      console.error('Das JSON-Modell konnte nicht exportiert werden.', error);
      setModelFileError(
        `JSON-Export fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }, [edges, model, nodes]);

  const handleElementChange = useCallback(
    (id: string, changes: ModelElementChanges) => {
      recordUndo();
      if (changes.valueObject !== undefined) {
        setEdges((currentEdges) =>
          currentEdges.map((edge) =>
            edge.id === id
              ? { ...edge, label: changes.valueObject === '' ? undefined : changes.valueObject }
              : edge,
          ),
        );
      } else {
        const logicalNode = nodes.find(
          (node) => node.id === id && (node.type === 'and' || node.type === 'or'),
        );
        const removedConnectionIds =
          changes.isMirrored !== undefined &&
          logicalNode &&
          changes.isMirrored !== (logicalNode.data.isMirrored === true)
            ? new Set(
                model.dependencyConnections
                  .filter(
                    (connection) =>
                      connection.sourceElementId === id ||
                      connection.targetElementId === id,
                  )
                  .map((connection) => connection.id),
              )
            : new Set<string>();
        setNodes((currentNodes) =>
          resizeModelNodes(
            currentNodes.map((node) => {
              if (node.id !== id) {
                return node;
              }

              const nextData = { ...node.data, ...changes };
              const count =
                node.type === 'and'
                  ? 2
                  : typeof changes.outputCount === 'number'
                    ? changes.outputCount
                    : typeof nextData.outputCount === 'number'
                      ? nextData.outputCount
                      : 2;
              const dimensions =
                node.type === 'and' || node.type === 'or'
                  ? getLogicalNodeDimensions(count)
                  : undefined;

              return {
                ...node,
                data: nextData,
                ...(dimensions ? { style: { ...node.style, ...dimensions } } : {}),
              };
            }),
          ),
        );
        if (removedConnectionIds.size > 0) {
          setEdges((currentEdges) =>
            currentEdges.filter((edge) => !removedConnectionIds.has(edge.id)),
          );
        }
        setModel((currentModel) => {
          let hasExistingElement = false;
          const elements = currentModel.elements.map((element) => {
            if (element.id !== id) {
              return element;
            }

            hasExistingElement = true;
            return {
              ...element,
              ...(changes.label !== undefined ? { name: changes.label } : {}),
              ...(changes.description !== undefined
                ? { description: changes.description }
                : {}),
              ...(element.type === 'or' && changes.outputCount !== undefined
                ? { outputCount: changes.outputCount }
                : {}),
              ...((element.type === 'and' || element.type === 'or') &&
              changes.isMirrored !== undefined
                ? { isMirrored: changes.isMirrored }
                : {}),
            };
          });
          if (!hasExistingElement && changes.label !== undefined) {
            const node = nodes.find((candidate) => candidate.id === id);
            const valueActivity = node
                ? createValueActivityModelElement(
                    node,
                    nodes,
                    changes.label,
                  )
                : null;
            if (valueActivity) {
                elements.push(valueActivity);
            }
          }
          if (removedConnectionIds.size === 0) {
            return { ...currentModel, elements };
          }

          const graph = currentModel.dependencyGraphs[0];
          if (!graph) {
            throw new Error('Das e3-Value-Modell benötigt einen Abhängigkeitsgraphen.');
          }
          const connections = currentModel.dependencyConnections.filter(
            (connection) => !removedConnectionIds.has(connection.id),
          );
          const [, ...otherGraphs] = currentModel.dependencyGraphs;
          return {
            ...currentModel,
            elements,
            dependencyConnections: connections,
            dependencyGraphs: [{ ...graph, connections }, ...otherGraphs],
          };
        });
      }
      setSelectedElement((current) =>
        current?.id === id ? { ...current, ...changes } : current,
      );
    },
    [model.dependencyConnections, nodes, recordUndo],
  );

  const handleValuePortArrangement = useCallback(
    (interfaceId: string, arrangement: ValuePortArrangement) => {
      if (
        !nodes.some(
          (node) => node.parentId === interfaceId && node.type === 'value-port',
        )
      ) {
        return;
      }

      recordUndo();
      setNodes((currentNodes) =>
        arrangeValuePorts(currentNodes, interfaceId, arrangement),
      );
    },
    [nodes, recordUndo],
  );

  const selectedElementDetails = useMemo(() => {
    if (selectedElement?.type === 'value-interface') {
      return {
        ...selectedElement,
        valuePortCount: nodes.filter(
          (node) =>
            node.parentId === selectedElement.id && node.type === 'value-port',
        ).length,
      };
    }

    if (selectedElement?.type !== 'and' && selectedElement?.type !== 'or') {
      return selectedElement;
    }

    const node = nodes.find((candidate) => candidate.id === selectedElement.id);
    if (!node || (node.type !== 'and' && node.type !== 'or')) {
      return selectedElement;
    }

    const incomingCount = model.dependencyConnections.filter(
      (connection) => connection.targetElementId === node.id,
    ).length;
    const outgoingCount = model.dependencyConnections.filter(
      (connection) => connection.sourceElementId === node.id,
    ).length;
    const branchCount =
      node.type === 'or'
        ? typeof node.data.outputCount === 'number'
          ? node.data.outputCount
          : 2
        : 2;
    const { inputCount, outputCount: expectedOutputCount } =
      getLogicalNodePortCounts(
        node.type,
        node.data.isMirrored === true,
        branchCount,
      );
    const outputCount = node.type === 'or' ? branchCount : expectedOutputCount;
    const validationMessages: string[] = [];

    if (incomingCount < inputCount) {
      validationMessages.push(
        `Es fehlen ${inputCount - incomingCount} eingehende Abhängigkeitspfade.`,
      );
    } else if (incomingCount > inputCount) {
      validationMessages.push('Es gibt mehr Eingänge als am Knoten angelegt sind.');
    }
    if (outgoingCount < expectedOutputCount) {
      validationMessages.push(
        `Es fehlen ${expectedOutputCount - outgoingCount} ausgehende Abhängigkeitspfade.`,
      );
    } else if (outgoingCount > expectedOutputCount) {
      validationMessages.push('Es gibt mehr Ausgänge als am Knoten angelegt sind.');
    }

    return {
      ...selectedElement,
      inputCount,
      outputCount,
      incomingCount,
      outgoingCount,
      isComplete: validationMessages.length === 0,
      validationMessages,
    };
  }, [model.dependencyConnections, nodes, selectedElement]);

  return (
    <div className="app">
      <Toolbar
        trashRef={trashRef}
        trashIsActive={trashIsActive}
        placementType={placementType}
        onLogicalToolClick={setPlacementType}
        canUndo={canUndo}
        onUndo={undo}
        onOpenModelTable={openModelTable}
        onImportModelFile={handleImportModelFile}
        onExportModelJson={handleExportModelJson}
        onExportPng={handleExportPng}
        isExportingPng={isExportingPng}
        onSaveNow={saveWorkspaceNow}
        canSaveLocally={isWorkspaceReady && isPersistenceEnabled}
        localSaveStatus={localSaveStatus}
        localSaveError={localSaveError}
      />

      <main className="workspace">
        <ModelCanvas
          nodes={nodes}
          setNodes={setNodes}
          edges={edges}
          setEdges={setEdges}
          model={model}
          setModel={setModel}
          placementType={placementType}
          onPlacementComplete={() => setPlacementType(null)}
          trashRef={trashRef}
          onTrashActiveChange={setTrashIsActive}
          onSelectedElementChange={setSelectedElement}
          onBeforeChange={recordUndo}
          onPngExportReady={registerPngExporter}
        />
      </main>

      {isPropertiesPanelVisible ? (
        <PropertiesPanel
          selectedElement={selectedElementDetails}
          onChange={handleElementChange}
          onArrangeValuePorts={handleValuePortArrangement}
          onToggleVisibility={() => setIsPropertiesPanelVisible(false)}
        />
      ) : (
        <button
          type="button"
          className="properties-panel-reopen"
          aria-label="Eigenschaften einblenden"
          aria-controls="properties-panel"
          aria-expanded={false}
          title="Eigenschaften einblenden"
          onClick={() => setIsPropertiesPanelVisible(true)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      )}
      {isModelTableOpen && (
        <ModelTableDialog nodes={nodes} edges={edges} onClose={closeModelTable} />
      )}
      {modelFileError && (
        <div className="model-file-error" role="alert">
          <span>{modelFileError}</span>
          <button
            type="button"
            aria-label="Meldung schließen"
            onClick={() => setModelFileError(undefined)}
          >
            Schließen
          </button>
        </div>
      )}
      {!isWorkspaceReady && (
        <div className="workspace-loading" role="status">
          Lokale Modelldaten werden geladen…
        </div>
      )}
    </div>
  );
}

export default App;

