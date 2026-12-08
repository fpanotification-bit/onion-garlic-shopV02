import type {
  ArchivePlan,
  Bill,
  Claim,
  Collection,
  Customer,
  Expense,
  LoadItem,
  Product,
  Purchase,
  ReportMode,
  ShopDB,
  Supplier,
} from '../types/shop';

export const STORAGE_KEY = 'onion_garlic_shop_v2';
export const LEGACY_STORAGE_KEY = 'onion_garlic_shop_v1';
export const SHEETS_CONFIG_KEY = 'onion_garlic_gsheet_cfg_v1';

export const LOAD_TYPES = [{ id: 'ส่งลูกค้า', label: 'ขึ้นรถ-ส่งลูกค้า' }];
export const PAY_METHODS = ['สด', 'โอน', 'เช็ค'];
export const EXPENSE_CATS = [
  'ค่าขนส่ง',
  'ค่าแรง',
  'ค่าน้ำมัน',
  'ค่าเช่า',
  'ค่าน้ำ/ไฟ',
  'วัสดุสิ้นเปลือง',
  'ซ่อมบำรุง',
  'อื่นๆ',
];
export const DAY_TH = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
export const STORAGE_WARN = 0.8;
export const STORAGE_CRITICAL = 0.92;
export const DEFAULT_QUOTA_ESTIMATE = 5 * 1024 * 1024;
export const OPEN_LOAD_STATUSES = ['pending', 'partial', 'over'];

export const defaultData: ShopDB = {
  products: [
    { id: 'p1', name: 'หอมหัวใหญ่', unitKg: 10 },
    { id: 'p2', name: 'กระเทียม', unitKg: 10 },
  ],
  suppliers: [],
  customers: [],
  purchases: [],
  loads: [],
  bills: [],
  collections: [],
  claims: [],
  expenses: [],
};

export function cloneDefaultData(): ShopDB {
  return structuredClone(defaultData);
}

function asStr(v: unknown): string {
  return v == null ? '' : String(v);
}

export function cmpStr(a: unknown, b: unknown, locales?: string): number {
  const sa = a == null ? '' : String(a);
  const sb = b == null ? '' : String(b);
  return locales ? sa.localeCompare(sb, locales) : sa.localeCompare(sb);
}

export function normalizeDB(raw: unknown): ShopDB {
  if (!raw || typeof raw !== 'object') return cloneDefaultData();
  const x = raw as Partial<ShopDB>;
  if (!Array.isArray(x.products)) return cloneDefaultData();

  const products: Product[] = x.products
    .filter((p): p is Product => Boolean(p && typeof p === 'object'))
    .map((p) => ({
      id: asStr(p.id),
      name: asStr(p.name),
      unitKg: num(p.unitKg) || 10,
    }))
    .filter((p) => p.id && p.name);

  const suppliers: Supplier[] = Array.isArray(x.suppliers)
    ? x.suppliers
        .filter((s): s is Supplier => Boolean(s && typeof s === 'object'))
        .map((s) => ({
          id: asStr(s.id),
          name: asStr(s.name),
          phone: asStr(s.phone),
          note: asStr(s.note),
        }))
        .filter((s) => s.id && s.name)
    : [];

  const customers: Customer[] = Array.isArray(x.customers)
    ? x.customers
        .filter((c): c is Customer => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          id: asStr(c.id),
          name: asStr(c.name),
          phone: asStr(c.phone),
          note: asStr(c.note),
        }))
        .filter((c) => c.id && c.name)
    : [];

  const purchases: Purchase[] = Array.isArray(x.purchases)
    ? x.purchases
        .filter((p): p is Purchase => Boolean(p && typeof p === 'object'))
        .map((p) => ({
          id: asStr(p.id),
          date: asStr(p.date),
          productId: asStr(p.productId),
          supplierId: asStr(p.supplierId),
          unit: asStr(p.unit || 'kg'),
          qty: num(p.qty),
          unitKg: num(p.unitKg) || 1,
          kg: num(p.kg),
          priceKg: num(p.priceKg),
          total: num(p.total),
          note: asStr(p.note),
        }))
        .filter((p) => p.id)
    : [];

  const bills: Bill[] = Array.isArray(x.bills)
    ? x.bills
        .filter((b): b is Bill => Boolean(b && typeof b === 'object'))
        .map((b) => {
          const id = asStr(b.id);
          const loadId = asStr(b.loadId);
          const legacy = b.legacy == null ? !loadId : Boolean(b.legacy);
          const rawNo = asStr(b.billNo).trim();
          const billNo =
            rawNo ||
            (legacy
              ? 'OLD-' + id.slice(-6).toUpperCase()
              : 'B' + id.slice(-6).toUpperCase());
          return {
            id,
            loadId,
            legacy,
            date: asStr(b.date),
            billNo,
            productId: asStr(b.productId),
            customerId: asStr(b.customerId),
            kg: num(b.kg),
            priceKg: num(b.priceKg),
            total: num(b.total),
            note: asStr(b.note),
          };
        })
        .filter((b) => b.id)
    : [];

  const billLoadIds = new Set(bills.map((b) => b.loadId).filter(Boolean));
  const loads: LoadItem[] = Array.isArray(x.loads)
    ? x.loads
        .filter((l): l is LoadItem => Boolean(l && typeof l === 'object'))
        .map((l) => ({
          id: asStr(l.id),
          date: asStr(l.date),
          loadType: asStr(l.loadType || 'ส่งลูกค้า'),
          productId: asStr(l.productId),
          customerId: asStr(l.customerId),
          unit: asStr(l.unit || 'kg'),
          qty: num(l.qty),
          unitKg: num(l.unitKg) || 1,
          kg: num(l.kg),
          vehicle: asStr(l.vehicle),
          note: asStr(l.note),
          carriedFrom: asStr(l.carriedFrom),
          carriedOn: asStr(l.carriedOn),
        }))
        .filter((l) => {
          if (!l.id) return false;
          if (l.loadType !== 'รวม') return true;
          return billLoadIds.has(l.id);
        })
    : [];

  const collections: Collection[] = Array.isArray(x.collections)
    ? x.collections
        .filter((c): c is Collection => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          id: asStr(c.id),
          date: asStr(c.date),
          billId: asStr(c.billId),
          billNo: asStr(c.billNo),
          customerId: asStr(c.customerId),
          productId: asStr(c.productId),
          kg: num(c.kg),
          amount: num(c.amount),
          method: asStr(c.method || 'สด'),
          status: asStr(c.status || 'เก็บแล้ว'),
          note: asStr(c.note),
        }))
        .filter((c) => c.id)
    : [];

  const claims: Claim[] = Array.isArray(x.claims)
    ? x.claims
        .filter((c): c is Claim => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          id: asStr(c.id),
          date: asStr(c.date),
          productId: asStr(c.productId),
          supplierId: asStr(c.supplierId),
          kg: num(c.kg),
          claimValue: num(c.claimValue),
          reason: asStr(c.reason || 'เน่าเสีย'),
          status: asStr(c.status || 'รอดำเนินการ'),
          deductStock: Boolean(c.deductStock),
          note: asStr(c.note),
        }))
        .filter((c) => c.id)
    : [];

  const expenses: Expense[] = Array.isArray(x.expenses)
    ? x.expenses
        .filter((e): e is Expense => Boolean(e && typeof e === 'object'))
        .map((e) => ({
          id: asStr(e.id),
          date: asStr(e.date),
          category: asStr(e.category || 'อื่นๆ'),
          amount: num(e.amount),
          note: asStr(e.note),
        }))
        .filter((e) => e.id)
    : [];

  return {
    products,
    suppliers,
    customers,
    purchases,
    loads,
    bills,
    collections,
    claims,
    expenses,
  };
}

