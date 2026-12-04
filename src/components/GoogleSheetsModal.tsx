import { useState } from 'react';
import type { GoogleSessionUser } from '../lib/googleAuth';
import type { SheetConfig, ShopDB } from '../types/shop';
import {
  ARCHIVE_TABS,
  SHEET_TABS,
  SUMMARY_TAB,
  TAB_LABELS,
  createShopSpreadsheet,
  describeSyncSummary,
  ensureShopTabs,
  fetchSpreadsheetMeta,
  parseSpreadsheetId,
  pullDbFromSheets,
  pushDbToSheets,
  safeSpreadsheetUrl,
} from '../lib/googleSheets';
import { normalizeDB } from '../lib/shopLogic';

export function GoogleSignInButton({
  onClick,
  loading,
}: {
  onClick: () => void;
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      className="gsi-material-button"
      onClick={onClick}
      disabled={loading}
    >
      <div className="gsi-material-button-state"></div>
      <div className="gsi-material-button-content-wrapper">
        <div className="gsi-material-button-icon">
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            style={{ display: 'block' }}
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            ></path>
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            ></path>
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            ></path>
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            ></path>
            <path fill="none" d="M0 0h48v48H0z"></path>
          </svg>
        </div>
        <span className="gsi-material-button-contents">
          {loading ? 'กำลังเชื่อมต่อ...' : 'Sign in with Google'}
        </span>
        <span style={{ display: 'none' }}>Sign in with Google</span>
      </div>
    </button>
  );
}

