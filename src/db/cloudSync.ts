import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import type {
  CashAdvance,
  DairySettings,
  KilofatLedgerPeriod,
  MilkEntry,
  Party,
  PaymentRecord,
  SmsLogRecord,
  Trader,
} from '../types/dairy';

export const DAIRY_DOC_ID = 'gundau';
export const CLOUD_SYNCED_FLAG_KEY = 'brahmani_cloud_synced_v1';
const PENDING_OPS_KEY = 'brahmani_cloud_pending_ops_v1';
const BATCH_CHUNK_SIZE = 400;

export type SyncStoreName =
  | 'parties'
  | 'traders'
  | 'entries'
  | 'cashAdvances'
  | 'payments'
  | 'smsLogs'
  | 'kilofatLedgers'
  | 'settings';

export const ALL_SYNC_STORES: SyncStoreName[] = [
  'parties',
  'traders',
  'entries',
  'cashAdvances',
  'payments',
  'smsLogs',
  'kilofatLedgers',
  'settings',
];

export type SyncStatus =
  | 'signed-out'
  | 'connecting'
  | 'synced'
  | 'syncing'
  | 'offline'
  | 'error';

export interface SyncStatusInfo {
  status: SyncStatus;
  email: string | null;
  lastSyncedAt: string | null;
  pendingCount: number;
  error: string | null;
}

export interface CloudSnapshotData {
  parties: Party[];
  traders: Trader[];
  entries: MilkEntry[];
  cashAdvances: CashAdvance[];
  payments: PaymentRecord[];
  smsLogs: SmsLogRecord[];
  kilofatLedgers: KilofatLedgerPeriod[];
  settings: DairySettings | null;
}

interface PendingOp {
  op: 'set' | 'delete';
  store: SyncStoreName;
  id: string;
  data?: Record<string, unknown>;
  updatedAt: number;
}

type PendingOpsMap = Record<string, PendingOp>;
type StatusListener = (info: SyncStatusInfo) => void;

let currentStatus: SyncStatusInfo = {
  status: 'signed-out',
  email: null,
  lastSyncedAt: null,
  pendingCount: 0,
  error: null,
};

const statusListeners = new Set<StatusListener>();
let activeUnsubscribes: Unsubscribe[] = [];
let onlineListenerAttached = false;
let flushing = false;

function emitStatus(patch: Partial<SyncStatusInfo>): void {
  currentStatus = {
    ...currentStatus,
    ...patch,
    pendingCount: Object.keys(readPendingOps()).length,
  };
  statusListeners.forEach((listener) => listener(currentStatus));
}

export function getSyncStatus(): SyncStatusInfo {
  return {
    ...currentStatus,
    pendingCount: Object.keys(readPendingOps()).length,
  };
}

export function subscribeSyncStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(getSyncStatus());
  return () => {
    statusListeners.delete(listener);
  };
}

export function subscribeAuthState(
  callback: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

export function isCloudSignedIn(): boolean {
  return Boolean(auth.currentUser);
}

export async function signInToCloud(
  email: string,
  password: string
): Promise<User> {
  emitStatus({ status: 'connecting', error: null });
  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      email.trim(),
      password
    );
    emitStatus({
      status: 'syncing',
      email: cred.user.email ?? email.trim(),
      error: null,
    });
    return cred.user;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Cloud login failed.';
    emitStatus({ status: 'error', error: message });
    throw err;
  }
}

export async function signOutFromCloud(): Promise<void> {
  stopCloudListeners();
  await signOut(auth);
  emitStatus({
    status: 'signed-out',
    email: null,
    lastSyncedAt: null,
    error: null,
  });
}

function readPendingOps(): PendingOpsMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PENDING_OPS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PendingOpsMap;
  } catch {
    return {};
  }
}

function writePendingOps(ops: PendingOpsMap): void {
  if (typeof window === 'undefined') return;
  try {
    if (Object.keys(ops).length === 0) {
      window.localStorage.removeItem(PENDING_OPS_KEY);
    } else {
      window.localStorage.setItem(PENDING_OPS_KEY, JSON.stringify(ops));
    }
  } catch {
    // Ignore storage quota issues
  }
}

