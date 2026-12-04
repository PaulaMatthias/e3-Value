import type { Edge, Node } from '@xyflow/react';
import {
  ACTIVITY_HEIGHT,
  ACTIVITY_WIDTH,
  CONTAINER_MIN_SIZES,
  STIMULUS_SIZE,
  VALUE_PORT_GAP,
  VALUE_PORT_PADDING,
  VALUE_PORT_SIZE,
  getLogicalNodeDimensions,
  getValueInterfaceDefaultSize,
  resizeModelNodes,
} from './model';
import type { InterfaceSide, ValueInterfaceOrientation } from './model';
import { isValueActivityLabelPosition } from './types/model';
import type {
  DependencyConnection,
  E3ValueModel,
  ModelElement,
  ValueInterface,
  ValuePort,
} from './types/model';

type Position = { x: number; y: number };
type ModelWorkspace = { model: E3ValueModel; nodes: Node[]; edges: Edge[] };

function invalidModel(message: string): never {
  throw new Error(`Das JSON-Modell kann nicht geöffnet werden: ${message}`);
}

function assertPosition(element: ModelElement): Position {
  if (
    typeof element.position !== 'object' ||
    element.position === null ||
    !Number.isFinite(element.position.x) ||
    !Number.isFinite(element.position.y)
  ) {
    invalidModel(`Das Element „${element.id}“ hat keine gültige Position.`);
  }
  return element.position;
}

function getLocalPosition(position: Position, parentPosition: Position): Position {
  return {
    x: position.x - parentPosition.x,
    y: position.y - parentPosition.y,
  };
}

function getElementSize(
  element: ModelElement,
  interfacePortCount = 0,
): { width: number; height: number } {
  switch (element.type) {
    case 'actor':
      return CONTAINER_MIN_SIZES.actor;
    case 'marketSegment':
      return CONTAINER_MIN_SIZES['market-segment'];
    case 'valueActivity':
      return { width: ACTIVITY_WIDTH, height: ACTIVITY_HEIGHT };
    case 'valueInterface': {
      const orientation: ValueInterfaceOrientation =
        element.orientation === 'horizontal' ? 'horizontal' : 'vertical';
      const size = getValueInterfaceDefaultSize(orientation);
      const portsLength =
        interfacePortCount > 0
          ? VALUE_PORT_PADDING * 2 +
            interfacePortCount * VALUE_PORT_SIZE +
            (interfacePortCount - 1) * VALUE_PORT_GAP
          : 0;
      return orientation === 'horizontal'
        ? { width: Math.max(size.width, portsLength), height: size.height }
        : { width: size.width, height: Math.max(size.height, portsLength) };
    }
    case 'valuePort':
      return { width: VALUE_PORT_SIZE, height: VALUE_PORT_SIZE };
    case 'and':
      return getLogicalNodeDimensions(2);
    case 'or':
      return getLogicalNodeDimensions(
        typeof element.outputCount === 'number' ? Math.max(2, element.outputCount) : 2,
      );
    case 'startStimulus':
    case 'stopStimulus':
      return { width: STIMULUS_SIZE, height: STIMULUS_SIZE };
    case 'partnership':
      return invalidModel('Partnerschaften werden in diesem Editor nicht unterstützt.');
  }
}

function getInterfaceOwner(
  valueInterface: ValueInterface,
  elementsById: Map<string, ModelElement>,
) {
  const { owner } = valueInterface;
  if (!owner || typeof owner.ownerId !== 'string') {
    invalidModel(`Die Wertschnittstelle „${valueInterface.name}“ hat keinen gültigen Eigentümer.`);
  }
  const parent = elementsById.get(owner.ownerId);
  const matchesOwnerType =
    (owner.ownerType === 'actor' && parent?.type === 'actor') ||
    (owner.ownerType === 'marketSegment' && parent?.type === 'marketSegment') ||
    (owner.ownerType === 'valueActivity' && parent?.type === 'valueActivity');

  if (!matchesOwnerType || !parent) {
    invalidModel(`Die Wertschnittstelle „${valueInterface.name}“ hat keinen gültigen Eigentümer.`);
  }
  return parent;
}

function getInterfaceSide(
  valueInterface: ValueInterface,
  parent: ModelElement,
  size: { width: number; height: number },
): InterfaceSide {
  const parentPosition = assertPosition(parent);
  const parentSize = getElementSize(parent);
  const centerX = valueInterface.position.x + size.width / 2;
  const centerY = valueInterface.position.y + size.height / 2;
  const distances: Array<{ side: InterfaceSide; distance: number }> = [
    { side: 'top', distance: Math.abs(centerY - parentPosition.y) },
    {
      side: 'right',
      distance: Math.abs(centerX - parentPosition.x - parentSize.width),
    },
    {
      side: 'bottom',
      distance: Math.abs(centerY - parentPosition.y - parentSize.height),
    },
    { side: 'left', distance: Math.abs(centerX - parentPosition.x) },
  ];

  return distances.reduce((nearest, current) =>
    current.distance < nearest.distance ? current : nearest,
  ).side;
}

