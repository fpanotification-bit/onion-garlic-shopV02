import { Component, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import type { GoogleSessionUser } from './lib/googleAuth';
import type {
  ArchivedSheetData,
  Bill,
  Claim,
  Collection,
  Expense,
  LoadItem,
  PageId,
  Purchase,
  SheetConfig,
  ShopDB,
} from './types/shop';
import {
  cloneDefaultData,
  collectCompletedArchivePlan,
  dateToday,
  exportCSV,
  fmtNum,
  loadDB,
  niceDate,
  normalizeDB,
  refreshStorageInfo,
  saveDB,
  uid,
  type StorageInfo,
} from './lib/shopLogic';
import {
  clearCachedToken,
  ensureValidToken,
  googleSignIn,
  initAuth,
  switchGoogleAccount,
} from './lib/googleAuth';
import {
  describeSyncSummary,
  idbLoadSheetConfig,
  loadSavedSheetConfig,
  pushDbToSheets,
  safeSpreadsheetUrl,
  savePermanentSheetConfig,
  SHEET_TABS,
  SUMMARY_TAB,
  TAB_LABELS,
} from './lib/googleSheets';
import { ArchiveSheetsModal } from './components/ArchiveSheetsModal';
import { BillModal } from './components/BillModal';
import { DialogModal, type DialogRequest } from './components/DialogModals';
import {
  GoogleSheetsModal,
  GoogleSignInButton,
} from './components/GoogleSheetsModal';
import { DashboardPage, StockPage } from './components/pages/DashboardAndStock';
import { LoadsPage, PurchasesPage } from './components/pages/PurchasesAndLoads';
import { BillingPage, BillTxPage } from './components/pages/BillingAndBillTx';
import {
  CollectionsPage,
  ExpensesPage,
} from './components/pages/CollectionsAndExpenses';
import {
  ClaimsPage,
  ReportsPage,
  SalesPage,
} from './components/pages/ClaimsAndReports';
import {
  BackupPage,
  SettingsPage,
  StoragePage,
} from './components/pages/SettingsStorageBackup';

const NAV_ITEMS: { id: PageId; label: string }[] = [
  { id: 'dashboard', label: '▦ ภาพรวม' },
  { id: 'stock', label: '▤ 2. สต็อก' },
  { id: 'purchases', label: '＋ บันทึกซื้อ' },
  { id: 'loads', label: '🚚 ขึ้นรถ (ตัดสต็อก)' },
  { id: 'billing', label: '🧾 ตัดบิลกลับ' },
  { id: 'billTx', label: '☰ รายการตัดบิล' },
  { id: 'collections', label: '💰 เก็บเงิน' },
  { id: 'expenses', label: '💸 ค่าใช้จ่ายอื่นๆ' },
  { id: 'claims', label: '♧ เคลมของเสีย' },
  { id: 'reports', label: '▥ รายงานสต็อก' },
  { id: 'sales', label: '฿ รายงานขาย' },
  { id: 'settings', label: '⚙ ตั้งค่า' },
  { id: 'storage', label: '💾 จัดการข้อมูล' },
  { id: 'backup', label: '⇧ สำรองข้อมูล' },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'ภาพรวมร้าน',
  stock: '2. สต็อกคงเหลือ',
  purchases: 'บันทึกซื้อสินค้า',
  loads: 'ขึ้นรถ (ตัดสต็อก)',
  billing: 'ตัดบิลกลับจากขึ้นรถ',
  billTx: 'รายการตัดบิล (แต่ละ transaction)',
  collections: 'เก็บเงินตามบิล',
  expenses: 'ค่าใช้จ่ายอื่นๆ',
  claims: 'เคลมของเสีย',
  reports: 'รายงานสต็อกแบบสมุด',
  sales: 'รายงานขาย / กำไร',
  settings: 'ตั้งค่าข้อมูล',
  storage: 'จัดการพื้นที่ข้อมูล',
  backup: 'สำรองและกู้คืนข้อมูล',
};

class PageErrorBoundary extends Component<
  {
    pageKey: PageId;
    onRecoverDashboard: () => void;
    onRecoverBackup: () => void;
    children: ReactNode;
  },
  { hasError: boolean; message: string }
> {
  constructor(props: {
    pageKey: PageId;
    onRecoverDashboard: () => void;
    onRecoverBackup: () => void;
    children: ReactNode;
  }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || String(error) || 'เกิดข้อผิดพลาดในการแสดงผล',
    };
  }

  componentDidUpdate(prevProps: { pageKey: PageId }) {
    if (prevProps.pageKey !== this.props.pageKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error captured in state for user-friendly recovery UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="panel">
          <div className="section-head">
            <h2>เกิดข้อผิดพลาดในการแสดงผลหน้านี้</h2>
          </div>
          <div className="notice">
            รายละเอียด: <b>{this.state.message}</b>
          </div>
          <div className="quick-actions" style={{ marginTop: '12px' }}>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                this.props.onRecoverDashboard();
              }}
            >
              กลับหน้าภาพรวม
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                this.props.onRecoverBackup();
              }}
            >
              ไปหน้าสำรอง/กู้คืนข้อมูล
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [db, setDb] = useState<ShopDB>(() => loadDB());
  const [page, setPageState] = useState<PageId>('dashboard');
  const [preloadProductId, setPreloadProductId] = useState('');

  const [billModalLoadId, setBillModalLoadId] = useState<string | null>(null);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);

  const [collectBillId, setCollectBillId] = useState<string | null>(null);
  const [collectGroupKey, setCollectGroupKey] = useState<string | null>(null);
  const [editLegacyBillId, setEditLegacyBillId] = useState<string | null>(null);

  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  // Google Auth + Google Sheets state (session-long login + permanent sheet binding)
  const [user, setUser] = useState<GoogleSessionUser | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [sheetConfig, setSheetConfigState] = useState<SheetConfig | null>(() =>
    loadSavedSheetConfig()
  );
  const [hasUnsynced, setHasUnsynced] = useState(false);
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [archiveModalTab, setArchiveModalTab] = useState<'archive' | 'retrieve'>('archive');
  const [quickSyncing, setQuickSyncing] = useState(false);
  const autoArchiveDismissedAtRef = useRef<number>(0);

  const showAlert = useCallback(
    (message: string, title = 'แจ้งเตือน') =>
      new Promise<void>((resolve) => {
        setDialog({
          kind: 'alert',
          title,
          message,
          resolve: () => resolve(),
        });
      }),
    []
  );

  const showConfirm = useCallback(
    (opts: {
      title: string;
      message: string;
      confirmLabel?: string;
      danger?: boolean;
    }) =>
      new Promise<boolean>((resolve) => {
        setDialog({
          kind: 'confirm',
          title: opts.title,
          message: opts.message,
          confirmLabel: opts.confirmLabel,
          danger: opts.danger,
          resolve: (res) => resolve(Boolean(res)),
        });
      }),
    []
  );

  const showPrompt = useCallback(
    (opts: {
      title: string;
      message: string;
      expectedText: string;
      danger?: boolean;
    }) =>
      new Promise<string | null>((resolve) => {
        setDialog({
          kind: 'prompt',
          title: opts.title,
          message: opts.message,
          expectedText: opts.expectedText,
          danger: opts.danger,
          resolve: (res) => resolve(typeof res === 'string' ? res : null),
        });
      }),
    []
  );

  const handleRefreshStorage = useCallback(
    async (targetDb?: ShopDB) => {
      const info = await refreshStorageInfo(targetDb || db);
      setStorageInfo(info);
    },
    [db]
  );

  useEffect(() => {
    refreshStorageInfo(db)
      .then(setStorageInfo)
      .catch(() => {});
  }, []);

  // Recover permanent SheetConfig from IndexedDB if localStorage was cleared
  useEffect(() => {
    if (sheetConfig) {
      savePermanentSheetConfig(sheetConfig);
      return;
    }
    idbLoadSheetConfig()
      .then((idbCfg) => {
        if (idbCfg) {
          setSheetConfigState(idbCfg);
          savePermanentSheetConfig(idbCfg);
        }
      })
      .catch(() => {});
  }, [sheetConfig]);

  useEffect(() => {
    const unsub = initAuth(
      (u, token) => {
        setUser(u);
        setHasToken(Boolean(token));
      },
      () => {
        setUser(null);
        setHasToken(false);
      }
    );
    return () => unsub();
  }, []);

  const persistDb = useCallback(
    (updater: (prev: ShopDB) => ShopDB, markDirty = true) => {
      setDb((prev) => {
        const next = updater(prev);
        const res = saveDB(next);
        if (!res.ok) {
          showAlert(res.error || 'บันทึกไม่สำเร็จ').then(() => {
            setPageState('storage');
          });
          return prev;
        }
        if (markDirty && sheetConfig) setHasUnsynced(true);
        refreshStorageInfo(next)
          .then(setStorageInfo)
          .catch(() => {});
        return next;
      });
    },
    [sheetConfig, showAlert]
  );

  const setSheetConfig = useCallback((cfg: SheetConfig | null) => {
    setSheetConfigState(cfg);
    savePermanentSheetConfig(cfg);
  }, []);

  const setPage = useCallback((p: PageId, productId?: string) => {
    setPageState(p);
    setPreloadProductId(productId || '');
    setBillModalLoadId(null);
    setEditingBillId(null);
    if (p !== 'collections') {
      setCollectBillId(null);
      setCollectGroupKey(null);
      setEditLegacyBillId(null);
    }
  }, []);

  const handleGoogleSignIn = async () => {
    setIsLoggingIn(true);
    try {
      const result = await googleSignIn(user?.email || undefined);
      setUser(result.user);
      setHasToken(true);
    } catch (err: unknown) {
      const e = err as { message?: string };
      await showAlert(
        e?.message || 'เข้าสู่ระบบ Google ไม่สำเร็จ กรุณาลองอีกครั้ง',
        'เข้าสู่ระบบไม่สำเร็จ'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSwitchGoogleAccount = async () => {
    setIsLoggingIn(true);
    try {
      const result = await switchGoogleAccount();
      setUser(result.user);
      setHasToken(true);
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string };
      if (e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request') {
        return;
      }
      await showAlert(
        e?.message || 'สลับบัญชี Google ไม่สำเร็จ กรุณาลองอีกครั้ง',
        'สลับบัญชีไม่สำเร็จ'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const runWithToken = useCallback(
    async <T,>(fn: (token: string) => Promise<T>): Promise<T> => {
      const token = await ensureValidToken();
      setHasToken(true);
      try {
        return await fn(token);
      } catch (err: unknown) {
        const e = err as Error & { status?: number };
        if (e?.status === 401) {
          clearCachedToken();
          setHasToken(false);
          const freshToken = await ensureValidToken();
          setHasToken(true);
          return await fn(freshToken);
        }
        throw err;
      }
    },
    []
  );

  const archiveReadyPlan = useMemo(
    () => collectCompletedArchivePlan(db, dateToday(), { includePurchases: true }),
    [db]
  );

  // Polite auto-archive prompt when >= 10 completed items accumulate and sheet is connected
  useEffect(() => {
    if (!sheetConfig || sheetConfig.autoArchivePrompt === false) return;
    if (!user) return;
    if (archiveReadyPlan.totalCount < 10) return;
    if (archiveReadyPlan.totalCount <= autoArchiveDismissedAtRef.current) return;
    if (dialog || archiveModalOpen || sheetsModalOpen) return;

    autoArchiveDismissedAtRef.current = archiveReadyPlan.totalCount;
    showConfirm({
      title: `พบรายการที่จบแล้ว ${archiveReadyPlan.totalCount} รายการ`,
      message: `มีรายการที่ปิดบิลและเก็บเงินครบแล้ว ${archiveReadyPlan.totalCount} รายการ\nต้องการเปิดหน้าย้ายขึ้น Google Sheets "${sheetConfig.spreadsheetTitle}" และล้างออกจากเครื่องตอนนี้เลยหรือไม่?`,
      confirmLabel: 'เปิดหน้าย้ายขึ้น Google Sheets',
    }).then((ok) => {
      if (ok) {
        setArchiveModalTab('archive');
        setArchiveModalOpen(true);
      }
    });
  }, [
    archiveReadyPlan.totalCount,
    sheetConfig,
    user,
    dialog,
    archiveModalOpen,
    sheetsModalOpen,
    showConfirm,
  ]);

  const handleOpenArchiveModal = useCallback((initialTab: 'archive' | 'retrieve' = 'archive') => {
    setArchiveModalTab(initialTab);
    setArchiveModalOpen(true);
  }, []);

  const handleRestoreArchivedToDb = useCallback(
    async (archivedData: ArchivedSheetData) => {
      let addedCount = 0;
      let hadOpening = false;
      persistDb((prev) => {
        hadOpening = prev.purchases.some((p) => p.id.startsWith('opening_'));
        const mergeById = <T extends { id: string }>(cur: T[], incoming: T[]) => {
          const seen = new Set(cur.map((x) => x.id));
          const fresh = incoming.filter((x) => {
            if (!x.id || seen.has(x.id)) return false;
            seen.add(x.id);
            addedCount++;
            return true;
          });
          return [...cur, ...fresh];
        };
        return normalizeDB({
          ...prev,
          purchases: mergeById(prev.purchases, archivedData.purchases),
          loads: mergeById(prev.loads, archivedData.loads),
          bills: mergeById(prev.bills, archivedData.bills),
          collections: mergeById(prev.collections, archivedData.collections),
          claims: mergeById(prev.claims, archivedData.claims),
          expenses: mergeById(prev.expenses || [], archivedData.expenses),
        });
      });
      await showAlert(
        addedCount > 0
          ? `นำข้อมูลประวัติจาก Google Sheets กลับเข้าเครื่อง ${addedCount} รายการสำเร็จ` +
              (hadOpening
                ? '\n\nหมายเหตุ: มีรายการ "ยอดสต็อกยกมาอัตโนมัติ" อยู่ในบันทึกซื้อ หากดึงประวัติซื้อ/ขึ้นรถทั้งหมดกลับมา สามารถลบรายการยอดยกมาในหน้าบันทึกซื้อเพื่อไม่ให้สต็อกนับซ้ำ'
                : '')
          : 'ข้อมูลทั้งหมดมีอยู่ในเครื่องอยู่แล้ว ไม่พบรายการใหม่ที่ต้องเพิ่ม',
        'ดึงประวัติเข้าเครื่อง'
      );
    },
    [persistDb, showAlert]
  );

  const handleQuickPush = async () => {
    if (!sheetConfig) {
      setSheetsModalOpen(true);
      return;
    }
    if (!user) {
      await showAlert('กรุณากด Sign in with Google ก่อนซิงก์ข้อมูล');
      return;
    }
    const ok = await showConfirm({
      title: 'ซิงก์ข้อมูลขึ้น Google Sheets?',
      message: `ยืนยันเขียนทับข้อมูลในสเปรดชีต "${sheetConfig.spreadsheetTitle}"?\n\nแท็บที่จะอัปเดต (${SHEET_TABS.length} แท็บ + ${SUMMARY_TAB}):\n${SHEET_TABS.map((t) => '• ' + TAB_LABELS[t]).join('\n')}\n\nข้อมูลปัจจุบัน: ${describeSyncSummary(db)}`,
      confirmLabel: 'ยืนยันอัปเดต Google Sheets',
      danger: true,
    });
    if (!ok) return;

    setQuickSyncing(true);
    try {
      const res = await runWithToken((token) =>
        pushDbToSheets(sheetConfig.spreadsheetId, db, token)
      );
      const now = new Date().toISOString();
      setSheetConfig({
        ...sheetConfig,
        spreadsheetTitle: res.title,
        lastSyncedAt: now,
      });
      setHasUnsynced(false);
      await showAlert(
        `อัปเดตขึ้น Google Sheet "${res.title}" สำเร็จ (${res.updatedRows} แถว)`,
        'ซิงก์สำเร็จ'
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      await showAlert(e?.message || 'ซิงก์ไม่สำเร็จ');
    } finally {
      setQuickSyncing(false);
    }
  };

  const handleExportCSV = async (type: string) => {
    try {
      exportCSV(db, type);
    } catch (err: unknown) {
      const e = err as { message?: string };
      await showAlert('ส่งออกไม่สำเร็จ: ' + (e?.message || String(err)));
    }
  };

  const activeBillModalLoad = billModalLoadId
    ? db.loads.find((x) => x.id === billModalLoadId) || null
    : null;
  const activeEditingBill = editingBillId
    ? db.bills.find((x) => x.id === editingBillId) || null
    : null;

  const sheetHref = sheetConfig
    ? safeSpreadsheetUrl(sheetConfig.spreadsheetId)
    : null;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          🧄 หอม & กระเทียม
          <small>ซื้อ → ขึ้นรถ → ตัดบิล → เก็บเงิน · Google Sheets</small>
        </div>
        <nav className="nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={page === item.id ? 'active' : ''}
              onClick={() => setPage(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-gsheet no-print">
          <div className="gs-card">
            <div style={{ fontWeight: 700, marginBottom: '4px' }}>
              📊 Google Sheets
            </div>
            {!user ? (
              <div style={{ color: '#c5d9ca', marginBottom: '8px' }}>
                ยังไม่ได้เข้าสู่ระบบ Google
              </div>
            ) : sheetConfig ? (
              <div style={{ color: '#c5d9ca', marginBottom: '8px' }}>
                {sheetConfig.locked !== false ? '🔒 ' : ''}ผูกกับ:{' '}
                <b style={{ color: '#fff' }}>{sheetConfig.spreadsheetTitle}</b>
                {hasUnsynced && (
                  <div style={{ color: '#ffd97d', marginTop: '3px' }}>
                    • มีข้อมูลใหม่ยังไม่ซิงก์
                  </div>
                )}
                {archiveReadyPlan.totalCount > 0 && (
                  <div style={{ color: '#b7efc5', marginTop: '3px' }}>
                    • จบแล้วรอเก็บถาวร {archiveReadyPlan.totalCount} รายการ
                  </div>
                )}
              </div>
            ) : (
              <div style={{ color: '#c5d9ca', marginBottom: '8px' }}>
                เข้าสู่ระบบแล้ว · ยังไม่ได้ผูกชีต
              </div>
            )}
            <button
              type="button"
              className="small"
              style={{ width: '100%', marginBottom: '6px' }}
              onClick={() => setSheetsModalOpen(true)}
            >
              {sheetConfig ? 'จัดการ Google Sheets' : 'ผูก Google Sheets'}
            </button>
            {sheetConfig && (
              <button
                type="button"
                className="secondary small"
                style={{ width: '100%' }}
                onClick={() => handleOpenArchiveModal('retrieve')}
              >
                🔍 เรียกดูประวัติถาวร
              </button>
            )}
          </div>
        </div>
      </aside>

      <main className="main">
        <div className="top">
          <div>
            <h1>{PAGE_TITLES[page] || 'ระบบจัดการร้าน'}</h1>
            <div className="muted">วันที่ {niceDate(dateToday())}</div>
          </div>
          <div className="quick-actions no-print">
            {!user ? (
              <GoogleSignInButton
                onClick={handleGoogleSignIn}
                loading={isLoggingIn}
              />
            ) : sheetConfig ? (
              <>
                <button
                  type="button"
                  disabled={quickSyncing}
                  onClick={handleQuickPush}
                >
                  {quickSyncing
                    ? 'กำลังซิงก์...'
                    : hasUnsynced
                    ? '⬆ ซิงก์ขึ้น Google Sheets (มีรายการใหม่)'
                    : '⬆ ซิงก์ขึ้น Google Sheets'}
                </button>
                {archiveReadyPlan.totalCount > 0 && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => handleOpenArchiveModal('archive')}
                  >
                    📦 ย้ายที่จบแล้วขึ้นชีต ({archiveReadyPlan.totalCount})
                  </button>
                )}
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setSheetsModalOpen(true)}
                >
                  📊 {sheetConfig.spreadsheetTitle}
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setSheetsModalOpen(true)}>
                📊 ผูก Google Sheets
              </button>
            )}
            <button
              className="secondary"
              type="button"
              onClick={() => handleExportCSV('loads')}
            >
              ส่งออกขึ้นรถ CSV
            </button>
          </div>
        </div>

        {/* Google Sheets status bar */}
        <div className="sheet-banner no-print">
          <div className="sheet-banner-left">
            <span className="pill">📊 Google Sheets</span>
            {!user ? (
              <span className="muted">
                กด <b>Sign in with Google</b> เพื่อสร้างหรือเชื่อม Google Sheets
                สำหรับเก็บข้อมูลร้าน (ล็อกอินค้างไว้จนกว่าจะปิดโปรแกรม)
              </span>
            ) : sheetConfig ? (
              <span className="muted">
                {sheetConfig.locked !== false ? '🔒 ผูกถาวร: ' : 'เชื่อมกับ '}
                <b>{sheetConfig.spreadsheetTitle}</b>
                {` · ${user.email || 'Google'}`}
                {sheetConfig.lastSyncedAt
                  ? ` · ซิงก์ล่าสุด ${new Date(
                      sheetConfig.lastSyncedAt
                    ).toLocaleString('th-TH')}`
                  : ''}
                {hasUnsynced && (
                  <span className="pill warn" style={{ marginLeft: '8px' }}>
                    ยังไม่ซิงก์ล่าสุด
                  </span>
                )}
              </span>
            ) : (
              <span className="muted">
                🔒 ล็อกอินอยู่ ({user?.email || 'Google'}) —
                กดปุ่ม <b>ผูก Google Sheets</b> เพื่อสร้างหรือเชื่อมต่อสเปรดชีตถาวร
              </span>
            )}
          </div>
          <div className="quick-actions">
            {sheetConfig && (
              <button
                type="button"
                className="secondary small"
                onClick={() => handleOpenArchiveModal('retrieve')}
              >
                🔍 เรียกดูประวัติเก่าใน Sheets
              </button>
            )}
            {sheetHref && (
              <a
                href={sheetHref}
                target="_blank"
                rel="noopener noreferrer"
                className="pill blue"
                style={{ textDecoration: 'none', padding: '5px 10px' }}
              >
                เปิดชีต ↗
              </a>
            )}
            <button
              type="button"
              className="secondary small"
              onClick={() => setSheetsModalOpen(true)}
            >
              ตั้งค่า / ดึง-ส่ง Google Sheets
            </button>
          </div>
        </div>

        <PageErrorBoundary
          pageKey={page}
          onRecoverDashboard={() => setPage('dashboard')}
          onRecoverBackup={() => setPage('backup')}
        >
        {page === 'dashboard' && (
          <DashboardPage
            db={db}
            storageInfo={storageInfo}
            onSetPage={setPage}
            onOpenBillModal={(loadId) => {
              setEditingBillId(null);
              setBillModalLoadId(loadId);
            }}
            onGoCollectGroup={(groupKey) => {
              setCollectGroupKey(groupKey);
              setCollectBillId(null);
              setPageState('collections');
            }}
            onGoLoadFromStock={(pid) => setPage('loads', pid)}
          />
        )}

        {page === 'stock' && (
          <StockPage
            db={db}
            onSetPage={setPage}
            onGoLoadFromStock={(pid) => setPage('loads', pid)}
            onExportCSV={handleExportCSV}
          />
        )}

        {page === 'purchases' && (
          <PurchasesPage
            db={db}
            onSavePurchase={(item: Purchase) =>
              persistDb((prev) => {
                const exists = prev.purchases.some((x) => x.id === item.id);
                return {
                  ...prev,
                  purchases: exists
                    ? prev.purchases.map((x) => (x.id === item.id ? item : x))
                    : [...prev.purchases, item],
                };
              })
            }
            onDeletePurchase={(id) =>
              persistDb((prev) => ({
                ...prev,
                purchases: prev.purchases.filter((x) => x.id !== id),
              }))
            }
            onExportCSV={handleExportCSV}
            onAlert={showAlert}
            onConfirm={showConfirm}
          />
        )}

        {page === 'loads' && (
          <LoadsPage
            db={db}
            preloadProductId={preloadProductId}
            onClearPreloadProduct={() => setPreloadProductId('')}
            onSaveLoad={(item: LoadItem) =>
              persistDb((prev) => {
                const exists = prev.loads.some((x) => x.id === item.id);
                return {
                  ...prev,
                  loads: exists
                    ? prev.loads.map((x) => (x.id === item.id ? item : x))
                    : [...prev.loads, item],
                };
              })
            }
            onDeleteLoad={(id) =>
              persistDb((prev) => ({
                ...prev,
                loads: prev.loads.filter((x) => x.id !== id),
              }))
            }
            onCarryForward={async (ids, toDate) => {
              let doneCount = 0;
              persistDb((prev) => {
                const idSet = new Set(ids);
                const nextLoads = prev.loads.map((l) => ({ ...l }));
                const addedLoads: LoadItem[] = [];
                nextLoads.forEach((l) => {
                  if (!idSet.has(l.id)) return;
                  const billed = prev.bills
                    .filter((b) => b.loadId === l.id)
                    .reduce((s, b) => s + (Number(b.kg) || 0), 0);
                  const rem = Math.round(((Number(l.kg) || 0) - billed) * 1000) / 1000;
                  if (rem <= 0.0005) return;
                  const newOldKg = Math.round(billed * 1000) / 1000;
                  const noteExtra = `ยกยอดค้าง ${fmtNum(rem)} กก. ไป ${toDate}`;
                  const baseNote = (l.note || '')
                    .replace(/\s*\|?\s*ยกยอดค้าง.*$/, '')
                    .trim();
                  if (newOldKg <= 0.0005) {
                    l.date = toDate;
                    l.note =
                      (baseNote ? baseNote + ' | ' : '') +
                      `ยกมาจากก่อนหน้า · ${noteExtra}`;
                    l.carriedFrom = l.carriedFrom || l.id;
                    l.carriedOn = dateToday();
                  } else {
                    l.kg = newOldKg;
                    l.qty = newOldKg;
                    l.unit = 'kg';
                    l.unitKg = 1;
                    l.note = (baseNote ? baseNote + ' | ' : '') + noteExtra;
                    addedLoads.push({
                      id: uid(),
                      date: toDate,
                      loadType: l.loadType || 'ส่งลูกค้า',
                      productId: l.productId,
                      customerId: l.customerId || '',
                      unit: 'kg',
                      qty: rem,
                      unitKg: 1,
                      kg: rem,
                      vehicle: l.vehicle || '',
                      note:
                        `ยกยอดจาก ${l.date || niceDate(l.date)} · ต้นทาง ${fmtNum(
                          rem
                        )} กก.` +
                        (l.note && !l.note.includes('ยกยอด') ? ' · ' + l.note : ''),
                      carriedFrom: l.id,
                      carriedOn: dateToday(),
                    });
                  }
                  doneCount++;
                });
                return { ...prev, loads: [...nextLoads, ...addedLoads] };
              });
              await showAlert(
                `ยกยอดสำเร็จ ${doneCount} รายการ\nไปวันที่ ${niceDate(toDate)}`
              );
            }}
            onOpenBillModal={(loadId) => {
              setEditingBillId(null);
              setBillModalLoadId(loadId);
            }}
            onExportCSV={handleExportCSV}
            onAlert={showAlert}
            onConfirm={showConfirm}
          />
        )}

        {page === 'billing' && (
          <BillingPage
            db={db}
            onSetPage={setPage}
            onOpenBillModal={(loadId) => {
              setEditingBillId(null);
              setBillModalLoadId(loadId);
            }}
            onExportCSV={handleExportCSV}
          />
        )}

        {page === 'billTx' && (
          <BillTxPage
            db={db}
            onSetPage={setPage}
            onOpenBillModal={(loadId) => {
              setEditingBillId(null);
              setBillModalLoadId(loadId);
            }}
            onEditBill={(billId) => {
              const b = db.bills.find((x) => x.id === billId);
              if (!b || b.legacy) return;
              setEditingBillId(billId);
              setBillModalLoadId(b.loadId);
            }}
            onDeleteBill={(billId) =>
              persistDb((prev) => ({
                ...prev,
                bills: prev.bills.filter((x) => x.id !== billId),
              }))
            }
            onGoCollectBill={(billId) => {
              setCollectBillId(billId);
              setCollectGroupKey(null);
              setPageState('collections');
            }}
            onEditLegacyBill={(billId) => {
              setEditLegacyBillId(billId);
              setPageState('collections');
            }}
            onExportCSV={handleExportCSV}
            onAlert={showAlert}
            onConfirm={showConfirm}
          />
        )}

        {page === 'collections' && (
          <CollectionsPage
            db={db}
            initialBillId={collectBillId}
            initialGroupKey={collectGroupKey}
            initialEditLegacyBillId={editLegacyBillId}
            onClearInitialTarget={() => {
              setCollectBillId(null);
              setCollectGroupKey(null);
              setEditLegacyBillId(null);
            }}
            onSaveCollections={(items: Collection[], replaceId?: string) =>
              persistDb((prev) => {
                if (replaceId) {
                  const item = items[0];
                  return {
                    ...prev,
                    collections: prev.collections.map((c) =>
                      c.id === replaceId ? item : c
                    ),
                  };
                }
                return {
                  ...prev,
                  collections: [...prev.collections, ...items],
                };
              })
            }
            onDeleteCollection={(id) =>
              persistDb((prev) => ({
                ...prev,
                collections: prev.collections.filter((x) => x.id !== id),
              }))
            }
            onSaveLegacyBill={(bill: Bill) =>
              persistDb((prev) => {
                const exists = prev.bills.some((x) => x.id === bill.id);
                return {
                  ...prev,
                  bills: exists
                    ? prev.bills.map((x) => (x.id === bill.id ? bill : x))
                    : [...prev.bills, bill],
                  collections: exists
                    ? prev.collections.map((c) =>
                        c.billId === bill.id ? { ...c, billNo: bill.billNo } : c
                      )
                    : prev.collections,
                };
              })
            }
            onExportCSV={handleExportCSV}
            onAlert={showAlert}
            onConfirm={showConfirm}
          />
        )}

        {page === 'expenses' && (
          <ExpensesPage
            db={db}
            onSaveExpense={(item: Expense) =>
              persistDb((prev) => {
                const list = prev.expenses || [];
                const exists = list.some((x) => x.id === item.id);
                return {
                  ...prev,
                  expenses: exists
                    ? list.map((x) => (x.id === item.id ? item : x))
                    : [...list, item],
                };
              })
            }
            onDeleteExpense={(id) =>
              persistDb((prev) => ({
                ...prev,
                expenses: (prev.expenses || []).filter((x) => x.id !== id),
              }))
            }
            onExportCSV={handleExportCSV}
            onAlert={showAlert}
            onConfirm={showConfirm}
          />
        )}

        {page === 'claims' && (
          <ClaimsPage
            db={db}
            onSaveClaim={(item: Claim) =>
              persistDb((prev) => {
                const exists = prev.claims.some((x) => x.id === item.id);
                return {
                  ...prev,
                  claims: exists
                    ? prev.claims.map((x) => (x.id === item.id ? item : x))
                    : [...prev.claims, item],
                };
              })
            }
            onDeleteClaim={(id) =>
              persistDb((prev) => ({
                ...prev,
                claims: prev.claims.filter((x) => x.id !== id),
              }))
            }
            onExportCSV={handleExportCSV}
            onConfirm={showConfirm}
          />
        )}

        {page === 'reports' && <ReportsPage db={db} onAlert={showAlert} />}

        {page === 'sales' && <SalesPage db={db} onAlert={showAlert} />}

        {page === 'settings' && (
          <SettingsPage
            db={db}
            onAddProduct={(name, unitKg) =>
              persistDb((prev) => ({
                ...prev,
                products: [...prev.products, { id: uid(), name, unitKg }],
              }))
            }
            onAddSupplier={(name, phone, note) =>
              persistDb((prev) => ({
                ...prev,
                suppliers: [...prev.suppliers, { id: uid(), name, phone, note }],
              }))
            }
            onAddCustomer={(name, phone, note) =>
              persistDb((prev) => ({
                ...prev,
                customers: [...prev.customers, { id: uid(), name, phone, note }],
              }))
            }
            onDeleteSetting={(type, id) =>
              persistDb((prev) => ({
                ...prev,
                [type]: prev[type].filter((x) => x.id !== id),
              }))
            }
            onAlert={showAlert}
            onConfirm={showConfirm}
          />
        )}

        {page === 'storage' && (
          <StoragePage
            db={db}
            storageInfo={storageInfo}
            onRefreshStorage={() => handleRefreshStorage()}
            onPurge={(before, types) =>
              persistDb((prev) => {
                const next = { ...prev };
                const del = <T extends { id: string }>(arr: T[], ids: T[]) => {
                  const set = new Set(ids.map((x) => x.id));
                  return arr.filter((x) => !set.has(x.id));
                };
                // Recompute purge plan cleanly on prev
                const collections = types.includes('collections')
                  ? prev.collections.filter((c) => (c.date || '') < before)
                  : [];
                const claims = types.includes('claims')
                  ? prev.claims.filter((c) => (c.date || '') < before)
                  : [];
                const expenses = types.includes('expenses')
                  ? (prev.expenses || []).filter((c) => (c.date || '') < before)
                  : [];
                const bills = types.includes('bills')
                  ? prev.bills.filter((b) => {
                      if ((b.date || '') >= before) return false;
                      const got = prev.collections
                        .filter((c) => c.billId === b.id && c.status === 'เก็บแล้ว')
                        .reduce((s, c) => s + (Number(c.amount) || 0), 0);
                      const total = Number(b.total) || 0;
                      const remain = Math.round((total - got) * 100) / 100;
                      return total <= 0 || (got > 0 && remain <= 0.009);
                    })
                  : [];
                const willRemoveBillIds = new Set(bills.map((b) => b.id));
                const loads = types.includes('loads')
                  ? prev.loads.filter((l) => {
                      if ((l.date || '') >= before) return false;
                      const related = prev.bills.filter((b) => b.loadId === l.id);
                      if (related.some((b) => !willRemoveBillIds.has(b.id)))
                        return false;
                      const billed = related.reduce(
                        (s, b) => s + (Number(b.kg) || 0),
                        0
                      );
                      return (Number(l.kg) || 0) - billed <= 0.0005;
                    })
                  : [];
                const purchases = types.includes('purchases')
                  ? prev.purchases.filter((p) => (p.date || '') < before)
                  : [];

                if (types.includes('collections'))
                  next.collections = del(prev.collections, collections);
                if (types.includes('bills')) {
                  next.collections = (next.collections || []).filter(
                    (c) => !willRemoveBillIds.has(c.billId)
                  );
                  next.bills = del(prev.bills, bills);
                }
                if (types.includes('loads')) next.loads = del(prev.loads, loads);
                if (types.includes('purchases'))
                  next.purchases = del(prev.purchases, purchases);
                if (types.includes('claims'))
                  next.claims = del(prev.claims, claims);
                if (types.includes('expenses'))
                  next.expenses = del(prev.expenses || [], expenses);
                return next;
              })
            }
            onResetTransactions={() =>
              persistDb((prev) => ({
                ...prev,
                purchases: [],
                loads: [],
                bills: [],
                collections: [],
                claims: [],
                expenses: [],
              }))
            }
            onClearAll={() => persistDb(() => cloneDefaultData())}
            onOpenArchiveModal={handleOpenArchiveModal}
            onAlert={showAlert}
            onConfirm={showConfirm}
            onPrompt={showPrompt}
          />
        )}

        {page === 'backup' && (
          <BackupPage
            db={db}
            onSetPage={setPage}
            onRestoreDB={(nextDb) => persistDb(() => nextDb)}
            onClearAll={() => persistDb(() => cloneDefaultData())}
            onExportCSV={handleExportCSV}
            onOpenSheetsModal={() => setSheetsModalOpen(true)}
            onOpenArchiveModal={handleOpenArchiveModal}
            onAlert={showAlert}
            onConfirm={showConfirm}
            onPrompt={showPrompt}
          />
        )}
        </PageErrorBoundary>

        <div className="footer-note no-print">
          ข้อมูลเก็บใน localStorage ของเบราว์เซอร์เครื่องนี้ และสามารถซิงก์กับ Google
          Sheets ได้ตลอดเวลา · ควรสำรอง JSON เป็นประจำ · เช็คพื้นที่ที่แท็บ
          จัดการข้อมูล
        </div>
      </main>

      {activeBillModalLoad && (
        <BillModal
          key={`${activeBillModalLoad.id}:${activeEditingBill?.id || 'new'}`}
          db={db}
          load={activeBillModalLoad}
          editingBill={activeEditingBill}
          onSave={(bill) => {
            persistDb((prev) => {
              const exists = prev.bills.some((x) => x.id === bill.id);
              return {
                ...prev,
                bills: exists
                  ? prev.bills.map((x) => (x.id === bill.id ? bill : x))
                  : [...prev.bills, bill],
                collections: exists
                  ? prev.collections.map((c) =>
                      c.billId === bill.id ? { ...c, billNo: bill.billNo } : c
                    )
                  : prev.collections,
              };
            });
            setBillModalLoadId(null);
            setEditingBillId(null);
          }}
          onClose={() => {
            setBillModalLoadId(null);
            setEditingBillId(null);
          }}
          onAlert={showAlert}
        />
      )}

      <GoogleSheetsModal
        open={sheetsModalOpen}
        onClose={() => setSheetsModalOpen(false)}
        db={db}
        user={user}
        hasToken={hasToken}
        isLoggingIn={isLoggingIn}
        onSignIn={handleGoogleSignIn}
        onSwitchAccount={handleSwitchGoogleAccount}
        runWithToken={runWithToken}
        sheetConfig={sheetConfig}
        hasUnsynced={hasUnsynced}
        onSetSheetConfig={setSheetConfig}
        onReplaceDb={(nextDb) => {
          persistDb(() => nextDb, false);
          setHasUnsynced(false);
        }}
        onMarkSynced={() => setHasUnsynced(false)}
        onOpenArchiveModal={handleOpenArchiveModal}
        onConfirm={showConfirm}
        onAlert={showAlert}
      />

      {archiveModalOpen && (
        <ArchiveSheetsModal
          key={archiveModalTab}
          open={archiveModalOpen}
          initialTab={archiveModalTab}
          onClose={() => setArchiveModalOpen(false)}
          db={db}
          sheetConfig={sheetConfig}
          runWithToken={runWithToken}
          onUpdateDbAfterArchive={(nextDb, syncedAt) => {
            persistDb(() => nextDb, false);
            setHasUnsynced(false);
            if (sheetConfig) {
              setSheetConfig({ ...sheetConfig, lastSyncedAt: syncedAt });
            }
          }}
          onRestoreArchivedToDb={handleRestoreArchivedToDb}
          onOpenSheetsSetup={() => setSheetsModalOpen(true)}
          onConfirm={showConfirm}
          onAlert={showAlert}
        />
      )}

      <DialogModal dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
