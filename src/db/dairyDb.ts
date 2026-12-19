import type {
  CashAdvance,
  DairyBackupPayload,
  DairySettings,
  KilofatLedgerPeriod,
  MilkEntry,
  Party,
  PaymentRecord,
  SmsLogRecord,
  Trader,
} from '../types/dairy';
import {
  DEFAULT_COMMON_RATE,
  DEFAULT_SETTINGS,
  DEFAULT_SMS_GATEWAY,
  DEFAULT_SMS_TEMPLATES,
  SEED_CASH_ADVANCES,
  SEED_ENTRIES,
  SEED_PARTIES,
  SEED_PAYMENTS,
  SEED_TRADERS,
} from './seedData';
import {
  CLOUD_SYNCED_FLAG_KEY,
  clearCloudStore,
  markCloudSyncedFlag,
  pushFullSnapshotToCloud,
  queueCloudDelete,
  queueCloudSet,
  type SyncStoreName,
} from './cloudSync';

const DB_NAME = 'BrahmaniMilkDairyDB';
const DB_VERSION = 4;
const LS_FALLBACK_KEY = 'brahmani_milk_dairy_store_v2';

const STORES = {
  parties: 'parties',
  traders: 'traders',
  entries: 'entries',
  cashAdvances: 'cashAdvances',
  payments: 'payments',
  smsLogs: 'smsLogs',
  kilofatLedgers: 'kilofatLedgers',
  settings: 'settings',
} as const;

export interface StoredSnapshot {
  parties: Party[];
  traders: Trader[];
  entries: MilkEntry[];
  cashAdvances: CashAdvance[];
  payments: PaymentRecord[];
  smsLogs: SmsLogRecord[];
  kilofatLedgers?: KilofatLedgerPeriod[];
  settings: DairySettings;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let useLocalStorageFallback = false;

function readLocalStorage(): StoredSnapshot | null {
  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredSnapshot;
  } catch {
    return null;
  }
}

function writeLocalStorage(snapshot: StoredSnapshot): void {
  try {
    window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage quota or restricted iframe
  }
}

function getSettingsId(settings: DairySettings): string {
  const candidate = (settings as { id?: unknown }).id;
  return typeof candidate === 'string' && candidate.trim()
    ? candidate
    : 'default';
}

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      useLocalStorageFallback = true;
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORES.parties)) {
          db.createObjectStore(STORES.parties, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.traders)) {
          db.createObjectStore(STORES.traders, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.entries)) {
          const store = db.createObjectStore(STORES.entries, { keyPath: 'id' });
          store.createIndex('by_kind_date', ['kind', 'date'], { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.cashAdvances)) {
          db.createObjectStore(STORES.cashAdvances, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.payments)) {
          db.createObjectStore(STORES.payments, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.smsLogs)) {
          db.createObjectStore(STORES.smsLogs, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.kilofatLedgers)) {
          db.createObjectStore(STORES.kilofatLedgers, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings, { keyPath: 'id' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        useLocalStorageFallback = true;
        reject(request.error ?? new Error('Failed to open IndexedDB'));
      };
    } catch (err) {
      useLocalStorageFallback = true;
      reject(err);
    }
  });

  return dbPromise;
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T>(storeName: string, item: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName: string, id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function replaceSingleStoreInIDB<T>(
  storeName: string,
  items: T[]
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    items.forEach((item) => store.put(item));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function replaceAllDataInIDB(snapshot: StoredSnapshot): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [
        STORES.parties,
        STORES.traders,
        STORES.entries,
        STORES.cashAdvances,
        STORES.payments,
        STORES.smsLogs,
        STORES.kilofatLedgers,
        STORES.settings,
      ],
      'readwrite'
    );

    const partyStore = tx.objectStore(STORES.parties);
    partyStore.clear();
    snapshot.parties.forEach((p) => partyStore.put(p));

    const traderStore = tx.objectStore(STORES.traders);
    traderStore.clear();
    snapshot.traders.forEach((t) => traderStore.put(t));

    const entryStore = tx.objectStore(STORES.entries);
    entryStore.clear();
    snapshot.entries.forEach((e) => entryStore.put(e));

    const advStore = tx.objectStore(STORES.cashAdvances);
    advStore.clear();
    snapshot.cashAdvances.forEach((a) => advStore.put(a));

    const payStore = tx.objectStore(STORES.payments);
    payStore.clear();
    snapshot.payments.forEach((p) => payStore.put(p));

    const smsStore = tx.objectStore(STORES.smsLogs);
    smsStore.clear();
    (snapshot.smsLogs ?? []).forEach((s) => smsStore.put(s));

    const kfLedgerStore = tx.objectStore(STORES.kilofatLedgers);
    kfLedgerStore.clear();
    (snapshot.kilofatLedgers ?? []).forEach((k) => kfLedgerStore.put(k));

    const settingsStore = tx.objectStore(STORES.settings);
    settingsStore.clear();
    settingsStore.put(snapshot.settings);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function normalizeSettings(raw?: DairySettings | null): DairySettings {
  const base = raw ?? DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...base,
    commonRate: {
      ...DEFAULT_COMMON_RATE,
      ...(base.commonRate ?? {}),
      spFixedRate:
        base.commonRate?.spFixedRate ??
        base.spDefaultRate ??
        DEFAULT_COMMON_RATE.spFixedRate,
    },
    smsGateway: {
      ...DEFAULT_SMS_GATEWAY,
      ...(base.smsGateway ?? {}),
      templates: {
        ...DEFAULT_SMS_TEMPLATES,
        ...(base.smsGateway?.templates ?? {}),
      },
    },
  };
}

