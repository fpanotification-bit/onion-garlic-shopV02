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
  clearLegacyLocalDB,
  cloneDefaultData,
  collectCompletedArchivePlan,
  dateToday,
  exportCSV,
  fmtNum,
  inspectLegacyLocalDB,
  niceDate,
  normalizeDB,
  refreshStorageInfo,
  uid,
  type LegacyLocalInfo,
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
  pullDbFromSheets,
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
  const [db, setDb] = useState<ShopDB>(() => cloneDefaultData());
  const dbRef = useRef<ShopDB>(db);
  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  const [page, setPageState] = useState<PageId>('dashboard');
  const [preloadProductId, setPreloadProductId] = useState('');

  const [billModalLoadId, setBillModalLoadId] = useState<string | null>(null);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);

  const [collectBillId, setCollectBillId] = useState<string | null>(null);
  const [collectGroupKey, setCollectGroupKey] = useState<string | null>(null);
  const [editLegacyBillId, setEditLegacyBillId] = useState<string | null>(null);

  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [legacyLocalInfo, setLegacyLocalInfo] = useState<LegacyLocalInfo | null>(
    () => inspectLegacyLocalDB()
  );
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  // Google Auth + Online Google Sheets state (no localStorage shop persistence)
  const [user, setUser] = useState<GoogleSessionUser | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [onlineLoaded, setOnlineLoaded] = useState(false);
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

  const setSheetConfig = useCallback((cfg: SheetConfig | null) => {
    setSheetConfigState(cfg);
    savePermanentSheetConfig(cfg);
  }, []);

  const pullLatestFromSheets = useCallback(
    async (cfg: SheetConfig, tokenOverride?: string, silentError = false) => {
      setQuickSyncing(true);
      try {
        const res = tokenOverride
          ? await pullDbFromSheets(cfg.spreadsheetId, tokenOverride)
          : await (async () => {
              const t = await ensureValidToken();
              setHasToken(true);
              try {
                return await pullDbFromSheets(cfg.spreadsheetId, t);
              } catch (err: unknown) {
                const e = err as Error & { status?: number };
                if (e?.status === 401) {
                  clearCachedToken();
                  setHasToken(false);
                  const fresh = await ensureValidToken();
                  setHasToken(true);
                  return await pullDbFromSheets(cfg.spreadsheetId, fresh);
                }
                throw err;
              }
            })();
        const normalized = normalizeDB(res.db);
        const now = new Date().toISOString();
        dbRef.current = normalized;
        setDb(normalized);
        setOnlineLoaded(true);
        setHasUnsynced(false);
        setSheetConfig({
          ...cfg,
          spreadsheetTitle: res.title,
          lastSyncedAt: now,
        });
        refreshStorageInfo(normalized).then(setStorageInfo).catch(() => {});
        return true;
      } catch (err: unknown) {
        if (!silentError) {
          const e = err as { message?: string };
          await showAlert(e?.message || 'โหลดข้อมูลจาก Google Sheets ไม่สำเร็จ');
        }
        return false;
      } finally {
        setQuickSyncing(false);
      }
    },
    [setSheetConfig, showAlert]
  );

  const persistDb = useCallback(
    async (
      updater: (prev: ShopDB) => ShopDB,
      opts?: { alreadyConfirmed?: boolean; actionLabel?: string }
    ): Promise<boolean> => {
      if (!sheetConfig) {
        const openSetup = await showConfirm({
          title: 'ยังไม่ได้เชื่อมต่อ Google Sheets',
          message:
            'ระบบทำงานแบบออนไลน์บน Google Sheets เท่านั้น (ไม่เก็บข้อมูลในเครื่อง)\nต้องการเปิดหน้าเข้าสู่ระบบและผูก Google Sheets ตอนนี้เลยหรือไม่?',
          confirmLabel: 'เปิดหน้าผูก Google Sheets',
        });
        if (openSetup) setSheetsModalOpen(true);
        return false;
      }

      if (!opts?.alreadyConfirmed) {
        const ok = await showConfirm({
          title: 'ยืนยันบันทึกลง Google Sheets ออนไลน์?',
          message: `ต้องการ${
            opts?.actionLabel || 'บันทึกการเปลี่ยนแปลงนี้'
          }ลงใน Google Sheets "${sheetConfig.spreadsheetTitle}" ทันทีหรือไม่?`,
          confirmLabel: 'ยืนยันบันทึกลง Google Sheets',
        });
        if (!ok) return false;
      }

      const next = updater(dbRef.current);
      setQuickSyncing(true);
      try {
        const token = await ensureValidToken();
        setHasToken(true);
        let res;
        try {
          res = await pushDbToSheets(sheetConfig.spreadsheetId, next, token);
        } catch (err: unknown) {
          const e = err as Error & { status?: number };
          if (e?.status === 401) {
            clearCachedToken();
            setHasToken(false);
            const fresh = await ensureValidToken();
            setHasToken(true);
            res = await pushDbToSheets(sheetConfig.spreadsheetId, next, fresh);
          } else {
            throw err;
          }
        }
        const now = new Date().toISOString();
        dbRef.current = next;
        setDb(next);
        setOnlineLoaded(true);
        setHasUnsynced(false);
        setSheetConfig({
          ...sheetConfig,
          spreadsheetTitle: res.title,
          lastSyncedAt: now,
        });
        refreshStorageInfo(next).then(setStorageInfo).catch(() => {});
        return true;
      } catch (err: unknown) {
        const e = err as { code?: string; message?: string };
        if (
          e?.code === 'auth/popup-closed-by-user' ||
          e?.code === 'auth/cancelled-popup-request'
        ) {
          return false;
        }
        await showAlert(
          e?.message || 'บันทึกลง Google Sheets ไม่สำเร็จ กรุณาลองอีกครั้ง',
          'บันทึกออนไลน์ไม่สำเร็จ'
        );
        return false;
      } finally {
        setQuickSyncing(false);
      }
    },
    [sheetConfig, setSheetConfig, showAlert, showConfirm]
  );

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
      if (sheetConfig) {
        await pullLatestFromSheets(sheetConfig, result.accessToken);
      }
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
      if (sheetConfig) {
        await pullLatestFromSheets(sheetConfig, result.accessToken);
      }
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

  const handleMigrateLegacyLocal = useCallback(async () => {
    const info = inspectLegacyLocalDB();
    if (!info || info.totalRecords === 0) {
      clearLegacyLocalDB();
      setLegacyLocalInfo(null);
      await handleRefreshStorage();
      await showAlert('ไม่พบข้อมูลค้างใน localStorage แล้ว');
      return;
    }
    if (!sheetConfig) {
      await showAlert(
        'กรุณาเข้าสู่ระบบ Google และสร้าง/ผูก Google Sheets ก่อนย้ายข้อมูลเดิมขึ้นออนไลน์'
      );
      setSheetsModalOpen(true);
      return;
    }
    const ok = await showConfirm({
      title: 'ย้ายข้อมูลเดิมจาก localStorage ขึ้น Google Sheets?',
      message: `พบข้อมูลเดิมในเบราว์เซอร์ ${info.totalRecords} รายการ (${describeSyncSummary(
        info.db
      )})\n\nระบบจะอัปโหลดขึ้น Google Sheets "${sheetConfig.spreadsheetTitle}" แล้วลบข้อมูลออกจาก localStorage ทันที`,
      confirmLabel: 'ย้ายขึ้น Google Sheets และล้าง localStorage',
      danger: true,
    });
    if (!ok) return;

    const saved = await persistDb(() => info.db, {
      alreadyConfirmed: true,
    });
    if (saved) {
      clearLegacyLocalDB();
      setLegacyLocalInfo(null);
      await handleRefreshStorage(info.db);
      await showAlert(
        `ย้ายข้อมูล ${info.totalRecords} รายการขึ้น Google Sheets และล้าง localStorage เรียบร้อยแล้ว`,
        'ย้ายข้อมูลสำเร็จ'
      );
    }
  }, [handleRefreshStorage, persistDb, sheetConfig, showAlert, showConfirm]);

  const handleClearLegacyLocal = useCallback(async () => {
    const ok = await showConfirm({
      title: 'ล้างข้อมูลเดิมใน localStorage?',
      message:
        'ยืนยันลบข้อมูลเก่าที่ค้างอยู่ใน localStorage ของเบราว์เซอร์นี้ออกทั้งหมด? (ข้อมูลบน Google Sheets จะไม่ได้รับผลกระทบ)',
      confirmLabel: 'ล้าง localStorage ทิ้ง',
      danger: true,
    });
    if (!ok) return;
    clearLegacyLocalDB();
    setLegacyLocalInfo(null);
    await handleRefreshStorage();
    await showAlert('ล้างข้อมูลใน localStorage เรียบร้อยแล้ว');
  }, [handleRefreshStorage, showAlert, showConfirm]);

  const archiveReadyPlan = useMemo(
    () => collectCompletedArchivePlan(db, dateToday(), { includePurchases: true, includeExpenses: false }),
    [db]
  );

  // Polite auto-archive prompt when >= 10 completed items accumulate and sheet is connected
  useEffect(() => {
    if (!sheetConfig || sheetConfig.autoArchivePrompt === false) return;
    if (!user || !onlineLoaded) return;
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
      const saved = await persistDb(
        (prev) => {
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
        },
        { alreadyConfirmed: true }
      );
      if (!saved) return;
      await showAlert(
        addedCount > 0
          ? `นำข้อมูลประวัติกลับมาแสดงในแท็บหลักบน Google Sheets ${addedCount} รายการสำเร็จ` +
              (hadOpening
                ? '\n\nหมายเหตุ: มีรายการ "ยอดสต็อกยกมาอัตโนมัติ" อยู่ในบันทึกซื้อ หากดึงประวัติซื้อ/ขึ้นรถทั้งหมดกลับมา สามารถลบรายการยอดยกมาในหน้าบันทึกซื้อเพื่อไม่ให้สต็อกนับซ้ำ'
                : '')
          : 'ข้อมูลทั้งหมดมีอยู่ในแท็บหลักอยู่แล้ว ไม่พบรายการใหม่ที่ต้องเพิ่ม',
        'ดึงประวัติกลับมาใช้งาน'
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
              📊 Google Sheets ออนไลน์
            </div>
            {!user ? (
              <div style={{ color: '#c5d9ca', marginBottom: '8px' }}>
                ยังไม่ได้เข้าสู่ระบบ Google
              </div>
            ) : sheetConfig ? (
              <div style={{ color: '#c5d9ca', marginBottom: '8px' }}>
                {sheetConfig.locked !== false ? '🔒 ' : ''}ผูกกับ:{' '}
                <b style={{ color: '#fff' }}>{sheetConfig.spreadsheetTitle}</b>
                <div style={{ color: onlineLoaded ? '#b7efc5' : '#ffd97d', marginTop: '3px' }}>
                  {onlineLoaded ? '• โหลดข้อมูลออนไลน์แล้ว' : '• กดโหลดข้อมูลจากชีต'}
                </div>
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
            <div className="muted">วันที่ {niceDate(dateToday())} · ข้อมูลออนไลน์บน Google Sheets</div>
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
                  onClick={() => pullLatestFromSheets(sheetConfig)}
                >
                  {quickSyncing
                    ? 'กำลังเชื่อมต่อ...'
                    : onlineLoaded
                    ? '🔄 รีเฟรชจาก Google Sheets'
                    : '⬇ โหลดข้อมูลจาก Google Sheets'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={quickSyncing}
                  onClick={handleQuickPush}
                >
                  ⬆ ซิงก์ทั้งหมดขึ้นชีต
                </button>
                {archiveReadyPlan.totalCount > 0 && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => handleOpenArchiveModal('archive')}
                  >
                    📦 ย้ายที่จบแล้ว ({archiveReadyPlan.totalCount})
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
            <span className="pill">📊 Google Sheets ออนไลน์</span>
            {!user ? (
              <span className="muted">
                กด <b>Sign in with Google</b> เพื่อโหลดและบันทึกข้อมูลทั้งหมดบน Google Sheets โดยตรง (ไม่เก็บใน localStorage)
              </span>
            ) : sheetConfig ? (
              <span className="muted">
                {sheetConfig.locked !== false ? '🔒 ผูกถาวร: ' : 'เชื่อมกับ '}
                <b>{sheetConfig.spreadsheetTitle}</b>
                {` · ${user.email || 'Google'}`}
                {sheetConfig.lastSyncedAt
                  ? ` · อัปเดตล่าสุด ${new Date(
                      sheetConfig.lastSyncedAt
                    ).toLocaleString('th-TH')}`
                  : ''}
                {!onlineLoaded && (
                  <span className="pill warn" style={{ marginLeft: '8px' }}>
                    ยังไม่ได้โหลดข้อมูลรอบนี้
                  </span>
                )}
                {hasUnsynced && (
                  <span className="pill warn" style={{ marginLeft: '8px' }}>
                    รอซิงก์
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
              ตั้งค่า Google Sheets
            </button>
          </div>
        </div>

        {legacyLocalInfo && legacyLocalInfo.totalRecords > 0 && (
          <div className="notice warn no-print">
            <b>พบข้อมูลเก่าใน localStorage ของเบราว์เซอร์ ({legacyLocalInfo.totalRecords} รายการ)</b> —
            ระบบใหม่เก็บข้อมูลบน Google Sheets ทั้งหมดแล้ว คุณสามารถย้ายข้อมูลเก่านี้ขึ้น Google Sheets แล้วล้างออกจาก localStorage ได้เลย
            <div className="quick-actions" style={{ marginTop: '8px' }}>
              <button type="button" className="small" onClick={handleMigrateLegacyLocal}>
                ⬆ ย้ายข้อมูลเดิมขึ้น Google Sheets แล้วล้าง localStorage
              </button>
              <button type="button" className="danger small" onClick={handleClearLegacyLocal}>
                ล้างข้อมูลเดิมใน localStorage ทิ้ง
              </button>
            </div>
          </div>
        )}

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
            onSavePurchase={(item: Purchase) => {
              void persistDb(
                (prev) => {
                  const exists = prev.purchases.some((x) => x.id === item.id);
                  return {
                    ...prev,
                    purchases: exists
                      ? prev.purchases.map((x) => (x.id === item.id ? item : x))
                      : [...prev.purchases, item],
                  };
                },
                { actionLabel: 'บันทึกรายการซื้อสินค้า' }
              );
            }}
            onDeletePurchase={(id) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  purchases: prev.purchases.filter((x) => x.id !== id),
                }),
                { alreadyConfirmed: true }
              );
            }}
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
            onSaveLoad={(item: LoadItem) => {
              void persistDb(
                (prev) => {
                  const exists = prev.loads.some((x) => x.id === item.id);
                  return {
                    ...prev,
                    loads: exists
                      ? prev.loads.map((x) => (x.id === item.id ? item : x))
                      : [...prev.loads, item],
                  };
                },
                { actionLabel: 'บันทึกรายการขึ้นรถ' }
              );
            }}
            onDeleteLoad={(id) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  loads: prev.loads.filter((x) => x.id !== id),
                }),
                { alreadyConfirmed: true }
              );
            }}
            onCarryForward={async (ids, toDate) => {
              let doneCount = 0;
              const ok = await persistDb(
                (prev) => {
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
                },
                { actionLabel: `ยกยอดขึ้นรถ ${ids.length} รายการ ไปวันที่ ${niceDate(toDate)}` }
              );
              if (ok) {
                await showAlert(
                  `ยกยอดสำเร็จ ${doneCount} รายการ\nไปวันที่ ${niceDate(toDate)}`
                );
              }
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
            onDeleteBill={(billId) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  bills: prev.bills.filter((x) => x.id !== billId),
                }),
                { alreadyConfirmed: true }
              );
            }}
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
            onSaveCollections={(items: Collection[], replaceId?: string) => {
              void persistDb(
                (prev) => {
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
                },
                { actionLabel: 'บันทึกรายการเก็บเงิน' }
              );
            }}
            onDeleteCollection={(id) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  collections: prev.collections.filter((x) => x.id !== id),
                }),
                { alreadyConfirmed: true }
              );
            }}
            onSaveLegacyBill={(bill: Bill) => {
              void persistDb(
                (prev) => {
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
                },
                { actionLabel: 'บันทึกบิลเก่าค้างเก็บ' }
              );
            }}
            onExportCSV={handleExportCSV}
            onAlert={showAlert}
            onConfirm={showConfirm}
          />
        )}

        {page === 'expenses' && (
          <ExpensesPage
            db={db}
            onSaveExpense={(item: Expense) => {
              void persistDb(
                (prev) => {
                  const list = prev.expenses || [];
                  const exists = list.some((x) => x.id === item.id);
                  return {
                    ...prev,
                    expenses: exists
                      ? list.map((x) => (x.id === item.id ? item : x))
                      : [...list, item],
                  };
                },
                { actionLabel: 'บันทึกรายการค่าใช้จ่าย' }
              );
            }}
            onDeleteExpense={(id) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  expenses: (prev.expenses || []).filter((x) => x.id !== id),
                }),
                { alreadyConfirmed: true }
              );
            }}
            onExportCSV={handleExportCSV}
            onAlert={showAlert}
            onConfirm={showConfirm}
          />
        )}

        {page === 'claims' && (
          <ClaimsPage
            db={db}
            onSaveClaim={(item: Claim) => {
              void persistDb(
                (prev) => {
                  const exists = prev.claims.some((x) => x.id === item.id);
                  return {
                    ...prev,
                    claims: exists
                      ? prev.claims.map((x) => (x.id === item.id ? item : x))
                      : [...prev.claims, item],
                  };
                },
                { actionLabel: 'บันทึกรายการเคลมของเสีย' }
              );
            }}
            onDeleteClaim={(id) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  claims: prev.claims.filter((x) => x.id !== id),
                }),
                { alreadyConfirmed: true }
              );
            }}
            onExportCSV={handleExportCSV}
            onConfirm={showConfirm}
          />
        )}

        {page === 'reports' && <ReportsPage db={db} onAlert={showAlert} />}

        {page === 'sales' && <SalesPage db={db} onAlert={showAlert} />}

        {page === 'settings' && (
          <SettingsPage
            db={db}
            onAddProduct={(name, unitKg) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  products: [...prev.products, { id: uid(), name, unitKg }],
                }),
                { actionLabel: `เพิ่มสินค้า "${name}"` }
              );
            }}
            onAddSupplier={(name, phone, note) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  suppliers: [...prev.suppliers, { id: uid(), name, phone, note }],
                }),
                { actionLabel: `เพิ่ม Supplier "${name}"` }
              );
            }}
            onAddCustomer={(name, phone, note) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  customers: [...prev.customers, { id: uid(), name, phone, note }],
                }),
                { actionLabel: `เพิ่มลูกค้า "${name}"` }
              );
            }}
            onDeleteSetting={(type, id) => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  [type]: prev[type].filter((x) => x.id !== id),
                }),
                { alreadyConfirmed: true }
              );
            }}
            onAlert={showAlert}
            onConfirm={showConfirm}
          />
        )}

        {page === 'storage' && (
          <StoragePage
            db={db}
            storageInfo={storageInfo}
            legacyLocalCount={legacyLocalInfo?.totalRecords || 0}
            onMigrateLegacyLocal={handleMigrateLegacyLocal}
            onClearLegacyLocal={handleClearLegacyLocal}
            onRefreshStorage={() => handleRefreshStorage()}
            onPurge={(before, types) => {
              void persistDb(
                (prev) => {
                  const next = { ...prev };
                  const del = <T extends { id: string }>(arr: T[], ids: T[]) => {
                    const set = new Set(ids.map((x) => x.id));
                    return arr.filter((x) => !set.has(x.id));
                  };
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
                },
                { alreadyConfirmed: true }
              );
            }}
            onResetTransactions={() => {
              void persistDb(
                (prev) => ({
                  ...prev,
                  purchases: [],
                  loads: [],
                  bills: [],
                  collections: [],
                  claims: [],
                  expenses: [],
                }),
                { alreadyConfirmed: true }
              );
            }}
            onClearAll={() => {
              void persistDb(() => cloneDefaultData(), { alreadyConfirmed: true });
            }}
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
            onRestoreDB={(nextDb) => {
              void persistDb(() => nextDb, { alreadyConfirmed: true });
            }}
            onClearAll={() => {
              void persistDb(() => cloneDefaultData(), { alreadyConfirmed: true });
            }}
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
          โหมดออนไลน์ Google Sheets · ข้อมูลทั้งหมดบันทึกและซิงก์บน Google Sheets โดยตรง (ไม่เก็บข้อมูลร้านใน localStorage) · ตรวจสอบสถานะได้ที่แท็บ จัดการข้อมูล
        </div>
      </main>

      {activeBillModalLoad && (
        <BillModal
          key={`${activeBillModalLoad.id}:${activeEditingBill?.id || 'new'}`}
          db={db}
          load={activeBillModalLoad}
          editingBill={activeEditingBill}
          onSave={async (bill) => {
            const ok = await persistDb(
              (prev) => {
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
              },
              { actionLabel: editingBillId ? `แก้ไขบิล ${bill.billNo}` : `ตัดบิล ${bill.billNo}` }
            );
            if (ok) {
              setBillModalLoadId(null);
              setEditingBillId(null);
            }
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
          dbRef.current = nextDb;
          setDb(nextDb);
          setOnlineLoaded(true);
          setHasUnsynced(false);
          refreshStorageInfo(nextDb).then(setStorageInfo).catch(() => {});
        }}
        onMarkSynced={() => {
          setOnlineLoaded(true);
          setHasUnsynced(false);
        }}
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
            dbRef.current = nextDb;
            setDb(nextDb);
            setOnlineLoaded(true);
            setHasUnsynced(false);
            if (sheetConfig) {
              setSheetConfig({ ...sheetConfig, lastSyncedAt: syncedAt });
            }
            refreshStorageInfo(nextDb).then(setStorageInfo).catch(() => {});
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