function getInterfaceAnchor(
  side: InterfaceSide,
  valueInterface: ValueInterface,
  parent: ModelElement,
  size: { width: number; height: number },
) {
  const parentPosition = assertPosition(parent);
  const parentSize = getElementSize(parent);
  const anchor =
    side === 'top' || side === 'bottom'
      ? (valueInterface.position.x + size.width / 2 - parentPosition.x) /
        parentSize.width
      : (valueInterface.position.y + size.height / 2 - parentPosition.y) /
        parentSize.height;

  return Math.max(0, Math.min(1, anchor));
}

function getContainingActivity(
  position: Position,
  size: { width: number; height: number },
  activities: ModelElement[],
) {
  const center = {
    x: position.x + size.width / 2,
    y: position.y + size.height / 2,
  };
  return activities
    .filter((activity) => {
      const activityPosition = assertPosition(activity);
      return (
        center.x >= activityPosition.x &&
        center.x <= activityPosition.x + ACTIVITY_WIDTH &&
        center.y >= activityPosition.y &&
        center.y <= activityPosition.y + ACTIVITY_HEIGHT
      );
    })[0];
}

function getContainingParticipant(
  position: Position,
  size: { width: number; height: number },
  participants: ModelElement[],
) {
  const centerX = position.x + size.width / 2;
  const centerY = position.y + size.height / 2;
  return participants.find((participant) => {
    const participantPosition = assertPosition(participant);
    const participantSize = getElementSize(participant);
    return (
      centerX >= participantPosition.x &&
      centerX <= participantPosition.x + participantSize.width &&
      centerY >= participantPosition.y &&
      centerY <= participantPosition.y + participantSize.height
    );
  });
}

function getAbsoluteNodePosition(node: Node, nodes: Node[]): Position {
  const position = { ...node.position };
  let parentId = node.parentId;
  while (parentId) {
    const parent = nodes.find((candidate) => candidate.id === parentId);
    if (!parent) {
      invalidModel(`Das übergeordnete Element von „${node.id}“ fehlt.`);
    }
    position.x += parent.position.x;
    position.y += parent.position.y;
    parentId = parent.parentId;
  }
  return position;
}

function getDependencyConnections(model: E3ValueModel): DependencyConnection[] {
  if (model.dependencyConnections.length > 0) {
    return model.dependencyConnections;
  }
  return model.dependencyGraphs.flatMap((graph) => graph.connections);
}

function normalizeDependencyGraphs(
  model: E3ValueModel,
  connections: DependencyConnection[],
): E3ValueModel {
  const nodeIds = [
    ...new Set([
      ...(model.dependencyGraphs[0]?.nodeIds ?? []),
      ...connections.flatMap((connection) => [
        connection.sourceElementId,
        connection.targetElementId,
      ]),
    ]),
  ];
  const firstGraph = model.dependencyGraphs[0]
    ? { ...model.dependencyGraphs[0], nodeIds, connections }
    : {
        id: crypto.randomUUID(),
        name: 'Abhängigkeiten',
        nodeIds,
        connections,
      };

  return {
    ...model,
    dependencyConnections: connections,
    dependencyGraphs: [firstGraph, ...model.dependencyGraphs.slice(1)],
  };
}

