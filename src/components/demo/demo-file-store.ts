"use client";

const databaseName = "directscal-demo-files";
const storeName = "files";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function operate<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = action(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      request.onerror = () => reject(request.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { database.close(); }
}

export async function saveDemoFile(id: string, file: File) {
  // Em sessões privadas o WebKit pode recusar File no IndexedDB.
  const bytes = await file.arrayBuffer();
  return operate("readwrite", store => store.put(bytes, id));
}

export function getDemoFile(id: string) {
  return operate<ArrayBuffer | File | undefined>("readonly", store => store.get(id));
}

export function removeDemoFile(id: string) { return operate("readwrite", store => store.delete(id)); }
export function clearDemoFiles() { return operate("readwrite", store => store.clear()); }
