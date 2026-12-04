import type { Node } from '@xyflow/react';
import type { AndNode, OrNode } from './types/model';

export const MODEL_ELEMENT_DRAG_TYPE = 'application/x-e3-value-element';

export const modelElementTypes = [
  'Actor',
  'Value Activity',
  'Value Port',
  'Value Interface',
  'Market Segment',
  'Start Stimulus',
  'Stop Stimulus',
  'AND Node',
  'OR Node',
] as const;

export type ModelElementType = (typeof modelElementTypes)[number];

export const modelElementLabels: Record<ModelElementType, string> = {
  Actor: 'Akteur',
  'Value Activity': 'Wertaktivität',
  'Value Port': 'Wertport',
  'Value Interface': 'Wertschnittstelle',
  'Market Segment': 'Marktsegment',
  'Start Stimulus': 'Startstimulus',
  'Stop Stimulus': 'Stopp-Stimulus',
  'AND Node': 'AND-Knoten (UND-Verknüpfung)',
  'OR Node': 'OR-Knoten (ODER-Verknüpfung)',
};

export const LOGICAL_NODE_WIDTH = 36;
export const LOGICAL_NODE_PORT_SPACING = 14;

export function getLogicalNodeDimensions(portCount: number) {
  const count = Math.max(2, Math.floor(portCount));
  return {
    width: LOGICAL_NODE_WIDTH,
    height: LOGICAL_NODE_PORT_SPACING * (count - 1) + 12,
  };
}

export function getLogicalNodePortCounts(
  type: 'and' | 'or',
  isMirrored: boolean,
  branchCount = 2,
) {
  if (type === 'and') {
    return isMirrored
      ? { inputCount: 1, outputCount: 2 }
      : { inputCount: 2, outputCount: 1 };
  }

  const count = Math.max(2, Math.floor(branchCount));
  return isMirrored
    ? { inputCount: count, outputCount: 1 }
    : { inputCount: 1, outputCount: count };
}

export function getLogicalHandleRole(
  type: 'and' | 'or',
  isMirrored: boolean,
  branchCount: number,
  handleId: string | null | undefined,
): 'source' | 'target' | null {
  if (!handleId) {
    return null;
  }

  const match = /^(input|output)-(\d+)$/.exec(handleId);
  if (!match) {
    return null;
  }

  const { inputCount, outputCount } = getLogicalNodePortCounts(
    type,
    isMirrored,
    branchCount,
  );
  const index = Number(match[2]);
  if (match[1] === 'input' && index < inputCount) {
    return 'target';
  }
  if (match[1] === 'output' && index < outputCount) {
    return 'source';
  }
  return null;
}

export function createLogicalModelElement(
  type: 'and' | 'or',
  id: string,
  position: { x: number; y: number },
): AndNode | OrNode {
  const name = type === 'and' ? modelElementLabels['AND Node'] : modelElementLabels['OR Node'];
  const base = {
    id,
    name,
    description: '',
    position,
  };

  return type === 'and'
    ? {
        ...base,
        type,
        germanName: 'UND-Verknüpfung',
        englishName: 'AND',
        graphic: 'andConnector',
        isMirrored: false,
      }
    : {
        ...base,
        type,
        germanName: 'ODER-Verknüpfung',
        englishName: 'OR',
        graphic: 'orTree',
        outputCount: 2,
        isMirrored: false,
      };
}

export const ACTIVITY_WIDTH = 150;
export const ACTIVITY_HEIGHT = 40;
export const ACTIVITY_TOP_PADDING = 64;
export const ACTIVITY_GAP = 12;
export const VALUE_PORT_SIZE = 14;
export const VALUE_PORT_GAP = 8;
export const VALUE_PORT_PADDING = 24;
export const STIMULUS_SIZE = 18;
export type ValueInterfaceOrientation = 'vertical' | 'horizontal';
export const VALUE_INTERFACE_DEFAULT_SIZE = { width: 48, height: 120 } as const;
export const VALUE_INTERFACE_HORIZONTAL_DEFAULT_SIZE = {
  width: 120,
  height: 48,
} as const;

