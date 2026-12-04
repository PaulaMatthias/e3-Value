//TypeScript-Typen für e3-Value-Elemente

/*
 * e3-Value Editor
 * Datenmodell mit Elementtypen, Beziehungen und JSON-Serialisierung
 */

// ==================================================
// 1. GEMEINSAME EIGENSCHAFTEN
// ==================================================

export interface BaseElement {
  id: string;
  name: string;
  description?: string;

  position: {
    x: number;
    y: number;
  };
}

// ==================================================
// 2. GRAFISCHE DARSTELLUNGEN
// ==================================================

export type GraphicRepresentation =
  | "rectangle"
  | "roundedRectangle"
  | "roundedOval"
  | "triangle"
  | "overlappingRectangles"
  | "opposingArrows"
  | "moneyDataArrows"
  | "andConnector"
  | "orTree"
  | "redCircle"
  | "redDoubleCircle";

// ==================================================
// 3. ELEMENTTYPEN
// ==================================================

export type ModelElementType =
  | "actor"
  | "partnership"
  | "marketSegment"
  | "valueActivity"
  | "valueInterface"
  | "valuePort"
  | "and"
  | "or"
  | "startStimulus"
  | "stopStimulus";

// ==================================================
// 4. GRUNDLAGE FÜR MODELL-ELEMENTE
// ==================================================

export interface ModelElementBase extends BaseElement {
  type: ModelElementType;
  germanName: string;
  englishName: string;
  graphic: GraphicRepresentation;
}

// ==================================================
// 5. AKTEUR
// ==================================================

export interface Actor extends ModelElementBase {
  type: "actor";
  germanName: "Akteur";
  englishName: "Actor";
  graphic: "rectangle";

  isEconomicallyIndependent: boolean;
  economicGoal: string;
}

// ==================================================
// 6. PARTNERSCHAFT
// ==================================================

export interface Partnership extends ModelElementBase {
  type: "partnership";
  germanName: "Partnerschaft";
  englishName: "Partnership";
  graphic: "overlappingRectangles";

  actorIds: string[];
}

// ==================================================
// 7. MARKTSEGMENT
// ==================================================

export interface MarketSegment extends ModelElementBase {
  type: "marketSegment";
  germanName: "Marktsegment";
  englishName: "Market Segment";
  graphic: "roundedRectangle";

  memberActorIds: string[];
  selectionCriteria?: string;
}

// ==================================================
// 8. EIGENTÜMER EINER WERTSCHNITTSTELLE
// ==================================================

export type ValueInterfaceOwner =
  | {
      ownerType: "actor";
      ownerId: string;
    }
  | {
      ownerType: "marketSegment";
      ownerId: string;
    }
  | {
      ownerType: "valueActivity";
      ownerId: string;
    }
  | {
      ownerType: "partnership";
      ownerId: string;
    };

// ==================================================
// 9. WERTSCHNITTSTELLE
// ==================================================

export interface ValueInterface extends ModelElementBase {
  type: "valueInterface";
  germanName: "Wertschnittstelle";
  englishName: "Value Interface";
  graphic: "roundedOval";

  owner: ValueInterfaceOwner;
  portIds: string[];
  orientation?: "vertical" | "horizontal";
}

// ==================================================
// 10. WERTPORT
// ==================================================

export interface ValuePort extends ModelElementBase {
  type: "valuePort";
  germanName: "Wertport";
  englishName: "Value Port";
  graphic: "triangle";

  interfaceId: string;
  portRole: "in" | "out";
}

// ==================================================
// 11. WERTOBJEKT
// ==================================================

export interface ValueObject extends BaseElement {
  objectType:
    | "money"
    | "good"
    | "service"
    | "serviceOutcome"
    | "other";

  measurementUnit?: string;
  graphic: "moneyDataArrows";
}

// ==================================================
// 12. WERTAKTIVITÄT
// ==================================================

export interface ValueActivityLabelPosition {
  x: number;
  y: number;
}