function opKey(store: SyncStoreName, id: string): string {
  return `${store}::${id}`;
}

export function markCloudSyncedFlag(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CLOUD_SYNCED_FLAG_KEY, 'true');
  } catch {
    // Ignore storage errors
  }
}

function cleanForFirestore(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) =>
      item === undefined ? null : cleanForFirestore(item)
    );
  }
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      result[k] = cleanForFirestore(v);
    }
  }
  return result;
}

function storeCollectionRef(store: SyncStoreName) {
  return collection(db, 'dairy', DAIRY_DOC_ID, store);
}

function storeDocRef(store: SyncStoreName, id: string) {
  return doc(db, 'dairy', DAIRY_DOC_ID, store, id);
}

function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

export async function flushPendingOps(): Promise<void> {
  if (flushing || !auth.currentUser) return;
  const ops = readPendingOps();
  const entries = Object.entries(ops);
  if (entries.length === 0) return;

  if (!isBrowserOnline()) {
    emitStatus({
      status: 'offline',
      email: auth.currentUser.email ?? null,
    });
    return;
  }

  flushing = true;
  emitStatus({
    status: 'syncing',
    email: auth.currentUser.email ?? null,
    error: null,
  });

  try {
    for (const [key, op] of entries) {
      const latestMap = readPendingOps();
      const latest = latestMap[key];
      if (!latest || latest.updatedAt !== op.updatedAt) {
        continue;
      }

      if (op.op === 'delete') {
        await deleteDoc(storeDocRef(op.store, op.id));
      } else if (op.data) {
        await setDoc(
          storeDocRef(op.store, op.id),
          cleanForFirestore(op.data) as Record<string, unknown>
        );
      }

      const afterMap = readPendingOps();
      if (afterMap[key]?.updatedAt === op.updatedAt) {
        delete afterMap[key];
        writePendingOps(afterMap);
      }
    }

    emitStatus({
      status: 'synced',
      email: auth.currentUser.email ?? null,
      lastSyncedAt: new Date().toISOString(),
      error: null,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Sync upload pending.';
    emitStatus({
      status: isBrowserOnline() ? 'error' : 'offline',
      email: auth.currentUser.email ?? null,
      error: message,
    });
  } finally {
    flushing = false;
  }
}

export function queueCloudSet(
  store: SyncStoreName,
  id: string,
  item: unknown
): void {
  if (!id || !item || typeof item !== 'object') return;
  if (!auth.currentUser) return;

  const ops = readPendingOps();
  ops[opKey(store, id)] = {
    op: 'set',
    store,
    id,
    data: {
      ...(cleanForFirestore(item) as Record<string, unknown>),
      id,
    },
    updatedAt: Date.now(),
  };
  writePendingOps(ops);
  emitStatus({});
  void flushPendingOps();
}

export function queueCloudDelete(store: SyncStoreName, id: string): void {
  if (!id || !auth.currentUser) return;

  const ops = readPendingOps();
  ops[opKey(store, id)] = {
    op: 'delete',
    store,
    id,
    updatedAt: Date.now(),
  };
  writePendingOps(ops);
  emitStatus({});
  void flushPendingOps();
}

export async function clearCloudStore(store: SyncStoreName): Promise<void> {
  const ops = readPendingOps();
  for (const [key, op] of Object.entries(ops)) {
    if (op.store === store) {
      delete ops[key];
    }
  }
  writePendingOps(ops);
  emitStatus({});

  if (!auth.currentUser) return;
  if (!isBrowserOnline()) return;

  try {
    emitStatus({ status: 'syncing', error: null });
    const snap = await getDocs(storeCollectionRef(store));
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += BATCH_CHUNK_SIZE) {
      const batch = writeBatch(db);
      docs.slice(i, i + BATCH_CHUNK_SIZE).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    emitStatus({
      status: 'synced',
      lastSyncedAt: new Date().toISOString(),
      error: null,
    });
  } catch (err) {
    emitStatus({
      status: isBrowserOnline() ? 'error' : 'offline',
      error: err instanceof Error ? err.message : 'Failed to clear cloud logs.',
    });
  }
}

function extractItemId(item: unknown, fallback: string): string {
  if (item && typeof item === 'object') {
    const candidate = (item as { id?: unknown }).id;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate;
    }
  }
  return fallback;
}

export async function fetchCloudSnapshot(): Promise<{
  hasData: boolean;
  data: CloudSnapshotData;
}> {
  if (!auth.currentUser) {
    throw new Error('Not signed in to cloud.');
  }

  emitStatus({
    status: 'syncing',
    email: auth.currentUser.email ?? null,
    error: null,
  });

  const [
    partiesSnap,
    tradersSnap,
    entriesSnap,
    advSnap,
    paySnap,
    smsSnap,
    kilofatSnap,
    settingsSnap,
  ] = await Promise.all([
    getDocs(storeCollectionRef('parties')),
    getDocs(storeCollectionRef('traders')),
    getDocs(storeCollectionRef('entries')),
    getDocs(storeCollectionRef('cashAdvances')),
    getDocs(storeCollectionRef('payments')),
    getDocs(storeCollectionRef('smsLogs')),
    getDocs(storeCollectionRef('kilofatLedgers')),
    getDocs(storeCollectionRef('settings')),
  ]);

  const parties = partiesSnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  })) as Party[];
  const traders = tradersSnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  })) as Trader[];
  const entries = entriesSnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  })) as MilkEntry[];
  const cashAdvances = advSnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  })) as CashAdvance[];
  const payments = paySnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  })) as PaymentRecord[];
  const smsLogs = smsSnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  })) as SmsLogRecord[];
  const kilofatLedgers = kilofatSnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  })) as KilofatLedgerPeriod[];
  const settings =
    settingsSnap.docs.length > 0
      ? ({
          ...settingsSnap.docs[0].data(),
          id: settingsSnap.docs[0].id,
        } as DairySettings)
      : null;

  const hasData =
    parties.length > 0 ||
    traders.length > 0 ||
    entries.length > 0 ||
    cashAdvances.length > 0 ||
    payments.length > 0 ||
    kilofatLedgers.length > 0 ||
    settings !== null;

  emitStatus({
    status: 'synced',
    email: auth.currentUser.email ?? null,
    lastSyncedAt: new Date().toISOString(),
    error: null,
  });

  return {
    hasData,
    data: {
      parties,
      traders,
      entries,
      cashAdvances,
      payments,
      smsLogs,
      kilofatLedgers,
      settings,
    },
  };
}