export function getValueInterfaceDefaultSize(
  orientation: ValueInterfaceOrientation,
) {
  return orientation === 'horizontal'
    ? VALUE_INTERFACE_HORIZONTAL_DEFAULT_SIZE
    : VALUE_INTERFACE_DEFAULT_SIZE;
}

export function getValueInterfaceOrientation(
  node: Node,
): ValueInterfaceOrientation {
  return node.data.orientation === 'horizontal' ? 'horizontal' : 'vertical';
}

export const CONTAINER_MIN_SIZES = {
  actor: { width: 360, height: 240 },
  'market-segment': { width: 180, height: 110 },
} as const;

type ContainerNodeType = keyof typeof CONTAINER_MIN_SIZES;

export type InterfaceSide = 'top' | 'right' | 'bottom' | 'left';
export type PortDirection = 'toward' | 'away';

function measureLabelWidth(label: string) {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) {
    throw new Error('Unable to measure model element labels without a 2D canvas context.');
  }

  context.font = '600 14px system-ui';
  return context.measureText(label).width;
}

function getNodeDimensions(node: Node, fallbackWidth: number, fallbackHeight: number) {
  return {
    width:
      (typeof node.style?.width === 'number' ? node.style.width : undefined) ??
      node.measured?.width ??
      node.width ??
      fallbackWidth,
    height:
      (typeof node.style?.height === 'number' ? node.style.height : undefined) ??
      node.measured?.height ??
      node.height ??
      fallbackHeight,
  };
}

function getUserResizedDimensions(node: Node, fallbackWidth: number, fallbackHeight: number) {
  const manualSize = node.data.manualSize;
  if (
    typeof manualSize === 'object' &&
    manualSize !== null &&
    'width' in manualSize &&
    typeof manualSize.width === 'number' &&
    'height' in manualSize &&
    typeof manualSize.height === 'number'
  ) {
    return { width: manualSize.width, height: manualSize.height };
  }

  return getNodeDimensions(node, fallbackWidth, fallbackHeight);
}

export function getContainerDimensions(
  type: ContainerNodeType,
  label: string,
  children: Node[],
) {
  const labelPadding = type === 'actor' ? 32 : 40;
  const childrenWidth = children.reduce(
    (width, child) => {
      const childDimensions = getNodeDimensions(child, ACTIVITY_WIDTH, ACTIVITY_HEIGHT);
      return Math.max(width, child.position.x + childDimensions.width + 12);
    },
    0,
  );
  const childrenHeight = children.reduce(
    (height, child) => {
      const childDimensions = getNodeDimensions(child, ACTIVITY_WIDTH, ACTIVITY_HEIGHT);
      return Math.max(height, child.position.y + childDimensions.height + 12);
    },
    0,
  );

  return {
    width: Math.ceil(
      Math.max(
        CONTAINER_MIN_SIZES[type].width,
        measureLabelWidth(label) + labelPadding,
        ACTIVITY_WIDTH + 24,
        childrenWidth,
      ),
    ),
    height: Math.ceil(Math.max(CONTAINER_MIN_SIZES[type].height, childrenHeight)),
  };
}

export function resizeContainerNodes(nodes: Node[]) {
  return nodes.map((node) => {
    if (node.type !== 'actor' && node.type !== 'market-segment') {
      return node;
    }

    const label = typeof node.data.label === 'string' ? node.data.label : '';
    const children = nodes.filter(
      (child) => child.parentId === node.id && child.data.kind === 'value-activity',
    );
    const minimumDimensions = getContainerDimensions(node.type, label, children);
    const userResized = node.data.userResized === true;
    const preferredDimensions = userResized
      ? node.data.isResizing === true
        ? getNodeDimensions(node, minimumDimensions.width, minimumDimensions.height)
        : getUserResizedDimensions(node, minimumDimensions.width, minimumDimensions.height)
      : minimumDimensions;
    const dimensions = userResized
      ? {
          width: Math.max(minimumDimensions.width, preferredDimensions.width),
          height: Math.max(minimumDimensions.height, preferredDimensions.height),
        }
      : minimumDimensions;

    if (
      node.style?.width === dimensions.width &&
      node.style?.height === dimensions.height
    ) {
      return node;
    }

    return {
      ...node,
      style: { ...node.style, ...dimensions },
    };
  });
}