export function isValueActivityLabelPosition(
  value: unknown,
): value is ValueActivityLabelPosition {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const position = value as { x?: unknown; y?: unknown };
  return (
    typeof position.x === "number" &&
    Number.isFinite(position.x) &&
    position.x >= 0 &&
    position.x <= 1 &&
    typeof position.y === "number" &&
    Number.isFinite(position.y) &&
    position.y >= 0 &&
    position.y <= 1
  );
}

export interface ValueActivity extends ModelElementBase {
  type: "valueActivity";
  germanName: "Wertaktivität";
  englishName: "Value Activity";
  graphic: "roundedRectangle";

  performedBy:
    | {
        ownerType: "actor";
        ownerId: string;
      }
    | {
        ownerType: "marketSegment";
        ownerId: string;
      };

  labelPosition?: ValueActivityLabelPosition;
  expectedBenefit?: string;
}

// ==================================================
// 13. UND-VERKNÜPFUNG
// ==================================================

export interface AndNode extends ModelElementBase {
  type: "and";
  germanName: "UND-Verknüpfung";
  englishName: "AND";
  graphic: "andConnector";
  isMirrored?: boolean;
}

// ==================================================
// 14. ODER-VERKNÜPFUNG
// ==================================================

export interface OrNode extends ModelElementBase {
  type: "or";
  germanName: "ODER-Verknüpfung";
  englishName: "OR";
  graphic: "orTree";
  outputCount?: number;
  isMirrored?: boolean;
}

// ==================================================
// 15. STARTEREIGNIS
// ==================================================

export interface StartStimulus extends ModelElementBase {
  type: "startStimulus";
  germanName: "Startstimulus";
  englishName: "Start Stimulus";
  graphic: "redCircle";
}

// ==================================================
// 16. ENDEEREIGNIS
// ==================================================

export interface StopStimulus extends ModelElementBase {
  type: "stopStimulus";
  germanName: "Stopp-Stimulus";
  englishName: "Stop Stimulus";
  graphic: "redDoubleCircle";
}

// ==================================================
// 17. GESAMTHEIT ALLER MODELL-ELEMENTE
// ==================================================

export type ModelElement =
  | Actor
  | Partnership
  | MarketSegment
  | ValueActivity
  | ValueInterface
  | ValuePort
  | AndNode
  | OrNode
  | StartStimulus
  | StopStimulus;

// ==================================================
// 18. WERTTRANSFER
// ==================================================

export interface ValueTransfer {
  id: string;

  providerPortId: string;
  requesterPortId: string;

  valueObjectId: string;

  graphic: "opposingArrows";
}

// ==================================================
// 19. WERTTRANSAKTION
// ==================================================

export interface ValueTransaction {
  id: string;

  triggeringInterfaceIds: string[];
  valueTransferIds: string[];
}

// ==================================================
// 20. ABHÄNGIGKEITSVERBINDUNG
// ==================================================

export interface DependencyConnection {
  id: string;

  sourceElementId: string;
  targetElementId: string;
  sourceHandleId?: string;
  targetHandleId?: string;
}

// ==================================================
// 21. ABHÄNGIGKEITSGRAPH
// ==================================================

export interface DependencyGraph {
  id: string;
  name: string;
  description?: string;

  nodeIds: string[];
  connections: DependencyConnection[];
}

// ==================================================
// 22. ZENTRALE BEZIEHUNGEN
// ==================================================

export interface ModelRelationships {
  partnerships: {
    partnershipId: string;
    actorIds: string[];
  }[];

  marketSegments: {
    marketSegmentId: string;
    actorIds: string[];
  }[];

  valueInterfaces: {
    interfaceId: string;
    owner: ValueInterfaceOwner;
  }[];

  valuePorts: {
    interfaceId: string;
    portIds: string[];
  }[];

  valueActivities: {
    activityId: string;
    performedBy: ValueActivity["performedBy"];
  }[];
}

// ==================================================
// 23. ZENTRALES E3-VALUE-MODELL
// ==================================================

export interface E3ValueModel {
  id: string;
  name: string;
  description?: string;

  elements: ModelElement[];

