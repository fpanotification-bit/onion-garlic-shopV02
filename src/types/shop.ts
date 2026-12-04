export interface Product {
  id: string;
  name: string;
  unitKg: number;
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  note?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  note?: string;
}

export interface Purchase {
  id: string;
  date: string;
  productId: string;
  supplierId: string;
  unit: string;
  qty: number;
  unitKg: number;
  kg: number;
  priceKg: number;
  total: number;
  note?: string;
}

export interface LoadItem {
  id: string;
  date: string;
  loadType: string;
  productId: string;
  customerId?: string;
  unit: string;
  qty: number;
  unitKg: number;
  kg: number;
  vehicle?: string;
  note?: string;
  carriedFrom?: string;
  carriedOn?: string;
}

export interface Bill {
  id: string;
  loadId: string;
  legacy?: boolean;
  date: string;
  billNo: string;
  productId: string;
  customerId?: string;
  kg: number;
  priceKg: number;
  total: number;
  note?: string;
}

export interface Collection {
  id: string;
  date: string;
  billId: string;
  billNo: string;
  customerId?: string;
  productId?: string;
  kg: number;
  amount: number;
  method: string;
  status: string;
  note?: string;
}

export interface Claim {
  id: string;
  date: string;
  productId: string;
  supplierId?: string;
  kg: number;
  claimValue: number;
  reason: string;
  status: string;
  deductStock: boolean;
  note?: string;
}

export interface Expense {
  id: string;
  date: string;
  category: string;
  amount: number;
  note?: string;
}

export interface ShopDB {
  products: Product[];
  suppliers: Supplier[];
  customers: Customer[];
  purchases: Purchase[];
  loads: LoadItem[];
  bills: Bill[];
  collections: Collection[];
  claims: Claim[];
  expenses: Expense[];
}

export type PageId =
  | 'dashboard'
  | 'stock'
  | 'purchases'
  | 'loads'
  | 'billing'
  | 'billTx'
  | 'collections'
  | 'expenses'
  | 'claims'
  | 'reports'
  | 'sales'
  | 'settings'
  | 'storage'
  | 'backup';

export type ReportMode = 'day' | 'week' | 'month';

export interface SheetConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  lastSyncedAt?: string;
  locked?: boolean;
  autoArchivePrompt?: boolean;
}

export interface ArchivePlan {
  purchases: Purchase[];
  loads: LoadItem[];
  bills: Bill[];
  collections: Collection[];
  claims: Claim[];
  expenses: Expense[];
  totalCount: number;
  skippedLoads: number;
  skippedBills: number;
  skippedClaims: number;
}

export interface ArchivedSheetData {
  title: string;
  foundTabs: string[];
  purchases: (Purchase & { productName?: string; archivedAt?: string })[];
  loads: (LoadItem & { productName?: string; archivedAt?: string })[];
  bills: (Bill & { archivedAt?: string })[];
  collections: (Collection & { archivedAt?: string })[];
  claims: (Claim & { archivedAt?: string })[];
  expenses: (Expense & { archivedAt?: string })[];
}

