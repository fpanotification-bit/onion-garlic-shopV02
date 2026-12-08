import type {
  ArchivePlan,
  ArchivedSheetData,
  Bill,
  Claim,
  Collection,
  Customer,
  Expense,
  LoadItem,
  Product,
  Purchase,
  SheetConfig,
  ShopDB,
  Supplier,
} from '../types/shop';
import {
  SHEETS_CONFIG_KEY,
  billDisplayNo,
  fmtNum,
  niceDate,
  num,
  productName,
  totals,
} from './shopLogic';

export const SHEET_TABS = [
  'products',
  'suppliers',
  'customers',
  'purchases',
  'loads',
  'bills',
  'collections',
  'claims',
  'expenses',
] as const;

export const ARCHIVE_TABS = [
  'archive_purchases',
  'archive_loads',
  'archive_bills',
  'archive_collections',
  'archive_claims',
  'archive_expenses',
] as const;

export const SUMMARY_TAB = 'สรุปสต็อก';

// ถ้ามี Spreadsheet ID ประจำร้าน สามารถใส่ไว้ที่นี่เพื่อผูกถาวรข้ามเครื่องได้
export const PERMANENT_SPREADSHEET_ID: string =
  (import.meta.env?.VITE_DEFAULT_SPREADSHEET_ID as string) || '';

export const TAB_LABELS: Record<(typeof SHEET_TABS)[number], string> = {
  products: 'สินค้า (products)',
  suppliers: 'Supplier (suppliers)',
  customers: 'ลูกค้า (customers)',
  purchases: 'บันทึกซื้อ (purchases)',
  loads: 'ขึ้นรถ (loads)',
  bills: 'ตัดบิล (bills)',
  collections: 'เก็บเงิน (collections)',
  claims: 'เคลม (claims)',
  expenses: 'ค่าใช้จ่าย (expenses)',
};

const IDB_NAME = 'onion_garlic_permanent_meta';
const IDB_STORE = 'settings';

function idbSetSheetConfig(cfg: SheetConfig | null): void {
  try {
    if (typeof indexedDB === 'undefined') return;
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        if (cfg) store.put(cfg, SHEETS_CONFIG_KEY);
        else store.delete(SHEETS_CONFIG_KEY);
      } catch {
        // ignore
      }
    };
  } catch {
    // ignore
  }
}

export function idbLoadSheetConfig(): Promise<SheetConfig | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction(IDB_STORE, 'readonly');
          const getReq = tx.objectStore(IDB_STORE).get(SHEETS_CONFIG_KEY);
          getReq.onsuccess = () => {
            const val = getReq.result;
            if (val && typeof val.spreadsheetId === 'string' && val.spreadsheetId) {
              resolve(val as SheetConfig);
            } else {
              resolve(null);
            }
          };
          getReq.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}

export function loadSavedSheetConfig(): SheetConfig | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const rawStr = localStorage.getItem(SHEETS_CONFIG_KEY);
      if (rawStr) {
        const raw = JSON.parse(rawStr);
        if (raw && typeof raw.spreadsheetId === 'string' && raw.spreadsheetId) {
          const migrated = raw as SheetConfig;
          idbSetSheetConfig(migrated);
          localStorage.removeItem(SHEETS_CONFIG_KEY);
          return migrated;
        }
        localStorage.removeItem(SHEETS_CONFIG_KEY);
      }
    }
  } catch {
    // ignore
  }
  const permId = parseSpreadsheetId(PERMANENT_SPREADSHEET_ID);
  if (permId) {
    return {
      spreadsheetId: permId,
      spreadsheetTitle: 'Google Sheets ประจำร้าน',
      locked: true,
      autoArchivePrompt: true,
    };
  }
  return null;
}

export function savePermanentSheetConfig(cfg: SheetConfig | null): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SHEETS_CONFIG_KEY);
    }
  } catch {
    // ignore
  }
  idbSetSheetConfig(cfg);
}

const SPREADSHEET_ID_RE = /^[a-zA-Z0-9-_]{10,120}$/;

export function parseSpreadsheetId(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;
  if (SPREADSHEET_ID_RE.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') return null;
    const match = url.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{10,120})/);
    if (match && SPREADSHEET_ID_RE.test(match[1])) return match[1];
  } catch {
    return null;
  }
  return null;
}

