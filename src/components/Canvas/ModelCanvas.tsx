//zentrale react-flow Zeichenfläche



import {
  createContext,
  useState,
  useCallback,
  useContext,
  useMemo,
  useEffect,
  useRef,
} from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';

import {
  ReactFlow,
  ConnectionMode,
  Background,
  Controls,
  Handle,
  Position,
  addEdge,
  BaseEdge,
  EdgeLabelRenderer,
  getStraightPath,
  NodeResizer,
  getViewportForBounds,
  useReactFlow,
  useUpdateNodeInternals,
} from '@xyflow/react';
import { toBlob } from 'html-to-image';

import type {
  Node,
  NodeProps,
  Edge,
  Connection,
  OnNodesChange,
  OnEdgesChange,
  OnSelectionChangeFunc,
  ReactFlowInstance,
  EdgeProps,
} from '@xyflow/react';

import '@xyflow/react/dist/style.css';
import './ModelCanvas.css';
import {
  ACTIVITY_GAP,
  ACTIVITY_HEIGHT,
  ACTIVITY_TOP_PADDING,
  ACTIVITY_WIDTH,
  CONTAINER_MIN_SIZES,
  MODEL_ELEMENT_DRAG_TYPE,
  STIMULUS_SIZE,
  VALUE_PORT_SIZE,
  getContainerDimensions,
  getLogicalHandleRole,
  getLogicalNodeDimensions,
  getLogicalNodePortCounts,
  getValueInterfaceDefaultSize,
  getValueInterfaceOrientation,
  createLogicalModelElement,
  modelElementLabels,
  modelElementTypes,
  resizeModelNodes,
} from '../../model';
import type { ModelElementType } from '../../model';
import type {
  InterfaceSide,
  PortDirection,
  SelectedModelElement,
} from '../../model';
import type {
  DependencyConnection,
  E3ValueModel,
  ModelElement,
} from '../../types/model';
import {
  isValueActivityLabelPosition,
} from '../../types/model';
import type { ValueActivityLabelPosition } from '../../types/model';

function getPointerPosition(event: MouseEvent | TouchEvent) {
  if ('changedTouches' in event) {
    const touch = event.changedTouches[0];
    return touch ? { x: touch.clientX, y: touch.clientY } : null;
  }

  return { x: event.clientX, y: event.clientY };
}

function isModelElementType(value: string): value is ModelElementType {
  return modelElementTypes.some((type) => type === value);
}

function isInterfaceSide(value: unknown): value is InterfaceSide {
  return value === 'top' || value === 'right' || value === 'bottom' || value === 'left';
}

function isStimulusNode(node: Node | undefined) {
  return node?.type === 'start-stimulus' || node?.type === 'stop-stimulus';
}

function isValueActivityNode(node: Node | undefined): node is Node {
  return (
    node != null &&
    (node.type === undefined || node.type === 'default') &&
    node.data.kind === 'value-activity'
  );
}

function getNodeSize(node: Node) {
  const defaultSize =
    node.type === 'actor'
      ? CONTAINER_MIN_SIZES.actor
      : node.type === 'market-segment'
        ? CONTAINER_MIN_SIZES['market-segment']
        : node.type === 'value-interface'
          ? getValueInterfaceDefaultSize(getValueInterfaceOrientation(node))
          : node.type === 'value-port'
            ? { width: VALUE_PORT_SIZE, height: VALUE_PORT_SIZE }
            : isStimulusNode(node)
              ? { width: STIMULUS_SIZE, height: STIMULUS_SIZE }
              : { width: ACTIVITY_WIDTH, height: ACTIVITY_HEIGHT };

  return {
    width:
      (typeof node.style?.width === 'number' ? node.style.width : undefined) ??
      node.measured?.width ??
      node.width ??
      defaultSize.width,
    height:
      (typeof node.style?.height === 'number' ? node.style.height : undefined) ??
      node.measured?.height ??
      node.height ??
      defaultSize.height,
  };
}

function hasValueInterfaceOverlappingActivityLabel(activity: Node, nodes: Node[]) {
  const activitySize = getNodeSize(activity);
  const labelPosition = isValueActivityLabelPosition(activity.data.labelPosition)
    ? activity.data.labelPosition
    : { x: 0.5, y: 0.5 };
  const labelCenter = {
    x: activitySize.width * labelPosition.x,
    y: activitySize.height * labelPosition.y,
  };
  const labelHeight = 14;

  return nodes.some((node) => {
    if (node.type !== 'value-interface' || node.parentId !== activity.id) {
      return false;
    }

    const interfaceSize = getNodeSize(node);
    return (
      node.position.x <= labelCenter.x &&
      node.position.x + interfaceSize.width >= labelCenter.x &&
      node.position.y < labelCenter.y + labelHeight / 2 &&
      node.position.y + interfaceSize.height > labelCenter.y - labelHeight / 2
    );
  });
}

type ModelConnectionKind =
  | 'default'
  | 'stimulus-interface'
  | 'value-port'
  | 'dependency'
  | 'invalid';
type DependencyHandleType = 'source' | 'target' | 'either';
type DependencyPointClickHandler = (
  nodeId: string,
  handleId: string,
  handleType: DependencyHandleType,
) => void;
type ValueActivityLabelPositionChangeHandler = (
  nodeId: string,
  position: ValueActivityLabelPosition,
) => void;
type PendingDependencyEndpoint = {
  nodeId: string;
  handleId: string;
  handleType: DependencyHandleType;
};
type NodeContextMenu = {
  nodeId: string;
  x: number;
  y: number;
};

const DependencyPointClickContext = createContext<DependencyPointClickHandler | null>(null);
const ValueActivityLabelPositionContext =
  createContext<ValueActivityLabelPositionChangeHandler | null>(null);
const LOGICAL_NODE_Z_INDEX = 10000;

type PortFacing = 'up' | 'right' | 'down' | 'left';

const portHandlePositions: Record<PortFacing, Position> = {
  up: Position.Top,
  right: Position.Right,
  down: Position.Bottom,
  left: Position.Left,
};

const oppositePortFacings: Record<PortFacing, PortFacing> = {
  up: 'down',
  right: 'left',
  down: 'up',
  left: 'right',
};

function getModelConnectionKind(
  connection: Connection | Edge,
  nodes: Node[],
  dependencyConnections: DependencyConnection[],
): ModelConnectionKind {
  const sourceNode = nodes.find((node) => node.id === connection.source);
  const targetNode = nodes.find((node) => node.id === connection.target);
  const involvesSpecialNode =
    isStimulusNode(sourceNode) ||
    isStimulusNode(targetNode) ||
    sourceNode?.type === 'actor' ||
    targetNode?.type === 'actor' ||
    sourceNode?.type === 'market-segment' ||
    targetNode?.type === 'market-segment' ||
    sourceNode?.type === 'value-port' ||
    targetNode?.type === 'value-port' ||
    sourceNode?.type === 'value-interface' ||
    targetNode?.type === 'value-interface' ||
    sourceNode?.type === 'and' ||
    sourceNode?.type === 'or' ||
    targetNode?.type === 'and' ||
    targetNode?.type === 'or' ||
    isValueActivityNode(sourceNode) ||
    isValueActivityNode(targetNode);

  if (
    sourceNode?.type === 'value-port' &&
    targetNode?.type === 'value-port' &&
    sourceNode.id !== targetNode.id &&
    connection.sourceHandle === 'value-port-source' &&
    connection.targetHandle === 'value-port-target'
  ) {
    return 'value-port';
  }

  if (
    isStimulusNode(sourceNode) &&
    targetNode?.type === 'value-interface' &&
    connection.sourceHandle === 'stimulus-source' &&
    (connection.targetHandle === 'interface-dot' ||
      connection.targetHandle === 'dependency-source')
  ) {
    return 'stimulus-interface';
  }

  if (isDependencyParticipant(sourceNode) && isDependencyParticipant(targetNode)) {
    return isValidDependencyConnection(
      connection,
      sourceNode,
      targetNode,
      nodes,
      dependencyConnections,
    )
      ? 'dependency'
      : 'invalid';
  }

  return involvesSpecialNode ? 'invalid' : 'default';
}

function isDependencyParticipant(node: Node | undefined): node is Node {
  return (
    node?.type === 'and' ||
    node?.type === 'or' ||
    isStimulusNode(node) ||
    node?.type === 'value-interface'
  );
}

function isAvailableDependencyHandle(
  node: Node,
  handleId: string | null | undefined,
  endpoint: DependencyHandleType,
  connections: DependencyConnection[],
) {
  let validHandle: boolean;
  if (node.type === 'value-interface') {
    validHandle =
      handleId === 'dependency-source' || handleId === 'interface-dot';
  } else if (node.type === 'and' || node.type === 'or') {
    validHandle =
      getLogicalHandleRole(
        node.type,
        node.data.isMirrored === true,
        typeof node.data.outputCount === 'number' ? node.data.outputCount : 2,
        handleId,
      ) === endpoint;
  } else if (node.type === 'start-stimulus') {
    validHandle = endpoint === 'source' && handleId === 'stimulus-source';
  } else if (node.type === 'stop-stimulus') {
    validHandle = endpoint === 'target' && handleId === 'dependency-target';
  } else {
    validHandle = handleId === null || handleId === undefined;
  }

  if (!validHandle) {
    return false;
  }

  const occupied = connections.some((connection) =>
    node.type === 'value-interface'
      ? connection.sourceElementId === node.id ||
        connection.targetElementId === node.id
      : endpoint === 'source'
        ? connection.sourceElementId === node.id &&
          (connection.sourceHandleId ?? null) === (handleId ?? null)
        : connection.targetElementId === node.id &&
          (connection.targetHandleId ?? null) === (handleId ?? null),
  );
  return !occupied;
}

function isValidDependencyConnection(
  connection: Connection | Edge,
  sourceNode: Node,
  targetNode: Node,
  nodes: Node[],
  dependencyConnections: DependencyConnection[],
) {
  if (
    sourceNode.type === 'value-interface' &&
    targetNode.type === 'value-interface'
  ) {
    return (
      sourceNode.id !== targetNode.id &&
      isAvailableDependencyHandle(
        sourceNode,
        connection.sourceHandle,
        'source',
        dependencyConnections,
      ) &&
      isAvailableDependencyHandle(
        targetNode,
        connection.targetHandle,
        'target',
        dependencyConnections,
      )
    );
  }

  const hasValueInterface =
    sourceNode.type === 'value-interface' || targetNode.type === 'value-interface';
  const hasLogicalNode =
    sourceNode.type === 'and' ||
    sourceNode.type === 'or' ||
    targetNode.type === 'and' ||
    targetNode.type === 'or';
  if (hasValueInterface && !hasLogicalNode) {
    return false;
  }

  const sourceActivity = getContainingValueActivity(sourceNode, nodes);
  const targetActivity = getContainingValueActivity(targetNode, nodes);
  return (
    sourceNode.id !== targetNode.id &&
    sourceActivity != null &&
    sourceActivity.id === targetActivity?.id &&
    isAvailableDependencyHandle(
      sourceNode,
      connection.sourceHandle,
      'source',
      dependencyConnections,
    ) &&
    isAvailableDependencyHandle(
      targetNode,
      connection.targetHandle,
      'target',
      dependencyConnections,
    )
  );
}

