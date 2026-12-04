import type { Edge, Node } from '@xyflow/react';
import type { E3ValueModel } from '../types/model';

export type LocalWorkspace = {
  nodes: Node[];
  edges: Edge[];
  model: E3ValueModel;
};

export type LocalSaveStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'error';

type PersistedWorkspace = LocalWorkspace & {
  schemaVersion: 1;
};

const DATABASE_NAME = 'e3-value-editor';
const DATABASE_VERSION = 1;
const OBJECT_STORE_NAME = 'workspace';
const WORKSPACE_KEY = 'current';

let saveQueue: Promise<void> = Promise.resolve();

function openDatabase() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB ist in diesem Browser nicht verfügbar.'));
  }

  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    let settled = false;

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(OBJECT_STORE_NAME)) {
        database.createObjectStore(OBJECT_STORE_NAME);
      }
    };
    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) {
        return;
      }
      settled = true;
      reject(request.error ?? new Error('Die lokale Datenbank konnte nicht geöffnet werden.'));
    };
    request.onblocked = () => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new Error('Die lokale Datenbank ist durch einen anderen Tab blockiert.'));
    };
  });
}

function isPersistedWorkspace(value: unknown): value is PersistedWorkspace {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const workspace = value as Record<string, unknown>;
  const model = workspace.model;
  if (typeof model !== 'object' || model === null) {
    return false;
  }

  const modelRecord = model as Record<string, unknown>;
  return (
    workspace.schemaVersion === DATABASE_VERSION &&
    Array.isArray(workspace.nodes) &&
    Array.isArray(workspace.edges) &&
    Array.isArray(modelRecord.elements) &&
    Array.isArray(modelRecord.valueObjects) &&
    Array.isArray(modelRecord.valueTransfers) &&
    Array.isArray(modelRecord.valueTransactions) &&
    Array.isArray(modelRecord.dependencyConnections) &&
    Array.isArray(modelRecord.dependencyGraphs)
  );
}

export async function loadLocalWorkspace(): Promise<LocalWorkspace | null> {
  const database = await openDatabase();
  try {
    return await new Promise<LocalWorkspace | null>((resolve, reject) => {
      const transaction = database.transaction(OBJECT_STORE_NAME, 'readonly');
      const request = transaction.objectStore(OBJECT_STORE_NAME).get(WORKSPACE_KEY);

      request.onsuccess = () => {
        if (request.result === undefined) {
          resolve(null);
          return;
        }
        if (!isPersistedWorkspace(request.result)) {
          reject(new Error('Der lokal gespeicherte Modellstand ist ungültig.'));
          return;
        }
        resolve({
          nodes: request.result.nodes,
          edges: request.result.edges,
          model: request.result.model,
        });
      };
      request.onerror = () => {
        reject(request.error ?? new Error('Der lokale Modellstand konnte nicht geladen werden.'));
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('Das Laden des lokalen Modellstands wurde abgebrochen.'));
      };
    });
  } finally {
    database.close();
  }
}

async function writeWorkspace(workspace: LocalWorkspace) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(OBJECT_STORE_NAME, 'readwrite');
      transaction.objectStore(OBJECT_STORE_NAME).put(
        { ...workspace, schemaVersion: DATABASE_VERSION } satisfies PersistedWorkspace,
        WORKSPACE_KEY,
      );
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => {
        reject(transaction.error ?? new Error('Der lokale Modellstand konnte nicht gespeichert werden.'));
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('Das Speichern des lokalen Modellstands wurde abgebrochen.'));
      };
    });
  } finally {
    database.close();
  }
}

export function saveLocalWorkspace(workspace: LocalWorkspace): Promise<void> {
  const nextSave = saveQueue.then(
    () => writeWorkspace(workspace),
    () => writeWorkspace(workspace),
  );
  saveQueue = nextSave;
  return nextSave;
}