export interface LegacyLocalInfo {
  db: ShopDB;
  totalRecords: number;
  hasV2: boolean;
  hasV1: boolean;
}

export function inspectLegacyLocalDB(): LegacyLocalInfo | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const rawV2Str = localStorage.getItem(STORAGE_KEY);
    const rawV1Str = localStorage.getItem(LEGACY_STORAGE_KEY);
    const hasV2 = rawV2Str != null;
    const hasV1 = rawV1Str != null;
    if (!hasV2 && !hasV1) return null;

    let raw = rawV2Str ? JSON.parse(rawV2Str) : null;
    if (!raw && rawV1Str) {
      const old = JSON.parse(rawV1Str);
      if (old && old.products) {
        raw = {
          products: old.products || [],
          suppliers: old.suppliers || [],
          customers: old.customers || [],
          purchases: old.purchases || [],
          loads: (old.loads || []).filter((l: LoadItem) => l.loadType !== 'รวม'),
          bills: old.bills || [],
          collections: old.collections || [],
          claims: old.claims || [],
          expenses: old.expenses || [],
        };
      }
    }
    if (!raw) return null;
    const db = normalizeDB(raw);
    const totalRecords =
      db.suppliers.length +
      db.customers.length +
      db.purchases.length +
      db.loads.length +
      db.bills.length +
      db.collections.length +
      db.claims.length +
      (db.expenses || []).length;
    return { db, totalRecords, hasV2, hasV1 };
  } catch {
    return null;
  }
}

export function clearLegacyLocalDB(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    localStorage.removeItem(SHEETS_CONFIG_KEY);
  } catch {
    // ignore
  }
}

export function loadDB(): ShopDB {
  return cloneDefaultData();
}