function isValuePortConnectionEdge(edge: Edge) {
  return edge.className?.split(/\s+/).includes('value-port-connection') ?? false;
}

function getSelectedValuePortConnection(edge: Edge): SelectedModelElement {
  return {
    id: edge.id,
    type: 'value-port-connection',
    label: '',
    description: '',
    valueObject: typeof edge.label === 'string' ? edge.label : '',
  };
}

function replaceDependencyGraph(
  model: E3ValueModel,
  connections: DependencyConnection[],
  nodeIds: string[],
  elements = model.elements,
) {
  const [graph, ...otherGraphs] = model.dependencyGraphs;
  if (!graph) {
    throw new Error('Das e3-Value-Modell benötigt einen Abhängigkeitsgraphen.');
  }

  return {
    ...model,
    elements,
    dependencyConnections: connections,
    dependencyGraphs: [{ ...graph, nodeIds, connections }, ...otherGraphs],
  };
}

function getDependencyModelElement(
  node: Node,
  nodes: Node[],
  modelElements: ModelElement[],
): ModelElement | null {
  const existing = modelElements.find((element) => element.id === node.id);
  const position = getAbsolutePosition(node, nodes);
  const name = typeof node.data.label === 'string' ? node.data.label : '';
  const description =
    typeof node.data.description === 'string' ? node.data.description : '';
  const base = { id: node.id, name, description, position };

  if (node.type === 'and') {
    return {
      ...base,
      type: 'and',
      germanName: 'UND-Verknüpfung',
      englishName: 'AND',
      graphic: 'andConnector',
      isMirrored: node.data.isMirrored === true,
    };
  }
  if (node.type === 'or') {
    return {
      ...base,
      type: 'or',
      germanName: 'ODER-Verknüpfung',
      englishName: 'OR',
      graphic: 'orTree',
      outputCount:
        typeof node.data.outputCount === 'number' ? Math.max(2, node.data.outputCount) : 2,
      isMirrored: node.data.isMirrored === true,
    };
  }
  if (node.type === 'actor') {
    return {
      ...base,
      type: 'actor',
      germanName: 'Akteur',
      englishName: 'Actor',
      graphic: 'rectangle',
      isEconomicallyIndependent:
        existing?.type === 'actor' ? existing.isEconomicallyIndependent : false,
      economicGoal: existing?.type === 'actor' ? existing.economicGoal : '',
    };
  }
  if (node.type === 'market-segment') {
    return {
      ...base,
      type: 'marketSegment',
      germanName: 'Marktsegment',
      englishName: 'Market Segment',
      graphic: 'roundedRectangle',
      memberActorIds:
        existing?.type === 'marketSegment' ? existing.memberActorIds : [],
      selectionCriteria:
        existing?.type === 'marketSegment' ? existing.selectionCriteria : undefined,
    };
  }
  if (node.type === 'value-interface' && node.parentId) {
    const parent = nodes.find((candidate) => candidate.id === node.parentId);
    if (!parent || !isValueActivityNode(parent)) {
      return null;
    }

    return {
      ...base,
      type: 'valueInterface',
      germanName: 'Wertschnittstelle',
      englishName: 'Value Interface',
      graphic: 'roundedOval',
      owner: { ownerType: 'valueActivity', ownerId: parent.id },
      portIds: existing?.type === 'valueInterface' ? existing.portIds : [],
      orientation: getValueInterfaceOrientation(node),
    };
  }
  if (
    (node.type === undefined || node.type === 'default') &&
    node.data.kind === 'value-activity' &&
    node.parentId
  ) {
    const parent = nodes.find((candidate) => candidate.id === node.parentId);
    if (parent?.type !== 'actor' && parent?.type !== 'market-segment') {
      return null;
    }

    return {
      ...base,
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
  if (node.type === 'start-stimulus') {
    return {
      ...base,
      type: 'startStimulus',
      germanName: 'Startstimulus',
      englishName: 'Start Stimulus',
      graphic: 'redCircle',
    };
  }
  if (node.type === 'stop-stimulus') {
    return {
      ...base,
      type: 'stopStimulus',
      germanName: 'Stopp-Stimulus',
      englishName: 'Stop Stimulus',
      graphic: 'redDoubleCircle',
    };
  }
  return null;
}

function upsertDependencyModelElements(
  model: E3ValueModel,
  nodes: Node[],
  nodeIds: string[],
) {
  const elements = [...model.elements];
  nodeIds.forEach((id) => {
    const node = nodes.find((candidate) => candidate.id === id);
    const element = node ? getDependencyModelElement(node, nodes, elements) : null;
    if (!element) {
      return;
    }

    const existingIndex = elements.findIndex((candidate) => candidate.id === id);
    if (existingIndex < 0) {
      elements.push(element);
    } else {
      elements[existingIndex] = element;
    }
  });
  return elements;
}

function createLogicalFlowNode(
  elementType: 'AND Node' | 'OR Node',
  position: { x: number; y: number },
  activity: Node,
  activityBounds: ReturnType<typeof getNodeBounds>,
) {
  const type = elementType === 'AND Node' ? 'and' : 'or';
  const id = `${type}-${crypto.randomUUID()}`;
  const portCount = 2;
  const dimensions = getLogicalNodeDimensions(portCount);
  const localPosition = {
    x: Math.max(
      0,
      Math.min(
        position.x - activityBounds.position.x - dimensions.width / 2,
        activityBounds.width - dimensions.width,
      ),
    ),
    y: Math.max(
      0,
      Math.min(
        position.y - activityBounds.position.y - dimensions.height / 2,
        activityBounds.height - dimensions.height,
      ),
    ),
  };
  const absolutePosition = {
    x: activityBounds.position.x + localPosition.x,
    y: activityBounds.position.y + localPosition.y,
  };
  const modelElement = createLogicalModelElement(type, id, absolutePosition);
  const node: Node = {
    id,
    type,
    position: localPosition,
    parentId: activity.id,
    extent: 'parent',
    zIndex: LOGICAL_NODE_Z_INDEX,
    style: dimensions,
    data: {
      label: modelElement.name,
      description: '',
      kind: type,
      ...(type === 'and'
        ? {
            outputCount: 1,
            isMirrored:
              'isMirrored' in modelElement && modelElement.isMirrored === true,
          }
        : {
            inputCount: 1,
            outputCount: portCount,
            isMirrored:
              'isMirrored' in modelElement && modelElement.isMirrored === true,
          }),
    },
  };
  return { node, modelElement };
}

function getAbsolutePosition(node: Node, nodes: Node[]) {
  const position = { ...node.position };
  let parentId = node.parentId;

  while (parentId) {
    const parent = nodes.find((candidate) => candidate.id === parentId);
    if (!parent) {
      break;
    }

    position.x += parent.position.x;
    position.y += parent.position.y;
    parentId = parent.parentId;
  }

  return position;
}

function getNodeBounds(node: Node, nodes: Node[]) {
  return {
    position: getAbsolutePosition(node, nodes),
    ...getNodeSize(node),
  };
}

type ValuePortLabelPosition = {
  x: number;
  y: number;
  angle: number;
};

type LabelBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

type PlacedValuePortLabel = {
  id: string;
  bounds: LabelBounds;
  boundsWidth: number;
  boundsHeight: number;
  onSegmentPositions: ValuePortLabelPosition[];
};

function isValuePortLabelPosition(value: unknown): value is ValuePortLabelPosition {
  return (
    typeof value === 'object' &&
    value !== null &&
    'x' in value &&
    typeof value.x === 'number' &&
    'y' in value &&
    typeof value.y === 'number' &&
    'angle' in value &&
    typeof value.angle === 'number'
  );
}

function getReadableEdgeAngle(angle: number) {
  return angle > 90 ? angle - 180 : angle < -90 ? angle + 180 : angle;
}

function getLabelBounds(
  position: ValuePortLabelPosition,
  width: number,
  height: number,
): LabelBounds {
  return {
    left: position.x - width / 2,
    top: position.y - height / 2,
    right: position.x + width / 2,
    bottom: position.y + height / 2,
  };
}

function labelsOverlap(first: LabelBounds, second: LabelBounds, gap: number) {
  return (
    first.left < second.right + gap &&
    first.right + gap > second.left &&
    first.top < second.bottom + gap &&
    first.bottom + gap > second.top
  );
}

function layoutValuePortConnectionLabels(edges: Edge[], nodes: Node[]) {
  const labeledEdges = edges
    .filter(
      (edge) =>
        isValuePortConnectionEdge(edge) &&
        typeof edge.label === 'string' &&
        edge.label.trim() !== '',
    )
    .sort((first, second) => first.id.localeCompare(second.id));
  const placedLabels: PlacedValuePortLabel[] = [];
  const labelPositions = new Map<string, ValuePortLabelPosition>();
  const gap = 8;
  const labelWidths = labeledEdges.flatMap((edge) =>
    typeof edge.label === 'string'
      ? [Math.max(24, Array.from(edge.label).length * 8.5 + 12)]
      : [],
  );
  const step = Math.max(24, ...labelWidths) + gap;
  const segmentFractions = [0.5, 0, 1, 0.25, 0.75, 0.125, 0.875, 0.375, 0.625];

  labeledEdges.forEach((edge) => {
    const sourceNode = nodes.find((node) => node.id === edge.source);
    const targetNode = nodes.find((node) => node.id === edge.target);
    if (!sourceNode || !targetNode || typeof edge.label !== 'string') {
      return;
    }

    const sourcePoint = getValuePortConnectionPoint(sourceNode, nodes, 'source');
    const targetPoint = getValuePortConnectionPoint(targetNode, nodes, 'target');
    if (!sourcePoint || !targetPoint) {
      return;
    }

    const { x: sourceX, y: sourceY } = sourcePoint;
    const { x: targetX, y: targetY } = targetPoint;
    const deltaX = targetX - sourceX;
    const deltaY = targetY - sourceY;
    const length = Math.hypot(deltaX, deltaY);
    if (length === 0) {
      return;
    }

    const angle = getReadableEdgeAngle((Math.atan2(deltaY, deltaX) * 180) / Math.PI);
    const angleRadians = (angle * Math.PI) / 180;
    const labelWidth = Math.max(24, Array.from(edge.label).length * 8.5 + 12);
    const labelHeight = 20;
    const boundsWidth =
      Math.abs(Math.cos(angleRadians)) * labelWidth +
      Math.abs(Math.sin(angleRadians)) * labelHeight;
    const boundsHeight =
      Math.abs(Math.sin(angleRadians)) * labelWidth +
      Math.abs(Math.cos(angleRadians)) * labelHeight;
    let normalX = -Math.sin(angleRadians);
    let normalY = Math.cos(angleRadians);
    const shouldFlipNormal =
      Math.abs(normalY) < 0.001 ? normalX > 0 : normalY > 0;
    if (shouldFlipNormal) {
      normalX = -normalX;
      normalY = -normalY;
    }
    const labelOffset = labelHeight / 2 + 4;
    const makePosition = (fraction: number): ValuePortLabelPosition => ({
      x: sourceX + deltaX * fraction + normalX * labelOffset,
      y: sourceY + deltaY * fraction + normalY * labelOffset,
      angle,
    });
    const onSegmentPositions = segmentFractions.map(makePosition);
    const isAvailable = (position: ValuePortLabelPosition, occupied: LabelBounds[]) => {
      const bounds = getLabelBounds(position, boundsWidth, boundsHeight);
      return !occupied.some((otherBounds) => labelsOverlap(bounds, otherBounds, gap));
    };
    let position = onSegmentPositions.find((candidate) =>
      isAvailable(candidate, placedLabels.map((placed) => placed.bounds)),
    );

    if (!position) {
      for (let index = placedLabels.length - 1; index >= 0 && !position; index -= 1) {
        const previous = placedLabels[index];
        const otherBounds = placedLabels
          .filter((_, placedIndex) => placedIndex !== index)
          .map((placed) => placed.bounds);

        for (const previousPosition of previous.onSegmentPositions) {
          const previousBounds = getLabelBounds(
            previousPosition,
            previous.boundsWidth,
            previous.boundsHeight,
          );
          if (!isAvailable(previousPosition, otherBounds)) {
            continue;
          }

          const currentPosition = onSegmentPositions.find((candidate) =>
            isAvailable(candidate, [...otherBounds, previousBounds]),
          );
          if (currentPosition) {
            previous.bounds = previousBounds;
            labelPositions.set(previous.id, previousPosition);
            position = currentPosition;
            break;
          }
        }
      }
    }

    if (!position) {
      const center = makePosition(0.5);
      for (let index = 0; index <= labeledEdges.length + 10; index += 1) {
        const offsets = index === 0 ? [0] : [index * step, -index * step];
        const offsetPosition = offsets
          .map((offset) => ({
            x: center.x + (deltaX / length) * offset,
            y: center.y + (deltaY / length) * offset,
            angle,
          }))
          .find((candidate) =>
            isAvailable(candidate, placedLabels.map((placed) => placed.bounds)),
          );
        if (offsetPosition) {
          position = offsetPosition;
          break;
        }
      }
    }

    if (position) {
      const bounds = getLabelBounds(position, boundsWidth, boundsHeight);
      labelPositions.set(edge.id, position);
      placedLabels.push({
        id: edge.id,
        bounds,
        boundsWidth,
        boundsHeight,
        onSegmentPositions,
      });
    }
  });

  return edges.map((edge) => {
    const labelPosition = labelPositions.get(edge.id);
    if (!isValuePortConnectionEdge(edge)) {
      return edge;
    }

    const renderEdge = { ...edge, type: 'valuePortConnection' };
    return labelPosition
      ? {
          ...renderEdge,
          data: {
            ...edge.data,
            valuePortConnectionLabelPosition: labelPosition,
          },
        }
      : renderEdge;
  });
}

function ValuePortConnectionEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  label,
  data,
  style,
  markerStart,
  markerEnd,
  interactionWidth,
}: EdgeProps) {
  const [path, defaultLabelX, defaultLabelY] = getStraightPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
  });
  const labelPosition = isValuePortLabelPosition(
    data?.valuePortConnectionLabelPosition,
  )
    ? data.valuePortConnectionLabelPosition
    : {
        x: defaultLabelX,
        y: defaultLabelY,
        angle: getReadableEdgeAngle(
          (Math.atan2(targetY - sourceY, targetX - sourceX) * 180) / Math.PI,
        ),
      };

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={style}
        markerStart={markerStart}
        markerEnd={markerEnd}
        interactionWidth={interactionWidth}
      />
      {typeof label === 'string' && label.trim() !== '' && (
        <EdgeLabelRenderer>
          <div
            className="value-port-connection__label"
            style={{
              transform: `translate(-50%, -50%) translate(${labelPosition.x}px, ${labelPosition.y}px) rotate(${labelPosition.angle}deg)`,
            }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

function getNearestStimulusBoundaryPoint(
  anchorX: number,
  anchorY: number,
  width: number,
  height: number,
  anchorSide: 'left' | 'right',
  towardX: number,
  towardY: number,
) {
  const centerX = anchorX + (anchorSide === 'left' ? width / 2 : -width / 2);
  const offsetX = towardX - centerX;
  const offsetY = towardY - anchorY;
  const radiusX = width / 2;
  const radiusY = height / 2;
  const normalizedDistance = Math.sqrt(
    (offsetX * offsetX) / (radiusX * radiusX) +
      (offsetY * offsetY) / (radiusY * radiusY),
  );

  return normalizedDistance > 0
    ? {
        x: centerX + offsetX / normalizedDistance,
        y: anchorY + offsetY / normalizedDistance,
      }
    : { x: anchorX, y: anchorY };
}

function StimulusConnectionEdge({
  id,
  source,
  sourceX,
  sourceY,
  target,
  targetX,
  targetY,
  style,
  markerStart,
  markerEnd,
  interactionWidth,
}: EdgeProps) {
  const { getNode } = useReactFlow();
  const sourceNode = getNode(source);
  const targetNode = getNode(target);
  let edgeSourceX = sourceX;
  let edgeSourceY = sourceY;
  let edgeTargetX = targetX;
  let edgeTargetY = targetY;

  if (sourceNode?.type === 'stop-stimulus') {
    const point = getNearestStimulusBoundaryPoint(
      sourceX,
      sourceY,
      getNodeSize(sourceNode).width,
      getNodeSize(sourceNode).height,
      'right',
      targetX,
      targetY,
    );
    edgeSourceX = point.x;
    edgeSourceY = point.y;
  }

  if (targetNode?.type === 'stop-stimulus') {
    const { width, height } = getNodeSize(targetNode);
    const point = getNearestStimulusBoundaryPoint(
      targetX,
      targetY,
      width,
      height,
      'left',
      edgeSourceX,
      edgeSourceY,
    );
    edgeTargetX = point.x;
    edgeTargetY = point.y;
  }

  const [path] = getStraightPath({
    sourceX: edgeSourceX,
    sourceY: edgeSourceY,
    targetX: edgeTargetX,
    targetY: edgeTargetY,
  });

  return (
    <BaseEdge
      id={id}
      path={path}
      style={style}
      markerStart={markerStart}
      markerEnd={markerEnd}
      interactionWidth={interactionWidth}
    />
  );
}

function findNodeAtPosition(
  nodes: Node[],
  position: { x: number; y: number },
  isTarget: (node: Node) => boolean,
) {
  const candidates = nodes
    .filter(isTarget)
    .map((node) => ({ node, bounds: getNodeBounds(node, nodes) }))
    .filter(
      ({ bounds }) =>
        position.x >= bounds.position.x &&
        position.x <= bounds.position.x + bounds.width &&
        position.y >= bounds.position.y &&
        position.y <= bounds.position.y + bounds.height,
    )
    .sort(
      (first, second) =>
        first.bounds.width * first.bounds.height -
        second.bounds.width * second.bounds.height,
    );

  return candidates[0];
}

function getContainingValueActivity(node: Node, nodes: Node[]) {
  if (node.type === 'value-interface') {
    const parent = nodes.find((candidate) => candidate.id === node.parentId);
    return parent && isValueActivityNode(parent) ? parent : undefined;
  }

  const bounds = getNodeBounds(node, nodes);
  return findNodeAtPosition(
    nodes,
    {
      x: bounds.position.x + bounds.width / 2,
      y: bounds.position.y + bounds.height / 2,
    },
    isValueActivityNode,
  )?.node;
}

function getNearestSide(
  bounds: { position: { x: number; y: number }; width: number; height: number },
  position: { x: number; y: number },
): InterfaceSide {
  const sides: Array<{ side: InterfaceSide; distance: number }> = [
    { side: 'top', distance: Math.abs(position.y - bounds.position.y) },
    { side: 'right', distance: Math.abs(position.x - (bounds.position.x + bounds.width)) },
    { side: 'bottom', distance: Math.abs(position.y - (bounds.position.y + bounds.height)) },
    { side: 'left', distance: Math.abs(position.x - bounds.position.x) },
  ];

  return sides.reduce((nearest, current) =>
    current.distance < nearest.distance ? current : nearest,
  ).side;
}

function getSideAnchor(
  side: InterfaceSide,
  bounds: { position: { x: number; y: number }; width: number; height: number },
  position: { x: number; y: number },
) {
  const anchor =
    side === 'top' || side === 'bottom'
      ? (position.x - bounds.position.x) / bounds.width
      : (position.y - bounds.position.y) / bounds.height;

  return Math.max(0, Math.min(1, anchor));
}

function getInterfaceAnchor(node: Node, host: Node) {
  const side = node.data.side;
  if (!isInterfaceSide(side)) {
    return undefined;
  }

  const nodeSize = getNodeSize(node);
  const hostSize = getNodeSize(host);
  const anchor =
    side === 'top' || side === 'bottom'
      ? (node.position.x + nodeSize.width / 2) / hostSize.width
      : (node.position.y + nodeSize.height / 2) / hostSize.height;

  return Math.max(0, Math.min(1, anchor));
}

function getPortFacing(side: InterfaceSide, direction: PortDirection): PortFacing {
  const inward: Record<InterfaceSide, PortFacing> = {
    top: 'down',
    right: 'left',
    bottom: 'up',
    left: 'right',
  };
  const outward: Record<InterfaceSide, PortFacing> = {
    top: 'up',
    right: 'right',
    bottom: 'down',
    left: 'left',
  };

  return direction === 'toward' ? inward[side] : outward[side];
}

function getValuePortConnectionPoint(
  node: Node,
  nodes: Node[],
  handleType: 'source' | 'target',
) {
  const { hostSide, direction } = node.data;
  if (
    node.type !== 'value-port' ||
    !isInterfaceSide(hostSide) ||
    (direction !== 'toward' && direction !== 'away')
  ) {
    return null;
  }

  const bounds = getNodeBounds(node, nodes);
  const facing = getPortFacing(hostSide, direction);
  const endpointFacing =
    handleType === 'source' ? facing : oppositePortFacings[facing];

  switch (endpointFacing) {
    case 'up':
      return { x: bounds.position.x + bounds.width / 2, y: bounds.position.y };
    case 'right':
      return {
        x: bounds.position.x + bounds.width,
        y: bounds.position.y + bounds.height / 2,
      };
    case 'down':
      return {
        x: bounds.position.x + bounds.width / 2,
        y: bounds.position.y + bounds.height,
      };
    case 'left':
      return { x: bounds.position.x, y: bounds.position.y + bounds.height / 2 };
  }
}

type ActorFlowNode = Node<{ label: string }, 'actor'>;

type ModelCanvasProps = {
  nodes: Node[];
  setNodes: Dispatch<SetStateAction<Node[]>>;
  edges: Edge[];
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  model: E3ValueModel;
  setModel: Dispatch<SetStateAction<E3ValueModel>>;
  placementType: 'AND Node' | 'OR Node' | null;
  onPlacementComplete: () => void;
  trashRef: RefObject<HTMLDivElement | null>;
  onTrashActiveChange: (isActive: boolean) => void;
  onSelectedElementChange: (element: SelectedModelElement | null) => void;
  onBeforeChange: () => void;
  onPngExportReady: (exporter: (() => Promise<void>) | null) => void;
};

type ResizableNodeProps = {
  id: string;
  selected: boolean;
  minWidth: number;
  minHeight: number;
};

type LogicalNodeData = {
  label: string;
  description: string;
  kind: 'and' | 'or';
  outputCount?: number;
  isMirrored?: boolean;
};

type LogicalFlowNode = Node<LogicalNodeData, 'and' | 'or'>;

function ModelNodeResizer({ id, selected, minWidth, minHeight }: ResizableNodeProps) {
  return (
    <NodeResizer
      nodeId={id}
      isVisible={selected}
      minWidth={minWidth}
      minHeight={minHeight}
      keepAspectRatio={false}
      handleClassName="model-node-resize-handle"
    />
  );
}

function ActorNode({ id, data, selected }: NodeProps<ActorFlowNode>) {
  return (
    <>
      <ModelNodeResizer
        id={id}
        selected={selected}
        minWidth={CONTAINER_MIN_SIZES.actor.width}
        minHeight={CONTAINER_MIN_SIZES.actor.height}
      />
      <div className="actor-node">
        <span className="actor-node__label">{data.label}</span>
        <Handle
          type="target"
          position={Position.Left}
          className="dependency-node-handle"
        />
        <Handle
          type="source"
          position={Position.Right}
          className="dependency-node-handle"
        />
      </div>
    </>
  );
}

type MarketSegmentFlowNode = Node<{ label: string }, 'market-segment'>;

function MarketSegmentNode({ id, data, selected }: NodeProps<MarketSegmentFlowNode>) {
  return (
    <>
      <ModelNodeResizer
        id={id}
        selected={selected}
        minWidth={CONTAINER_MIN_SIZES['market-segment'].width}
        minHeight={CONTAINER_MIN_SIZES['market-segment'].height}
      />
      <div className="market-segment-node">
        <div
          className="market-segment-node__rectangle market-segment-node__rectangle--back"
          aria-hidden="true"
        />
        <div
          className="market-segment-node__rectangle market-segment-node__rectangle--middle"
          aria-hidden="true"
        />
        <div className="market-segment-node__rectangle market-segment-node__rectangle--front">
          {data.label}
        </div>
        <Handle
          type="target"
          position={Position.Left}
          className="dependency-node-handle"
        />
        <Handle
          type="source"
          position={Position.Right}
          className="dependency-node-handle"
        />
      </div>
    </>
  );
}

type ValueInterfaceFlowNode = Node<
  { label: string; side: InterfaceSide; orientation?: 'vertical' | 'horizontal' },
  'value-interface'
>;

function ValueInterfaceNode({ id, data, selected }: NodeProps<ValueInterfaceFlowNode>) {
  const onDependencyPointClick = useContext(DependencyPointClickContext);
  const dotPosition: Record<InterfaceSide, Position> = {
    top: Position.Bottom,
    right: Position.Left,
    bottom: Position.Top,
    left: Position.Right,
  };

  return (
    <>
      <ModelNodeResizer
        id={id}
        selected={selected}
        minWidth={VALUE_PORT_SIZE + 8}
        minHeight={32}
      />
      <div
        className={`value-interface-node value-interface-node--${data.side}`}
        onPointerDownCapture={(event) => {
          if (
            event.button === 0 &&
            event.target instanceof HTMLElement &&
            event.target.closest(
              '.value-interface-node__handle:not(.value-interface-node__dependency-source-handle)',
            )
          ) {
            onDependencyPointClick?.(id, 'interface-dot', 'either');
          }
        }}
      >
        <div className="value-interface-node__oval" />
        <div className="value-interface-node__dot" />
        <Handle
          id="interface-dot"
          type="target"
          position={dotPosition[data.side]}
          className="value-interface-node__handle"
          aria-label="Abhängigkeitspunkt der Wertschnittstelle"
        />
        <Handle
          id="dependency-source"
          type="source"
          position={dotPosition[data.side]}
          className="value-interface-node__handle value-interface-node__dependency-source-handle"
        />
      </div>
    </>
  );
}

type StimulusFlowNode = Node<
  { label: string; kind: 'start-stimulus' | 'stop-stimulus' },
  'start-stimulus' | 'stop-stimulus'
>;

function StimulusNode({ id, data, selected }: NodeProps<StimulusFlowNode>) {
  const onDependencyPointClick = useContext(DependencyPointClickContext);

  return (
    <>
      <ModelNodeResizer id={id} selected={selected} minWidth={8} minHeight={8} />
      <div
        className={`stimulus-node stimulus-node--${data.kind}`}
        aria-label={data.label}
      >
        <Handle
          id="stimulus-source"
          type="source"
          position={Position.Right}
          className={`stimulus-node__handle${
            data.kind === 'stop-stimulus' ? ' stimulus-node__handle--visible' : ''
          }`}
          aria-label={
            data.kind === 'stop-stimulus'
              ? 'Verbindungspunkt des Stopp-Stimulus'
              : undefined
          }
          onClick={
            data.kind === 'start-stimulus'
              ? () => onDependencyPointClick?.(id, 'stimulus-source', 'source')
              : undefined
          }
        />
        {data.kind === 'stop-stimulus' && (
          <Handle
            id="dependency-target"
            type="target"
            position={Position.Left}
            className="stimulus-node__dependency-handle"
            aria-label="Abhängigkeitspfad am Stopp-Stimulus ablegen"
            onClick={() =>
              onDependencyPointClick?.(id, 'dependency-target', 'target')
            }
          />
        )}
      </div>
    </>
  );
}

type ValuePortFlowNode = Node<
  { label: string; hostSide: InterfaceSide; direction: PortDirection },
  'value-port'
>;

function ValuePortNode({ id, data, selected }: NodeProps<ValuePortFlowNode>) {
  const facing = getPortFacing(data.hostSide, data.direction);
  const updateNodeInternals = useUpdateNodeInternals();
  useEffect(() => {
    updateNodeInternals(id);
  }, [facing, id, updateNodeInternals]);

  return (
    <>
      <ModelNodeResizer id={id} selected={selected} minWidth={6} minHeight={6} />
      <div className="value-port-node-wrapper">
        <div
          className={`value-port-node value-port-node--${facing}`}
          aria-label={`Wertport, Spitze ${facing === 'up' ? 'nach oben' : facing === 'right' ? 'nach rechts' : facing === 'down' ? 'nach unten' : 'nach links'}`}
        />
        <Handle
          id="value-port-source"
          type="source"
          position={portHandlePositions[facing]}
          className="value-port-node__handle value-port-node__handle--source"
          aria-label="Verbindung von diesem Wertport ziehen"
        />
        <Handle
          id="value-port-target"
          type="target"
          position={portHandlePositions[oppositePortFacings[facing]]}
          className="value-port-node__handle value-port-node__handle--target"
          aria-label="Verbindung an diesem Wertport ablegen"
        />
      </div>
    </>
  );
}

type DefaultFlowNode = Node<Record<string, unknown>, 'default'>;

function DefaultModelNode({ id, data, selected }: NodeProps<DefaultFlowNode>) {
  const isValueActivity = data.kind === 'value-activity';
  const labelAtBottom = data.labelAtBottom === true;
  const onLabelPositionChange = useContext(ValueActivityLabelPositionContext);
  const labelDragRef = useRef<{
    pointerId: number;
    nodeElement: HTMLElement;
    startClientX: number;
    startClientY: number;
    startCenterX: number;
    startCenterY: number;
    position: ValueActivityLabelPosition;
    moved: boolean;
  } | null>(null);
  const [previewLabelPosition, setPreviewLabelPosition] =
    useState<ValueActivityLabelPosition | null>(null);
  const storedLabelPosition = isValueActivityLabelPosition(data.labelPosition)
    ? data.labelPosition
    : null;
  const labelPosition =
    previewLabelPosition ??
    (labelAtBottom
      ? { x: 0.5, y: 0.68 }
      : storedLabelPosition ?? { x: 0.5, y: 0.5 });
  const label = typeof data.label === 'string' ? data.label : '';

  const onLabelPointerDown = (event: React.PointerEvent<HTMLSpanElement>) => {
    if (!isValueActivity || event.button !== 0) {
      return;
    }

    const nodeElement = event.currentTarget.closest('.react-flow__node');
    if (!(nodeElement instanceof HTMLElement)) {
      return;
    }

    const nodeBounds = nodeElement.getBoundingClientRect();
    const labelBounds = event.currentTarget.getBoundingClientRect();
    labelDragRef.current = {
      pointerId: event.pointerId,
      nodeElement,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startCenterX: labelBounds.left + labelBounds.width / 2,
      startCenterY: labelBounds.top + labelBounds.height / 2,
      position: {
        x:
          (labelBounds.left + labelBounds.width / 2 - nodeBounds.left) /
          nodeBounds.width,
        y:
          (labelBounds.top + labelBounds.height / 2 - nodeBounds.top) /
          nodeBounds.height,
      },
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  };

  const onLabelPointerMove = (event: React.PointerEvent<HTMLSpanElement>) => {
    const drag = labelDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    const nodeBounds = drag.nodeElement.getBoundingClientRect();
    const labelBounds = event.currentTarget.getBoundingClientRect();
    if (nodeBounds.width <= 0 || nodeBounds.height <= 0) {
      return;
    }

    const deltaX = event.clientX - drag.startClientX;
    const deltaY = event.clientY - drag.startClientY;
    const minCenterX = nodeBounds.left + labelBounds.width / 2 + 4;
    const maxCenterX = nodeBounds.right - labelBounds.width / 2 - 4;
    const minCenterY = nodeBounds.top + labelBounds.height / 2 + 4;
    const maxCenterY = nodeBounds.bottom - labelBounds.height / 2 - 4;
    const centerX =
      minCenterX <= maxCenterX
        ? Math.max(minCenterX, Math.min(maxCenterX, drag.startCenterX + deltaX))
        : nodeBounds.left + nodeBounds.width / 2;
    const centerY =
      minCenterY <= maxCenterY
        ? Math.max(minCenterY, Math.min(maxCenterY, drag.startCenterY + deltaY))
        : nodeBounds.top + nodeBounds.height / 2;
    const position = {
      x: (centerX - nodeBounds.left) / nodeBounds.width,
      y: (centerY - nodeBounds.top) / nodeBounds.height,
    };

    drag.position = position;
    drag.moved ||= deltaX * deltaX + deltaY * deltaY > 9;
    setPreviewLabelPosition(position);
    event.preventDefault();
    event.stopPropagation();
  };

  const finishLabelDrag = (
    event: React.PointerEvent<HTMLSpanElement>,
    shouldCommit: boolean,
  ) => {
    const drag = labelDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    labelDragRef.current = null;
    if (shouldCommit && drag.moved) {
      onLabelPositionChange?.(id, drag.position);
    }
    setPreviewLabelPosition(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    event.stopPropagation();
  };

  return (
    <>
      <ModelNodeResizer id={id} selected={selected} minWidth={60} minHeight={24} />
      {isValueActivity ? (
        <>
          <span className="value-activity-node__label-measure" aria-hidden="true">
            {label}
          </span>
          <span
            className="value-activity-node__label nodrag nopan"
            title="Beschriftung innerhalb der Wertaktivität verschieben"
            style={{
              left: `${labelPosition.x * 100}%`,
              top: `${labelPosition.y * 100}%`,
            }}
            onPointerDown={onLabelPointerDown}
            onPointerMove={onLabelPointerMove}
            onPointerUp={(event) => finishLabelDrag(event, true)}
            onPointerCancel={(event) => finishLabelDrag(event, false)}
          >
            {label}
          </span>
        </>
      ) : (
        label
      )}
      <Handle
        type="target"
        position={Position.Top}
        className="dependency-node-handle"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        className="dependency-node-handle"
      />
    </>
  );
}

function getLogicalPortPositions(count: number, height: number) {
  const firstPosition = 6;
  const lastPosition = height - firstPosition;
  return Array.from(
    { length: Math.max(2, Math.floor(count)) },
    (_, index) =>
      firstPosition +
      ((lastPosition - firstPosition) * index) / (Math.max(2, Math.floor(count)) - 1),
  );
}

function LogicalAndNode({ id, data }: NodeProps<LogicalFlowNode>) {
  const onDependencyPointClick = useContext(DependencyPointClickContext);
  const isMirrored = data.isMirrored === true;
  const { inputCount, outputCount } = getLogicalNodePortCounts('and', isMirrored);
  const dimensions = getLogicalNodeDimensions(Math.max(inputCount, outputCount));
  const portPositions = getLogicalPortPositions(
    Math.max(inputCount, outputCount),
    dimensions.height,
  );
  const centerY = dimensions.height / 2;
  const separatorX = dimensions.width / 2;
  const inputPositions = isMirrored ? [centerY] : portPositions;
  const outputPositions = isMirrored ? portPositions : [centerY];
  const updateNodeInternals = useUpdateNodeInternals();

  useEffect(() => {
    updateNodeInternals(id);
  }, [id, isMirrored, updateNodeInternals]);

  return (
    <div
      className="logical-node logical-node--and"
      style={{ width: dimensions.width, height: dimensions.height }}
      aria-label={`AND-Knoten mit ${inputCount} ${
        inputCount === 1 ? 'Eingang' : 'Eingängen'
      } und ${outputCount} ${outputCount === 1 ? 'Ausgang' : 'Ausgängen'}`}
    >
      <svg
        className="logical-node__symbol"
        width={dimensions.width}
        height={dimensions.height}
        aria-hidden="true"
      >
        <line x1={separatorX} y1="0" x2={separatorX} y2={dimensions.height} />
        {inputPositions.map((y, index) => (
          <circle key={`input-${index}`} cx="0" cy={y} r="3.5" />
        ))}
        {outputPositions.map((y, index) => (
          <circle key={`output-${index}`} cx={dimensions.width} cy={y} r="3.5" />
        ))}
      </svg>
      {inputPositions.map((y, index) => (
        <Handle
          key={`input-${index}`}
          id={`input-${index}`}
          type="target"
          position={Position.Left}
          className="logical-node__handle"
          style={{ top: y, left: 0 }}
          aria-label={`AND-Eingang ${index + 1}`}
          onClick={() =>
            onDependencyPointClick?.(id, `input-${index}`, 'target')
          }
        />
      ))}
      {outputPositions.map((y, index) => (
        <Handle
          key={`output-${index}`}
          id={`output-${index}`}
          type="source"
          position={Position.Right}
          className="logical-node__handle"
          style={{ top: y, right: 0 }}
          aria-label={
            outputCount === 1 ? 'AND-Ausgang' : `AND-Ausgang ${index + 1}`
          }
          onClick={() =>
            onDependencyPointClick?.(id, `output-${index}`, 'source')
          }
        />
      ))}
    </div>
  );
}

function LogicalOrNode({ id, data }: NodeProps<LogicalFlowNode>) {
  const onDependencyPointClick = useContext(DependencyPointClickContext);
  const branchCount = Math.max(2, Math.floor(data.outputCount ?? 2));
  const isMirrored = data.isMirrored === true;
  const { inputCount, outputCount } = getLogicalNodePortCounts(
    'or',
    isMirrored,
    branchCount,
  );
  const dimensions = getLogicalNodeDimensions(branchCount);
  const branchPositions = getLogicalPortPositions(branchCount, dimensions.height);
  const centerY = dimensions.height / 2;
  const inputPositions = isMirrored ? branchPositions : [centerY];
  const outputPositions = isMirrored ? [centerY] : branchPositions;
  const inputX = 0;
  const outputX = dimensions.width;
  const branchX = dimensions.width * (isMirrored ? 0.6 : 0.4);
  const updateNodeInternals = useUpdateNodeInternals();

  useEffect(() => {
    updateNodeInternals(id);
  }, [id, branchCount, isMirrored, updateNodeInternals]);

  return (
    <div
      className="logical-node logical-node--or"
      style={{ width: dimensions.width, height: dimensions.height }}
      aria-label={`OR-Knoten mit ${inputCount} ${
        inputCount === 1 ? 'Eingang' : 'Eingängen'
      } und ${outputCount} ${outputCount === 1 ? 'Ausgang' : 'Ausgängen'}`}
    >
      <svg
        className="logical-node__symbol"
        width={dimensions.width}
        height={dimensions.height}
        aria-hidden="true"
      >
        {isMirrored ? (
          <>
            <line x1={branchX} y1={centerY} x2={outputX} y2={centerY} />
            {inputPositions.map((y, index) => (
              <line
                key={`branch-${index}`}
                x1={inputX}
                y1={y}
                x2={branchX}
                y2={centerY}
              />
            ))}
          </>
        ) : (
          <>
            <line x1={inputX} y1={centerY} x2={branchX} y2={centerY} />
            {outputPositions.map((y, index) => (
              <line
                key={`branch-${index}`}
                x1={branchX}
                y1={centerY}
                x2={outputX}
                y2={y}
              />
            ))}
          </>
        )}
        {inputPositions.map((y, index) => (
          <circle key={`input-${index}`} cx={inputX} cy={y} r="3.5" />
        ))}
        {outputPositions.map((y, index) => (
          <circle key={`output-${index}`} cx={outputX} cy={y} r="3.5" />
        ))}
      </svg>
      {inputPositions.map((y, index) => (
        <Handle
          key={`input-${index}`}
          id={`input-${index}`}
          type="target"
          position={Position.Left}
          className="logical-node__handle"
          style={{ top: y, left: 0 }}
          aria-label={inputCount === 1 ? 'OR-Eingang' : `OR-Eingang ${index + 1}`}
          onClick={() =>
            onDependencyPointClick?.(id, `input-${index}`, 'target')
          }
        />
      ))}
      {outputPositions.map((y, index) => (
        <Handle
          key={`output-${index}`}
          id={`output-${index}`}
          type="source"
          position={Position.Right}
          className="logical-node__handle"
          style={{ top: y, right: 0 }}
          aria-label={
            outputCount === 1 ? 'OR-Ausgang' : `OR-Ausgang ${index + 1}`
          }
          onClick={() =>
            onDependencyPointClick?.(id, `output-${index}`, 'source')
          }
        />
      ))}
    </div>
  );
}

const nodeTypes = {
  actor: ActorNode,
  'market-segment': MarketSegmentNode,
  'value-interface': ValueInterfaceNode,
  'value-port': ValuePortNode,
  'start-stimulus': StimulusNode,
  'stop-stimulus': StimulusNode,
  and: LogicalAndNode,
  or: LogicalOrNode,
  default: DefaultModelNode,
};

const edgeTypes = {
  valuePortConnection: ValuePortConnectionEdge,
  stimulusConnection: StimulusConnectionEdge,
};

function ModelCanvas({
  nodes,
  setNodes,
  edges,
  setEdges,
  model,
  setModel,
  placementType,
  onPlacementComplete,
  trashRef,
  onTrashActiveChange,
  onSelectedElementChange,
  onBeforeChange,
  onPngExportReady,
}: ModelCanvasProps) {
  const [flowInstance, setFlowInstance] = useState<ReactFlowInstance<Node, Edge> | null>(null);
  const [dropMessage, setDropMessage] = useState('');
  const [pendingDependencyEndpoint, setPendingDependencyEndpoint] =
    useState<PendingDependencyEndpoint | null>(null);
  const [contextMenu, setContextMenu] = useState<NodeContextMenu | null>(null);
  const isResizingRef = useRef(false);
  const exportCanvasAsPng = useCallback(async () => {
    if (!flowInstance) {
      throw new Error('Die Zeichenfläche ist noch nicht bereit.');
    }

    const viewportElement = document.querySelector<HTMLElement>(
      '.react-flow__viewport',
    );
    if (!viewportElement) {
      throw new Error('Die Zeichenfläche wurde nicht gefunden.');
    }

    const nodeIds = flowInstance.getNodes().map((node) => node.id);
    if (nodeIds.length === 0) {
      throw new Error('Das Modell enthält keine exportierbaren Elemente.');
    }

    const bounds = flowInstance.getNodesBounds(nodeIds);
    const padding = 48;
    const width = Math.ceil(bounds.width + padding * 2);
    const height = Math.ceil(bounds.height + padding * 2);
    const viewport = getViewportForBounds(
      bounds,
      width,
      height,
      1,
      1,
      padding,
    );
    const imageBlob = await toBlob(viewportElement, {
      backgroundColor: '#ffffff',
      width,
      height,
      style: {
        width: `${width}px`,
        height: `${height}px`,
        transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        transformOrigin: 'top left',
      },
      filter: (element) =>
        !element.classList?.contains('react-flow__handle') &&
        !element.classList?.contains('react-flow__resize-control'),
    });
    if (!imageBlob) {
      throw new Error('Das PNG-Bild konnte nicht erstellt werden.');
    }

    const imageUrl = URL.createObjectURL(imageBlob);
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = 'e3-value-modell.png';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(imageUrl), 1000);
  }, [flowInstance]);

  useEffect(() => {
    onPngExportReady(exportCanvasAsPng);
    return () => onPngExportReady(null);
  }, [exportCanvasAsPng, onPngExportReady]);

  const renderedNodes = useMemo(
    () =>
      nodes.map((node) => {
        if (node.type === 'and' || node.type === 'or') {
          return { ...node, zIndex: LOGICAL_NODE_Z_INDEX };
        }
        if (isValueActivityNode(node)) {
          return {
            ...node,
            data: {
              ...node.data,
              labelAtBottom: hasValueInterfaceOverlappingActivityLabel(node, nodes),
            },
          };
        }
        return node;
      }),
    [nodes],
  );
  const renderedEdges = useMemo(
    () =>
      layoutValuePortConnectionLabels(edges, nodes).map((edge) => {
        const classNames = edge.className?.split(/\s+/) ?? [];
        if (classNames.includes('dependency-path')) {
          return {
            ...edge,
            type: 'stimulusConnection',
            markerStart: undefined,
            markerEnd: undefined,
          };
        }
        return classNames.includes('stimulus-interface-edge')
          ? { ...edge, type: 'stimulusConnection' }
          : edge;
      }),
    [edges, nodes],
  );

  const handleValueActivityLabelPositionChange = useCallback(
    (nodeId: string, position: ValueActivityLabelPosition) => {
      const currentNode = nodes.find((node) => node.id === nodeId);
      if (!currentNode || !isValueActivityNode(currentNode)) {
        return;
      }

      const updatedNodes = nodes.map((node) =>
        node.id === nodeId
          ? { ...node, data: { ...node.data, labelPosition: position } }
          : node,
      );
      onBeforeChange();
      setNodes((currentNodes) =>
        currentNodes.map((node) =>
          node.id === nodeId
            ? { ...node, data: { ...node.data, labelPosition: position } }
            : node,
        ),
      );
      setModel((currentModel) => ({
        ...currentModel,
        elements: upsertDependencyModelElements(currentModel, updatedNodes, [nodeId]),
      }));
    },
    [nodes, onBeforeChange, setModel, setNodes],
  );

  const placeLogicalNode = useCallback(
    (elementType: 'AND Node' | 'OR Node', position: { x: number; y: number }) => {
      const target = findNodeAtPosition(nodes, position, isValueActivityNode);
      if (!target) {
        setDropMessage('AND- und OR-Knoten können nur innerhalb einer Wertaktivität platziert werden.');
        return;
      }

      const dimensions = getLogicalNodeDimensions(2);
      if (
        target.bounds.width < dimensions.width ||
        target.bounds.height < dimensions.height
      ) {
        setDropMessage('Die Wertaktivität ist zu klein für einen AND- oder OR-Knoten.');
        return;
      }

      const { node, modelElement } = createLogicalFlowNode(
        elementType,
        position,
        target.node,
        target.bounds,
      );
      onBeforeChange();
      setNodes((currentNodes) => resizeModelNodes([...currentNodes, node]));
      setModel((currentModel) => {
        const graph = currentModel.dependencyGraphs[0];
        if (!graph) {
          throw new Error('Das e3-Value-Modell benötigt einen Abhängigkeitsgraphen.');
        }

        return replaceDependencyGraph(
          currentModel,
          graph.connections,
          [...new Set([...graph.nodeIds, node.id])],
          [...currentModel.elements, modelElement],
        );
      });
      setDropMessage('');
      onPlacementComplete();
    },
    [nodes, onBeforeChange, onPlacementComplete, setModel, setNodes],
  );

  const isPointerOverTrash = useCallback((event: MouseEvent | TouchEvent) => {
    const pointer = getPointerPosition(event);
    const trash = trashRef.current;
    if (!pointer || !trash) {
      return false;
    }

    const bounds = trash.getBoundingClientRect();
    return (
      pointer.x >= bounds.left &&
      pointer.x <= bounds.right &&
      pointer.y >= bounds.top &&
      pointer.y <= bounds.bottom
    );
  }, [trashRef]);

  const deleteNodeTree = useCallback(
    (nodeId: string, shouldRecordUndo = true) => {
      if (shouldRecordUndo) {
        onBeforeChange();
      }

      const idsToRemove = new Set([nodeId]);
      let foundChild = true;
      while (foundChild) {
        foundChild = false;
        nodes.forEach((currentNode) => {
          if (
            currentNode.parentId &&
            idsToRemove.has(currentNode.parentId) &&
            !idsToRemove.has(currentNode.id)
          ) {
            idsToRemove.add(currentNode.id);
            foundChild = true;
          }
        });
      }

      setNodes((currentNodes) =>
        resizeModelNodes(
          currentNodes.filter((currentNode) => !idsToRemove.has(currentNode.id)),
        ),
      );
      setEdges((currentEdges) =>
        currentEdges.filter(
          (edge) => !idsToRemove.has(edge.source) && !idsToRemove.has(edge.target),
        ),
      );
      setModel((currentModel) => {
        const graph = currentModel.dependencyGraphs[0];
        if (!graph) {
          throw new Error('Das e3-Value-Modell benötigt einen Abhängigkeitsgraphen.');
        }

        const connections = currentModel.dependencyConnections.filter(
          (connection) =>
            !idsToRemove.has(connection.sourceElementId) &&
            !idsToRemove.has(connection.targetElementId),
        );
        return replaceDependencyGraph(
          currentModel,
          connections,
          graph.nodeIds.filter((id) => !idsToRemove.has(id)),
          currentModel.elements.filter((element) => !idsToRemove.has(element.id)),
        );
      });
      onSelectedElementChange(null);
      setDropMessage('');
    },
    [nodes, onBeforeChange, onSelectedElementChange, setEdges, setModel, setNodes],
  );

  const onNodesChange: OnNodesChange<Node> = useCallback(
    (changes) => {
      const dimensionChanges = changes.getByType('dimensions');
      const positionChanges = changes.getByType('position');
      const removedNodeIds = new Set(changes.getByType('remove').map((change) => change.id));
      const positionChangeIds = new Set(positionChanges.map((change) => change.id));
      const resizingIds = new Set(
        dimensionChanges
          .filter((change) => change.resizing === true)
          .map((change) => change.id),
      );
      const finishedResizes = new Map(
        dimensionChanges
          .filter((change) => change.resizing === false)
          .map((change) => [change.id, change.dimensions]),
      );
      if (
        dimensionChanges.some((change) => change.resizing === true) &&
        !isResizingRef.current
      ) {
        onBeforeChange();
        isResizingRef.current = true;
      }
      if (finishedResizes.size > 0) {
        isResizingRef.current = false;
      }
      if (removedNodeIds.size > 0) {
        onBeforeChange();
      }
      const hasGeometryChange =
        dimensionChanges.length > 0 ||
        positionChanges.length > 0;

      setNodes((currentNodes) => {
        const changedNodes = changes.applyTo(currentNodes);
        const nodesWithUpdatedAnchors = changedNodes.map((node) => {
          if (
            !positionChangeIds.has(node.id) ||
            node.type !== 'value-interface' ||
            !node.parentId
          ) {
            return node;
          }

          const host = changedNodes.find((candidate) => candidate.id === node.parentId);
          const anchor = host ? getInterfaceAnchor(node, host) : undefined;
          return anchor === undefined
            ? node
            : { ...node, data: { ...node.data, anchor } };
        });
        const updatedNodes = nodesWithUpdatedAnchors.map((node) =>
          resizingIds.has(node.id)
            ? { ...node, data: { ...node.data, isResizing: true } }
            : finishedResizes.has(node.id)
              ? {
                  ...node,
                  data: {
                    ...node.data,
                    isResizing: false,
                    userResized: true,
                    manualSize: finishedResizes.get(node.id),
                  },
                }
              : node,
        );
        return hasGeometryChange ? resizeModelNodes(updatedNodes) : updatedNodes;
      });
      if (removedNodeIds.size > 0) {
        setEdges((currentEdges) =>
          currentEdges.filter(
            (edge) =>
              !removedNodeIds.has(edge.source) && !removedNodeIds.has(edge.target),
          ),
        );
        setModel((currentModel) => {
          const graph = currentModel.dependencyGraphs[0];
          if (!graph) {
            throw new Error('Das e3-Value-Modell benötigt einen Abhängigkeitsgraphen.');
          }

          const connections = currentModel.dependencyConnections.filter(
            (connection) =>
              !removedNodeIds.has(connection.sourceElementId) &&
              !removedNodeIds.has(connection.targetElementId),
          );
          return replaceDependencyGraph(
            currentModel,
            connections,
            graph.nodeIds.filter((id) => !removedNodeIds.has(id)),
            currentModel.elements.filter((element) => !removedNodeIds.has(element.id)),
          );
        });
      }
    },
    [onBeforeChange, setEdges, setModel, setNodes]
  );

  const onEdgesChange: OnEdgesChange<Edge> = useCallback(
    (changes) => {
      const removedEdgeIds = new Set(changes.getByType('remove').map((change) => change.id));
      if (removedEdgeIds.size > 0) {
        onBeforeChange();
      }
      setEdges((currentEdges) => changes.applyTo(currentEdges));
      if (removedEdgeIds.size > 0) {
        setModel((currentModel) => {
          const connections = currentModel.dependencyConnections.filter(
            (connection) => !removedEdgeIds.has(connection.id),
          );
          const graph = currentModel.dependencyGraphs[0];
          if (!graph) {
            throw new Error('Das e3-Value-Modell benötigt einen Abhängigkeitsgraphen.');
          }

          return replaceDependencyGraph(currentModel, connections, graph.nodeIds);
        });
      }
    },
    [onBeforeChange, setEdges, setModel],
  );

  const onDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    if (event.dataTransfer.types.includes(MODEL_ELEMENT_DRAG_TYPE)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();

      const elementType = event.dataTransfer.getData(MODEL_ELEMENT_DRAG_TYPE);
      if (!isModelElementType(elementType) || !flowInstance) {
        return;
      }

      const dropPosition = flowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      if (elementType === 'AND Node' || elementType === 'OR Node') {
        placeLogicalNode(elementType, dropPosition);
        return;
      }

      if (elementType === 'Value Activity') {
        const target = findNodeAtPosition(
          nodes,
          dropPosition,
          (node) => node.type === 'actor' || node.type === 'market-segment',
        );
        const container = target?.node;

        if (!container) {
          setDropMessage(
            'Eine Wertaktivität kann nur innerhalb eines Akteurs oder Marktsegments abgelegt werden.',
          );
          return;
        }

        const existingActivities = nodes.filter(
          (node) =>
            node.parentId === container.id && node.data.kind === 'value-activity',
        );
        const activityX =
          container.type === 'actor'
            ? Math.max(12, (getNodeSize(container).width - ACTIVITY_WIDTH) / 2)
            : 12;
        let row = 0;
        let position = { x: activityX, y: ACTIVITY_TOP_PADDING };
        while (
          existingActivities.some((activity) => {
            const activityWidth =
              activity.measured?.width ?? activity.width ?? ACTIVITY_WIDTH;
            const activityHeight =
              activity.measured?.height ?? activity.height ?? ACTIVITY_HEIGHT;
            return (
              position.x < activity.position.x + activityWidth &&
              position.x + ACTIVITY_WIDTH > activity.position.x &&
              position.y < activity.position.y + activityHeight &&
              position.y + ACTIVITY_HEIGHT > activity.position.y
            );
          })
        ) {
          row += 1;
          position = {
            x: activityX,
            y: ACTIVITY_TOP_PADDING + row * (ACTIVITY_HEIGHT + ACTIVITY_GAP),
          };
        }

        onBeforeChange();
        setNodes((currentNodes) =>
          resizeModelNodes([
            ...currentNodes,
            {
              id: `activity-${crypto.randomUUID()}`,
              parentId: container.id,
              extent: 'parent',
              position,
              data: {
                label: modelElementLabels[elementType],
                description: '',
                kind: 'value-activity',
              },
            },
          ]),
        );
        setDropMessage('');
        return;
      }

      if (elementType === 'Value Interface') {
        const target = findNodeAtPosition(
          nodes,
          dropPosition,
          (node) =>
            node.type === 'actor' ||
            node.type === 'market-segment' ||
            node.data.kind === 'value-activity',
        );

        if (!target) {
          setDropMessage(
            'Eine Wertschnittstelle kann nur an einem Akteur, Marktsegment oder einer Wertaktivität abgelegt werden.',
          );
          return;
        }

        const side = getNearestSide(target.bounds, dropPosition);
        const orientation =
          side === 'top' || side === 'bottom' ? 'horizontal' : 'vertical';
        const anchor = getSideAnchor(side, target.bounds, dropPosition);
        const newNode: Node = {
          id: `value-interface-${crypto.randomUUID()}`,
          type: 'value-interface',
          parentId: target.node.id,
          position: { x: 0, y: 0 },
          style: getValueInterfaceDefaultSize(orientation),
          data: {
            label: modelElementLabels['Value Interface'],
            side,
            anchor,
            orientation,
            kind: 'value-interface',
          },
        };

        onBeforeChange();
        setNodes((currentNodes) => resizeModelNodes([...currentNodes, newNode]));
        setDropMessage('');
        return;
      }

      if (elementType === 'Value Port') {
        const target = findNodeAtPosition(
          nodes,
          dropPosition,
          (node) => node.type === 'value-interface',
        );

        if (!target || !isInterfaceSide(target.node.data.side)) {
          setDropMessage('Ein Wertport kann nur innerhalb einer Wertschnittstelle abgelegt werden.');
          return;
        }

        const position = {
          x: Math.max(
            0,
            Math.min(
              dropPosition.x - target.bounds.position.x - VALUE_PORT_SIZE / 2,
              target.bounds.width - VALUE_PORT_SIZE,
            ),
          ),
          y: Math.max(
            0,
            Math.min(
              dropPosition.y - target.bounds.position.y - VALUE_PORT_SIZE / 2,
              target.bounds.height - VALUE_PORT_SIZE,
            ),
          ),
        };
        const newNode: Node = {
          id: `value-port-${crypto.randomUUID()}`,
          type: 'value-port',
          parentId: target.node.id,
          extent: 'parent',
          position,
          style: { width: VALUE_PORT_SIZE, height: VALUE_PORT_SIZE },
          data: {
            label: modelElementLabels['Value Port'],
            kind: 'value-port',
            hostSide: target.node.data.side,
            direction: 'toward',
          },
        };

        onBeforeChange();
        setNodes((currentNodes) => resizeModelNodes([...currentNodes, newNode]));
        setDropMessage('');
        return;
      }

      if (elementType === 'Start Stimulus' || elementType === 'Stop Stimulus') {
        const target = findNodeAtPosition(
          nodes,
          dropPosition,
          (node) =>
            node.type === 'actor' ||
            node.type === 'market-segment' ||
            node.data.kind === 'value-activity',
        );

        if (!target) {
          setDropMessage(
            'Ein Start- oder Stopp-Stimulus kann nur innerhalb eines Akteurs, Marktsegments oder einer Wertaktivität abgelegt werden.',
          );
          return;
        }

        const stimulusType =
          elementType === 'Start Stimulus' ? 'start-stimulus' : 'stop-stimulus';
        const size = STIMULUS_SIZE;
        const position = {
          x: Math.max(
            0,
            Math.min(
              dropPosition.x - target.bounds.position.x - size / 2,
              target.bounds.width - size,
            ),
          ),
          y: Math.max(
            0,
            Math.min(
              dropPosition.y - target.bounds.position.y - size / 2,
              target.bounds.height - size,
            ),
          ),
        };
        const newNode: Node = {
          id: `${stimulusType}-${crypto.randomUUID()}`,
          type: stimulusType,
          parentId: target.node.id,
          extent: 'parent',
          position,
          style: { width: size, height: size },
          data: {
            label: modelElementLabels[elementType],
            kind: stimulusType,
          },
        };

        onBeforeChange();
        setNodes((currentNodes) => resizeModelNodes([...currentNodes, newNode]));
        setDropMessage('');
        return;
      }

      const label = modelElementLabels[elementType];
      const isActor = elementType === 'Actor';
      const isMarketSegment = elementType === 'Market Segment';
      const containerType = isActor ? 'actor' : 'market-segment';
      const dimensions =
        isActor || isMarketSegment
          ? getContainerDimensions(containerType, label, [])
          : { width: ACTIVITY_WIDTH, height: ACTIVITY_HEIGHT };
      const newNode: Node = {
        id: `${elementType.toLowerCase().replaceAll(' ', '-')}-${crypto.randomUUID()}`,
        position: {
          x: dropPosition.x - dimensions.width / 2,
          y: dropPosition.y - dimensions.height / 2,
        },
        data: { label, description: '' },
      };

      if (isActor) {
        newNode.type = 'actor';
        newNode.style = dimensions;
      } else if (isMarketSegment) {
        newNode.type = 'market-segment';
        newNode.style = dimensions;
      }

      onBeforeChange();
      setNodes((currentNodes) => resizeModelNodes([...currentNodes, newNode]));
      setDropMessage('');
    },
    [flowInstance, nodes, onBeforeChange, placeLogicalNode, setNodes],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const connectionKind = getModelConnectionKind(
        connection,
        nodes,
        model.dependencyConnections,
      );
      if (connectionKind === 'invalid') {
        return;
      }

      onBeforeChange();
      if (connectionKind === 'dependency') {
        const sourceNode = nodes.find((node) => node.id === connection.source);
        const targetNode = nodes.find((node) => node.id === connection.target);
        const normalizedConnection =
          sourceNode?.type === 'value-interface' &&
          targetNode?.type === 'value-interface'
            ? {
                ...connection,
                sourceHandle: 'dependency-source',
                targetHandle: 'dependency-source',
              }
            : connection;
        const dependencyConnection: DependencyConnection = {
          id: `dependency-${crypto.randomUUID()}`,
          sourceElementId: normalizedConnection.source,
          targetElementId: normalizedConnection.target,
          ...(normalizedConnection.sourceHandle
            ? { sourceHandleId: normalizedConnection.sourceHandle }
            : {}),
          ...(normalizedConnection.targetHandle
            ? { targetHandleId: normalizedConnection.targetHandle }
            : {}),
        };
        const dependencyEdge: Edge = {
          id: dependencyConnection.id,
          source: dependencyConnection.sourceElementId,
          target: dependencyConnection.targetElementId,
          sourceHandle: dependencyConnection.sourceHandleId ?? null,
          targetHandle: dependencyConnection.targetHandleId ?? null,
          type: 'straight',
          className: 'dependency-path',
          style: {
            stroke: '#000',
            strokeWidth: 1.25,
            strokeDasharray: '3 4',
          },
        };
        const endpointIds = [
          dependencyConnection.sourceElementId,
          dependencyConnection.targetElementId,
        ];
        setEdges((currentEdges) => addEdge(dependencyEdge, currentEdges));
        setModel((currentModel) => {
          const graph = currentModel.dependencyGraphs[0];
          if (!graph) {
            throw new Error('Das e3-Value-Modell benötigt einen Abhängigkeitsgraphen.');
          }

          const connections = [...currentModel.dependencyConnections, dependencyConnection];
          const nodeIds = [...new Set([...graph.nodeIds, ...endpointIds])];
          const elements = upsertDependencyModelElements(
            currentModel,
            nodes,
            endpointIds,
          );
          return replaceDependencyGraph(currentModel, connections, nodeIds, elements);
        });
        return;
      }

      const edge =
        connectionKind === 'value-port'
          ? {
              ...connection,
              type: 'valuePortConnection',
              className: 'value-port-connection',
              zIndex: 10,
              style: { stroke: '#000', strokeWidth: 1.5 },
            }
          : connectionKind === 'stimulus-interface'
            ? {
                ...connection,
                type: 'straight',
                className: 'stimulus-interface-edge',
                style: { stroke: '#000', strokeWidth: 1.5, strokeDasharray: '5 5' },
              }
            : connection;
      setEdges((currentEdges) =>
        addEdge(edge, currentEdges),
      );
    },
    [model.dependencyConnections, nodes, onBeforeChange, setEdges, setModel]
  );

  const handleDependencyPointClick = useCallback<DependencyPointClickHandler>(
    (nodeId, handleId, handleType) => {
      if (placementType) {
        return;
      }

      const clickedNode = nodes.find((node) => node.id === nodeId);
      if (
        !clickedNode ||
        !isDependencyParticipant(clickedNode) ||
        !isAvailableDependencyHandle(
          clickedNode,
          handleId,
          handleType,
          model.dependencyConnections,
        )
      ) {
        setDropMessage('Dieser Anschlusspunkt ist bereits verbunden oder nicht zulässig.');
        return;
      }

      const endpoint = { nodeId, handleId, handleType };
      if (!pendingDependencyEndpoint) {
        setPendingDependencyEndpoint(endpoint);
        setDropMessage('Klicken Sie nun auf einen passenden Punkt derselben Wertaktivität.');
        return;
      }

      if (
        pendingDependencyEndpoint.nodeId === nodeId &&
        pendingDependencyEndpoint.handleId === handleId
      ) {
        setPendingDependencyEndpoint(null);
        setDropMessage('');
        return;
      }

      const resolveEndpoint = (
        candidate: PendingDependencyEndpoint,
        requiredType: 'source' | 'target',
      ): PendingDependencyEndpoint | null => {
        if (candidate.handleType === requiredType) {
          return candidate;
        }
        if (candidate.handleType !== 'either') {
          return null;
        }
        return {
          ...candidate,
          handleId: requiredType === 'source' ? 'dependency-source' : 'interface-dot',
          handleType: requiredType,
        };
      };
      let source: PendingDependencyEndpoint | null = null;
      let target: PendingDependencyEndpoint | null = null;
      if (pendingDependencyEndpoint.handleType === 'either') {
        if (handleType === 'source') {
          source = endpoint;
          target = resolveEndpoint(pendingDependencyEndpoint, 'target');
        } else if (handleType === 'target') {
          source = resolveEndpoint(pendingDependencyEndpoint, 'source');
          target = endpoint;
        }
      } else if (handleType === 'either') {
        if (pendingDependencyEndpoint.handleType === 'source') {
          source = pendingDependencyEndpoint;
          target = resolveEndpoint(endpoint, 'target');
        } else {
          source = resolveEndpoint(endpoint, 'source');
          target = pendingDependencyEndpoint;
        }
      } else {
        source =
          pendingDependencyEndpoint.handleType === 'source'
            ? pendingDependencyEndpoint
            : handleType === 'source'
              ? endpoint
              : null;
        target =
          pendingDependencyEndpoint.handleType === 'target'
            ? pendingDependencyEndpoint
            : handleType === 'target'
              ? endpoint
              : null;
      }
      if (!source || !target) {
        setDropMessage('Wählen Sie einen Ausgangspunkt und einen Eingangspunkt.');
        return;
      }

      const connection: Connection = {
        source: source.nodeId,
        sourceHandle: source.handleId,
        target: target.nodeId,
        targetHandle: target.handleId,
      };
      if (
        getModelConnectionKind(
          connection,
          nodes,
          model.dependencyConnections,
        ) !== 'dependency'
      ) {
        setDropMessage('Verbindungen sind nur zwischen Punkten derselben Wertaktivität zulässig.');
        return;
      }

      onConnect(connection);
      setPendingDependencyEndpoint(null);
      setDropMessage('');
    },
    [
      model.dependencyConnections,
      nodes,
      onConnect,
      pendingDependencyEndpoint,
      placementType,
    ],
  );

  const onNodeDrag = useCallback(
    (event: MouseEvent | TouchEvent) => {
      onTrashActiveChange(isPointerOverTrash(event));
    },
    [isPointerOverTrash, onTrashActiveChange],
  );

  const onNodeDragStop = useCallback(
    (event: MouseEvent | TouchEvent, node: Node) => {
      onTrashActiveChange(false);
      if (!isPointerOverTrash(event)) {
        const updatedNodes = nodes.map((currentNode) =>
          currentNode.id === node.id ? node : currentNode,
        );
        setModel((currentModel) => ({
          ...currentModel,
          elements: currentModel.elements.map((element) => {
            const flowNode = updatedNodes.find((candidate) => candidate.id === element.id);
            return flowNode
              ? getDependencyModelElement(flowNode, updatedNodes, currentModel.elements) ??
                  element
              : element;
          }),
        }));
        return;
      }

      deleteNodeTree(node.id, false);
    },
    [
      deleteNodeTree,
      isPointerOverTrash,
      nodes,
      onTrashActiveChange,
      setModel,
    ],
  );

  const handleSelectionChange: OnSelectionChangeFunc<Node, Edge> = useCallback(
    ({ nodes: selectedNodes, edges: selectedEdges }) => {
      if (
        selectedEdges.length === 1 &&
        isValuePortConnectionEdge(selectedEdges[0])
      ) {
        const selectedEdge = selectedEdges[0];
        onSelectedElementChange(getSelectedValuePortConnection(selectedEdge));
        return;
      }

      if (selectedNodes.length === 0 && selectedEdges.length === 0) {
        return;
      }

      if (selectedNodes.length !== 1) {
        onSelectedElementChange(null);
        return;
      }

      const selectedNode = selectedNodes[0];
      onSelectedElementChange({
        id: selectedNode.id,
        type:
          selectedNode.data.kind === 'value-activity'
            ? 'value-activity'
            : selectedNode.type ?? 'default',
        label: typeof selectedNode.data.label === 'string' ? selectedNode.data.label : '',
        description:
          typeof selectedNode.data.description === 'string'
            ? selectedNode.data.description
            : '',
        direction:
          selectedNode.type === 'value-port' && selectedNode.data.direction === 'away'
            ? 'away'
            : 'toward',
        hostSide: isInterfaceSide(selectedNode.data.hostSide)
          ? selectedNode.data.hostSide
          : undefined,
        orientation:
          selectedNode.type === 'value-interface'
            ? getValueInterfaceOrientation(selectedNode)
            : undefined,
        valuePortCount:
          selectedNode.type === 'value-interface'
            ? nodes.filter(
                (node) =>
                  node.parentId === selectedNode.id && node.type === 'value-port',
              ).length
            : undefined,
        inputCount:
          selectedNode.type === 'and'
            ? 2
            : typeof selectedNode.data.inputCount === 'number'
              ? selectedNode.data.inputCount
              : undefined,
        outputCount:
          typeof selectedNode.data.outputCount === 'number'
            ? selectedNode.data.outputCount
            : selectedNode.type === 'and' || selectedNode.type === 'or'
              ? 1
              : undefined,
        isMirrored:
          (selectedNode.type === 'and' || selectedNode.type === 'or') &&
          selectedNode.data.isMirrored === true,
      });
    },
    [nodes, onSelectedElementChange],
  );

  return (
    <div
      className={`canvas${placementType ? ' canvas--placing' : ''}`}
      onClick={() => setContextMenu(null)}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <ValueActivityLabelPositionContext.Provider
        value={handleValueActivityLabelPositionChange}
      >
        <DependencyPointClickContext.Provider value={handleDependencyPointClick}>
          <ReactFlow
          nodes={renderedNodes}
          edges={renderedEdges}
          connectionMode={ConnectionMode.Loose}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(event) => {
            setContextMenu(null);
            if (placementType && flowInstance) {
              placeLogicalNode(
                placementType,
                flowInstance.screenToFlowPosition({
                  x: event.clientX,
                  y: event.clientY,
                }),
              );
            }
          }}
          onPaneClick={(event) => {
            setContextMenu(null);
            if (placementType && flowInstance) {
              placeLogicalNode(
                placementType,
                flowInstance.screenToFlowPosition({
                  x: event.clientX,
                  y: event.clientY,
                }),
              );
            } else if (pendingDependencyEndpoint) {
              setPendingDependencyEndpoint(null);
              setDropMessage('');
            }
            onSelectedElementChange(null);
          }}
          onEdgeClick={(event, edge) => {
            if (event.button === 0 && isValuePortConnectionEdge(edge)) {
              onSelectedElementChange(getSelectedValuePortConnection(edge));
            }
          }}
          isValidConnection={(connection) => {
            return (
              getModelConnectionKind(
                connection,
                nodes,
                model.dependencyConnections,
              ) !== 'invalid'
            );
            }}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onInit={setFlowInstance}
          onNodeDrag={onNodeDrag}
          onNodeDragStart={() => onBeforeChange()}
          onNodeDragStop={onNodeDragStop}
          onSelectionChange={handleSelectionChange}
          onNodeContextMenu={(event, node) => {
            event.preventDefault();
            setContextMenu({
              nodeId: node.id,
              x: Math.max(8, Math.min(event.clientX, window.innerWidth - 180)),
              y: Math.max(8, Math.min(event.clientY, window.innerHeight - 52)),
            });
            setNodes((currentNodes) =>
              currentNodes.map((currentNode) => ({
                ...currentNode,
                selected: currentNode.id === node.id,
              })),
            );
          }}
          onPaneContextMenu={(event) => {
            event.preventDefault();
            setContextMenu(null);
          }}
          fitView
        >
          <Background />
          <Controls />
          </ReactFlow>
        </DependencyPointClickContext.Provider>
      </ValueActivityLabelPositionContext.Provider>
      {contextMenu && (
        <div
          className="canvas-context-menu"
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setContextMenu(null);
            }
          }}
        >
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              deleteNodeTree(contextMenu.nodeId);
              setContextMenu(null);
            }}
          >
            Objekt löschen
          </button>
        </div>
      )}
      {dropMessage && (
        <p className="canvas-message" role="status">
          {dropMessage}
        </p>
      )}
    </div>
  );
}

export default ModelCanvas;