export async function pushFullSnapshotToCloud(
  snapshot: {
    parties: Party[];
    traders: Trader[];
    entries: MilkEntry[];
    cashAdvances: CashAdvance[];
    payments: PaymentRecord[];
    smsLogs: SmsLogRecord[];
    kilofatLedgers?: KilofatLedgerPeriod[];
    settings: DairySettings;
  },
  options?: { replaceMissing?: boolean }
): Promise<void> {
  if (!auth.currentUser) return;
  if (!isBrowserOnline()) {
    emitStatus({ status: 'offline' });
    return;
  }

  emitStatus({
    status: 'syncing',
    email: auth.currentUser.email ?? null,
    error: null,
  });

  const storeItemsMap: Record<SyncStoreName, unknown[]> = {
    parties: snapshot.parties,
    traders: snapshot.traders,
    entries: snapshot.entries,
    cashAdvances: snapshot.cashAdvances,
    payments: snapshot.payments,
    smsLogs: snapshot.smsLogs ?? [],
    kilofatLedgers: snapshot.kilofatLedgers ?? [],
    settings: [snapshot.settings],
  };

  type BatchOp =
    | { kind: 'set'; store: SyncStoreName; id: string; data: Record<string, unknown> }
    | { kind: 'delete'; store: SyncStoreName; id: string };

  const batchOps: BatchOp[] = [];

  for (const store of ALL_SYNC_STORES) {
    const items = storeItemsMap[store];
    const nextIds = new Set<string>();

    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const id = extractItemId(item, store === 'settings' ? 'default' : '');
      if (!id) continue;
      nextIds.add(id);
      batchOps.push({
        kind: 'set',
        store,
        id,
        data: {
          ...(cleanForFirestore(item) as Record<string, unknown>),
          id,
        },
      });
    }

    if (options?.replaceMissing && store !== 'settings') {
      const existingSnap = await getDocs(storeCollectionRef(store));
      existingSnap.docs.forEach((d) => {
        if (!nextIds.has(d.id)) {
          batchOps.push({ kind: 'delete', store, id: d.id });
        }
      });
    }
  }

  try {
    for (let i = 0; i < batchOps.length; i += BATCH_CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = batchOps.slice(i, i + BATCH_CHUNK_SIZE);
      for (const op of chunk) {
        const ref = storeDocRef(op.store, op.id);
        if (op.kind === 'delete') {
          batch.delete(ref);
        } else {
          batch.set(ref, op.data);
        }
      }
      await batch.commit();
    }

    if (options?.replaceMissing) {
      writePendingOps({});
    }
    markCloudSyncedFlag();
    emitStatus({
      status: 'synced',
      email: auth.currentUser.email ?? null,
      lastSyncedAt: new Date().toISOString(),
      error: null,
    });
  } catch (err) {
    emitStatus({
      status: isBrowserOnline() ? 'error' : 'offline',
      email: auth.currentUser.email ?? null,
      error: err instanceof Error ? err.message : 'Cloud upload failed.',
    });
    throw err;
  }
}

