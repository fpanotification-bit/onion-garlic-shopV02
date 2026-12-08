import { useMemo, useState } from 'react';
import type { ArchivedSheetData, SheetConfig, ShopDB } from '../types/shop';
import {
  applyArchivePlanToLocalDb,
  cmpStr,
  collectCompletedArchivePlan,
  customerName,
  dateToday,
  downloadCSV,
  fmtNum,
  loadTypeLabel,
  money,
  moneyShort,
  niceDate,
  num,
  productName,
  supplierName,
  toYMD,
} from '../lib/shopLogic';
import {
  ARCHIVE_TABS,
  archiveItemsToSheets,
  pullArchivedFromSheets,
} from '../lib/googleSheets';

interface ArchiveSheetsModalProps {
  open: boolean;
  initialTab?: 'archive' | 'retrieve';
  onClose: () => void;
  db: ShopDB;
  sheetConfig: SheetConfig | null;
  runWithToken: <T>(fn: (token: string) => Promise<T>) => Promise<T>;
  onUpdateDbAfterArchive: (nextDb: ShopDB, syncedAt: string) => void;
  onRestoreArchivedToDb: (data: ArchivedSheetData) => Promise<void>;
  onOpenSheetsSetup: () => void;
  onConfirm: (opts: {
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  onAlert: (message: string, title?: string) => Promise<void>;
}

type RetrieveTabKey =
  | 'bills'
  | 'collections'
  | 'loads'
  | 'purchases'
  | 'claims'
  | 'expenses';

export function ArchiveSheetsModal({
  open,
  initialTab = 'archive',
  onClose,
  db,
  sheetConfig,
  runWithToken,
  onUpdateDbAfterArchive,
  onRestoreArchivedToDb,
  onOpenSheetsSetup,
  onConfirm,
  onAlert,
}: ArchiveSheetsModalProps) {
  const [tab, setTab] = useState<'archive' | 'retrieve'>(initialTab);
  const [cutoffDate, setCutoffDate] = useState(() => dateToday());
  const [includePurchases, setIncludePurchases] = useState(true);
  const [includeExpenses, setIncludeExpenses] = useState(false);
  const [busy, setBusy] = useState(false);

  // Retrieve tab state
  const [archivedData, setArchivedData] = useState<ArchivedSheetData | null>(null);
  const [retrieveTab, setRetrieveTab] = useState<RetrieveTabKey>('bills');
  const [searchQ, setSearchQ] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const plan = useMemo(
    () =>
      open
        ? collectCompletedArchivePlan(db, cutoffDate || '9999-12-31', {
            includePurchases,
            includeExpenses,
          })
        : {
            purchases: [],
            loads: [],
            bills: [],
            collections: [],
            claims: [],
            expenses: [],
            totalCount: 0,
            skippedLoads: 0,
            skippedBills: 0,
            skippedClaims: 0,
          },
    [open, db, cutoffDate, includePurchases, includeExpenses]
  );

  const setPresetDays = (daysAgo: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    setCutoffDate(toYMD(d));
  };

  const handleArchiveNow = async () => {
    if (!sheetConfig) {
      await onAlert('กรุณาผูก Google Sheets ก่อนใช้งานการย้ายประวัติ');
      onOpenSheetsSetup();
      return;
    }
    if (plan.totalCount <= 0) {
      await onAlert('ยังไม่มีรายการที่จบแล้วตามเงื่อนไขวันที่ที่เลือก');
      return;
    }
    const ok = await onConfirm({
      title: 'ยืนยันย้ายรายการที่จบแล้วไปเก็บในแท็บประวัติถาวร?',
      message: `ระบบจะ:\n1) บันทึกรายการที่จบแล้ว ${plan.totalCount} รายการ ไปเก็บถาวรในแท็บ archive_* ของ "${sheetConfig.spreadsheetTitle}"\n• ขึ้นรถ: ${plan.loads.length}\n• บิล: ${plan.bills.length}\n• เก็บเงิน: ${plan.collections.length}\n• ซื้อสินค้า: ${plan.purchases.length}\n• เคลม: ${plan.claims.length}\n• ค่าใช้จ่าย: ${plan.expenses.length}\n\n2) ย้ายออกจากแท็บใช้งานปัจจุบันใน Google Sheets (คงสต็อกสินค้าคงเหลือเดิมไว้ 100% ด้วยยอดสต็อกยกมาอัตโนมัติ)`,
      confirmLabel: 'ยืนยันย้ายไปแท็บถาวร',
      danger: true,
    });
    if (!ok) return;

    setBusy(true);
    try {
      const nextDb = applyArchivePlanToLocalDb(db, plan);
      const res = await runWithToken((token) =>
        archiveItemsToSheets(sheetConfig.spreadsheetId, db, plan, nextDb, token)
      );
      const now = new Date().toISOString();
      onUpdateDbAfterArchive(nextDb, now);
      await onAlert(
        `ย้ายข้อมูลที่จบแล้วใน Google Sheets "${res.title}" สำเร็จ\n• เพิ่มในแท็บถาวร: ${res.archivedRows} แถว\n• ข้อมูลค้างดำเนินงานในแท็บหลัก: ${res.activeRows} แถว`,
        'จัดเก็บประวัติถาวรสำเร็จ'
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert(e?.message || 'ย้ายข้อมูลไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadArchive = async () => {
    if (!sheetConfig) {
      await onAlert('กรุณาผูก Google Sheets ก่อนเรียกดูประวัติถาวร');
      onOpenSheetsSetup();
      return;
    }
    setBusy(true);
    try {
      const data = await runWithToken((token) =>
        pullArchivedFromSheets(sheetConfig.spreadsheetId, token)
      );
      setArchivedData(data);
      if (!data.foundTabs.length) {
        await onAlert(
          `ยังไม่พบแท็บประวัติถาวร (${ARCHIVE_TABS.join(', ')}) ใน "${data.title}"\n(แท็บจะถูกสร้างอัตโนมัติเมื่อคุณย้ายรายการที่จบแล้วครั้งแรก)`
        );
      }
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert(e?.message || 'เรียกดูประวัติจาก Google Sheets ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const matchRow = (date: string, hay: string) => {
    if (fromDate && date < fromDate) return false;
    if (toDate && date > toDate) return false;
    const q = searchQ.trim().toLowerCase();
    if (q && !hay.toLowerCase().includes(q)) return false;
    return true;
  };

  const filteredBills = useMemo(() => {
    if (!archivedData) return [];
    return archivedData.bills
      .filter((b) =>
        matchRow(
          b.date,
          `${b.billNo} ${customerName(db, b.customerId)} ${productName(
            db,
            b.productId
          )} ${b.note || ''}`
        )
      )
      .sort((a, b) => cmpStr(b.date, a.date));
  }, [archivedData, db, searchQ, fromDate, toDate]);

  const filteredCollections = useMemo(() => {
    if (!archivedData) return [];
    return archivedData.collections
      .filter((c) =>
        matchRow(
          c.date,
          `${c.billNo} ${customerName(db, c.customerId)} ${productName(
            db,
            c.productId
          )} ${c.method} ${c.note || ''}`
        )
      )
      .sort((a, b) => cmpStr(b.date, a.date));
  }, [archivedData, db, searchQ, fromDate, toDate]);

  const filteredLoads = useMemo(() => {
    if (!archivedData) return [];
    return archivedData.loads
      .filter((l) =>
        matchRow(
          l.date,
          `${l.productName || productName(db, l.productId)} ${customerName(
            db,
            l.customerId
          )} ${l.vehicle || ''} ${l.note || ''}`
        )
      )
      .sort((a, b) => cmpStr(b.date, a.date));
  }, [archivedData, db, searchQ, fromDate, toDate]);

  const filteredPurchases = useMemo(() => {
    if (!archivedData) return [];
    return archivedData.purchases
      .filter((p) =>
        matchRow(
          p.date,
          `${p.productName || productName(db, p.productId)} ${supplierName(
            db,
            p.supplierId
          )} ${p.note || ''}`
        )
      )
      .sort((a, b) => cmpStr(b.date, a.date));
  }, [archivedData, db, searchQ, fromDate, toDate]);

  const filteredClaims = useMemo(() => {
    if (!archivedData) return [];
    return archivedData.claims
      .filter((c) =>
        matchRow(
          c.date,
          `${productName(db, c.productId)} ${supplierName(
            db,
            c.supplierId
          )} ${c.reason} ${c.status} ${c.note || ''}`
        )
      )
      .sort((a, b) => cmpStr(b.date, a.date));
  }, [archivedData, db, searchQ, fromDate, toDate]);

  const filteredExpenses = useMemo(() => {
    if (!archivedData) return [];
    return archivedData.expenses
      .filter((e) => matchRow(e.date, `${e.category} ${e.note || ''}`))
      .sort((a, b) => cmpStr(b.date, a.date));
  }, [archivedData, searchQ, fromDate, toDate]);

  if (!open) return null;

  const handleExportCurrentArchiveCSV = async () => {
    if (!archivedData) return;
    try {
      let rows: unknown[][] = [];
      if (retrieveTab === 'bills') {
        rows = [['วันที่บิล', 'เลขที่บิล', 'ลูกค้า', 'สินค้า', 'กก.', 'ราคา/กก.', 'ยอด', 'หมายเหตุ']];
        filteredBills.forEach((b) =>
          rows.push([
            b.date,
            b.billNo,
            customerName(db, b.customerId),
            productName(db, b.productId),
            b.kg,
            b.priceKg,
            b.total,
            b.note || '',
          ])
        );
      } else if (retrieveTab === 'collections') {
        rows = [['วันที่', 'เลขที่บิล', 'ลูกค้า', 'จำนวนเงิน', 'วิธี', 'สถานะ', 'หมายเหตุ']];
        filteredCollections.forEach((c) =>
          rows.push([
            c.date,
            c.billNo,
            customerName(db, c.customerId),
            c.amount,
            c.method,
            c.status,
            c.note || '',
          ])
        );
      } else if (retrieveTab === 'loads') {
        rows = [['วันที่', 'ประเภท', 'สินค้า', 'ลูกค้า', 'กก.', 'รถ', 'หมายเหตุ']];
        filteredLoads.forEach((l) =>
          rows.push([
            l.date,
            loadTypeLabel(l.loadType),
            l.productName || productName(db, l.productId),
            customerName(db, l.customerId),
            l.kg,
            l.vehicle || '',
            l.note || '',
          ])
        );
      } else if (retrieveTab === 'purchases') {
        rows = [['วันที่', 'สินค้า', 'Supplier', 'กก.', 'ต้นทุน/กก.', 'ยอดรวม', 'หมายเหตุ']];
        filteredPurchases.forEach((p) =>
          rows.push([
            p.date,
            p.productName || productName(db, p.productId),
            supplierName(db, p.supplierId),
            p.kg,
            p.priceKg,
            p.total,
            p.note || '',
          ])
        );
      } else if (retrieveTab === 'claims') {
        rows = [['วันที่', 'สินค้า', 'Supplier', 'กก.', 'มูลค่า', 'สาเหตุ', 'สถานะ', 'หมายเหตุ']];
        filteredClaims.forEach((c) =>
          rows.push([
            c.date,
            productName(db, c.productId),
            supplierName(db, c.supplierId),
            c.kg,
            c.claimValue,
            c.reason,
            c.status,
            c.note || '',
          ])
        );
      } else {
        rows = [['วันที่', 'หมวด', 'จำนวนเงิน', 'หมายเหตุ']];
        filteredExpenses.forEach((e) =>
          rows.push([e.date, e.category, e.amount, e.note || ''])
        );
      }
      downloadCSV(rows, `gsheet-archive-${retrieveTab}-${dateToday()}.csv`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert('ส่งออกไม่สำเร็จ: ' + (e?.message || String(err)));
    }
  };

  return (
    <div
      className="modal-back"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal" style={{ maxWidth: '880px' }}>
        <div className="section-head" style={{ marginBottom: '12px' }}>
          <h3 style={{ margin: 0 }}>📦 ประวัติถาวรบน Google Sheets</h3>
          <button
            type="button"
            className="secondary small"
            disabled={busy}
            onClick={onClose}
          >
            ปิด
          </button>
        </div>

        <div className="quick-actions" style={{ marginBottom: '14px' }}>
          <button
            type="button"
            className={tab === 'archive' ? '' : 'secondary'}
            onClick={() => setTab('archive')}
          >
            📦 ย้ายรายการที่จบแล้วไป Google Sheets ({plan.totalCount})
          </button>
          <button
            type="button"
            className={tab === 'retrieve' ? '' : 'secondary'}
            onClick={() => setTab('retrieve')}
          >
            🔍 เรียกดูข้อมูลเก่าจาก Google Sheets
          </button>
        </div>

        {!sheetConfig ? (
          <div className="notice warn">
            ยังไม่ได้ผูก Google Sheets กับโปรแกรมนี้ —{' '}
            <button
              type="button"
              className="small"
              onClick={() => {
                onClose();
                onOpenSheetsSetup();
              }}
            >
              ไปผูก Google Sheets
            </button>
          </div>
        ) : tab === 'archive' ? (
          <div>
            <div className="notice">
              ระบบจะเลือกเฉพาะ <b>รายการที่จบแล้ว 100%</b> (บิลเก็บครบแล้ว · ขึ้นรถตัดบิลและเก็บครบแล้ว ·
              เคลมที่ปิดแล้ว · ซื้อสินค้าตามช่วงวันที่) ไปต่อท้ายเก็บถาวรในแท็บ{' '}
              <code>archive_*</code> ของ Google Sheets และย้ายออกจากแท็บใช้งานหลักเพื่อให้หน้างานกระชับและเร็ว{' '}
              โดย<b>ยอดสต็อกสินค้าคงเหลือจะไม่เปลี่ยนแปลง</b> (และรายการค่าใช้จ่ายจะยังคงอยู่ในโปรแกรมตามปกติ เว้นแต่จะติ๊กเลือก)
            </div>

            <div className="panel" style={{ padding: '14px', marginBottom: '12px' }}>
              <div className="toolbar" style={{ marginBottom: '10px' }}>
                <div className="field" style={{ minWidth: '180px' }}>
                  <label>ย้ายรายการที่จบแล้วจนถึงวันที่</label>
                  <input
                    type="date"
                    value={cutoffDate}
                    onChange={(e) => setCutoffDate(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => setCutoffDate(dateToday())}
                >
                  ถึงวันนี้ทั้งหมด
                </button>
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => setPresetDays(7)}
                >
                  เก่ากว่า 7 วัน
                </button>
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => setPresetDays(30)}
                >
                  เก่ากว่า 30 วัน
                </button>
              </div>
              <div style={{ display: 'grid', gap: '6px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                  <input
                    type="checkbox"
                    checked={includePurchases}
                    onChange={(e) => setIncludePurchases(e.target.checked)}
                  />
                  ย้ายประวัติซื้อสินค้า (purchases) ไปแท็บถาวรด้วย (สรุปเป็นยอดสต็อกยกมาให้อัตโนมัติ)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                  <input
                    type="checkbox"
                    checked={includeExpenses}
                    onChange={(e) => setIncludeExpenses(e.target.checked)}
                  />
                  ย้ายรายการค่าใช้จ่าย (expenses) ไปแท็บถาวรด้วย (ปกติไม่ควรติ๊ก เพื่อให้ดูสรุปกำไร/รายจ่ายได้ต่อเนื่อง)
                </label>
              </div>
            </div>

            <div className="cards" style={{ marginTop: 0 }}>
              <div className="card">
                <div className="stat-label">พร้อมย้ายทั้งหมด</div>
                <div className="stat">{plan.totalCount}</div>
                <div className="stat-sub">รายการที่จบแล้ว</div>
              </div>
              <div className="card">
                <div className="stat-label">ขึ้นรถ / บิล / เก็บเงิน</div>
                <div className="stat" style={{ fontSize: '18px' }}>
                  {plan.loads.length} / {plan.bills.length} / {plan.collections.length}
                </div>
                <div className="stat-sub">
                  คงค้างทำงาน: ขึ้นรถ {plan.skippedLoads} · บิล {plan.skippedBills}
                </div>
              </div>
              <div className="card">
                <div className="stat-label">ซื้อ / เคลม / ค่าใช้จ่าย</div>
                <div className="stat" style={{ fontSize: '18px' }}>
                  {plan.purchases.length} / {plan.claims.length} / {plan.expenses.length}
                </div>
                <div className="stat-sub">เคลมรอดำเนินการคงไว้ {plan.skippedClaims}</div>
              </div>
            </div>

            <div className="form-actions">
              <button
                type="button"
                disabled={busy || plan.totalCount <= 0}
                onClick={handleArchiveNow}
              >
                {busy
                  ? 'กำลังย้ายไปแท็บถาวร...'
                  : `📦 ย้าย ${plan.totalCount} รายการไปแท็บถาวรบน Google Sheets`}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="toolbar">
              <button
                type="button"
                disabled={busy}
                onClick={handleLoadArchive}
              >
                {busy ? 'กำลังดึงจาก Google Sheets...' : '⬇ ดึงประวัติถาวรจาก Google Sheets'}
              </button>
              {archivedData && (
                <>
                  <input
                    placeholder="ค้นหาเลขบิล / ลูกค้า / สินค้า / หมายเหตุ"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    style={{ minWidth: '210px' }}
                  />
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                  />
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                  />
                  <button
                    type="button"
                    className="secondary small"
                    onClick={handleExportCurrentArchiveCSV}
                  >
                    ส่งออก CSV
                  </button>
                </>
              )}
            </div>

            {!archivedData ? (
              <div className="empty">
                กดปุ่ม <b>⬇ ดึงประวัติถาวรจาก Google Sheets</b> เพื่อเรียกดูข้อมูลเก่าที่ย้ายไปเก็บไว้แล้ว
              </div>
            ) : (
              <>
                <div className="notice" style={{ marginBottom: '10px' }}>
                  ดึงจาก <b>{archivedData.title}</b> · บิล {archivedData.bills.length} · เก็บเงิน{' '}
                  {archivedData.collections.length} · ขึ้นรถ {archivedData.loads.length} · ซื้อ{' '}
                  {archivedData.purchases.length} · เคลม {archivedData.claims.length} · ค่าใช้จ่าย{' '}
                  {archivedData.expenses.length}{' '}
                  <button
                    type="button"
                    className="secondary small"
                    style={{ marginLeft: '8px' }}
                    disabled={busy}
                    onClick={async () => {
                      const total =
                        archivedData.bills.length +
                        archivedData.collections.length +
                        archivedData.loads.length +
                        archivedData.purchases.length +
                        archivedData.claims.length +
                        archivedData.expenses.length;
                      if (!total) {
                        await onAlert('ไม่มีข้อมูลประวัติถาวรให้กู้คืน');
                        return;
                      }
                      const ok = await onConfirm({
                        title: 'นำประวัติจาก Google Sheets กลับเข้าเครื่อง?',
                        message: `ต้องการผสานข้อมูลเก่า ${total} รายการกลับเข้ามาในเครื่องหรือไม่? (รายการที่ซ้ำด้วย ID จะไม่ถูกเพิ่มซ้ำ)`,
                        confirmLabel: 'ยืนยันนำเข้าเครื่อง',
                      });
                      if (ok) await onRestoreArchivedToDb(archivedData);
                    }}
                  >
                    นำประวัติทั้งหมดกลับเข้าเครื่อง
                  </button>
                </div>

                <div className="quick-actions" style={{ marginBottom: '10px' }}>
                  {(
                    [
                      ['bills', `บิล (${filteredBills.length})`],
                      ['collections', `เก็บเงิน (${filteredCollections.length})`],
                      ['loads', `ขึ้นรถ (${filteredLoads.length})`],
                      ['purchases', `ซื้อ (${filteredPurchases.length})`],
                      ['claims', `เคลม (${filteredClaims.length})`],
                      ['expenses', `ค่าใช้จ่าย (${filteredExpenses.length})`],
                    ] as [RetrieveTabKey, string][]
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      className={retrieveTab === k ? 'small' : 'secondary small'}
                      onClick={() => setRetrieveTab(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="table-wrap" style={{ maxHeight: '360px', overflowY: 'auto' }}>
                  {retrieveTab === 'bills' && (
                    <table>
                      <thead>
                        <tr>
                          <th>วันที่บิล</th>
                          <th>เลขบิล</th>
                          <th>ลูกค้า</th>
                          <th>สินค้า</th>
                          <th className="right">กก.</th>
                          <th className="right">ยอดบิล</th>
                          <th>หมายเหตุ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredBills.length ? (
                          filteredBills.map((b) => (
                            <tr key={b.id}>
                              <td>{niceDate(b.date)}</td>
                              <td>
                                <b>{b.billNo}</b>
                              </td>
                              <td>{customerName(db, b.customerId)}</td>
                              <td>{productName(db, b.productId)}</td>
                              <td className="right">{fmtNum(b.kg)}</td>
                              <td className="right">{money(b.total)}</td>
                              <td>{b.note || '—'}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={7} className="empty">
                              ไม่พบข้อมูล
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}

                  {retrieveTab === 'collections' && (
                    <table>
                      <thead>
                        <tr>
                          <th>วันที่เก็บ</th>
                          <th>เลขบิล</th>
                          <th>ลูกค้า</th>
                          <th className="right">จำนวนเงิน</th>
                          <th>วิธี</th>
                          <th>สถานะ</th>
                          <th>หมายเหตุ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCollections.length ? (
                          filteredCollections.map((c) => (
                            <tr key={c.id}>
                              <td>{niceDate(c.date)}</td>
                              <td>
                                <b>{c.billNo}</b>
                              </td>
                              <td>{customerName(db, c.customerId)}</td>
                              <td className="right">{money(c.amount)}</td>
                              <td>{c.method}</td>
                              <td>{c.status}</td>
                              <td>{c.note || '—'}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={7} className="empty">
                              ไม่พบข้อมูล
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}

                  {retrieveTab === 'loads' && (
                    <table>
                      <thead>
                        <tr>
                          <th>วันที่ขึ้นรถ</th>
                          <th>สินค้า</th>
                          <th>ลูกค้า</th>
                          <th className="right">กก.</th>
                          <th>รถ</th>
                          <th>หมายเหตุ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLoads.length ? (
                          filteredLoads.map((l) => (
                            <tr key={l.id}>
                              <td>{niceDate(l.date)}</td>
                              <td>{l.productName || productName(db, l.productId)}</td>
                              <td>{customerName(db, l.customerId)}</td>
                              <td className="right">{fmtNum(l.kg)}</td>
                              <td>{l.vehicle || '—'}</td>
                              <td>{l.note || '—'}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={6} className="empty">
                              ไม่พบข้อมูล
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}

                  {retrieveTab === 'purchases' && (
                    <table>
                      <thead>
                        <tr>
                          <th>วันที่ซื้อ</th>
                          <th>สินค้า</th>
                          <th>Supplier</th>
                          <th className="right">กก.</th>
                          <th className="right">ราคา/กก.</th>
                          <th className="right">ยอดรวม</th>
                          <th>หมายเหตุ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPurchases.length ? (
                          filteredPurchases.map((p) => (
                            <tr key={p.id}>
                              <td>{niceDate(p.date)}</td>
                              <td>{p.productName || productName(db, p.productId)}</td>
                              <td>{supplierName(db, p.supplierId)}</td>
                              <td className="right">{fmtNum(p.kg)}</td>
                              <td className="right">{moneyShort(p.priceKg)}</td>
                              <td className="right">{money(p.total)}</td>
                              <td>{p.note || '—'}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={7} className="empty">
                              ไม่พบข้อมูล
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}

                  {retrieveTab === 'claims' && (
                    <table>
                      <thead>
                        <tr>
                          <th>วันที่</th>
                          <th>สินค้า</th>
                          <th>Supplier</th>
                          <th className="right">กก.</th>
                          <th className="right">มูลค่า</th>
                          <th>สาเหตุ</th>
                          <th>สถานะ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredClaims.length ? (
                          filteredClaims.map((c) => (
                            <tr key={c.id}>
                              <td>{niceDate(c.date)}</td>
                              <td>{productName(db, c.productId)}</td>
                              <td>{supplierName(db, c.supplierId)}</td>
                              <td className="right">{fmtNum(c.kg)}</td>
                              <td className="right">{money(c.claimValue)}</td>
                              <td>{c.reason}</td>
                              <td>{c.status}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={7} className="empty">
                              ไม่พบข้อมูล
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}

                  {retrieveTab === 'expenses' && (
                    <table>
                      <thead>
                        <tr>
                          <th>วันที่</th>
                          <th>หมวด</th>
                          <th className="right">จำนวนเงิน</th>
                          <th>หมายเหตุ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredExpenses.length ? (
                          filteredExpenses.map((e) => (
                            <tr key={e.id}>
                              <td>{niceDate(e.date)}</td>
                              <td>{e.category}</td>
                              <td className="right">{money(e.amount)}</td>
                              <td>{e.note || '—'}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="empty">
                              ไม่พบข้อมูล
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