function centerActorValueActivities(nodes: Node[]) {
  return nodes.map((node) => {
    if (node.data.kind !== 'value-activity' || !node.parentId) {
      return node;
    }

    const actor = nodes.find(
      (candidate) => candidate.id === node.parentId && candidate.type === 'actor',
    );
    if (!actor) {
      return node;
    }

    const actorWidth = getNodeDimensions(
      actor,
      CONTAINER_MIN_SIZES.actor.width,
      CONTAINER_MIN_SIZES.actor.height,
    ).width;
    const activityWidth = getNodeDimensions(
      node,
      ACTIVITY_WIDTH,
      ACTIVITY_HEIGHT,
    ).width;
    const x = Math.max(12, (actorWidth - activityWidth) / 2);

    return node.position.x === x
      ? node
      : { ...node, position: { ...node.position, x } };
  });
}

function isInterfaceSide(value: unknown): value is InterfaceSide {
  return value === 'top' || value === 'right' || value === 'bottom' || value === 'left';
}

function getInterfaceDimensions(
  portCount: number,
  userResized: boolean,
  orientation: ValueInterfaceOrientation,
) {
  const portsLength =
    portCount > 0
      ? VALUE_PORT_PADDING * 2 +
        portCount * VALUE_PORT_SIZE +
        (portCount - 1) * VALUE_PORT_GAP
      : 0;
  const defaultSize = getValueInterfaceDefaultSize(orientation);

  if (orientation === 'horizontal') {
    return {
      width: userResized
        ? Math.max(32, portsLength)
        : Math.max(defaultSize.width, portsLength),
      height: userResized ? VALUE_PORT_SIZE + 8 : defaultSize.height,
    };
  }

  return {
    width: userResized ? VALUE_PORT_SIZE + 8 : defaultSize.width,
    height: userResized
      ? Math.max(32, portsLength)
      : Math.max(defaultSize.height, portsLength),
  };
}

function clampAlongHost(position: number, hostLength: number, interfaceLength: number) {
  if (interfaceLength >= hostLength) {
    return (hostLength - interfaceLength) / 2;
  }

  return Math.max(0, Math.min(position, hostLength - interfaceLength));
}