  valueObjects: ValueObject[];
  valueTransfers: ValueTransfer[];
  valueTransactions: ValueTransaction[];

  dependencyConnections: DependencyConnection[];
  dependencyGraphs: DependencyGraph[];

  relationships: ModelRelationships;

  createdAt: string;
  updatedAt: string;

  version: string;
}

// ==================================================
// 24. LEERES E3-VALUE-MODELL ERSTELLEN
// ==================================================

export function createEmptyE3ValueModel(
  name: string
): E3ValueModel {
  const now = new Date().toISOString();

  return {
    id: crypto.randomUUID(),
    name,

    description: "",

    elements: [],

    valueObjects: [],
    valueTransfers: [],
    valueTransactions: [],

    dependencyConnections: [],
    dependencyGraphs: [],

    relationships: {
      partnerships: [],
      marketSegments: [],
      valueInterfaces: [],
      valuePorts: [],
      valueActivities: [],
    },

    createdAt: now,
    updatedAt: now,

    version: "1.0.0",
  };
}

// ==================================================
// 25. JSON-SERIALISIERUNG
// ==================================================

/**
 * Wandelt ein vollständiges e3-Value-Modell
 * in einen JSON-Text um.
 *
 * Der JSON-Text kann beispielsweise als Datei
 * gespeichert oder an andere Anwendungen
 * übertragen werden.
 */
export function serializeE3ValueModel(
  model: E3ValueModel
): string {
  return JSON.stringify(model, null, 2);
}

// ==================================================
// 26. JSON-DESERIALISIERUNG
// ==================================================

/**
 * Wandelt einen JSON-Text wieder in ein
 * e3-Value-Modell um.
 *
 * Die Funktion prüft zunächst die grundlegende
 * Struktur der eingelesenen Daten.
 */
export function deserializeE3ValueModel(
  json: string
): E3ValueModel {
  let parsedModel: unknown;

  try {
    parsedModel = JSON.parse(json);
  } catch {
    throw new Error(
      "Die JSON-Datei enthält kein gültiges JSON-Format."
    );
  }

  if (
    typeof parsedModel !== "object" ||
    parsedModel === null ||
    Array.isArray(parsedModel)
  ) {
    throw new Error(
      "Die JSON-Datei enthält kein gültiges e3-Value-Modell."
    );
  }

  const model = parsedModel as Record<string, unknown>;

  const requiredArrays = [
    "elements",
    "valueObjects",
    "valueTransfers",
    "valueTransactions",
    "dependencyConnections",
    "dependencyGraphs",
  ];

  const hasValidArrays = requiredArrays.every(
    (key) => Array.isArray(model[key])
  );

  const relationships = model["relationships"];

  const hasValidRelationships =
    typeof relationships === "object" &&
    relationships !== null &&
    !Array.isArray(relationships);

  if (
    typeof model["id"] !== "string" ||
    typeof model["name"] !== "string" ||
    typeof model["createdAt"] !== "string" ||
    typeof model["updatedAt"] !== "string" ||
    typeof model["version"] !== "string" ||
    !hasValidArrays ||
    !hasValidRelationships
  ) {
    throw new Error(
      "Die JSON-Datei entspricht nicht der grundlegenden Struktur eines e3-Value-Modells."
    );
  }

  return model as unknown as E3ValueModel;
}

// ==================================================
// 27. MODELL ALS JSON-DATEI EXPORTIEREN
// ==================================================

/**
 * Erstellt aus einem e3-Value-Modell einen JSON-Text.
 *
 * Diese Funktion liefert den Inhalt für einen
 * späteren Datei-Download.
 */
export function exportE3ValueModelAsJSON(
  model: E3ValueModel
): string {
  return serializeE3ValueModel(model);
}

// ==================================================
// 28. JSON-DATEI IMPORTIEREN
// ==================================================

/**
 * Liest einen JSON-Text ein und erstellt daraus
 * wieder ein e3-Value-Modell.
 */
export function importE3ValueModelFromJSON(
  json: string
): E3ValueModel {
  return deserializeE3ValueModel(json);
}