export function saveDB(_db: ShopDB): { ok: boolean; error?: string } {
  return { ok: true };
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function num(n: unknown): number {
  return Number(n) || 0;
}

export function round2(n: unknown): number {
  return Math.round(num(n) * 100) / 100;
}

export function money(n: unknown): string {
  return (
    Number(n || 0).toLocaleString('th-TH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' บาท'
  );
}

export function moneyShort(n: unknown): string {
  return Number(n || 0).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function dateToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function parseYMD(s: string): Date {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function addDaysYMD(s: string, days: number): string {
  const d = parseYMD(s || dateToday());
  d.setDate(d.getDate() + days);
  return toYMD(d);
}

export function niceDate(s?: unknown): string {
  const str = asStr(s).trim();
  if (!str) return '-';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(str)
    ? new Date(str + 'T00:00:00')
    : new Date(str);
  return Number.isNaN(d.getTime()) ? str : d.toLocaleDateString('th-TH');
}

export function fmtNum(n: unknown): string {
  const v = Math.round(num(n) * 1000) / 1000;
  return v.toLocaleString('th-TH', { maximumFractionDigits: 3 });
}

export function productName(db: ShopDB, id?: string): string {
  return db.products.find((x) => x.id === id)?.name || 'ไม่พบสินค้า';
}

export function supplierName(db: ShopDB, id?: string): string {
  return db.suppliers.find((x) => x.id === id)?.name || '-';
}

export function customerName(db: ShopDB, id?: string): string {
  return db.customers.find((x) => x.id === id)?.name || '-';
}

export function loadTypeLabel(id?: string): string {
  return LOAD_TYPES.find((x) => x.id === id)?.label || id || '-';
}

export function loadTypePill(id?: string): string {
  return id === 'ส่งลูกค้า' ? 'blue' : '';
}

export function billDisplayNo(b?: Partial<Bill> | null): string {
  if (!b) return '-';
  return (b.billNo && String(b.billNo).trim()) || 'B' + String(b.id).slice(-6).toUpperCase();
}

export function ensureBillNo(b: Bill): string {
  if (!b.billNo || !String(b.billNo).trim()) {
    b.billNo = b.legacy
      ? 'OLD-' + String(b.id).slice(-6).toUpperCase()
      : 'B' + String(b.id).slice(-6).toUpperCase();
  }
  return b.billNo;
}

export function billGroupKey(b: Bill): string {
  return String(billDisplayNo(b)).trim().toLowerCase() + '|' + String(b.date || '');
}

export function buildBilledKgMap(db: ShopDB): Map<string, number> {
  const map = new Map<string, number>();
  db.bills.forEach((b) => {
    if (!b.loadId) return;
    map.set(b.loadId, (map.get(b.loadId) || 0) + num(b.kg));
  });
  return map;
}

export function billedKg(db: ShopDB, loadId: string): number {
  return db.bills.filter((b) => b.loadId === loadId).reduce((s, b) => s + num(b.kg), 0);
}

export function remainingKg(db: ShopDB, load: LoadItem, billedVal?: number): number {
  const bKg = billedVal !== undefined ? billedVal : billedKg(db, load.id);
  return Math.round((num(load.kg) - bKg) * 1000) / 1000;
}

export function loadStatusFromBilled(
  load: LoadItem,
  billed: number
): { key: 'pending' | 'partial' | 'over' | 'done'; label: string; cls: string } {
  const rem = Math.round((num(load.kg) - billed) * 1000) / 1000;
  if (billed <= 0) return { key: 'pending', label: 'รอตัดบิล', cls: 'warn' };
  if (rem > 0.0005) return { key: 'partial', label: 'ตัดบางส่วน', cls: 'blue' };
  if (rem < -0.0005) return { key: 'over', label: 'บิลเกินขึ้นรถ', cls: 'bad' };
  return { key: 'done', label: 'ตัดครบ', cls: '' };
}

export function loadStatus(
  db: ShopDB,
  load: LoadItem
): { key: 'pending' | 'partial' | 'over' | 'done'; label: string; cls: string } {
  return loadStatusFromBilled(load, billedKg(db, load.id));
}

export function buildCollectedByBillMap(db: ShopDB): Map<string, number> {
  const map = new Map<string, number>();
  db.collections.forEach((c) => {
    if (c.status === 'เก็บแล้ว' && c.billId) {
      map.set(c.billId, (map.get(c.billId) || 0) + num(c.amount));
    }
  });
  return map;
}

export function collectedAmount(db: ShopDB, billId: string, excludeId?: string): number {
  return db.collections
    .filter((c) => c.billId === billId && c.status === 'เก็บแล้ว' && c.id !== excludeId)
    .reduce((s, c) => s + num(c.amount), 0);
}

export interface CollectInfo {
  total: number;
  got: number;
  remain: number;
  key: 'pending' | 'partial' | 'done' | 'na';
  label: string;
  cls: string;
}

export function billCollectInfoFromGot(totalRaw: unknown, got: number): CollectInfo {
  const total = num(totalRaw);
  const remain = Math.round((total - got) * 100) / 100;
  let key: CollectInfo['key'] = 'pending';
  let label = 'ค้างเก็บ';
  let cls = 'warn';
  if (total <= 0) {
    key = 'na';
    label = 'ไม่ต้องเก็บ';
    cls = 'blue';
  } else if (got <= 0) {
    key = 'pending';
    label = 'ค้างเก็บ';
    cls = 'warn';
  } else if (remain > 0.009) {
    key = 'partial';
    label = 'เก็บบางส่วน';
    cls = 'blue';
  } else {
    key = 'done';
    label = 'เก็บครบ';
    cls = '';
  }
  return { total, got, remain, key, label, cls };
}

export function billCollectInfo(db: ShopDB, bill: Bill, excludeId?: string): CollectInfo {
  const got = collectedAmount(db, bill.id, excludeId);
  return billCollectInfoFromGot(bill.total, got);
}

export interface BillGroup {
  key: string;
  billNo: string;
  date: string;
  bills: Bill[];
  lines: { b: Bill; info: CollectInfo }[];
  legacy: boolean;
  customers: string[];
  customerLabel: string;
  productSummary: string;
  lineCount: number;
  info: CollectInfo;
}

export function buildBillGroups(db: ShopDB): BillGroup[] {
  const map = new Map<
    string,
    { key: string; billNo: string; date: string; bills: Bill[]; customerIds: Set<string>; legacy: boolean }
  >();
  db.bills.forEach((b) => {
    if (num(b.total) <= 0) return;
    const key = billGroupKey(b);
    if (!map.has(key)) {
      map.set(key, {
        key,
        billNo: billDisplayNo(b),
        date: b.date || '',
        bills: [],
        customerIds: new Set<string>(),
        legacy: false,
      });
    }
    const g = map.get(key)!;
    g.bills.push(b);
    if (b.customerId) g.customerIds.add(b.customerId);
    if (b.legacy) g.legacy = true;
  });

  const collectedMap = buildCollectedByBillMap(db);
  return [...map.values()].map((g) => {
    g.bills.sort((a, b) => cmpStr(a.id, b.id));
    const lines = g.bills.map((b) => ({
      b,
      info: billCollectInfoFromGot(b.total, collectedMap.get(b.id) || 0),
    }));
    const total = lines.reduce((s, x) => s + x.info.total, 0);
    const got = lines.reduce((s, x) => s + x.info.got, 0);
    const remain = Math.round((total - got) * 100) / 100;
    let key: CollectInfo['key'] = 'pending';
    let label = 'ค้างเก็บ';
    let cls = 'warn';
    if (total <= 0) {
      key = 'na';
      label = 'ไม่ต้องเก็บ';
      cls = 'blue';
    } else if (got <= 0) {
      key = 'pending';
      label = 'ค้างเก็บ';
      cls = 'warn';
    } else if (remain > 0.009) {
      key = 'partial';
      label = 'เก็บบางส่วน';
      cls = 'blue';
    } else {
      key = 'done';
      label = 'เก็บครบ';
      cls = '';
    }
    const customers = [...g.customerIds]
      .map((id) => customerName(db, id))
      .filter((n) => n && n !== '-');
    const productSummary = lines
      .map((x) => {
        const name = x.b.productId ? productName(db, x.b.productId) : x.b.legacy ? 'บิลเก่า' : '—';
        return `${name} ${fmtNum(x.b.kg)} กก. (${moneyShort(x.info.total)})`;
      })
      .join(' · ');
    return {
      key: g.key,
      billNo: g.billNo,
      date: g.date,
      bills: g.bills,
      lines,
      legacy: g.legacy,
      customers,
      customerLabel: customers.length ? customers.join(', ') : '—',
      productSummary,
      lineCount: lines.length,
      info: { total, got, remain, key, label, cls },
    };
  });
}

export function getBillGroup(db: ShopDB, key: string): BillGroup | null {
  return buildBillGroups(db).find((g) => g.key === key) || null;
}

export function getBillGroupByBillId(db: ShopDB, billId: string): BillGroup | null {
  const b = db.bills.find((x) => x.id === billId);
  if (!b) return null;
  return getBillGroup(db, billGroupKey(b));
}

export function collectableGroups(db: ShopDB): BillGroup[] {
  return buildBillGroups(db)
    .filter((g) => g.info.key !== 'done' && g.info.key !== 'na')
    .sort((a, b) => cmpStr(a.date, b.date) || cmpStr(a.billNo, b.billNo, 'th'));
}

export function totals(db: ShopDB) {
  const purchase = db.purchases.reduce((s, r) => s + num(r.total), 0);
  const billSales = db.bills.reduce((s, r) => s + num(r.total), 0);
  const claims = db.claims.reduce((s, r) => s + num(r.claimValue), 0);
  const expenses = (db.expenses || []).reduce((s, r) => s + num(r.amount), 0);
  const stock: Record<string, number> = {};
  db.products.forEach((p) => {
    stock[p.id] = 0;
  });
  db.purchases.forEach((r) => {
    stock[r.productId] = (stock[r.productId] || 0) + num(r.kg);
  });
  db.loads.forEach((r) => {
    stock[r.productId] = (stock[r.productId] || 0) - num(r.kg);
  });
  db.claims.forEach((r) => {
    if (r.deductStock) stock[r.productId] = (stock[r.productId] || 0) - num(r.kg);
  });
  const billedMap = buildBilledKgMap(db);
  let openCount = 0;
  let openKg = 0;
  db.loads.forEach((l) => {
    const rem = remainingKg(db, l, billedMap.get(l.id) || 0);
    if (rem > 0.0005) {
      openCount++;
      openKg += rem;
    }
  });
  const loadKg = db.loads.reduce((s, r) => s + num(r.kg), 0);
  const billedTotalKg = db.bills.reduce((s, r) => s + num(r.kg), 0);
  const collected = db.collections
    .filter((c) => c.status === 'เก็บแล้ว')
    .reduce((s, c) => s + num(c.amount), 0);
  const groups = collectableGroups(db);
  const pendingCollect = groups.reduce((s, g) => s + Math.max(0, g.info.remain), 0);
  const pendingCollectCount = groups.length;
  return {
    purchase,
    billSales,
    claims,
    expenses,
    stock,
    totalKg: Object.values(stock).reduce((s, n) => s + n, 0),
    loadKg,
    openKg,
    openCount,
    billedTotalKg,
    collected,
    pendingCollect,
    pendingCollectCount,
  };
}

export function getOpenCarryCandidates(db: ShopDB) {
  const billedMap = buildBilledKgMap(db);
  return db.loads
    .map((l) => {
      const billed = billedMap.get(l.id) || 0;
      return {
        l,
        rem: remainingKg(db, l, billed),
        st: loadStatusFromBilled(l, billed),
        billed,
      };
    })
    .filter((x) => x.rem > 0.0005)
    .sort((a, b) => cmpStr(a.l.date, b.l.date) || cmpStr(a.l.id, b.l.id));
}

export interface BillTxRow {
  b: Bill;
  load: LoadItem | null;
  info: CollectInfo;
  group: BillGroup | null;
  billNo: string;
  productLabel: string;
  customerLabel: string;
  loadLabel: string;
  loadDate: string;
  loadKg: number;
  billedOnLoad: number;
  remainOnLoad: number;
  loadStatus: ReturnType<typeof loadStatus> | null;
}

export interface BillTxFilters {
  q?: string;
  dateFrom?: string;
  dateTo?: string;
  productIds?: string[];
  customerIds?: string[];
  collectSts?: string[];
  sources?: string[];
}

export function buildBillTransactions(db: ShopDB, filters: BillTxFilters = {}): BillTxRow[] {
  const q = (filters.q || '').toLowerCase().trim();
  const dFrom = filters.dateFrom || '';
  const dTo = filters.dateTo || '';
  const productIds = filters.productIds || [];
  const customerIds = filters.customerIds || [];
  const collectSts = filters.collectSts || [];
  const sources = filters.sources || [];

  const loadMap = new Map(db.loads.map((l) => [l.id, l]));
  const billedMap = buildBilledKgMap(db);
  const collectedMap = buildCollectedByBillMap(db);
  const groupByKey = new Map(buildBillGroups(db).map((g) => [g.key, g]));

  const rows: BillTxRow[] = db.bills
    .map((b) => {
      const load = b.loadId ? loadMap.get(b.loadId) || null : null;
      const info = billCollectInfoFromGot(b.total, collectedMap.get(b.id) || 0);
      const group = groupByKey.get(billGroupKey(b)) || null;
      const billedVal = load ? billedMap.get(load.id) || 0 : num(b.kg);
      return {
        b,
        load,
        info,
        group,
        billNo: billDisplayNo(b),
        productLabel: b.productId ? productName(db, b.productId) : b.legacy ? 'บิลเก่า' : '—',
        customerLabel: customerName(db, b.customerId),
        loadLabel: b.legacy
          ? 'คีย์บิลเก่า (ไม่อ้างอิงขึ้นรถ)'
          : load
          ? `${niceDate(load.date)} · ${loadTypeLabel(load.loadType)}${
              load.vehicle ? ' · รถ ' + load.vehicle : ''
            }`
          : '— ไม่พบรายการขึ้นรถ —',
        loadDate: load?.date || '',
        loadKg: load ? num(load.kg) : 0,
        billedOnLoad: billedVal,
        remainOnLoad: load ? remainingKg(db, load, billedVal) : 0,
        loadStatus: load ? loadStatusFromBilled(load, billedVal) : null,
      };
    })
    .filter((x) => {
      if (dFrom && (x.b.date || '') < dFrom) return false;
      if (dTo && (x.b.date || '') > dTo) return false;
      if (productIds.length && !productIds.includes(x.b.productId)) return false;
      if (customerIds.length && !customerIds.includes(x.b.customerId || '')) return false;
      if (collectSts.length && !collectSts.includes(x.info.key)) return false;
      if (sources.length) {
        const src = x.b.legacy ? 'legacy' : 'load';
        if (!sources.includes(src)) return false;
      }
      if (q) {
        const hay = `${x.billNo} ${x.productLabel} ${x.customerLabel} ${x.loadLabel} ${
          x.b.note || ''
        } ${x.load?.vehicle || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  rows.sort(
    (a, b) =>
      cmpStr(b.b.date, a.b.date) ||
      cmpStr(b.billNo, a.billNo, 'th') ||
      cmpStr(b.b.id, a.b.id)
  );
  return rows;
}

export function allocateCollectionToGroup(
  db: ShopDB,
  group: BillGroup,
  amount: number,
  meta: { date: string; method: string; status: string; note: string },
  excludeCollectionId?: string
): Collection[] {
  const lines = group.bills
    .map((b) => ({ b, remain: Math.max(0, billCollectInfo(db, b, excludeCollectionId).remain) }))
    .filter((x) => x.remain > 0.009);
  let left = Math.round(num(amount) * 100) / 100;
  const allocations: { bill: Bill; amount: number }[] = [];
  for (const line of lines) {
    if (left <= 0.009) break;
    const take = Math.min(line.remain, left);
    const amt = Math.round(take * 100) / 100;
    if (amt <= 0) continue;
    allocations.push({ bill: line.b, amount: amt });
    left = Math.round((left - amt) * 100) / 100;
  }
  if (left > 0.009 && allocations.length) {
    allocations[allocations.length - 1].amount =
      Math.round((allocations[allocations.length - 1].amount + left) * 100) / 100;
  }
  return allocations.map((a) => ({
    id: uid(),
    date: meta.date,
    billId: a.bill.id,
    billNo: billDisplayNo(a.bill),
    customerId: a.bill.customerId || '',
    productId: a.bill.productId || '',
    kg: num(a.bill.kg),
    amount: a.amount,
    method: meta.method,
    status: meta.status,
    note: meta.note || (group.lineCount > 1 ? `กลุ่ม ${group.billNo} · ${group.lineCount} รายการ` : ''),
  }));
}

export function getReportRange(mode: ReportMode, anchor: string) {
  const d = parseYMD(anchor || dateToday());
  if (Number.isNaN(d.getTime())) {
    const t = dateToday();
    return { start: t, end: t, days: [t], label: 'รายวัน', titleSuffix: 'รายวัน' };
  }
  if (mode === 'week') {
    const start = new Date(d);
    start.setDate(d.getDate() - d.getDay());
    const days: string[] = [];
    for (let i = 0; i < 7; i++) {
      const x = new Date(start);
      x.setDate(start.getDate() + i);
      days.push(toYMD(x));
    }
    return { start: days[0], end: days[6], days, label: 'รายสัปดาห์', titleSuffix: 'รายสัปดาห์' };
  }
  if (mode === 'month') {
    const y = d.getFullYear();
    const m = d.getMonth();
    const last = new Date(y, m + 1, 0).getDate();
    const days: string[] = [];
    for (let i = 1; i <= last; i++) days.push(toYMD(new Date(y, m, i)));
    return {
      start: days[0],
      end: days[days.length - 1],
      days,
      label: 'รายเดือน',
      titleSuffix: 'รายเดือน',
    };
  }
  const s = toYMD(d);
  return { start: s, end: s, days: [s], label: 'รายวัน', titleSuffix: 'รายวัน' };
}

export function avgCostKg(db: ShopDB, productId: string, asOf?: string): number {
  let kg = 0;
  let cost = 0;
  db.purchases.forEach((r) => {
    if (r.productId !== productId) return;
    if (asOf && r.date > asOf) return;
    kg += num(r.kg);
    cost += num(r.total);
  });
  return kg <= 0 ? 0 : cost / kg;
}

export function openingKg(db: ShopDB, productId: string, start: string): number {
  let kg = 0;
  db.purchases.forEach((r) => {
    if (r.productId === productId && r.date < start) kg += num(r.kg);
  });
  db.loads.forEach((r) => {
    if (r.productId === productId && r.date < start) kg -= num(r.kg);
  });
  db.claims.forEach((r) => {
    if (r.productId === productId && r.deductStock && r.date < start) kg -= num(r.kg);
  });
  return Math.round(kg * 1000) / 1000;
}

export function soldKgOnDay(db: ShopDB, productId: string, day: string): number {
  return db.loads
    .filter((r) => r.productId === productId && r.date === day)
    .reduce((s, r) => s + num(r.kg), 0);
}

export function buyKgInRange(db: ShopDB, productId: string, start: string, end: string): number {
  return db.purchases
    .filter((r) => r.productId === productId && r.date >= start && r.date <= end)
    .reduce((s, r) => s + num(r.kg), 0);
}

export function wasteKgInRange(db: ShopDB, productId: string, start: string, end: string): number {
  return db.claims
    .filter((r) => r.productId === productId && r.deductStock && r.date >= start && r.date <= end)
    .reduce((s, r) => s + num(r.kg), 0);
}

export function buildLedger(db: ShopDB, range: { start: string; end: string; days: string[] }) {
  const { start, end, days } = range;
  return db.products.map((p) => {
    const open = openingKg(db, p.id, start);
    const buy = buyKgInRange(db, p.id, start, end);
    const total = Math.round((open + buy) * 1000) / 1000;
    const dayKg = days.map((d) => Math.round(soldKgOnDay(db, p.id, d) * 1000) / 1000);
    const sold = dayKg.reduce((s, n) => s + n, 0);
    const waste = wasteKgInRange(db, p.id, start, end);
    const remain = Math.round((total - sold - waste) * 1000) / 1000;
    return { product: p, open, buy, total, dayKg, sold, waste, remain };
  });
}

export function buildSalesReport(db: ShopDB, range: { start: string; end: string }) {
  const { start, end } = range;
  return db.products.map((p) => {
    const costPerKg = avgCostKg(db, p.id, end);
    const realBills = db.bills.filter(
      (b) => b.productId === p.id && b.date >= start && b.date <= end && !b.legacy
    );
    const soldKg = realBills.reduce((s, b) => s + num(b.kg), 0);
    const salesBaht = realBills.reduce((s, b) => s + num(b.total), 0);
    const costBaht = soldKg * costPerKg;
    const profitBaht = salesBaht - costBaht;
    const avgSale = soldKg > 0 ? salesBaht / soldKg : 0;
    return {
      product: p,
      soldKg: Math.round(soldKg * 1000) / 1000,
      costPerKg,
      avgSale,
      salesBaht,
      costBaht,
      profitBaht,
      billCount: realBills.length,
    };
  });
}

export function byteLength(str: string): number {
  try {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(str ?? '')).length;
  } catch {
    // fallback
  }
  const s = String(str ?? '');
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdfff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

export function fmtBytes(n: number): string {
  const v = Math.max(0, Number(n) || 0);
  if (v < 1024) return v.toFixed(0) + ' B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
  return (v / (1024 * 1024)).toFixed(2) + ' MB';
}

export function measureLocalStorage() {
  let total = 0;
  const items: { key: string; size: number; isApp: boolean }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k == null) continue;
      const val = localStorage.getItem(k) || '';
      const size = byteLength(k) + byteLength(val);
      total += size;
      items.push({ key: k, size, isApp: k === STORAGE_KEY || k === LEGACY_STORAGE_KEY });
    }
  } catch {
    // ignore
  }
  items.sort((a, b) => b.size - a.size);
  return { total, items };
}

export function measureDbParts(db: ShopDB) {
  const parts = [
    { id: 'products', label: 'สินค้า (master)', data: db.products },
    { id: 'suppliers', label: 'Supplier (master)', data: db.suppliers },
    { id: 'customers', label: 'ลูกค้า (master)', data: db.customers },
    { id: 'purchases', label: 'บันทึกซื้อ', data: db.purchases },
    { id: 'loads', label: 'ขึ้นรถ', data: db.loads },
    { id: 'bills', label: 'บิล', data: db.bills },
    { id: 'collections', label: 'เก็บเงิน', data: db.collections },
    { id: 'claims', label: 'เคลม', data: db.claims },
    { id: 'expenses', label: 'ค่าใช้จ่ายอื่นๆ', data: db.expenses || [] },
  ];
  return parts
    .map((p) => {
      const json = JSON.stringify(p.data || []);
      return { ...p, count: (p.data || []).length, size: byteLength(json) };
    })
    .sort((a, b) => b.size - a.size);
}

export interface StorageInfo {
  lsTotal: number;
  lsItems: { key: string; size: number; isApp: boolean }[];
  appSize: number;
  parts: { id: string; label: string; count: number; size: number }[];
  lsQuota: number;
  ratio: number;
  level: 'ok' | 'warn' | 'bad';
  quotaInfo: { quota: number; usage: number | null; source: string; note: string };
  checkedAt: string;
}

export async function refreshStorageInfo(db: ShopDB): Promise<StorageInfo> {
  const ls = measureLocalStorage();
  const parts = measureDbParts(db);
  const appItem = ls.items.find((x) => x.key === STORAGE_KEY);
  const appSize = appItem ? appItem.size : byteLength(JSON.stringify(db));
  let quotaInfo = {
    quota: DEFAULT_QUOTA_ESTIMATE,
    usage: null as number | null,
    source: 'ประมาณการ (Chrome มัก ~5MB ต่อ origin สำหรับ localStorage)',
    note: 'เบราว์เซอร์ไม่รองรับ estimate — ใช้ค่าประมาณ 5MB',
  };
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      quotaInfo = {
        quota: est.quota || DEFAULT_QUOTA_ESTIMATE,
        usage: est.usage || 0,
        source: 'navigator.storage.estimate (ทั้ง origin)',
        note: 'ตัวเลขนี้รวม cache/IndexedDB ด้วย ไม่ใช่แค่ localStorage',
      };
    }
  } catch {
    // ignore
  }
  const lsQuota = DEFAULT_QUOTA_ESTIMATE;
  const ratio = lsQuota > 0 ? ls.total / lsQuota : 0;
  let level: 'ok' | 'warn' | 'bad' = 'ok';
  if (ratio >= STORAGE_CRITICAL) level = 'bad';
  else if (ratio >= STORAGE_WARN) level = 'warn';
  return {
    lsTotal: ls.total,
    lsItems: ls.items,
    appSize,
    parts,
    lsQuota,
    ratio,
    level,
    quotaInfo,
    checkedAt: new Date().toISOString(),
  };
}

export function collectPurgePlan(db: ShopDB, before: string, types: string[]) {
  const plan = {
    purchases: [] as Purchase[],
    loads: [] as LoadItem[],
    bills: [] as Bill[],
    collections: [] as Collection[],
    claims: [] as Claim[],
    expenses: [] as Expense[],
    skippedLoads: 0,
    skippedBills: 0,
  };
  if (!before) return plan;
  if (types.includes('collections')) {
    plan.collections = db.collections.filter((c) => (c.date || '') < before);
  }
  if (types.includes('claims')) {
    plan.claims = db.claims.filter((c) => (c.date || '') < before);
  }
  if (types.includes('expenses')) {
    plan.expenses = (db.expenses || []).filter((c) => (c.date || '') < before);
  }
  if (types.includes('bills')) {
    plan.bills = db.bills.filter((b) => {
      if ((b.date || '') >= before) return false;
      const info = billCollectInfo(db, b);
      if (info.key !== 'done' && info.key !== 'na') {
        plan.skippedBills++;
        return false;
      }
      return true;
    });
  }
  if (types.includes('loads')) {
    plan.loads = db.loads.filter((l) => {
      if ((l.date || '') >= before) return false;
      const relatedBills = db.bills.filter((b) => b.loadId === l.id);
      const willRemoveBillIds = new Set(plan.bills.map((b) => b.id));
      if (relatedBills.some((b) => !willRemoveBillIds.has(b.id))) {
        plan.skippedLoads++;
        return false;
      }
      if (remainingKg(db, l) > 0.0005) {
        plan.skippedLoads++;
        return false;
      }
      return true;
    });
  }
  if (types.includes('purchases')) {
    plan.purchases = db.purchases.filter((p) => (p.date || '') < before);
  }
  return plan;
}

/* ===== CSV / DOWNLOAD ===== */
function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v);
  return '"' + s.replace(/"/g, '""') + '"';
}

export function rowsToCSV(rows: unknown[][]): string {
  if (!Array.isArray(rows) || !rows.length) return '\ufeff(ไม่มีข้อมูล)\r\n';
  return (
    '\ufeff' +
    rows
      .map((r) => {
        const arr = Array.isArray(r) ? r : [r];
        return arr.map(csvCell).join(',');
      })
      .join('\r\n') +
    '\r\n'
  );
}

export function downloadBlob(blob: Blob, name: string) {
  if (!blob) throw new Error('ไม่มีข้อมูลสำหรับดาวน์โหลด');
  if (blob.size === 0) throw new Error('ไฟล์ว่าง — ไม่มีข้อมูล');
  const fileName = String(name || 'download.bin');
  const nav = window.navigator as Navigator & {
    msSaveOrOpenBlob?: (blob: Blob, defaultName?: string) => boolean;
  };
  if (typeof nav.msSaveOrOpenBlob === 'function') {
    nav.msSaveOrOpenBlob(blob, fileName);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try {
      document.body.removeChild(a);
    } catch {
      // ignore
    }
    URL.revokeObjectURL(url);
  }, 2000);
}

export function downloadCSV(rows: unknown[][], filename?: string) {
  const csv = rowsToCSV(rows);
  if (!csv || csv.replace(/^\ufeff/, '').trim().length === 0) {
    throw new Error('ไม่มีข้อมูลให้ส่งออก');
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, filename || `export-${dateToday()}.csv`);
}

export function testDownload() {
  const text =
    'ทดสอบดาวน์โหลด OK\nเวลา: ' +
    new Date().toISOString() +
    '\nถ้าอ่านบรรทัดนี้ได้ = ระบบดาวน์โหลดใช้งานได้\n';
  downloadBlob(
    new Blob([text], { type: 'text/plain;charset=utf-8' }),
    `test-download-${dateToday()}.txt`
  );
}

export function backupJSON(db: ShopDB) {
  const payload = JSON.stringify(
    { ...db, backupDate: new Date().toISOString(), app: 'onion-garlic-shop-v2' },
    null,
    2
  );
  downloadBlob(
    new Blob([payload], { type: 'application/json;charset=utf-8' }),
    `onion-garlic-backup-${dateToday()}.json`
  );
}

export function exportCSV(db: ShopDB, type: string) {
  let rows: unknown[][] = [];
  if (type === 'purchases') {
    rows = [['วันที่', 'สินค้า', 'Supplier', 'จำนวน', 'หน่วย', 'กก.', 'ต้นทุน/กก.', 'ยอดรวม', 'หมายเหตุ']];
    db.purchases.forEach((r) =>
      rows.push([
        r.date || '',
        productName(db, r.productId),
        supplierName(db, r.supplierId),
        r.qty,
        r.unit || '',
        r.kg,
        r.priceKg,
        r.total,
        r.note || '',
      ])
    );
  } else if (type === 'loads') {
    rows = [['วันที่', 'ประเภท', 'สินค้า', 'ลูกค้า', 'ขึ้นรถ กก.', 'ตัดบิลแล้ว', 'เหลือ', 'สถานะ', 'รถ', 'หมายเหตุ']];
    db.loads.forEach((r) =>
      rows.push([
        r.date || '',
        loadTypeLabel(r.loadType),
        productName(db, r.productId),
        customerName(db, r.customerId),
        r.kg,
        billedKg(db, r.id),
        remainingKg(db, r),
        loadStatus(db, r).label,
        r.vehicle || '',
        r.note || '',
      ])
    );
  } else if (type === 'bills') {
    rows = [
      ['เลขที่บิล', 'วันที่บิล', 'สินค้า', 'ลูกค้า', 'กก.', 'ราคา/กก.', 'ยอด', 'เก็บแล้ว', 'ค้าง', 'สถานะเก็บ', 'บิลเก่า', 'หมายเหตุ'],
    ];
    db.bills.forEach((r) => {
      const info = billCollectInfo(db, r);
      rows.push([
        billDisplayNo(r),
        r.date || '',
        productName(db, r.productId),
        customerName(db, r.customerId),
        r.kg,
        r.priceKg,
        r.total,
        info.got,
        info.remain,
        info.label,
        r.legacy ? 'ใช่' : 'ไม่',
        r.note || '',
      ]);
    });
  } else if (type === 'collections') {
    rows = [['วันที่', 'เลขที่บิล', 'ลูกค้า', 'สินค้า', 'กก.', 'จำนวนเงิน', 'วิธี', 'สถานะ', 'หมายเหตุ']];
    db.collections.forEach((r) =>
      rows.push([
        r.date || '',
        r.billNo || '',
        customerName(db, r.customerId),
        productName(db, r.productId),
        r.kg,
        r.amount,
        r.method || '',
        r.status || '',
        r.note || '',
      ])
    );
  } else if (type === 'claims') {
    rows = [['วันที่', 'สินค้า', 'Supplier', 'กก.', 'สาเหตุ', 'มูลค่า', 'สถานะ', 'ตัดสต็อก', 'หมายเหตุ']];
    db.claims.forEach((r) =>
      rows.push([
        r.date || '',
        productName(db, r.productId),
        supplierName(db, r.supplierId),
        r.kg,
        r.reason || '',
        r.claimValue,
        r.status || '',
        r.deductStock ? 'ใช่' : 'ไม่',
        r.note || '',
      ])
    );
  } else if (type === 'expenses') {
    rows = [['วันที่', 'หมวด', 'จำนวนเงิน', 'หมายเหตุ']];
    (db.expenses || []).forEach((r) =>
      rows.push([r.date || '', r.category || '', r.amount, r.note || ''])
    );
  } else if (type === 'stock') {
    const t = totals(db);
    rows = [['สินค้า', 'คงเหลือ กก.', 'กก.ต่อหน่วย']];
    db.products.forEach((p) => rows.push([p.name, t.stock[p.id] || 0, p.unitKg]));
  } else {
    throw new Error('ไม่รู้จักประเภท export: ' + type);
  }
  if (rows.length <= 1) {
    rows.push(['(ยังไม่มีข้อมูล)']);
  }
  downloadCSV(rows, `${type}-${dateToday()}.csv`);
}

export function collectCompletedArchivePlan(
  db: ShopDB,
  cutoffDate = '9999-12-31',
  options: { includePurchases?: boolean; includeExpenses?: boolean } = {}
): ArchivePlan {
  const includePurchases = options.includePurchases !== false;
  const includeExpenses = options.includeExpenses === true;
  const billedMap = buildBilledKgMap(db);
  const collectedMap = buildCollectedByBillMap(db);
  const groupByKey = new Map(buildBillGroups(db).map((g) => [g.key, g]));
  const loadById = new Map(db.loads.map((l) => [l.id, l]));
  const billsByLoad = new Map<string, Bill[]>();
  const billsByGroup = new Map<string, Bill[]>();

  db.bills.forEach((b) => {
    if (b.loadId) {
      const arr = billsByLoad.get(b.loadId) || [];
      arr.push(b);
      billsByLoad.set(b.loadId, arr);
    }
    const gk = billGroupKey(b);
    const gArr = billsByGroup.get(gk) || [];
    gArr.push(b);
    billsByGroup.set(gk, gArr);
  });

  const eligibleBillIds = new Set<string>();
  db.bills.forEach((b) => {
    if (cutoffDate && asStr(b.date) > cutoffDate) return;
    if (num(b.total) <= 0) {
      eligibleBillIds.add(b.id);
      return;
    }
    const grp = groupByKey.get(billGroupKey(b));
    if (grp) {
      if (grp.info.key === 'done' || grp.info.key === 'na') {
        eligibleBillIds.add(b.id);
      }
      return;
    }
    const info = billCollectInfoFromGot(b.total, collectedMap.get(b.id) || 0);
    if (info.key === 'done' || info.key === 'na') {
      eligibleBillIds.add(b.id);
    }
  });

  const eligibleLoadIds = new Set<string>();
  db.loads.forEach((l) => {
    if (cutoffDate && asStr(l.date) > cutoffDate) return;
    const billed = billedMap.get(l.id) || 0;
    if (remainingKg(db, l, billed) <= 0.0005) {
      eligibleLoadIds.add(l.id);
    }
  });

  // Fixed-point check so open loads and open bill groups stay intact together
  let changed = true;
  while (changed) {
    changed = false;
    for (const lid of [...eligibleLoadIds]) {
      const rel = billsByLoad.get(lid) || [];
      if (rel.some((b) => !eligibleBillIds.has(b.id))) {
        eligibleLoadIds.delete(lid);
        changed = true;
      }
    }
    for (const bid of [...eligibleBillIds]) {
      const b = db.bills.find((x) => x.id === bid);
      if (!b) continue;
      if (b.loadId && loadById.has(b.loadId) && !eligibleLoadIds.has(b.loadId)) {
        eligibleBillIds.delete(bid);
        changed = true;
        continue;
      }
      const siblings = billsByGroup.get(billGroupKey(b)) || [];
      if (siblings.some((s) => !eligibleBillIds.has(s.id))) {
        eligibleBillIds.delete(bid);
        changed = true;
      }
    }
  }

  const loads = db.loads.filter((l) => eligibleLoadIds.has(l.id));
  const bills = db.bills.filter((b) => eligibleBillIds.has(b.id));
  const activeBillIds = new Set(
    db.bills.filter((b) => !eligibleBillIds.has(b.id)).map((b) => b.id)
  );
  const collections = db.collections.filter((c) => {
    if (eligibleBillIds.has(c.billId)) return true;
    if (!activeBillIds.has(c.billId) && (!cutoffDate || asStr(c.date) <= cutoffDate)) {
      return true;
    }
    return false;
  });
  const claims = db.claims.filter(
    (c) =>
      c.status !== 'รอดำเนินการ' &&
      (!cutoffDate || asStr(c.date) <= cutoffDate)
  );
  const expenses = includeExpenses
    ? (db.expenses || []).filter(
        (e) => !cutoffDate || asStr(e.date) <= cutoffDate
      )
    : [];
  const purchases = includePurchases
    ? db.purchases.filter(
        (p) =>
          !asStr(p.id).startsWith('opening_') &&
          (!cutoffDate || asStr(p.date) <= cutoffDate)
      )
    : [];

  return {
    purchases,
    loads,
    bills,
    collections,
    claims,
    expenses,
    totalCount:
      purchases.length +
      loads.length +
      bills.length +
      collections.length +
      claims.length +
      expenses.length,
    skippedLoads: db.loads.length - loads.length,
    skippedBills: db.bills.length - bills.length,
    skippedClaims: db.claims.length - claims.length,
  };
}

export function applyArchivePlanToLocalDb(db: ShopDB, plan: ArchivePlan): ShopDB {
  const beforeTotals = totals(db);
  const costBefore = new Map<string, number>();
  db.products.forEach((p) => {
    costBefore.set(p.id, avgCostKg(db, p.id));
  });

  const rmPurchases = new Set(plan.purchases.map((x) => x.id));
  const rmLoads = new Set(plan.loads.map((x) => x.id));
  const rmBills = new Set(plan.bills.map((x) => x.id));
  const rmCollections = new Set(plan.collections.map((x) => x.id));
  const rmClaims = new Set(plan.claims.map((x) => x.id));
  const rmExpenses = new Set(plan.expenses.map((x) => x.id));

  const remainingPurchases = db.purchases.filter((x) => !rmPurchases.has(x.id));
  const nextDb: ShopDB = {
    ...db,
    purchases: remainingPurchases,
    loads: db.loads.filter((x) => !rmLoads.has(x.id)),
    bills: db.bills.filter((x) => !rmBills.has(x.id)),
    collections: db.collections.filter((x) => !rmCollections.has(x.id)),
    claims: db.claims.filter((x) => !rmClaims.has(x.id)),
    expenses: (db.expenses || []).filter((x) => !rmExpenses.has(x.id)),
  };

  const afterTotals = totals(nextDb);
  const updatedPurchases = [...nextDb.purchases];

  db.products.forEach((p) => {
    const sBefore = beforeTotals.stock[p.id] || 0;
    const sAfter = afterTotals.stock[p.id] || 0;
    const diff = Math.round((sBefore - sAfter) * 1000) / 1000;
    if (Math.abs(diff) <= 0.0005) return;

    const openingId = `opening_${p.id}`;
    const idx = updatedPurchases.findIndex((x) => x.id === openingId);
    const existingKg = idx >= 0 ? num(updatedPurchases[idx].kg) : 0;
    const newKg = Math.round((existingKg + diff) * 1000) / 1000;
    const unitCost = round2(costBefore.get(p.id) || (idx >= 0 ? num(updatedPurchases[idx].priceKg) : 0));

    if (Math.abs(newKg) <= 0.0005) {
      if (idx >= 0) updatedPurchases.splice(idx, 1);
      return;
    }

    const row: Purchase = {
      id: openingId,
      date: '2000-01-01',
      productId: p.id,
      supplierId: '',
      unit: 'kg',
      qty: newKg,
      unitKg: 1,
      kg: newKg,
      priceKg: unitCost,
      total: round2(newKg * unitCost),
      note: 'ยอดสต็อกยกมาอัตโนมัติ (คงเหลือจากการเก็บประวัติขึ้น Google Sheets)',
    };
    if (idx >= 0) updatedPurchases[idx] = row;
    else updatedPurchases.unshift(row);
  });

  return {
    ...nextDb,
    purchases: updatedPurchases,
  };
}

