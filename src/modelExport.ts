import type { Edge, Node } from '@xyflow/react';
import type { E3ValueModel, ModelElement, ValueObject } from './types/model';

function getNodeLabel(node: Node, fallback = '') {
  return typeof node.data.label === 'string' ? node.data.label : fallback;
}

function getAbsoluteNodePosition(node: Node, nodes: Node[]) {
  const position = { ...node.position };
  let parentId = node.parentId;
  while (parentId) {
    const parent = nodes.find((candidate) => candidate.id === parentId);
    if (!parent) {
      throw new Error(`Das übergeordnete Element von „${node.id}“ fehlt.`);
    }
    position.x += parent.position.x;
    position.y += parent.position.y;
    parentId = parent.parentId;
  }
  return position;
}

function getBaseElement(node: Node, nodes: Node[], existing?: ModelElement) {
  return {
    id: node.id,
    name: getNodeLabel(node, existing?.name),
    description:
      typeof node.data.description === 'string'
        ? node.data.description
        : existing?.description ?? '',
    position: getAbsoluteNodePosition(node, nodes),
  };
}

function getModelElement(
  node: Node,
  nodes: Node[],
  existingElements: ModelElement[],
): ModelElement | null {
  const existing = existingElements.find((element) => element.id === node.id);
  const base = getBaseElement(node, nodes, existing);

  if (node.type === 'actor') {
    const previous = existing?.type === 'actor' ? existing : undefined;
    return {
      ...base,
      type: 'actor',
      germanName: 'Akteur',
      englishName: 'Actor',
      graphic: 'rectangle',
      isEconomicallyIndependent:
        node.data.isEconomicallyIndependent === true ||
        previous?.isEconomicallyIndependent === true,
      economicGoal:
        typeof node.data.economicGoal === 'string'
          ? node.data.economicGoal
          : previous?.economicGoal ?? '',
    };
  }

  if (node.type === 'market-segment') {
    const previous = existing?.type === 'marketSegment' ? existing : undefined;
    return {
      ...base,
      type: 'marketSegment',
      germanName: 'Marktsegment',
      englishName: 'Market Segment',
      graphic: 'roundedRectangle',
      memberActorIds: Array.isArray(node.data.memberActorIds)
        ? node.data.memberActorIds.filter(
            (id): id is string => typeof id === 'string',
          )
        : previous?.memberActorIds ?? [],
      selectionCriteria:
        typeof node.data.selectionCriteria === 'string'
          ? node.data.selectionCriteria
          : previous?.selectionCriteria,
    };
  }

  if (
    (node.type === undefined || node.type === 'default') &&
    node.data.kind === 'value-activity'
  ) {
    const parent = nodes.find((candidate) => candidate.id === node.parentId);
    if (parent?.type !== 'actor' && parent?.type !== 'market-segment') {
      throw new Error(`Die Wertaktivität „${node.id}“ hat keinen gültigen Eigentümer.`);
    }

    return {
      ...base,
      type: 'valueActivity',
      germanName: 'Wertaktivität',
      englishName: 'Value Activity',
      graphic: 'roundedRectangle',
      ...(typeof node.data.labelPosition === 'object' &&
      node.data.labelPosition !== null &&
      'x' in node.data.labelPosition &&
      'y' in node.data.labelPosition &&
      typeof node.data.labelPosition.x === 'number' &&
      typeof node.data.labelPosition.y === 'number'
        ? {
            labelPosition: {
              x: node.data.labelPosition.x,
              y: node.data.labelPosition.y,
            },
          }
        : {}),
      performedBy:
        parent.type === 'actor'
          ? { ownerType: 'actor', ownerId: parent.id }
          : { ownerType: 'marketSegment', ownerId: parent.id },
    };
  }

  if (node.type === 'value-interface') {
    const parent = nodes.find((candidate) => candidate.id === node.parentId);
    const owner =
      parent?.type === 'actor'
        ? { ownerType: 'actor' as const, ownerId: parent.id }
        : parent?.type === 'market-segment'
          ? { ownerType: 'marketSegment' as const, ownerId: parent.id }
          : parent?.data.kind === 'value-activity'
            ? { ownerType: 'valueActivity' as const, ownerId: parent.id }
            : null;
    if (!owner) {
      throw new Error(`Die Wertschnittstelle „${node.id}“ hat keinen gültigen Eigentümer.`);
    }

    return {
      ...base,
      type: 'valueInterface',
      germanName: 'Wertschnittstelle',
      englishName: 'Value Interface',
      graphic: 'roundedOval',
      owner,
      portIds: nodes
        .filter((candidate) => candidate.parentId === node.id && candidate.type === 'value-port')
        .map((port) => port.id),
      orientation: node.data.orientation === 'horizontal' ? 'horizontal' : 'vertical',
    };
  }

  if (node.type === 'value-port') {
    if (!node.parentId) {
      throw new Error(`Der Wertport „${node.id}“ gehört zu keiner Wertschnittstelle.`);
    }
    return {
      ...base,
      type: 'valuePort',
      germanName: 'Wertport',
      englishName: 'Value Port',
      graphic: 'triangle',
      interfaceId: node.parentId,
      portRole: node.data.direction === 'away' ? 'out' : 'in',
    };
  }

  if (node.type === 'and' || node.type === 'or') {
    return node.type === 'and'
      ? {
          ...base,
          type: 'and',
          germanName: 'UND-Verknüpfung',
          englishName: 'AND',
          graphic: 'andConnector',
          isMirrored: node.data.isMirrored === true,
        }
      : {
          ...base,
          type: 'or',
          germanName: 'ODER-Verknüpfung',
          englishName: 'OR',
          graphic: 'orTree',
          outputCount:
            typeof node.data.outputCount === 'number'
              ? Math.max(2, Math.floor(node.data.outputCount))
              : 2,
          isMirrored: node.data.isMirrored === true,
        };
  }

  if (node.type === 'start-stimulus' || node.type === 'stop-stimulus') {
    return node.type === 'start-stimulus'
      ? {
          ...base,
          type: 'startStimulus',
          germanName: 'Startstimulus',
          englishName: 'Start Stimulus',
          graphic: 'redCircle',
        }
      : {
          ...base,
          type: 'stopStimulus',
          germanName: 'Stopp-Stimulus',
          englishName: 'Stop Stimulus',
          graphic: 'redDoubleCircle',
        };
  }

  return null;
}