interface GoogleSheetsModalProps {
  open: boolean;
  onClose: () => void;
  db: ShopDB;
  user: GoogleSessionUser | null;
  hasToken: boolean;
  isLoggingIn: boolean;
  onSignIn: () => Promise<void>;
  onSwitchAccount: () => Promise<void>;
  runWithToken: <T>(fn: (token: string) => Promise<T>) => Promise<T>;
  sheetConfig: SheetConfig | null;
  hasUnsynced: boolean;
  onSetSheetConfig: (cfg: SheetConfig | null) => void;
  onReplaceDb: (nextDb: ShopDB, syncedAt?: string) => void;
  onMarkSynced: (syncedAt: string) => void;
  onOpenArchiveModal: (initialTab?: 'archive' | 'retrieve') => void;
  onConfirm: (opts: {
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  onAlert: (message: string, title?: string) => Promise<void>;
}

export function GoogleSheetsModal({
  open,
  onClose,
  db,
  user,
  hasToken,
  isLoggingIn,
  onSignIn,
  onSwitchAccount,
  runWithToken,
  sheetConfig,
  hasUnsynced,
  onSetSheetConfig,
  onReplaceDb,
  onMarkSynced,
  onOpenArchiveModal,
  onConfirm,
  onAlert,
}: GoogleSheetsModalProps) {
  const [newTitle, setNewTitle] = useState('ระบบจัดการร้านหอมหัวใหญ่และกระเทียม');
  const [connectInput, setConnectInput] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleCreateSheet = async () => {
    const title = newTitle.trim() || 'ระบบจัดการร้านหอมหัวใหญ่และกระเทียม';
    const ok = await onConfirm({
      title: 'สร้าง Google Sheet ใหม่และผูกถาวร?',
      message: `ระบบจะสร้างสเปรดชีตใหม่ชื่อ "${title}" ใน Google Drive ของคุณ (จำนวน ${SHEET_TABS.length} แท็บข้อมูล + 1 แท็บสรุปสต็อก)\n\nและจะอัปโหลดข้อมูลร้านปัจจุบัน (${describeSyncSummary(db)}) พร้อมผูกกับโปรแกรมนี้ถาวร`,
      confirmLabel: 'ยืนยันสร้างและผูกถาวร',
    });
    if (!ok) return;

    setBusy(true);
    try {
      const result = await runWithToken(async (token) => {
        const meta = await createShopSpreadsheet(title, token);
        const res = await pushDbToSheets(meta.spreadsheetId, db, token);
        return { meta, res };
      });
      const now = new Date().toISOString();
      onSetSheetConfig({
        spreadsheetId: result.meta.spreadsheetId,
        spreadsheetTitle: result.res.title,
        lastSyncedAt: now,
        locked: true,
        autoArchivePrompt: true,
      });
      onMarkSynced(now);
      await onAlert(
        `สร้างและผูก Google Sheet "${result.res.title}" ถาวรสำเร็จ (บันทึก ${result.res.updatedRows} แถว)`,
        'สำเร็จ'
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert(e?.message || 'สร้าง Google Sheets ไม่สำเร็จ', 'แจ้งเตือน');
    } finally {
      setBusy(false);
    }
  };

  const handleConnectExisting = async () => {
    const parsedId = parseSpreadsheetId(connectInput);
    if (!parsedId) {
      await onAlert(
        'กรุณาวางลิงก์ Google Sheets (https://docs.google.com/spreadsheets/d/...) หรือ Spreadsheet ID ที่ถูกต้อง'
      );
      return;
    }
    setBusy(true);
    try {
      const meta = await runWithToken((token) =>
        fetchSpreadsheetMeta(parsedId, token)
      );
      const missing = [...SHEET_TABS, SUMMARY_TAB].filter(
        (t) => !meta.sheetTitles.includes(t)
      );
      if (missing.length > 0) {
        setBusy(false);
        const okAdd = await onConfirm({
          title: 'เพิ่มแท็บที่ขาดใน Google Sheet?',
          message: `พบสเปรดชีต "${meta.title}"\nยังขาดแท็บข้อมูลของระบบ ${missing.length} แท็บ:\n${missing.join(
            ', '
          )}\n\nต้องการสร้างแท็บที่ขาดและผูกถาวรกับสเปรดชีตนี้เลยหรือไม่?`,
          confirmLabel: 'ยืนยันสร้างแท็บและผูกถาวร',
        });
        if (!okAdd) return;
        setBusy(true);
        await runWithToken((token) =>
          ensureShopTabs(meta.spreadsheetId, meta.sheetTitles, token)
        );
      }
      onSetSheetConfig({
        spreadsheetId: meta.spreadsheetId,
        spreadsheetTitle: meta.title,
        locked: true,
        autoArchivePrompt: true,
      });
      setConnectInput('');
      await onAlert(
        `ผูกถาวรกับ "${meta.title}" สำเร็จ\nคุณสามารถเลือก "อัปเดตขึ้น Google Sheets" หรือ "ดึงข้อมูลจาก Google Sheets" ได้เลย`,
        'เชื่อมต่อสำเร็จ'
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert(e?.message || 'เชื่อมต่อ Google Sheets ไม่สำเร็จ', 'แจ้งเตือน');
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async () => {
    if (!sheetConfig) return;
    const ok = await onConfirm({
      title: 'ยืนยันอัปเดตข้อมูลขึ้น Google Sheets?',
      message: `การดำเนินการนี้จะเขียนทับข้อมูลในสเปรดชีต:\n"${sheetConfig.spreadsheetTitle}"\n\nแท็บที่จะอัปเดต (${SHEET_TABS.length} แท็บ + ${SUMMARY_TAB}):\n${SHEET_TABS.map((t) => '• ' + TAB_LABELS[t]).join('\n')}\n(แท็บประวัติถาวร ${ARCHIVE_TABS.length} แท็บจะไม่ถูกเขียนทับ)\n\nข้อมูลปัจจุบันที่จะเขียน: ${describeSyncSummary(db)}`,
      confirmLabel: 'ยืนยันเขียนทับ Google Sheets',
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      const res = await runWithToken((token) =>
        pushDbToSheets(sheetConfig.spreadsheetId, db, token)
      );
      const now = new Date().toISOString();
      onSetSheetConfig({
        ...sheetConfig,
        spreadsheetTitle: res.title,
        lastSyncedAt: now,
      });
      onMarkSynced(now);
      await onAlert(
        `ซิงก์ข้อมูลขึ้น Google Sheet "${res.title}" สำเร็จ (${res.updatedRows} แถว)`,
        'อัปเดตสำเร็จ'
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert(e?.message || 'ซิงก์ข้อมูลไม่สำเร็จ', 'แจ้งเตือน');
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async () => {
    if (!sheetConfig) return;
    const ok = await onConfirm({
      title: 'ดึงข้อมูลจาก Google Sheets มาแทนที่ข้อมูลในเครื่อง?',
      message: `ระบบจะอ่านข้อมูลจากสเปรดชีต "${sheetConfig.spreadsheetTitle}" และนำมาแทนที่ข้อมูลในเบราว์เซอร์เครื่องนี้ทั้งหมด\n\n(ข้อมูลใน Google Sheets จะไม่ถูกแก้ไข)`,
      confirmLabel: 'ยืนยันดึงข้อมูลจาก Google Sheets',
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      const res = await runWithToken((token) =>
        pullDbFromSheets(sheetConfig.spreadsheetId, token)
      );
      const normalized = normalizeDB(res.db);
      const now = new Date().toISOString();
      onSetSheetConfig({
        ...sheetConfig,
        spreadsheetTitle: res.title,
        lastSyncedAt: now,
      });
      onReplaceDb(normalized, now);
      await onAlert(
        `ดึงข้อมูลจาก "${res.title}" สำเร็จ (${res.foundTabs.length} แท็บ)\n${describeSyncSummary(normalized)}`,
        'ดึงข้อมูลสำเร็จ'
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert(e?.message || 'ดึงข้อมูลไม่สำเร็จ', 'แจ้งเตือน');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (!sheetConfig) return;
    if (sheetConfig.locked) {
      const okUnlock = await onConfirm({
        title: 'ชีตนี้ถูกล็อกผูกถาวรไว้',
        message: `สเปรดชีต "${sheetConfig.spreadsheetTitle}" ถูกล็อกผูกถาวรกับแอปนี้\nต้องการปลดล็อกเพื่อเปลี่ยนสเปรดชีตใหม่ใช่หรือไม่?`,
        confirmLabel: 'ปลดล็อกและเปลี่ยนชีต',
        danger: true,
      });
      if (!okUnlock) return;
    } else {
      const ok = await onConfirm({
        title: 'ยกเลิกการผูก Google Sheet?',
        message: `ยกเลิกการเชื่อมต่อกับ "${sheetConfig.spreadsheetTitle}" (ข้อมูลในเครื่องและใน Google Sheets จะไม่ถูกลบ)`,
        confirmLabel: 'ยกเลิกการผูก',
      });
      if (!ok) return;
    }
    onSetSheetConfig(null);
  };

  const sheetHref = sheetConfig ? safeSpreadsheetUrl(sheetConfig.spreadsheetId) : null;

  return (
    <div
      className="modal-back"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal" style={{ maxWidth: '660px' }}>
        <div className="section-head" style={{ marginBottom: '10px' }}>
          <h3 style={{ margin: 0 }}>📊 เชื่อมต่อ & ซิงก์ Google Sheets</h3>
          <button
            type="button"
            className="secondary small"
            disabled={busy}
            onClick={onClose}
          >
            ปิด
          </button>
        </div>

        {/* Auth section: stays logged in until program closes */}
        <div className="panel" style={{ marginBottom: '12px', padding: '14px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: '14px' }}>
                1. บัญชี Google
              </div>
              {user ? (
                <div className="muted">
                  เข้าสู่ระบบแล้ว: <b>{user.email || user.displayName || 'Google User'}</b>
                  <div style={{ color: '#2b5f3d', marginTop: '2px' }}>
                    🔒 ล็อกอินค้างไว้ตลอดการใช้งาน (ออกจากระบบอัตโนมัติเมื่อปิดโปรแกรม)
                  </div>
                </div>
              ) : (
                <div className="muted">
                  ยังไม่ได้เข้าสู่ระบบ (ล็อกอินครั้งเดียว ใช้งานได้ต่อเนื่องจนกว่าจะปิดโปรแกรม)
                </div>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {!user ? (
                <GoogleSignInButton onClick={onSignIn} loading={isLoggingIn} />
              ) : (
                <>
                  <span className="pill">
                    {hasToken ? '✓ พร้อมซิงก์' : '✓ ล็อกอินอยู่ (ต่อสิทธิ์อัตโนมัติเมื่อกดซิงก์)'}
                  </span>
                  <button
                    type="button"
                    className="secondary small"
                    disabled={busy || isLoggingIn}
                    onClick={onSwitchAccount}
                  >
                    {isLoggingIn ? 'กำลังสลับ...' : '🔄 สลับบัญชี Google'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Connected sheet actions */}
        {sheetConfig ? (
          <div className="panel" style={{ marginBottom: '12px', padding: '14px' }}>
            <div style={{ fontWeight: 700, fontSize: '14px', marginBottom: '6px' }}>
              2. สเปรดชีตที่ผูกอยู่{' '}
              {sheetConfig.locked !== false && (
                <span className="pill" style={{ marginLeft: '6px' }}>
                  🔒 ผูกถาวร
                </span>
              )}
            </div>
            <div className="notice" style={{ marginBottom: '10px' }}>
              <div>
                <b>{sheetConfig.spreadsheetTitle}</b>{' '}
                {hasUnsynced ? (
                  <span className="pill warn" style={{ marginLeft: '6px' }}>
                    มีข้อมูลใหม่ยังไม่ซิงก์
                  </span>
                ) : (
                  <span className="pill" style={{ marginLeft: '6px' }}>
                    ซิงก์ล่าสุดแล้ว
                  </span>
                )}
              </div>
              <div className="muted" style={{ marginTop: '4px', wordBreak: 'break-all' }}>
                ID: <code>{sheetConfig.spreadsheetId}</code>
              </div>
              {sheetConfig.lastSyncedAt && (
                <div className="muted" style={{ marginTop: '2px' }}>
                  ซิงก์ล่าสุด: {new Date(sheetConfig.lastSyncedAt).toLocaleString('th-TH')}
                </div>
              )}
            </div>

            <div className="check-list" style={{ marginBottom: '12px' }}>
              <label>
                <input
                  type="checkbox"
                  checked={sheetConfig.locked !== false}
                  onChange={(e) =>
                    onSetSheetConfig({ ...sheetConfig, locked: e.target.checked })
                  }
                />
                🔒 ล็อกผูกกับสเปรดชีตนี้ถาวร (จำไว้ทั้งใน localStorage และ IndexedDB ป้องกันเผลอยกเลิก)
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={sheetConfig.autoArchivePrompt !== false}
                  onChange={(e) =>
                    onSetSheetConfig({
                      ...sheetConfig,
                      autoArchivePrompt: e.target.checked,
                    })
                  }
                />
                📦 แจ้งเตือนย้ายรายการที่จบแล้วขึ้น Google Sheets อัตโนมัติเมื่อสะสมครบ 10 รายการ
              </label>
            </div>

            <div className="form-actions">
              <button
                type="button"
                disabled={busy || !user}
                onClick={handlePush}
              >
                {busy ? 'กำลังทำงาน...' : '⬆ อัปเดตขึ้น Google Sheets'}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy || !user}
                onClick={handlePull}
              >
                ⬇ ดึงข้อมูลจาก Google Sheets
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy || !user}
                onClick={() => {
                  onClose();
                  onOpenArchiveModal('archive');
                }}
              >
                📦 ย้ายที่จบแล้ว / ดูประวัติถาวร
              </button>
              {sheetHref && (
                <a
                  href={sheetHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '9px 13px',
                    borderRadius: '9px',
                    background: '#edf1ed',
                    color: '#29372d',
                    border: '1px solid var(--line)',
                    fontWeight: 650,
                    textDecoration: 'none',
                    fontSize: '13px',
                  }}
                >
                  เปิดดูใน Google Sheets ↗
                </a>
              )}
              <button
                type="button"
                className="danger small"
                disabled={busy}
                onClick={handleDisconnect}
              >
                เปลี่ยนชีต
              </button>
            </div>
          </div>
        ) : (
          <div className="form-grid">
            <div className="panel" style={{ marginBottom: '0', padding: '14px' }}>
              <div style={{ fontWeight: 700, fontSize: '14px', marginBottom: '8px' }}>
                2ก. สร้าง Google Sheet ใหม่อัตโนมัติ (แนะนำ)
              </div>
              <div className="field" style={{ marginBottom: '8px' }}>
                <label>ชื่อไฟล์ Google Sheets</label>
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="ระบบจัดการร้านหอมหัวใหญ่และกระเทียม"
                />
              </div>
              <button
                type="button"
                disabled={busy || !user}
                onClick={handleCreateSheet}
              >
                {busy ? 'กำลังสร้าง...' : '＋ สร้าง Google Sheet ใหม่และผูกถาวร'}
              </button>
            </div>

            <div className="panel" style={{ marginBottom: '0', padding: '14px' }}>
              <div style={{ fontWeight: 700, fontSize: '14px', marginBottom: '8px' }}>
                2ข. ผูกกับ Google Sheet ที่มีอยู่แล้ว
              </div>
              <div className="field" style={{ marginBottom: '8px' }}>
                <label>วางลิงก์ Google Sheets หรือ Spreadsheet ID</label>
                <input
                  value={connectInput}
                  onChange={(e) => setConnectInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                />
              </div>
              <button
                type="button"
                className="secondary"
                disabled={busy || !user}
                onClick={handleConnectExisting}
              >
                เชื่อมต่อและผูกถาวร
              </button>
            </div>
          </div>
        )}

        <div className="muted" style={{ marginTop: '12px' }}>
          โครงสร้างชีต: 9 แท็บใช้งานปัจจุบัน + แท็บ <b>{SUMMARY_TAB}</b> + 6 แท็บประวัติถาวร (<code>archive_*</code>) ·
          ทุกการแก้ไข Google Sheets จะถามยืนยันก่อนทุกครั้ง
        </div>
      </div>
    </div>
  );
}
