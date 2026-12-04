//verbindet die drei Hauptbereiche

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Edge, Node } from '@xyflow/react';
import Toolbar from './components/Toolbar/Toolbar';
import ModelCanvas from './components/Canvas/ModelCanvas';
import PropertiesPanel from './components/PropertiesPanel/PropertiesPanel';
import {
  getLogicalNodeDimensions,
  getLogicalNodePortCounts,
  initialNodes,
  resizeModelNodes,
} from './model';
import type { ModelElementChanges, SelectedModelElement } from './model';
import { createEmptyE3ValueModel } from './types/model';
import type { E3ValueModel } from './types/model';

import './App.css';

type EditorSnapshot = {
  nodes: Node[];
  edges: Edge[];
  model: E3ValueModel;
  selectedElement: SelectedModelElement | null;
};

function App() {
  const trashRef = useRef<HTMLDivElement>(null);
  const [trashIsActive, setTrashIsActive] = useState(false);
  const [selectedElement, setSelectedElement] = useState<SelectedModelElement | null>(null);
  const [nodes, setNodes] = useState<Node[]>(initialNodes);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [placementType, setPlacementType] = useState<'AND Node' | 'OR Node' | null>(null);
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
          const elements = currentModel.elements.map((element) => {
            if (element.id !== id) {
              return element;
            }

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

  const selectedElementDetails = useMemo(() => {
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
        />
      </main>

      <PropertiesPanel
        selectedElement={selectedElementDetails}
        onChange={handleElementChange}
      />
    </div>
  );
}

export default App;