function getValueObjectForEdge(
  edge: Edge,
  model: E3ValueModel,
  valueObjects: ValueObject[],
): ValueObject {
  const name =
    typeof edge.label === 'string' && edge.label.trim() !== ''
      ? edge.label
      : 'Ohne Bezeichnung';
  const data = edge.data;
  const originalTransferId =
    typeof data?.modelValueTransferId === 'string'
      ? data.modelValueTransferId
      : undefined;
  const originalTransfer = model.valueTransfers.find(
    (transfer) => transfer.id === originalTransferId,
  );
  const originalValueObject = valueObjects.find(
    (valueObject) =>
      valueObject.id ===
      (typeof data?.modelValueObjectId === 'string'
        ? data.modelValueObjectId
        : originalTransfer?.valueObjectId),
  );
  if (originalValueObject?.name === name) {
    return originalValueObject;
  }

  const matchingValueObject = valueObjects.find(
    (valueObject) => valueObject.name === name,
  );
  if (matchingValueObject) {
    return matchingValueObject;
  }

  const valueObject: ValueObject = {
    id: `value-object-${crypto.randomUUID()}`,
    name,
    description: '',
    position: { x: 0, y: 0 },
    objectType: 'other',
    graphic: 'moneyDataArrows',
  };
  valueObjects.push(valueObject);
  return valueObject;
}

export function createE3ValueModelFromWorkspace(
  model: E3ValueModel,
  nodes: Node[],
  edges: Edge[],
): E3ValueModel {
  const elements = nodes.flatMap((node) => {
    const element = getModelElement(node, nodes, model.elements);
    return element ? [element] : [];
  });
  const valueObjects = [...model.valueObjects];
  const valueTransfers = edges
    .filter((edge) => edge.className?.split(/\s+/).includes('value-port-connection'))
    .map((edge) => {
      const valueObject = getValueObjectForEdge(edge, model, valueObjects);
      return {
        id:
          typeof edge.data?.modelValueTransferId === 'string'
            ? edge.data.modelValueTransferId
            : edge.id,
        providerPortId: edge.source,
        requesterPortId: edge.target,
        valueObjectId: valueObject.id,
        graphic: 'opposingArrows' as const,
      };
    });
  const valueTransferIds = new Set(valueTransfers.map((transfer) => transfer.id));
  const dependencyConnections = model.dependencyConnections;
  const [firstGraph, ...otherGraphs] = model.dependencyGraphs;
  const dependencyGraphs = firstGraph
    ? [
        {
          ...firstGraph,
          nodeIds: [
            ...new Set([
              ...firstGraph.nodeIds,
              ...dependencyConnections.flatMap((connection) => [
                connection.sourceElementId,
                connection.targetElementId,
              ]),
            ]),
          ],
          connections: dependencyConnections,
        },
        ...otherGraphs,
      ]
    : [
        {
          id: crypto.randomUUID(),
          name: 'Abhängigkeiten',
          nodeIds: dependencyConnections.flatMap((connection) => [
            connection.sourceElementId,
            connection.targetElementId,
          ]),
          connections: dependencyConnections,
        },
      ];

  return {
    ...model,
    updatedAt: new Date().toISOString(),
    elements,
    valueObjects,
    valueTransfers,
    valueTransactions: model.valueTransactions.map((transaction) => ({
      ...transaction,
      valueTransferIds: transaction.valueTransferIds.filter((id) =>
        valueTransferIds.has(id),
      ),
    })),
    dependencyGraphs,
    relationships: {
      partnerships: model.relationships.partnerships,
      marketSegments: elements
        .filter((element) => element.type === 'marketSegment')
        .map((element) => ({
          marketSegmentId: element.id,
          actorIds: element.memberActorIds,
        })),
      valueInterfaces: elements
        .filter((element) => element.type === 'valueInterface')
        .map((element) => ({ interfaceId: element.id, owner: element.owner })),
      valuePorts: elements
        .filter((element) => element.type === 'valueInterface')
        .map((valueInterface) => ({
          interfaceId: valueInterface.id,
          portIds: valueInterface.portIds,
        })),
      valueActivities: elements
        .filter((element) => element.type === 'valueActivity')
        .map((activity) => ({
          activityId: activity.id,
          performedBy: activity.performedBy,
        })),
    },
  };
}