export function resizeModelNodes(nodes: Node[]) {
  let resizedNodes = centerActorValueActivities(nodes);
  resizedNodes = resizeContainerNodes(resizedNodes);
  resizedNodes = centerActorValueActivities(resizedNodes);

  resizedNodes = resizedNodes.map((node) => {
    if (node.type !== 'value-interface' || !isInterfaceSide(node.data.side)) {
      return node;
    }

    const ports = resizedNodes.filter(
      (child) => child.parentId === node.id && child.type === 'value-port',
    );
    const orientation = getValueInterfaceOrientation(node);
    const userResized = node.data.userResized === true;
    const dimensions = getInterfaceDimensions(
      ports.length,
      userResized,
      orientation,
    );
    const defaultSize = getValueInterfaceDefaultSize(orientation);
    const fallbackWidth = defaultSize.width;
    const fallbackHeight = defaultSize.height;
    const preferredDimensions =
      node.data.isResizing === true
        ? getNodeDimensions(node, fallbackWidth, fallbackHeight)
        : getUserResizedDimensions(node, fallbackWidth, fallbackHeight);
    const finalDimensions = userResized
      ? {
          width: Math.max(dimensions.width, preferredDimensions.width),
          height: Math.max(dimensions.height, preferredDimensions.height),
        }
      : dimensions;
    return {
      ...node,
      style: { ...node.style, ...finalDimensions },
    };
  });

  resizedNodes = resizedNodes.map((node) => {
    if (node.type !== 'value-interface' || !node.parentId || !isInterfaceSide(node.data.side)) {
      return node;
    }

    const host = resizedNodes.find((candidate) => candidate.id === node.parentId);
    if (!host) {
      return node;
    }

    const side = node.data.side;
    const defaultSize = getValueInterfaceDefaultSize(
      getValueInterfaceOrientation(node),
    );
    const hostFallback =
      host.type === 'market-segment'
        ? CONTAINER_MIN_SIZES['market-segment']
        : host.type === 'actor'
          ? CONTAINER_MIN_SIZES.actor
          : { width: ACTIVITY_WIDTH, height: ACTIVITY_HEIGHT };
    const hostDimensions = getNodeDimensions(host, hostFallback.width, hostFallback.height);
    const interfaceDimensions = getNodeDimensions(
      node,
      defaultSize.width,
      defaultSize.height,
    );
    const anchor = typeof node.data.anchor === 'number' ? node.data.anchor : 0.5;

    const position =
      side === 'top'
        ? {
            x: clampAlongHost(
              anchor * hostDimensions.width - interfaceDimensions.width / 2,
              hostDimensions.width,
              interfaceDimensions.width,
            ),
            y: -interfaceDimensions.height / 2,
          }
        : side === 'bottom'
          ? {
              x: clampAlongHost(
                anchor * hostDimensions.width - interfaceDimensions.width / 2,
                hostDimensions.width,
                interfaceDimensions.width,
              ),
              y: hostDimensions.height - interfaceDimensions.height / 2,
            }
          : side === 'left'
            ? {
                x: -interfaceDimensions.width / 2,
                y: clampAlongHost(
                  anchor * hostDimensions.height - interfaceDimensions.height / 2,
                  hostDimensions.height,
                  interfaceDimensions.height,
                ),
              }
            : {
                x: hostDimensions.width - interfaceDimensions.width / 2,
                y: clampAlongHost(
                  anchor * hostDimensions.height - interfaceDimensions.height / 2,
                  hostDimensions.height,
                  interfaceDimensions.height,
                ),
              };

    return { ...node, position };
  });

  return resizedNodes.map((node) => {
    if (node.type !== 'value-port' || !node.parentId) {
      return node;
    }

    const parentInterface = resizedNodes.find(
      (candidate) => candidate.id === node.parentId && candidate.type === 'value-interface',
    );
    if (!parentInterface || !isInterfaceSide(parentInterface.data.side)) {
      return node;
    }

    const interfaceDimensions = getNodeDimensions(
      parentInterface,
      getValueInterfaceDefaultSize(
        getValueInterfaceOrientation(parentInterface),
      ).width,
      getValueInterfaceDefaultSize(
        getValueInterfaceOrientation(parentInterface),
      ).height,
    );
    const portDimensions = getNodeDimensions(node, VALUE_PORT_SIZE, VALUE_PORT_SIZE);
    const position = {
      x: Math.max(
        0,
        Math.min(node.position.x, interfaceDimensions.width - portDimensions.width),
      ),
      y: Math.max(
        0,
        Math.min(node.position.y, interfaceDimensions.height - portDimensions.height),
      ),
    };

    return { ...node, position };
  });
}

export type ValuePortArrangement =
  | 'evenly-spaced'
  | 'center-between-long-sides';

