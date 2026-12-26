import { cashDataSchema, EMPTY_CASH_DATA, type CashData } from "@/lib/finance/model";

const STORE = "workspaces";

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("cloudscal-cash", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact(
  scope: string,
  update?: (current: CashData) => CashData,
): Promise<CashData> {
  const database = await openDatabase();
  try {
    return await new Promise<CashData>((resolve, reject) => {
      const transaction = database.transaction(STORE, update ? "readwrite" : "readonly");
      const store = transaction.objectStore(STORE);
      const request = store.get(scope);
      let result: CashData;
      transaction.onabort = () => reject(transaction.error ?? new Error("Não foi possível acessar o caixa local."));
      transaction.oncomplete = () => resolve(result);
      request.onsuccess = () => {
        try {
          const current = request.result === undefined ? EMPTY_CASH_DATA : cashDataSchema.parse(request.result);
          result = update ? cashDataSchema.parse(update(current)) : current;
          if (update) store.put(result, scope);
        } catch (error) {
          reject(error);
          transaction.abort();
        }
      };
    });
  } finally {
    database.close();
  }
}

export function loadCashData(scope: string) {
  return transact(scope);
}

export function updateCashData(scope: string, update: (current: CashData) => CashData) {
  return transact(scope, update);
}