function getSeedSnapshot(): StoredSnapshot {
  return {
    parties: SEED_PARTIES,
    traders: SEED_TRADERS,
    entries: SEED_ENTRIES,
    cashAdvances: SEED_CASH_ADVANCES,
    payments: SEED_PAYMENTS,
    smsLogs: [],
    kilofatLedgers: [],
    settings: normalizeSettings(DEFAULT_SETTINGS),
  };
}

export async function initializeAndLoadAll(): Promise<StoredSnapshot> {
  const seedSnapshot = getSeedSnapshot();
  const alreadyCloudSynced =
    typeof window !== 'undefined' &&
    window.localStorage.getItem(CLOUD_SYNCED_FLAG_KEY) === 'true';

  try {
    const [
      parties,
      traders,
      entries,
      cashAdvances,
      payments,
      smsLogs,
      kilofatLedgers,
      settingsList,
    ] = await Promise.all([
      getAllFromStore<Party>(STORES.parties),
      getAllFromStore<Trader>(STORES.traders),
      getAllFromStore<MilkEntry>(STORES.entries),
      getAllFromStore<CashAdvance>(STORES.cashAdvances),
      getAllFromStore<PaymentRecord>(STORES.payments),
      getAllFromStore<SmsLogRecord>(STORES.smsLogs),
      getAllFromStore<KilofatLedgerPeriod>(STORES.kilofatLedgers),
      getAllFromStore<DairySettings>(STORES.settings),
    ]);

    // First launch OR upgrade from v1 where traders & cashAdvances didn't exist yet
    if (
      !alreadyCloudSynced &&
      (settingsList.length === 0 ||
        (traders.length === 0 &&
          cashAdvances.length === 0 &&
          entries.length < 15))
    ) {
      await replaceAllDataInIDB(seedSnapshot);
      writeLocalStorage(seedSnapshot);
      return seedSnapshot;
    }

    const loaded: StoredSnapshot = {
      parties,
      traders:
        alreadyCloudSynced || traders.length > 0 ? traders : SEED_TRADERS,
      entries,
      cashAdvances,
      payments,
      smsLogs: smsLogs ?? [],
      kilofatLedgers: kilofatLedgers ?? [],
      settings: normalizeSettings(settingsList[0]),
    };
    writeLocalStorage(loaded);
    return loaded;
  } catch {
    useLocalStorageFallback = true;
    const cached = readLocalStorage();
    if (cached) {
      return {
        parties: cached.parties ?? (alreadyCloudSynced ? [] : SEED_PARTIES),
        traders: cached.traders ?? (alreadyCloudSynced ? [] : SEED_TRADERS),
        entries: cached.entries ?? (alreadyCloudSynced ? [] : SEED_ENTRIES),
        cashAdvances:
          cached.cashAdvances ?? (alreadyCloudSynced ? [] : SEED_CASH_ADVANCES),
        payments: cached.payments ?? (alreadyCloudSynced ? [] : SEED_PAYMENTS),
        smsLogs: cached.smsLogs ?? [],
        kilofatLedgers: cached.kilofatLedgers ?? [],
        settings: normalizeSettings(cached.settings),
      };
    }
    writeLocalStorage(seedSnapshot);
    return seedSnapshot;
  }
}

export async function applyRemoteStoreToDb(
  storeName: SyncStoreName,
  items: unknown[]
): Promise<void> {
  if (storeName === 'settings' && items.length === 0) return;

  const toStore =
    storeName === 'settings'
      ? [normalizeSettings(items[0] as DairySettings)]
      : items;

  const cached = readLocalStorage();
  if (cached) {
    const next: StoredSnapshot =
      storeName === 'settings'
        ? { ...cached, settings: toStore[0] as DairySettings }
        : { ...cached, [storeName]: toStore };
    writeLocalStorage(next);
  }

  markCloudSyncedFlag();

  if (useLocalStorageFallback) return;
  try {
    await replaceSingleStoreInIDB(storeName, toStore);
  } catch {
    useLocalStorageFallback = true;
  }
}

