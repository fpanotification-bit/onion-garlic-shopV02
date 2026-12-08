import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { PageId, ShopDB } from '../../types/shop';
import {
  LEGACY_STORAGE_KEY,
  backupJSON,
  collectPurgePlan,
  fmtBytes,
  measureLocalStorage,
  niceDate,
  normalizeDB,
  num,
  testDownload,
  toYMD,
  uid,
  type StorageInfo,
} from '../../lib/shopLogic';

export function SettingsPage({
  db,
  onAddProduct,
  onAddSupplier,
  onAddCustomer,
  onDeleteSetting,
  onAlert,
  onConfirm,
}: {
  db: ShopDB;
  onAddProduct: (name: string, unitKg: number) => void;
  onAddSupplier: (name: string, phone: string, note: string) => void;
  onAddCustomer: (name: string, phone: string, note: string) => void;
  onDeleteSetting: (type: 'products' | 'suppliers' | 'customers', id: string) => void;
  onAlert: (msg: string, title?: string) => Promise<void>;
  onConfirm: (opts: { title: string; message: string; danger?: boolean }) => Promise<boolean>;
}) {
  const [prodName, setProdName] = useState('');
  const [prodUnitKg, setProdUnitKg] = useState('10');

  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supNote, setSupNote] = useState('');

  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custNote, setCustNote] = useState('');

  const submitProduct = (e: FormEvent) => {
    e.preventDefault();
    const n = prodName.trim();
    if (!n) return;
    onAddProduct(n, num(prodUnitKg));
    setProdName('');
    setProdUnitKg('10');
  };

  const submitSupplier = (e: FormEvent) => {
    e.preventDefault();
    const n = supName.trim();
    if (!n) return;
    onAddSupplier(n, supPhone, supNote);
    setSupName('');
    setSupPhone('');
    setSupNote('');
  };

  const submitCustomer = (e: FormEvent) => {
    e.preventDefault();
    const n = custName.trim();
    if (!n) return;
    onAddCustomer(n, custPhone, custNote);
    setCustName('');
    setCustPhone('');
    setCustNote('');
  };

  const tryDelete = async (
    type: 'products' | 'suppliers' | 'customers',
    id: string
  ) => {
    if (
      type === 'products' &&
      [...db.purchases, ...db.loads, ...db.bills, ...db.claims].some(
        (x) => x.productId === id
      )
    ) {
      await onAlert('ลบไม่ได้ มีประวัติอ้างอิง');
      return;
    }
    if (
      type === 'suppliers' &&
      [...db.purchases, ...db.claims].some((x) => x.supplierId === id)
    ) {
      await onAlert('ลบไม่ได้ มีประวัติอ้างอิง');
      return;
    }
    if (
      type === 'customers' &&
      [...db.loads, ...db.bills, ...db.collections].some(
        (x) => x.customerId === id
      )
    ) {
      await onAlert('ลบไม่ได้ มีประวัติอ้างอิง');
      return;
    }
    if (
      await onConfirm({
        title: 'ยืนยันลบ',
        message: 'ยืนยันลบ?',
        danger: true,
      })
    ) {
      onDeleteSetting(type, id);
    }
  };

  return (
    <div className="mini-grid">
      <div className="panel">
        <h2>สินค้า</h2>
        <form className="form-grid" onSubmit={submitProduct}>
          <div className="field">
            <label>ชื่อสินค้า *</label>
            <input
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>กก. ต่อหน่วยเริ่มต้น</label>
            <input
              type="number"
              min=".001"
              step=".001"
              value={prodUnitKg}
              onChange={(e) => setProdUnitKg(e.target.value)}
              required
            />
          </div>
          <button type="submit">เพิ่มสินค้า</button>
        </form>
        <div style={{ marginTop: '14px' }}>
          {db.products.length ? (
            <div className="table-wrap">
              <table style={{ minWidth: 0 }}>
                <tbody>
                  {db.products.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <b>{x.name}</b>
                        <div className="muted">{num(x.unitKg)} กก./หน่วย</div>
                      </td>
                      <td className="right">
                        <button
                          className="danger small"
                          type="button"
                          onClick={() => tryDelete('products', x.id)}
                        >
                          ลบ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="muted">ยังไม่มีข้อมูล</div>
          )}
        </div>
      </div>

      <div className="panel">
        <h2>Supplier</h2>
        <form className="form-grid" onSubmit={submitSupplier}>
          <div className="field">
            <label>ชื่อ *</label>
            <input
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>โทร</label>
            <input
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
            />
          </div>
          <div className="field">
            <label>หมายเหตุ</label>
            <input
              value={supNote}
              onChange={(e) => setSupNote(e.target.value)}
            />
          </div>
          <button type="submit">เพิ่ม Supplier</button>
        </form>
        <div style={{ marginTop: '14px' }}>
          {db.suppliers.length ? (
            <div className="table-wrap">
              <table style={{ minWidth: 0 }}>
                <tbody>
                  {db.suppliers.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <b>{x.name}</b>
                        <div className="muted">
                          {x.phone || ''} {x.note || ''}
                        </div>
                      </td>
                      <td className="right">
                        <button
                          className="danger small"
                          type="button"
                          onClick={() => tryDelete('suppliers', x.id)}
                        >
                          ลบ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="muted">ยังไม่มีข้อมูล</div>
          )}
        </div>
      </div>

      <div className="panel">
        <h2>ลูกค้า</h2>
        <form className="form-grid" onSubmit={submitCustomer}>
          <div className="field">
            <label>ชื่อ *</label>
            <input
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>โทร</label>
            <input
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
            />
          </div>
          <div className="field">
            <label>หมายเหตุ</label>
            <input
              value={custNote}
              onChange={(e) => setCustNote(e.target.value)}
            />
          </div>
          <button type="submit">เพิ่มลูกค้า</button>
        </form>
        <div style={{ marginTop: '14px' }}>
          {db.customers.length ? (
            <div className="table-wrap">
              <table style={{ minWidth: 0 }}>
                <tbody>
                  {db.customers.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <b>{x.name}</b>
                        <div className="muted">
                          {x.phone || ''} {x.note || ''}
                        </div>
                      </td>
                      <td className="right">
                        <button
                          className="danger small"
                          type="button"
                          onClick={() => tryDelete('customers', x.id)}
                        >
                          ลบ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="muted">ยังไม่มีข้อมูล</div>
          )}
        </div>
      </div>
    </div>
  );
}

export function StoragePage({
  db,
  storageInfo,
  legacyLocalCount = 0,
  onMigrateLegacyLocal,
  onClearLegacyLocal,
  onRefreshStorage,
  onPurge,
  onResetTransactions,
  onClearAll,
  onOpenArchiveModal,
  onAlert,
  onConfirm,
  onPrompt,
}: {
  db: ShopDB;
  storageInfo: StorageInfo | null;
  legacyLocalCount?: number;
  onMigrateLegacyLocal?: () => Promise<void>;
  onClearLegacyLocal?: () => Promise<void>;
  onRefreshStorage: () => Promise<void>;
  onPurge: (before: string, types: string[]) => void;
  onResetTransactions: () => void;
  onClearAll: () => void;
  onOpenArchiveModal?: (initialTab?: 'archive' | 'retrieve') => void;
  onAlert: (msg: string, title?: string) => Promise<void>;
  onConfirm: (opts: { title: string; message: string; danger?: boolean }) => Promise<boolean>;
  onPrompt: (opts: {
    title: string;
    message: string;
    expectedText: string;
    danger?: boolean;
  }) => Promise<string | null>;
}) {
  const [purgeBeforeDate, setPurgeBeforeDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 6);
    return toYMD(d);
  });
  const [purgeTypes, setPurgeTypes] = useState<string[]>([
    'purchases',
    'loads',
    'bills',
    'collections',
    'claims',
    'expenses',
  ]);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    onRefreshStorage();
  }, [onRefreshStorage]);

  const toggleType = (val: string) => {
    setPurgeTypes((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
    );
  };

  const plan = collectPurgePlan(db, purgeBeforeDate, purgeTypes);

  const handleRunPurge = async () => {
    if (!purgeBeforeDate) {
      await onAlert('เลือกวันที่ก่อน');
      return;
    }
    if (!purgeTypes.length) {
      await onAlert('เลือกประเภทที่จะลบ');
      return;
    }
    const total =
      plan.purchases.length +
      plan.loads.length +
      plan.bills.length +
      plan.collections.length +
      plan.claims.length +
      plan.expenses.length;
    if (total <= 0) {
      await onAlert('ไม่มีรายการที่ลบได้');
      setShowPreview(true);
      return;
    }
    const ok1 = await onConfirm({
      title: 'ยืนยันล้างประวัติเก่าบน Google Sheets',
      message: `สำรอง JSON แล้วหรือยัง?\nจะลบ ${total} รายการออกจากแท็บหลักของ Google Sheets`,
      danger: true,
    });
    if (!ok1) return;
    const ok2 = await onConfirm({
      title: 'ยืนยันอีกครั้ง',
      message: 'ยืนยันลบประวัติเก่าและอัปเดต Google Sheets?',
      danger: true,
    });
    if (!ok2) return;
    onPurge(purgeBeforeDate, purgeTypes);
  };

  const handleResetTx = async () => {
    const ok = await onConfirm({
      title: 'Reset ธุรกรรมใน Google Sheets',
      message: 'สำรอง JSON ก่อนหรือยัง?\nลบธุรกรรมทั้งหมด (เก็บสินค้า/Supplier/ลูกค้าไว้)',
      danger: true,
    });
    if (!ok) return;
    const typed = await onPrompt({
      title: 'ยืนยัน Reset ธุรกรรม',
      message: 'พิมพ์ ลบธุรกรรม เพื่อยืนยัน',
      expectedText: 'ลบธุรกรรม',
      danger: true,
    });
    if (typed === 'ลบธุรกรรม') {
      onResetTransactions();
    }
  };

  const handleRemoveLegacy = async () => {
    if (localStorage.getItem(LEGACY_STORAGE_KEY) == null) {
      await onAlert('ไม่พบ key เก่า');
      return;
    }
    if (
      await onConfirm({
        title: 'ลบ key เก่า',
        message: 'ลบ onion_garlic_shop_v1 ?',
        danger: true,
      })
    ) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      await onAlert('ลบแล้ว');
      await onRefreshStorage();
    }
  };

  const handleRemoveOtherKeys = async () => {
    const others = measureLocalStorage().items.filter((x) => !x.isApp);
    if (!others.length) {
      await onAlert('ไม่มี key อื่น');
      return;
    }
    if (
      await onConfirm({
        title: 'ลบ key อื่น ๆ',
        message: `ลบ ${others.length} key อื่น?`,
        danger: true,
      })
    ) {
      others.forEach((x) => {
        try {
          localStorage.removeItem(x.key);
        } catch {
          // ignore
        }
      });
      await onAlert('ลบแล้ว');
      await onRefreshStorage();
    }
  };

  const handleDeleteLocalKey = async (key: string) => {
    if (!key) return;
    if (
      await onConfirm({
        title: 'ลบ localStorage key',
        message: `ลบ key: ${key} ?`,
        danger: true,
      })
    ) {
      try {
        localStorage.removeItem(key);
      } catch {
        // ignore
      }
      await onRefreshStorage();
    }
  };

  const handleClearAll = async () => {
    const ok = await onConfirm({
      title: 'Reset ทั้งหมด',
      message: 'ลบข้อมูลทั้งหมดใน Google Sheets?',
      danger: true,
    });
    if (!ok) return;
    const typed = await onPrompt({
      title: 'ยืนยันลบข้อมูลทั้งหมด',
      message: 'พิมพ์ ลบข้อมูล เพื่อยืนยัน',
      expectedText: 'ลบข้อมูล',
      danger: true,
    });
    if (typed === 'ลบข้อมูล') onClearAll();
  };

  const maxPart = storageInfo
    ? Math.max(1, ...storageInfo.parts.map((p) => p.size))
    : 1;
  const totalOnlineRows =
    db.products.length +
    db.suppliers.length +
    db.customers.length +
    db.purchases.length +
    db.loads.length +
    db.bills.length +
    db.collections.length +
    db.claims.length +
    (db.expenses || []).length;

  return (
    <>
      <div className="notice">
        <b>โหมดออนไลน์ Google Sheets</b> · ข้อมูลทั้งหมดเก็บและซิงก์โดยตรงบน{' '}
        <b>Google Sheets</b> ไม่เก็บข้อมูลร้านใน localStorage ของเครื่องนี้
      </div>
      {legacyLocalCount > 0 && (
        <div className="notice warn">
          <b>พบข้อมูลเดิมค้างอยู่ใน localStorage ({legacyLocalCount} รายการ)</b> —
          สามารถย้ายขึ้น Google Sheets แล้วล้างออกจากเบราว์เซอร์ได้ทันที
          <div className="quick-actions" style={{ marginTop: '8px' }}>
            {onMigrateLegacyLocal && (
              <button type="button" className="small" onClick={onMigrateLegacyLocal}>
                ⬆ ย้ายข้อมูลเดิมขึ้น Google Sheets และล้าง localStorage
              </button>
            )}
            {onClearLegacyLocal && (
              <button type="button" className="danger small" onClick={onClearLegacyLocal}>
                ล้างข้อมูลเดิมใน localStorage ทิ้ง
              </button>
            )}
          </div>
        </div>
      )}
      <div className="panel">
        <div className="section-head">
          <h2>สถานะข้อมูลออนไลน์ (Google Sheets)</h2>
          <div className="quick-actions">
            <button
              className="secondary small"
              type="button"
              onClick={() => onRefreshStorage()}
            >
              รีเฟรช
            </button>
            <button
              className="secondary small"
              type="button"
              onClick={() => backupJSON(db)}
            >
              สำรอง JSON
            </button>
            {onOpenArchiveModal && (
              <>
                <button
                  className="small"
                  type="button"
                  onClick={() => onOpenArchiveModal('archive')}
                >
                  📦 ย้ายรายการจบแล้วไปแท็บถาวร
                </button>
                <button
                  className="secondary small"
                  type="button"
                  onClick={() => onOpenArchiveModal('retrieve')}
                >
                  🔍 เรียกดูประวัติถาวรจาก Sheets
                </button>
              </>
            )}
          </div>
        </div>
        {storageInfo ? (
          <div className="cards" style={{ marginTop: 0 }}>
            <div className="card">
              <div className="stat-label">รายการออนไลน์ทั้งหมด</div>
              <div className="stat" style={{ fontSize: '22px' }}>
                {totalOnlineRows.toLocaleString('th-TH')}
              </div>
              <div className="stat-sub">แถวใน Google Sheets</div>
            </div>
            <div className="card">
              <div className="stat-label">ขนาดชุดข้อมูลปัจจุบัน</div>
              <div className="stat" style={{ fontSize: '22px' }}>
                {fmtBytes(storageInfo.appSize)}
              </div>
              <div className="stat-sub">ทำงานบนหน่วยความจำ + Google Sheets</div>
            </div>
            <div className="card">
              <div className="stat-label">ข้อมูลเดิมใน localStorage</div>
              <div className="stat" style={{ fontSize: '22px' }}>
                {fmtBytes(storageInfo.lsTotal)}
              </div>
              <div className="stat-sub">
                {storageInfo.lsTotal === 0 ? 'สะอาด 0 B' : `${storageInfo.lsItems.length} keys`}
              </div>
            </div>
            <div className="card">
              <div className="stat-label">สถานะการจัดเก็บ</div>
              <div className="stat" style={{ fontSize: '18px' }}>
                <span className="pill">Google Sheets ออนไลน์</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="muted">กำลังตรวจสอบข้อมูล...</div>
        )}
      </div>

      <div className="grid2">
        <div className="panel">
          <h2>ล้างประวัติเก่า</h2>
          <div className="notice warn">
            ลบรายการที่ <b>เก่ากว่า</b> วันที่ที่เลือก · ไม่ลบ master
          </div>
          <div className="form-grid">
            <div className="field">
              <label>ลบรายการที่เก่ากว่าวันที่ *</label>
              <input
                type="date"
                value={purgeBeforeDate}
                onChange={(e) => setPurgeBeforeDate(e.target.value)}
              />
            </div>
            <div className="check-list">
              {[
                ['purchases', 'บันทึกซื้อ'],
                ['loads', 'ขึ้นรถ'],
                ['bills', 'บิลที่เก็บเงินครบแล้ว'],
                ['collections', 'ประวัติเก็บเงิน'],
                ['claims', 'เคลม'],
                ['expenses', 'ค่าใช้จ่ายอื่นๆ'],
              ].map(([val, label]) => (
                <label key={val}>
                  <input
                    type="checkbox"
                    checked={purgeTypes.includes(val)}
                    onChange={() => toggleType(val)}
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="form-actions">
              <button type="button" onClick={() => setShowPreview(true)}>
                ดูจำนวนที่จะลบ
              </button>
              <button
                className="danger"
                type="button"
                onClick={handleRunPurge}
              >
                ล้างประวัติเก่า
              </button>
            </div>
            {showPreview && (
              <div className="muted" style={{ marginTop: '8px' }}>
                {!purgeBeforeDate ? (
                  <span style={{ color: 'var(--red)' }}>เลือกวันที่ก่อน</span>
                ) : !purgeTypes.length ? (
                  <span style={{ color: 'var(--red)' }}>
                    เลือกอย่างน้อย 1 ประเภท
                  </span>
                ) : (
                  <>
                    จะลบก่อน <b>{niceDate(purgeBeforeDate)}</b>
                    <br />• ซื้อ: <b>{plan.purchases.length}</b>
                    <br />• ขึ้นรถ: <b>{plan.loads.length}</b>
                    {plan.skippedLoads ? ` (ข้าม ${plan.skippedLoads})` : ''}
                    <br />• บิล: <b>{plan.bills.length}</b>
                    {plan.skippedBills ? ` (ข้าม ${plan.skippedBills})` : ''}
                    <br />• เก็บเงิน: <b>{plan.collections.length}</b> ·
                    เคลม: <b>{plan.claims.length}</b> · ค่าใช้จ่าย:{' '}
                    <b>{plan.expenses.length}</b>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <h2>Reset / ล้างข้อมูล</h2>
          <div className="notice bad">ลบแล้วกู้คืนไม่ได้ถ้าไม่มีไฟล์สำรอง</div>
          <div className="form-grid">
            <div className="field">
              <label>1) ลบธุรกรรม (เก็บ master)</label>
              <button
                className="danger"
                type="button"
                onClick={handleResetTx}
              >
                Reset ธุรกรรม
              </button>
            </div>
            <div className="field">
              <label>2) ลบ key เวอร์ชันเก่า</label>
              <button
                className="secondary"
                type="button"
                onClick={handleRemoveLegacy}
              >
                ลบ onion_garlic_shop_v1
              </button>
            </div>
            <div className="field">
              <label>3) ลบ key อื่น</label>
              <button
                className="secondary"
                type="button"
                onClick={handleRemoveOtherKeys}
              >
                ลบ key อื่น ๆ
              </button>
            </div>
            <div className="field">
              <label>4) Reset ทั้งระบบ</label>
              <button
                className="danger"
                type="button"
                onClick={handleClearAll}
              >
                Reset ทั้งหมด
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="section-head">
          <h2>รายละเอียดขนาดข้อมูล</h2>
        </div>
        {storageInfo && (
          <>
            <div className="storage-breakdown">
              {storageInfo.parts.map((p) => (
                <div key={p.id} className="storage-row">
                  <div>
                    <b>{p.label}</b>
                    <div className="muted">{p.count} รายการ</div>
                  </div>
                  <div className="bar-mini">
                    <span
                      style={{
                        width: `${Math.round((p.size / maxPart) * 100)}%`,
                      }}
                    ></span>
                  </div>
                  <div className="right">
                    <b>{fmtBytes(p.size)}</b>
                  </div>
                </div>
              ))}
            </div>
            <div className="table-wrap" style={{ marginTop: '12px' }}>
              <table style={{ minWidth: 0 }}>
                <thead>
                  <tr>
                    <th>key</th>
                    <th className="right">ขนาด</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {storageInfo.lsItems.map((it) => (
                    <tr key={it.key}>
                      <td>
                        <code>{it.key}</code>
                        {it.isApp && (
                          <>
                            {' '}
                            <span className="pill">แอปนี้</span>
                          </>
                        )}
                      </td>
                      <td className="right">{fmtBytes(it.size)}</td>
                      <td className="right">
                        {it.isApp ? (
                          '—'
                        ) : (
                          <button
                            className="danger small"
                            type="button"
                            onClick={() => handleDeleteLocalKey(it.key)}
                          >
                            ลบ
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export function BackupPage({
  db,
  onSetPage,
  onRestoreDB,
  onClearAll,
  onExportCSV,
  onOpenSheetsModal,
  onOpenArchiveModal,
  onAlert,
  onConfirm,
  onPrompt,
}: {
  db: ShopDB;
  onSetPage: (p: PageId) => void;
  onRestoreDB: (nextDb: ShopDB) => void;
  onClearAll: () => void;
  onExportCSV: (type: string) => void;
  onOpenSheetsModal: () => void;
  onOpenArchiveModal?: (initialTab?: 'archive' | 'retrieve') => void;
  onAlert: (msg: string, title?: string) => Promise<void>;
  onConfirm: (opts: { title: string; message: string; danger?: boolean }) => Promise<boolean>;
  onPrompt: (opts: {
    title: string;
    message: string;
    expectedText: string;
    danger?: boolean;
  }) => Promise<string | null>;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleBackup = async () => {
    try {
      backupJSON(db);
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert('สำรองไม่สำเร็จ: ' + (e?.message || String(err)));
    }
  };

  const handleRestore = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      await onAlert('เลือกไฟล์ก่อน');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const x = JSON.parse(String(reader.result || ''));
        for (const k of [
          'products',
          'suppliers',
          'customers',
          'purchases',
          'claims',
        ]) {
          if (!Array.isArray(x[k])) throw new Error('bad');
        }
        const ok = await onConfirm({
          title: 'กู้คืนข้อมูลจาก JSON ขึ้น Google Sheets',
          message: 'แทนที่ข้อมูลปัจจุบันทั้งหมดบน Google Sheets?',
          danger: true,
        });
        if (!ok) return;
        const normalized = normalizeDB(x);
        onRestoreDB(normalized);
      } catch {
        await onAlert('ไฟล์ไม่ถูกต้อง');
      }
    };
    reader.readAsText(file);
  };

  const handleClearAll = async () => {
    const ok = await onConfirm({
      title: 'ล้างข้อมูลทั้งหมด',
      message: 'ลบข้อมูลทั้งหมด?',
      danger: true,
    });
    if (!ok) return;
    const typed = await onPrompt({
      title: 'ยืนยันล้างข้อมูลทั้งหมด',
      message: 'พิมพ์ ลบข้อมูล เพื่อยืนยัน',
      expectedText: 'ลบข้อมูล',
      danger: true,
    });
    if (typed === 'ลบข้อมูล') onClearAll();
  };

  return (
    <>
      <div className="panel">
        <h2>สำรองข้อมูล</h2>
        <p className="muted">
          ดาวน์โหลด JSON ทั้งหมด · ควรทำก่อนล้าง/Reset
        </p>
        <div className="quick-actions">
          <button type="button" onClick={handleBackup}>
            ดาวน์โหลด JSON
          </button>
          <button
            className="secondary"
            type="button"
            onClick={() => onSetPage('storage')}
          >
            ไปเช็คพื้นที่
          </button>
          <button
            className="secondary"
            type="button"
            onClick={onOpenSheetsModal}
          >
            📊 ซิงก์ Google Sheets
          </button>
          {onOpenArchiveModal && (
            <button
              className="secondary"
              type="button"
              onClick={() => onOpenArchiveModal('retrieve')}
            >
              🔍 เรียกดูประวัติเก่าจาก Google Sheets
            </button>
          )}
        </div>
      </div>

      <div className="panel">
        <h2>กู้คืนจาก JSON</h2>
        <input ref={fileRef} type="file" accept=".json,application/json" />
        <div style={{ marginTop: '12px' }}>
          <button
            className="secondary"
            type="button"
            onClick={handleRestore}
          >
            กู้คืน
          </button>
        </div>
      </div>

      <div className="panel">
        <h2>สรุปข้อมูลออนไลน์ (Google Sheets)</h2>
        <p>
          สินค้า {db.products.length} · Supplier {db.suppliers.length} · ลูกค้า{' '}
          {db.customers.length}
          <br />
          ซื้อ {db.purchases.length} · ขึ้นรถ {db.loads.length} · บิล{' '}
          {db.bills.length} · เก็บเงิน {db.collections.length} · ค่าใช้จ่าย{' '}
          {(db.expenses || []).length} · เคลม {db.claims.length}
        </p>
        <button className="danger" type="button" onClick={handleClearAll}>
          ล้างข้อมูลทั้งหมดใน Google Sheets
        </button>
      </div>

      <div className="panel">
        <h2>ทดสอบ Export</h2>
        <p className="muted">
          ถ้าปุ่มอื่นส่งออกไม่ได้ ลองปุ่มนี้ก่อน — ต้องได้ไฟล์มีข้อความ
        </p>
        <div className="quick-actions">
          <button
            className="secondary"
            type="button"
            onClick={() => testDownload()}
          >
            ทดสอบดาวน์โหลดไฟล์
          </button>
          <button
            className="secondary"
            type="button"
            onClick={() => onExportCSV('loads')}
          >
            ทดสอบ CSV ขึ้นรถ
          </button>
        </div>
      </div>
    </>
  );
}