export function arrangeValuePorts(
  nodes: Node[],
  interfaceId: string,
  arrangement: ValuePortArrangement,
) {
  const valueInterface = nodes.find(
    (node) => node.id === interfaceId && node.type === 'value-interface',
  );
  if (!valueInterface) {
    return nodes;
  }

  const orientation = getValueInterfaceOrientation(valueInterface);
  const isHorizontal = orientation === 'horizontal';
  const ports = nodes
    .filter(
      (node) => node.parentId === interfaceId && node.type === 'value-port',
    )
    .sort((first, second) =>
      isHorizontal
        ? first.position.x - second.position.x ||
          first.position.y - second.position.y
        : first.position.y - second.position.y ||
          first.position.x - second.position.x,
    );
  if (ports.length === 0) {
    return nodes;
  }

  const defaultSize = getValueInterfaceDefaultSize(orientation);
  const interfaceDimensions = getNodeDimensions(
    valueInterface,
    defaultSize.width,
    defaultSize.height,
  );
  const totalPortLength = ports.reduce(
    (length, port) => {
      const dimensions = getNodeDimensions(port, VALUE_PORT_SIZE, VALUE_PORT_SIZE);
      return length + (isHorizontal ? dimensions.width : dimensions.height);
    },
    0,
  );
  const gap = Math.max(
    0,
    ((isHorizontal ? interfaceDimensions.width : interfaceDimensions.height) -
      totalPortLength) /
      (ports.length + 1),
  );
  const positionsAlongLength = new Map<string, number>();
  let nextPosition = gap;
  ports.forEach((port) => {
    positionsAlongLength.set(port.id, nextPosition);
    const dimensions = getNodeDimensions(port, VALUE_PORT_SIZE, VALUE_PORT_SIZE);
    nextPosition +=
      (isHorizontal ? dimensions.width : dimensions.height) + gap;
  });

  return resizeModelNodes(
    nodes.map((node) => {
      if (node.parentId !== interfaceId || node.type !== 'value-port') {
        return node;
      }

      const dimensions = getNodeDimensions(node, VALUE_PORT_SIZE, VALUE_PORT_SIZE);
      const positionAlongLength = positionsAlongLength.get(node.id);
      let x = node.position.x;
      let y = node.position.y;
      if (arrangement === 'evenly-spaced') {
        if (positionAlongLength === undefined) {
          throw new Error(`Für Wertport "${node.id}" wurde keine Position berechnet.`);
        }
        if (isHorizontal) {
          x = positionAlongLength;
        } else {
          y = positionAlongLength;
        }
      } else if (isHorizontal) {
        y = (interfaceDimensions.height - dimensions.height) / 2;
      } else {
        x = (interfaceDimensions.width - dimensions.width) / 2;
      }

      return {
        ...node,
        position: {
          x,
          y,
        },
      };
    }),
  );
}

export const initialNodes: Node[] = [
  {
    id: 'actor-1',
    type: 'actor',
    position: { x: 100, y: 100 },
    data: { label: modelElementLabels.Actor, description: '' },
    style: CONTAINER_MIN_SIZES.actor,
  },
  {
    id: 'activity-1',
    parentId: 'actor-1',
    extent: 'parent',
    position: {
      x: (CONTAINER_MIN_SIZES.actor.width - ACTIVITY_WIDTH) / 2,
      y: ACTIVITY_TOP_PADDING,
    },
    data: {
      label: modelElementLabels['Value Activity'],
      description: '',
      kind: 'value-activity',
    },
  },
];

export type SelectedModelElement = {
  id: string;
  type: string;
  label: string;
  description: string;
  direction?: PortDirection;
  hostSide?: InterfaceSide;
  valueObject?: string;
  inputCount?: number;
  outputCount?: number;
  valuePortCount?: number;
  orientation?: ValueInterfaceOrientation;
  isMirrored?: boolean;
  incomingCount?: number;
  outgoingCount?: number;
  isComplete?: boolean;
  validationMessages?: string[];
};

export type ModelElementChanges = Partial<
  Pick<
    SelectedModelElement,
    'label' | 'description' | 'direction' | 'valueObject' | 'outputCount' | 'isMirrored'
  >
>;