export async function replaceLocalWithCloudSnapshot(
  snapshot: StoredSnapshot
): Promise<StoredSnapshot> {
  const normalized: StoredSnapshot = {
    parties: snapshot.parties ?? [],
    traders: snapshot.traders ?? [],
    entries: snapshot.entries ?? [],
    cashAdvances: snapshot.cashAdvances ?? [],
    payments: snapshot.payments ?? [],
    smsLogs: snapshot.smsLogs ?? [],
    kilofatLedgers: snapshot.kilofatLedgers ?? [],
    settings: normalizeSettings(snapshot.settings),
  };
  markCloudSyncedFlag();
  writeLocalStorage(normalized);
  if (!useLocalStorageFallback) {
    try {
      await replaceAllDataInIDB(normalized);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  return normalized;
}

export async function saveEntryToDb(
  entry: MilkEntry,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await putInStore(STORES.entries, entry);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudSet('entries', entry.id, entry);
}

export async function deleteEntryFromDb(
  entryId: string,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await deleteFromStore(STORES.entries, entryId);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudDelete('entries', entryId);
}

export async function savePartyToDb(
  party: Party,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await putInStore(STORES.parties, party);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudSet('parties', party.id, party);
}

export async function deletePartyFromDb(
  partyId: string,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await deleteFromStore(STORES.parties, partyId);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudDelete('parties', partyId);
}

export async function saveTraderToDb(
  trader: Trader,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await putInStore(STORES.traders, trader);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudSet('traders', trader.id, trader);
}

export async function deleteTraderFromDb(
  traderId: string,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await deleteFromStore(STORES.traders, traderId);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudDelete('traders', traderId);
}

export async function saveCashAdvanceToDb(
  advance: CashAdvance,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await putInStore(STORES.cashAdvances, advance);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudSet('cashAdvances', advance.id, advance);
}

export async function deleteCashAdvanceFromDb(
  advanceId: string,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await deleteFromStore(STORES.cashAdvances, advanceId);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudDelete('cashAdvances', advanceId);
}

export async function savePaymentToDb(
  payment: PaymentRecord,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await putInStore(STORES.payments, payment);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudSet('payments', payment.id, payment);
}

export async function deletePaymentFromDb(
  paymentId: string,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await deleteFromStore(STORES.payments, paymentId);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudDelete('payments', paymentId);
}

export async function saveKilofatLedgerToDb(
  ledger: KilofatLedgerPeriod,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await putInStore(STORES.kilofatLedgers, ledger);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudSet('kilofatLedgers', ledger.id, ledger);
}

export async function deleteKilofatLedgerFromDb(
  ledgerId: string,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await deleteFromStore(STORES.kilofatLedgers, ledgerId);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudDelete('kilofatLedgers', ledgerId);
}

export async function saveSettingsToDb(
  settings: DairySettings,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await putInStore(STORES.settings, settings);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudSet('settings', getSettingsId(settings), settings);
}

export async function saveSmsLogToDb(
  log: SmsLogRecord,
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      await putInStore(STORES.smsLogs, log);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  queueCloudSet('smsLogs', log.id, log);
}

export async function clearSmsLogsFromDb(
  allSnapshot?: StoredSnapshot
): Promise<void> {
  if (allSnapshot) writeLocalStorage(allSnapshot);
  if (!useLocalStorageFallback) {
    try {
      const db = await openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORES.smsLogs, 'readwrite');
        tx.objectStore(STORES.smsLogs).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      useLocalStorageFallback = true;
    }
  }
  void clearCloudStore('smsLogs');
}

export async function saveFullSnapshotToDb(
  snapshot: StoredSnapshot,
  options?: { skipCloud?: boolean }
): Promise<void> {
  const normalized: StoredSnapshot = {
    ...snapshot,
    smsLogs: snapshot.smsLogs ?? [],
    kilofatLedgers: snapshot.kilofatLedgers ?? [],
    settings: normalizeSettings(snapshot.settings),
  };
  writeLocalStorage(normalized);
  if (!useLocalStorageFallback) {
    try {
      await replaceAllDataInIDB(normalized);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  if (!options?.skipCloud) {
    void pushFullSnapshotToCloud(normalized);
  }
}

export async function restoreFullBackupToDb(
  payload: DairyBackupPayload
): Promise<StoredSnapshot> {
  const snapshot: StoredSnapshot = {
    parties: Array.isArray(payload.parties) ? payload.parties : [],
    traders: Array.isArray(payload.traders) ? payload.traders : SEED_TRADERS,
    entries: Array.isArray(payload.entries) ? payload.entries : [],
    cashAdvances: Array.isArray(payload.cashAdvances)
      ? payload.cashAdvances
      : [],
    payments: Array.isArray(payload.payments) ? payload.payments : [],
    smsLogs: Array.isArray(payload.smsLogs) ? payload.smsLogs : [],
    kilofatLedgers: Array.isArray(payload.kilofatLedgers)
      ? payload.kilofatLedgers
      : [],
    settings: normalizeSettings(payload.settings),
  };
  writeLocalStorage(snapshot);
  if (!useLocalStorageFallback) {
    try {
      await replaceAllDataInIDB(snapshot);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  void pushFullSnapshotToCloud(snapshot, { replaceMissing: true });
  return snapshot;
}

export async function resetToDemoData(): Promise<StoredSnapshot> {
  const snapshot = getSeedSnapshot();
  writeLocalStorage(snapshot);
  if (!useLocalStorageFallback) {
    try {
      await replaceAllDataInIDB(snapshot);
    } catch {
      useLocalStorageFallback = true;
    }
  }
  return snapshot;
}