export function safeSpreadsheetUrl(spreadsheetId: string): string | null {
  if (!SPREADSHEET_ID_RE.test(spreadsheetId)) return null;
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheetTitles: string[];
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      data?.error?.message ||
      (res.status === 401
        ? 'สิทธิ์การเชื่อมต่อ Google หมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง'
        : `Google Sheets API Error (${res.status})`);
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function fetchSpreadsheetMeta(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  if (!SPREADSHEET_ID_RE.test(spreadsheetId)) {
    throw new Error('รหัส Google Sheet ไม่ถูกต้อง');
  }
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,properties.title,sheets.properties.title`;
  const data = await sheetsFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(url, accessToken);
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Google Sheets',
    sheetTitles: (data.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean),
  };
}

export async function createShopSpreadsheet(
  title: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  const allTabs = [...SHEET_TABS, SUMMARY_TAB];
  const body = {
    properties: { title: title.trim() || 'ระบบจัดการร้านหอมหัวใหญ่และกระเทียม' },
    sheets: allTabs.map((t) => ({ properties: { title: t } })),
  };
  const data = await sheetsFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title,
    sheetTitles: (data.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean),
  };
}

export async function ensureShopTabs(
  spreadsheetId: string,
  existingTitles: string[],
  accessToken: string,
  includeArchive = false
): Promise<string[]> {
  if (!SPREADSHEET_ID_RE.test(spreadsheetId)) {
    throw new Error('รหัส Google Sheet ไม่ถูกต้อง');
  }
  const desired = includeArchive
    ? [...SHEET_TABS, SUMMARY_TAB, ...ARCHIVE_TABS]
    : [...SHEET_TABS, SUMMARY_TAB];
  const existingSet = new Set(existingTitles);
  const missing = desired.filter((t) => !existingSet.has(t));
  if (!missing.length) return existingTitles;

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({ addSheet: { properties: { title } } })),
      }),
    }
  );
  return [...existingTitles, ...missing];
}

function escapeSheetTitle(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export function serializeDbToSheetValues(db: ShopDB): { tab: string; values: (string | number | boolean)[][] }[] {
  const t = totals(db);
  const summaryRows: (string | number | boolean)[][] = [
    ['รายงานสรุปสต็อกคงเหลือ (อัปเดตจากระบบ)', '', '', 'อัปเดตล่าสุด', new Date().toLocaleString('th-TH')],
    ['สินค้า', 'คงเหลือ (กก.)', 'กก./หน่วย', 'เทียบหน่วย', 'สถานะ'],
    ...db.products.map((p) => {
      const kg = t.stock[p.id] || 0;
      return [
        p.name,
        Math.round(kg * 1000) / 1000,
        num(p.unitKg),
        p.unitKg ? Math.round((kg / p.unitKg) * 1000) / 1000 : 0,
        kg < 0 ? 'ติดลบ' : kg === 0 ? 'หมด' : 'มีสินค้า',
      ];
    }),
    [],
    ['สรุปยอดรวม', 'จำนวนเงิน (บาท)', 'รายละเอียด'],
    ['ยอดซื้อสะสม', Math.round(t.purchase * 100) / 100, `${db.purchases.length} รายการ`],
    ['ยอดตัดบิลสะสม', Math.round(t.billSales * 100) / 100, `${db.bills.length} บิล · ${fmtNum(t.billedTotalKg)} กก.`],
    ['เก็บเงินแล้ว', Math.round(t.collected * 100) / 100, `${db.collections.length} รายการ`],
    ['ค้างเก็บเงิน', Math.round(t.pendingCollect * 100) / 100, `${t.pendingCollectCount} กลุ่มบิล`],
    ['ค่าใช้จ่ายอื่นๆ', Math.round(t.expenses * 100) / 100, `${(db.expenses || []).length} รายการ`],
    ['เคลมของเสีย', Math.round(t.claims * 100) / 100, `${db.claims.length} รายการ`],
  ];

  return [
    {
      tab: 'products',
      values: [
        ['id', 'name', 'unitKg'],
        ...db.products.map((p) => [p.id, p.name, num(p.unitKg)]),
      ],
    },
    {
      tab: 'suppliers',
      values: [
        ['id', 'name', 'phone', 'note'],
        ...db.suppliers.map((s) => [s.id, s.name, s.phone || '', s.note || '']),
      ],
    },
    {
      tab: 'customers',
      values: [
        ['id', 'name', 'phone', 'note'],
        ...db.customers.map((c) => [c.id, c.name, c.phone || '', c.note || '']),
      ],
    },
    {
      tab: 'purchases',
      values: [
        ['id', 'date', 'productId', 'productName', 'supplierId', 'unit', 'qty', 'unitKg', 'kg', 'priceKg', 'total', 'note'],
        ...db.purchases.map((r) => [
          r.id,
          r.date || '',
          r.productId,
          productName(db, r.productId),
          r.supplierId,
          r.unit || 'kg',
          num(r.qty),
          num(r.unitKg),
          num(r.kg),
          num(r.priceKg),
          num(r.total),
          r.note || '',
        ]),
      ],
    },
    {
      tab: 'loads',
      values: [
        ['id', 'date', 'loadType', 'productId', 'productName', 'customerId', 'unit', 'qty', 'unitKg', 'kg', 'vehicle', 'note', 'carriedFrom', 'carriedOn'],
        ...db.loads.map((l) => [
          l.id,
          l.date || '',
          l.loadType || 'ส่งลูกค้า',
          l.productId,
          productName(db, l.productId),
          l.customerId || '',
          l.unit || 'kg',
          num(l.qty),
          num(l.unitKg),
          num(l.kg),
          l.vehicle || '',
          l.note || '',
          l.carriedFrom || '',
          l.carriedOn || '',
        ]),
      ],
    },
    {
      tab: 'bills',
      values: [
        ['id', 'loadId', 'legacy', 'date', 'billNo', 'productId', 'customerId', 'kg', 'priceKg', 'total', 'note'],
        ...db.bills.map((b) => [
          b.id,
          b.loadId || '',
          Boolean(b.legacy),
          b.date || '',
          billDisplayNo(b),
          b.productId || '',
          b.customerId || '',
          num(b.kg),
          num(b.priceKg),
          num(b.total),
          b.note || '',
        ]),
      ],
    },
    {
      tab: 'collections',
      values: [
        ['id', 'date', 'billId', 'billNo', 'customerId', 'productId', 'kg', 'amount', 'method', 'status', 'note'],
        ...db.collections.map((c) => [
          c.id,
          c.date || '',
          c.billId,
          c.billNo || '',
          c.customerId || '',
          c.productId || '',
          num(c.kg),
          num(c.amount),
          c.method || 'สด',
          c.status || 'เก็บแล้ว',
          c.note || '',
        ]),
      ],
    },
    {
      tab: 'claims',
      values: [
        ['id', 'date', 'productId', 'supplierId', 'kg', 'claimValue', 'reason', 'status', 'deductStock', 'note'],
        ...db.claims.map((c) => [
          c.id,
          c.date || '',
          c.productId,
          c.supplierId || '',
          num(c.kg),
          num(c.claimValue),
          c.reason || '',
          c.status || '',
          Boolean(c.deductStock),
          c.note || '',
        ]),
      ],
    },
    {
      tab: 'expenses',
      values: [
        ['id', 'date', 'category', 'amount', 'note'],
        ...(db.expenses || []).map((e) => [
          e.id,
          e.date || '',
          e.category || 'อื่นๆ',
          num(e.amount),
          e.note || '',
        ]),
      ],
    },
    {
      tab: SUMMARY_TAB,
      values: summaryRows,
    },
  ];
}

export async function pushDbToSheets(
  spreadsheetId: string,
  db: ShopDB,
  accessToken: string
): Promise<{ title: string; updatedRows: number }> {
  const meta = await fetchSpreadsheetMeta(spreadsheetId, accessToken);
  await ensureShopTabs(spreadsheetId, meta.sheetTitles, accessToken);

  const payloads = serializeDbToSheetValues(db);
  const rangesToClear = payloads.map((p) => `${escapeSheetTitle(p.tab)}!A1:Z`);

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ ranges: rangesToClear }),
    }
  );

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: payloads.map((p) => ({
          range: `${escapeSheetTitle(p.tab)}!A1`,
          majorDimension: 'ROWS',
          values: p.values,
        })),
      }),
    }
  );

  const updatedRows = payloads.reduce((s, p) => s + Math.max(0, p.values.length - 1), 0);
  return { title: meta.title, updatedRows };
}

function cellToDateStr(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    // Google Sheets epoch is 1899-12-30
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
        d.getUTCDate()
      ).padStart(2, '0')}`;
    }
  }
  return String(v).trim();
}

function cellToBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === 'ใช่';
}

function rowsToObjects(rows: unknown[][]): Record<string, unknown>[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0].map((h) => String(h ?? '').trim());
  const out: Record<string, unknown>[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((c) => c === '' || c == null)) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = r[idx];
    });
    if (!obj.id && !obj.name && !obj.date) continue;
    out.push(obj);
  }
  return out;
}

export async function pullDbFromSheets(
  spreadsheetId: string,
  accessToken: string
): Promise<{ title: string; db: ShopDB; foundTabs: string[] }> {
  const meta = await fetchSpreadsheetMeta(spreadsheetId, accessToken);
  const existingSet = new Set(meta.sheetTitles);
  const tabsToRead = SHEET_TABS.filter((t) => existingSet.has(t));
  if (!tabsToRead.length) {
    throw new Error(
      `ไม่พบแท็บข้อมูลของร้าน (${SHEET_TABS.join(', ')}) ในสเปรดชีต "${meta.title}"`
    );
  }

  const params = new URLSearchParams();
  tabsToRead.forEach((t) => params.append('ranges', `${escapeSheetTitle(t)}!A1:Z`));
  params.set('valueRenderOption', 'UNFORMATTED_VALUE');

  const data = await sheetsFetch<{
    valueRanges?: { range?: string; values?: unknown[][] }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${params.toString()}`,
    accessToken
  );

  const byTab: Record<string, Record<string, unknown>[]> = {};
  (data.valueRanges || []).forEach((vr, idx) => {
    const tabName = tabsToRead[idx];
    byTab[tabName] = rowsToObjects(vr.values || []);
  });

  const products: Product[] = (byTab.products || []).map((r) => ({
    id: String(r.id || ''),
    name: String(r.name || ''),
    unitKg: num(r.unitKg) || 10,
  })).filter((p) => p.id && p.name);

  const suppliers: Supplier[] = (byTab.suppliers || []).map((r) => ({
    id: String(r.id || ''),
    name: String(r.name || ''),
    phone: String(r.phone || ''),
    note: String(r.note || ''),
  })).filter((s) => s.id && s.name);

  const customers: Customer[] = (byTab.customers || []).map((r) => ({
    id: String(r.id || ''),
    name: String(r.name || ''),
    phone: String(r.phone || ''),
    note: String(r.note || ''),
  })).filter((c) => c.id && c.name);

  const purchases: Purchase[] = (byTab.purchases || []).map((r) => ({
    id: String(r.id || ''),
    date: cellToDateStr(r.date),
    productId: String(r.productId || ''),
    supplierId: String(r.supplierId || ''),
    unit: String(r.unit || 'kg'),
    qty: num(r.qty),
    unitKg: num(r.unitKg) || 1,
    kg: num(r.kg),
    priceKg: num(r.priceKg),
    total: num(r.total),
    note: String(r.note || ''),
  })).filter((p) => p.id);

  const loads: LoadItem[] = (byTab.loads || []).map((r) => ({
    id: String(r.id || ''),
    date: cellToDateStr(r.date),
    loadType: String(r.loadType || 'ส่งลูกค้า'),
    productId: String(r.productId || ''),
    customerId: String(r.customerId || ''),
    unit: String(r.unit || 'kg'),
    qty: num(r.qty),
    unitKg: num(r.unitKg) || 1,
    kg: num(r.kg),
    vehicle: String(r.vehicle || ''),
    note: String(r.note || ''),
    carriedFrom: String(r.carriedFrom || ''),
    carriedOn: cellToDateStr(r.carriedOn),
  })).filter((l) => l.id);

  const bills: Bill[] = (byTab.bills || []).map((r) => ({
    id: String(r.id || ''),
    loadId: String(r.loadId || ''),
    legacy: cellToBool(r.legacy),
    date: cellToDateStr(r.date),
    billNo: String(r.billNo || ''),
    productId: String(r.productId || ''),
    customerId: String(r.customerId || ''),
    kg: num(r.kg),
    priceKg: num(r.priceKg),
    total: num(r.total),
    note: String(r.note || ''),
  })).filter((b) => b.id);

  const collections: Collection[] = (byTab.collections || []).map((r) => ({
    id: String(r.id || ''),
    date: cellToDateStr(r.date),
    billId: String(r.billId || ''),
    billNo: String(r.billNo || ''),
    customerId: String(r.customerId || ''),
    productId: String(r.productId || ''),
    kg: num(r.kg),
    amount: num(r.amount),
    method: String(r.method || 'สด'),
    status: String(r.status || 'เก็บแล้ว'),
    note: String(r.note || ''),
  })).filter((c) => c.id);

  const claims: Claim[] = (byTab.claims || []).map((r) => ({
    id: String(r.id || ''),
    date: cellToDateStr(r.date),
    productId: String(r.productId || ''),
    supplierId: String(r.supplierId || ''),
    kg: num(r.kg),
    claimValue: num(r.claimValue),
    reason: String(r.reason || 'เน่าเสีย'),
    status: String(r.status || 'รอดำเนินการ'),
    deductStock: cellToBool(r.deductStock),
    note: String(r.note || ''),
  })).filter((c) => c.id);

  const expenses: Expense[] = (byTab.expenses || []).map((r) => ({
    id: String(r.id || ''),
    date: cellToDateStr(r.date),
    category: String(r.category || 'อื่นๆ'),
    amount: num(r.amount),
    note: String(r.note || ''),
  })).filter((e) => e.id);

  return {
    title: meta.title,
    foundTabs: tabsToRead,
    db: {
      products,
      suppliers,
      customers,
      purchases,
      loads,
      bills,
      collections,
      claims,
      expenses,
    },
  };
}

export function describeSyncSummary(db: ShopDB): string {
  return `สินค้า ${db.products.length} · Supplier ${db.suppliers.length} · ลูกค้า ${db.customers.length} · ซื้อ ${db.purchases.length} · ขึ้นรถ ${db.loads.length} · บิล ${db.bills.length} · เก็บเงิน ${db.collections.length} · เคลม ${db.claims.length} · ค่าใช้จ่าย ${(db.expenses || []).length} (รวม Tab ${SUMMARY_TAB} วันที่ ${niceDate(new Date().toISOString().slice(0, 10))})`;
}

export async function archiveItemsToSheets(
  spreadsheetId: string,
  fullDbBeforeArchive: ShopDB,
  plan: ArchivePlan,
  nextActiveDb: ShopDB,
  accessToken: string
): Promise<{ title: string; archivedRows: number; activeRows: number }> {
  const meta = await fetchSpreadsheetMeta(spreadsheetId, accessToken);
  await ensureShopTabs(spreadsheetId, meta.sheetTitles, accessToken, true);

  const nowIso = new Date().toISOString();

  // Read existing column A (ids) across archive tabs to avoid duplicate archiving
  const idParams = new URLSearchParams();
  ARCHIVE_TABS.forEach((t) => idParams.append('ranges', `${escapeSheetTitle(t)}!A:A`));
  const idData = await sheetsFetch<{
    valueRanges?: { values?: unknown[][] }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${idParams.toString()}`,
    accessToken
  );

  const existingIdsByTab: Record<string, Set<string>> = {};
  const hasHeaderByTab: Record<string, boolean> = {};
  (idData.valueRanges || []).forEach((vr, idx) => {
    const tab = ARCHIVE_TABS[idx];
    const rows = vr.values || [];
    hasHeaderByTab[tab] = rows.length > 0 && Boolean(rows[0]?.[0]);
    const set = new Set<string>();
    for (let i = 1; i < rows.length; i++) {
      const id = String(rows[i]?.[0] ?? '').trim();
      if (id) set.add(id);
    }
    existingIdsByTab[tab] = set;
  });

  const archiveBatches: {
    tab: (typeof ARCHIVE_TABS)[number];
    header: string[];
    rows: (string | number | boolean)[][];
  }[] = [
    {
      tab: 'archive_purchases',
      header: ['id', 'date', 'productId', 'productName', 'supplierId', 'unit', 'qty', 'unitKg', 'kg', 'priceKg', 'total', 'note', 'archivedAt'],
      rows: plan.purchases
        .filter((r) => !existingIdsByTab.archive_purchases?.has(r.id))
        .map((r) => [
          r.id,
          r.date || '',
          r.productId,
          productName(fullDbBeforeArchive, r.productId),
          r.supplierId,
          r.unit || 'kg',
          num(r.qty),
          num(r.unitKg),
          num(r.kg),
          num(r.priceKg),
          num(r.total),
          r.note || '',
          nowIso,
        ]),
    },
    {
      tab: 'archive_loads',
      header: ['id', 'date', 'loadType', 'productId', 'productName', 'customerId', 'unit', 'qty', 'unitKg', 'kg', 'vehicle', 'note', 'carriedFrom', 'carriedOn', 'archivedAt'],
      rows: plan.loads
        .filter((l) => !existingIdsByTab.archive_loads?.has(l.id))
        .map((l) => [
          l.id,
          l.date || '',
          l.loadType || 'ส่งลูกค้า',
          l.productId,
          productName(fullDbBeforeArchive, l.productId),
          l.customerId || '',
          l.unit || 'kg',
          num(l.qty),
          num(l.unitKg),
          num(l.kg),
          l.vehicle || '',
          l.note || '',
          l.carriedFrom || '',
          l.carriedOn || '',
          nowIso,
        ]),
    },
    {
      tab: 'archive_bills',
      header: ['id', 'loadId', 'legacy', 'date', 'billNo', 'productId', 'customerId', 'kg', 'priceKg', 'total', 'note', 'archivedAt'],
      rows: plan.bills
        .filter((b) => !existingIdsByTab.archive_bills?.has(b.id))
        .map((b) => [
          b.id,
          b.loadId || '',
          Boolean(b.legacy),
          b.date || '',
          billDisplayNo(b),
          b.productId || '',
          b.customerId || '',
          num(b.kg),
          num(b.priceKg),
          num(b.total),
          b.note || '',
          nowIso,
        ]),
    },
    {
      tab: 'archive_collections',
      header: ['id', 'date', 'billId', 'billNo', 'customerId', 'productId', 'kg', 'amount', 'method', 'status', 'note', 'archivedAt'],
      rows: plan.collections
        .filter((c) => !existingIdsByTab.archive_collections?.has(c.id))
        .map((c) => [
          c.id,
          c.date || '',
          c.billId,
          c.billNo || '',
          c.customerId || '',
          c.productId || '',
          num(c.kg),
          num(c.amount),
          c.method || 'สด',
          c.status || 'เก็บแล้ว',
          c.note || '',
          nowIso,
        ]),
    },
    {
      tab: 'archive_claims',
      header: ['id', 'date', 'productId', 'supplierId', 'kg', 'claimValue', 'reason', 'status', 'deductStock', 'note', 'archivedAt'],
      rows: plan.claims
        .filter((c) => !existingIdsByTab.archive_claims?.has(c.id))
        .map((c) => [
          c.id,
          c.date || '',
          c.productId,
          c.supplierId || '',
          num(c.kg),
          num(c.claimValue),
          c.reason || '',
          c.status || '',
          Boolean(c.deductStock),
          c.note || '',
          nowIso,
        ]),
    },
    {
      tab: 'archive_expenses',
      header: ['id', 'date', 'category', 'amount', 'note', 'archivedAt'],
      rows: plan.expenses
        .filter((e) => !existingIdsByTab.archive_expenses?.has(e.id))
        .map((e) => [
          e.id,
          e.date || '',
          e.category || 'อื่นๆ',
          num(e.amount),
          e.note || '',
          nowIso,
        ]),
    },
  ];

  let archivedRows = 0;
  for (const batch of archiveBatches) {
    if (!batch.rows.length) continue;
    const values = hasHeaderByTab[batch.tab]
      ? batch.rows
      : [batch.header, ...batch.rows];
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`${escapeSheetTitle(batch.tab)}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          majorDimension: 'ROWS',
          values,
        }),
      }
    );
    archivedRows += batch.rows.length;
  }

  // Push the remaining active DB so active tabs mirror the cleaned device state
  const activeRes = await pushDbToSheets(spreadsheetId, nextActiveDb, accessToken);
  return {
    title: activeRes.title,
    archivedRows,
    activeRows: activeRes.updatedRows,
  };
}

export async function pullArchivedFromSheets(
  spreadsheetId: string,
  accessToken: string
): Promise<ArchivedSheetData> {
  const meta = await fetchSpreadsheetMeta(spreadsheetId, accessToken);
  const existingSet = new Set(meta.sheetTitles);
  const tabsToRead = ARCHIVE_TABS.filter((t) => existingSet.has(t));

  if (!tabsToRead.length) {
    return {
      title: meta.title,
      foundTabs: [],
      purchases: [],
      loads: [],
      bills: [],
      collections: [],
      claims: [],
      expenses: [],
    };
  }

  const params = new URLSearchParams();
  tabsToRead.forEach((t) => params.append('ranges', `${escapeSheetTitle(t)}!A1:Z`));
  params.set('valueRenderOption', 'UNFORMATTED_VALUE');

  const data = await sheetsFetch<{
    valueRanges?: { range?: string; values?: unknown[][] }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${params.toString()}`,
    accessToken
  );

  const byTab: Record<string, Record<string, unknown>[]> = {};
  (data.valueRanges || []).forEach((vr, idx) => {
    const tabName = tabsToRead[idx];
    byTab[tabName] = rowsToObjects(vr.values || []);
  });

  return {
    title: meta.title,
    foundTabs: [...tabsToRead],
    purchases: (byTab.archive_purchases || [])
      .map((r) => ({
        id: String(r.id || ''),
        date: cellToDateStr(r.date),
        productId: String(r.productId || ''),
        productName: String(r.productName || ''),
        supplierId: String(r.supplierId || ''),
        unit: String(r.unit || 'kg'),
        qty: num(r.qty),
        unitKg: num(r.unitKg) || 1,
        kg: num(r.kg),
        priceKg: num(r.priceKg),
        total: num(r.total),
        note: String(r.note || ''),
        archivedAt: String(r.archivedAt || ''),
      }))
      .filter((x) => x.id),
    loads: (byTab.archive_loads || [])
      .map((r) => ({
        id: String(r.id || ''),
        date: cellToDateStr(r.date),
        loadType: String(r.loadType || 'ส่งลูกค้า'),
        productId: String(r.productId || ''),
        productName: String(r.productName || ''),
        customerId: String(r.customerId || ''),
        unit: String(r.unit || 'kg'),
        qty: num(r.qty),
        unitKg: num(r.unitKg) || 1,
        kg: num(r.kg),
        vehicle: String(r.vehicle || ''),
        note: String(r.note || ''),
        carriedFrom: String(r.carriedFrom || ''),
        carriedOn: cellToDateStr(r.carriedOn),
        archivedAt: String(r.archivedAt || ''),
      }))
      .filter((x) => x.id),
    bills: (byTab.archive_bills || [])
      .map((r) => ({
        id: String(r.id || ''),
        loadId: String(r.loadId || ''),
        legacy: cellToBool(r.legacy),
        date: cellToDateStr(r.date),
        billNo: String(r.billNo || ''),
        productId: String(r.productId || ''),
        customerId: String(r.customerId || ''),
        kg: num(r.kg),
        priceKg: num(r.priceKg),
        total: num(r.total),
        note: String(r.note || ''),
        archivedAt: String(r.archivedAt || ''),
      }))
      .filter((x) => x.id),
    collections: (byTab.archive_collections || [])
      .map((r) => ({
        id: String(r.id || ''),
        date: cellToDateStr(r.date),
        billId: String(r.billId || ''),
        billNo: String(r.billNo || ''),
        customerId: String(r.customerId || ''),
        productId: String(r.productId || ''),
        kg: num(r.kg),
        amount: num(r.amount),
        method: String(r.method || 'สด'),
        status: String(r.status || 'เก็บแล้ว'),
        note: String(r.note || ''),
        archivedAt: String(r.archivedAt || ''),
      }))
      .filter((x) => x.id),
    claims: (byTab.archive_claims || [])
      .map((r) => ({
        id: String(r.id || ''),
        date: cellToDateStr(r.date),
        productId: String(r.productId || ''),
        supplierId: String(r.supplierId || ''),
        kg: num(r.kg),
        claimValue: num(r.claimValue),
        reason: String(r.reason || 'เน่าเสีย'),
        status: String(r.status || 'รอดำเนินการ'),
        deductStock: cellToBool(r.deductStock),
        note: String(r.note || ''),
        archivedAt: String(r.archivedAt || ''),
      }))
      .filter((x) => x.id),
    expenses: (byTab.archive_expenses || [])
      .map((r) => ({
        id: String(r.id || ''),
        date: cellToDateStr(r.date),
        category: String(r.category || 'อื่นๆ'),
        amount: num(r.amount),
        note: String(r.note || ''),
        archivedAt: String(r.archivedAt || ''),
      }))
      .filter((x) => x.id),
  };
}