function applyPendingOverlay(
  storeName: SyncStoreName,
  serverItems: Array<Record<string, unknown>>
): Array<Record<string, unknown>> {
  const ops = readPendingOps();
  const map = new Map<string, Record<string, unknown>>();

  for (const item of serverItems) {
    const id = extractItemId(item, '');
    if (id) map.set(id, item);
  }

  for (const op of Object.values(ops)) {
    if (op.store !== storeName) continue;
    if (op.op === 'delete') {
      map.delete(op.id);
    } else if (op.op === 'set' && op.data) {
      map.set(op.id, op.data);
    }
  }

  return Array.from(map.values());
}

function handleBrowserOnline(): void {
  void flushPendingOps();
}

function handleBrowserOffline(): void {
  if (auth.currentUser) {
    emitStatus({ status: 'offline' });
  }
}

export function startCloudListeners(
  onStoreUpdate: (store: SyncStoreName, items: unknown[]) => void
): void {
  stopCloudListeners();
  if (!auth.currentUser) return;

  if (typeof window !== 'undefined' && !onlineListenerAttached) {
    window.addEventListener('online', handleBrowserOnline);
    window.addEventListener('offline', handleBrowserOffline);
    onlineListenerAttached = true;
  }

  emitStatus({
    status: isBrowserOnline() ? 'syncing' : 'offline',
    email: auth.currentUser.email ?? null,
    error: null,
  });

  void flushPendingOps();

  for (const store of ALL_SYNC_STORES) {
    const unsub = onSnapshot(
      storeCollectionRef(store),
      (snapshot) => {
        const serverItems = snapshot.docs.map((d) => ({
          ...d.data(),
          id: d.id,
        })) as Array<Record<string, unknown>>;

        const merged = applyPendingOverlay(store, serverItems);
        markCloudSyncedFlag();
        onStoreUpdate(store, merged);

        emitStatus({
          status:
            !isBrowserOnline()
              ? 'offline'
              : Object.keys(readPendingOps()).length > 0
                ? 'syncing'
                : 'synced',
          email: auth.currentUser?.email ?? null,
          lastSyncedAt: new Date().toISOString(),
          error: null,
        });
      },
      (err) => {
        emitStatus({
          status: isBrowserOnline() ? 'error' : 'offline',
          email: auth.currentUser?.email ?? null,
          error: err.message,
        });
      }
    );
    activeUnsubscribes.push(unsub);
  }
}

export function stopCloudListeners(): void {
  activeUnsubscribes.forEach((unsub) => unsub());
  activeUnsubscribes = [];

  if (typeof window !== 'undefined' && onlineListenerAttached) {
    window.removeEventListener('online', handleBrowserOnline);
    window.removeEventListener('offline', handleBrowserOffline);
    onlineListenerAttached = false;
  }
}