export function createWorkspaceFromE3ValueModel(
  sourceModel: E3ValueModel,
): ModelWorkspace {
  const modelElements = sourceModel.elements as unknown[];
  const elements = modelElements.map((candidate, index) => {
    if (
      typeof candidate !== 'object' ||
      candidate === null ||
      Array.isArray(candidate)
    ) {
      return invalidModel(`Das Element an Position ${index + 1} ist ungültig.`);
    }

    const element = candidate as ModelElement;
    if (
      typeof element.id !== 'string' ||
      element.id.trim() === '' ||
      typeof element.name !== 'string'
    ) {
      return invalidModel(`Das Element an Position ${index + 1} hat keine gültigen Basisdaten.`);
    }
    assertPosition(element);
    return element;
  });
  const elementsById = new Map<string, ModelElement>();
  elements.forEach((element) => {
    if (elementsById.has(element.id)) {
      invalidModel(`Die Element-ID „${element.id}“ kommt mehrfach vor.`);
    }
    elementsById.set(element.id, element);
  });
  if (elements.some((element) => element.type === 'partnership')) {
    invalidModel('Partnerschaften werden in diesem Editor nicht unterstützt.');
  }

  const nodes: Node[] = [];
  const interfacesById = new Map<string, { side: InterfaceSide; orientation: ValueInterfaceOrientation }>();
  const participantElements = elements.filter(
    (element) => element.type === 'actor' || element.type === 'marketSegment',
  );
  const activityElements = elements.filter((element) => element.type === 'valueActivity');

  participantElements.forEach((element) => {
    const base = {
      id: element.id,
      position: assertPosition(element),
      data: { label: element.name, description: element.description ?? '' },
    };
    if (element.type === 'actor') {
      nodes.push({
        ...base,
        type: 'actor',
        style: CONTAINER_MIN_SIZES.actor,
        data: {
          ...base.data,
          isEconomicallyIndependent: element.isEconomicallyIndependent === true,
          economicGoal: element.economicGoal ?? '',
        },
      });
    } else {
      nodes.push({
        ...base,
        type: 'market-segment',
        style: CONTAINER_MIN_SIZES['market-segment'],
        data: {
          ...base.data,
          memberActorIds: element.memberActorIds ?? [],
          selectionCriteria: element.selectionCriteria ?? '',
        },
      });
    }
  });

  activityElements.forEach((element) => {
    const owner = elementsById.get(element.performedBy?.ownerId);
    const validOwner =
      (element.performedBy?.ownerType === 'actor' && owner?.type === 'actor') ||
      (element.performedBy?.ownerType === 'marketSegment' &&
        owner?.type === 'marketSegment');
    if (!validOwner || !owner) {
      invalidModel(`Die Wertaktivität „${element.name}“ hat keinen gültigen Akteur oder kein gültiges Marktsegment.`);
    }

    nodes.push({
      id: element.id,
      type: 'default',
      parentId: owner.id,
      extent: 'parent',
      position: getLocalPosition(assertPosition(element), assertPosition(owner)),
      data: {
        label: element.name,
        description: element.description ?? '',
        kind: 'value-activity',
        ...(isValueActivityLabelPosition(element.labelPosition)
          ? { labelPosition: element.labelPosition }
          : {}),
      },
    });
  });

  const valueInterfaces = elements.filter(
    (element): element is ValueInterface => element.type === 'valueInterface',
  );
  valueInterfaces.forEach((valueInterface) => {
    const owner = getInterfaceOwner(valueInterface, elementsById);
    const portCount = elements.filter(
      (element) =>
        element.type === 'valuePort' && element.interfaceId === valueInterface.id,
    ).length;
    const orientation: ValueInterfaceOrientation =
      valueInterface.orientation === 'horizontal' ? 'horizontal' : 'vertical';
    const size = getElementSize(valueInterface, portCount);
    const side = getInterfaceSide(valueInterface, owner, size);
    const parentPosition = assertPosition(owner);
    interfacesById.set(valueInterface.id, { side, orientation });
    nodes.push({
      id: valueInterface.id,
      type: 'value-interface',
      parentId: owner.id,
      extent: 'parent',
      position: getLocalPosition(assertPosition(valueInterface), parentPosition),
      style: size,
      data: {
        label: valueInterface.name,
        description: valueInterface.description ?? '',
        kind: 'value-interface',
        side,
        orientation,
        anchor: getInterfaceAnchor(side, valueInterface, owner, size),
      },
    });
  });

  const valuePorts = elements.filter(
    (element): element is ValuePort => element.type === 'valuePort',
  );
  valuePorts.forEach((valuePort) => {
    const valueInterface = elementsById.get(valuePort.interfaceId);
    const interfaceData = interfacesById.get(valuePort.interfaceId);
    if (valueInterface?.type !== 'valueInterface' || !interfaceData) {
      invalidModel(`Der Wertport „${valuePort.name}“ verweist auf eine fehlende Wertschnittstelle.`);
    }
    if (valuePort.portRole !== 'in' && valuePort.portRole !== 'out') {
      invalidModel(`Der Wertport „${valuePort.name}“ hat keine gültige Ein-/Ausgangsrolle.`);
    }

    nodes.push({
      id: valuePort.id,
      type: 'value-port',
      parentId: valuePort.interfaceId,
      extent: 'parent',
      position: getLocalPosition(
        assertPosition(valuePort),
        assertPosition(valueInterface),
      ),
      style: { width: VALUE_PORT_SIZE, height: VALUE_PORT_SIZE },
      data: {
        label: valuePort.name,
        description: valuePort.description ?? '',
        kind: 'value-port',
        hostSide: interfaceData.side,
        direction: valuePort.portRole === 'out' ? 'away' : 'toward',
      },
    });
  });

  elements.forEach((element) => {
    if (element.type !== 'and' && element.type !== 'or') {
      return;
    }

    const position = assertPosition(element);
    const outputCount =
      element.type === 'or' && typeof element.outputCount === 'number'
        ? Math.max(2, Math.floor(element.outputCount))
        : 2;
    const dimensions = getLogicalNodeDimensions(outputCount);
    const activity = getContainingActivity(position, dimensions, activityElements);
    const parent = activity ?? getContainingParticipant(position, dimensions, participantElements);
    nodes.push({
      id: element.id,
      type: element.type,
      ...(parent
        ? {
            parentId: parent.id,
            extent: 'parent' as const,
            position: getLocalPosition(position, assertPosition(parent)),
          }
        : { position }),
      style: dimensions,
      data: {
        label: element.name,
        description: element.description ?? '',
        ...(element.type === 'and'
          ? { isMirrored: element.isMirrored === true }
          : {
              outputCount,
              isMirrored: element.isMirrored === true,
            }),
      },
    });
  });

  elements.forEach((element) => {
    if (element.type !== 'startStimulus' && element.type !== 'stopStimulus') {
      return;
    }

    const position = assertPosition(element);
    const size = { width: STIMULUS_SIZE, height: STIMULUS_SIZE };
    const parent =
      getContainingActivity(position, size, activityElements) ??
      getContainingParticipant(position, size, participantElements);
    const kind = element.type === 'startStimulus' ? 'start-stimulus' : 'stop-stimulus';
    nodes.push({
      id: element.id,
      type: kind,
      style: size,
      ...(parent
        ? {
            parentId: parent.id,
            extent: 'parent' as const,
            position: getLocalPosition(position, assertPosition(parent)),
          }
        : { position }),
      data: { label: element.name, description: element.description ?? '', kind },
    });
  });

  const resizedNodes = resizeModelNodes(nodes);
  const positionedElements = elements.map((element) => {
    const node = resizedNodes.find((candidate) => candidate.id === element.id);
    return node
      ? { ...element, position: getAbsoluteNodePosition(node, resizedNodes) }
      : element;
  });

  const valueObjectsById = new Map(
    sourceModel.valueObjects.map((valueObject) => [valueObject.id, valueObject]),
  );
  const edges: Edge[] = sourceModel.valueTransfers.map((transfer) => {
    const valueObject = valueObjectsById.get(transfer.valueObjectId);
    if (
      !valueObject ||
      !resizedNodes.some((node) => node.id === transfer.providerPortId && node.type === 'value-port') ||
      !resizedNodes.some((node) => node.id === transfer.requesterPortId && node.type === 'value-port')
    ) {
      invalidModel(`Der Werttransfer „${transfer.id}“ verweist auf einen fehlenden Wertport oder ein fehlendes Wertobjekt.`);
    }
    return {
      id: `value-transfer-${transfer.id}`,
      source: transfer.providerPortId,
      sourceHandle: 'value-port-source',
      target: transfer.requesterPortId,
      targetHandle: 'value-port-target',
      type: 'valuePortConnection',
      className: 'value-port-connection',
      zIndex: 10,
      label: valueObject.name,
      data: {
        modelValueTransferId: transfer.id,
        modelValueObjectId: valueObject.id,
      },
      style: { stroke: '#000', strokeWidth: 1.5 },
    };
  });

  const dependencyConnections = getDependencyConnections(sourceModel);
  dependencyConnections.forEach((connection) => {
    if (
      !resizedNodes.some((node) => node.id === connection.sourceElementId) ||
      !resizedNodes.some((node) => node.id === connection.targetElementId)
    ) {
      invalidModel(`Der Abhängigkeitspfad „${connection.id}“ verweist auf ein fehlendes Element.`);
    }
  });
  edges.push(
    ...dependencyConnections.map((connection) => ({
      id: connection.id,
      source: connection.sourceElementId,
      target: connection.targetElementId,
      sourceHandle: connection.sourceHandleId ?? null,
      targetHandle: connection.targetHandleId ?? null,
      type: 'straight',
      className: 'dependency-path',
      style: {
        stroke: '#000',
        strokeWidth: 1.25,
        strokeDasharray: '3 4',
      },
    })),
  );

  return {
    nodes: resizedNodes,
    edges,
    model: normalizeDependencyGraphs(
      { ...sourceModel, elements: positionedElements },
      dependencyConnections,
    ),
  };
}
