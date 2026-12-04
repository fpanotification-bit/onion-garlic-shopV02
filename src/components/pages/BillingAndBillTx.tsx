import { useState } from 'react';
import type { Bill, LoadItem, PageId, ShopDB } from '../../types/shop';
import {
  billDisplayNo,
  billedKg,
  buildBilledKgMap,
  buildBillTransactions,
  cmpStr,
  customerName,
  dateToday,
  downloadCSV,
  fmtNum,
  loadStatusFromBilled,
  loadTypeLabel,
  loadTypePill,
  money,
  moneyShort,
  niceDate,
  num,
  productName,
  remainingKg,
  type BillTxRow,
} from '../../lib/shopLogic';
import { MultiSelect } from '../MultiSelect';
import { FlowBar } from '../ShopWidgets';

export function BillingPage({
  db,
  onSetPage,
  onOpenBillModal,
  onExportCSV,
}: {
  db: ShopDB;
  onSetPage: (p: PageId) => void;
  onOpenBillModal: (loadId: string) => void;
  onExportCSV: (type: string) => void;
}) {
  const billedMap = buildBilledKgMap(db);
  const open = db.loads
    .map((l) => {
      const billed = billedMap.get(l.id) || 0;
      const rem = remainingKg(db, l, billed);
      const st = loadStatusFromBilled(l, billed);
      return { l, billed, rem, st };
    })
    .filter((x) => x.st.key !== 'done')
    .sort((a, b) => cmpStr(a.l.date, b.l.date));

  return (
    <>
      <FlowBar active="billing" />
      <div className="notice">
        แสดงเฉพาะ <b>รายการที่ค้างตัดบิล</b> จากขึ้นรถ-ส่งลูกค้า ·
        ดูบิลที่ตัดแล้วทั้งหมดได้ที่เมนู <b>รายการตัดบิล</b>
      </div>

      <div className="panel">
        <div className="section-head">
          <h2>รายการที่ค้างตัดบิล</h2>
          <div className="quick-actions">
            <span className="pill warn">{open.length} รายการ</span>
            <button
              className="secondary small"
              type="button"
              onClick={() => onSetPage('loads')}
            >
              ไปขึ้นรถ / ยกยอด
            </button>
            <button
              className="secondary small"
              type="button"
              onClick={() => onSetPage('billTx')}
            >
              ดูรายการตัดบิลทั้งหมด
            </button>
            <button
              className="secondary small"
              type="button"
              onClick={() => onExportCSV('bills')}
            >
              ส่งออก CSV บิล
            </button>
          </div>
        </div>
        {open.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>วันที่ขึ้นรถ</th>
                  <th>ประเภท</th>
                  <th>สินค้า</th>
                  <th className="right">ขึ้นรถ</th>
                  <th className="right">ตัดแล้ว</th>
                  <th className="right">เหลือ</th>
                  <th>สถานะ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {open.map(({ l, billed, rem, st }) => (
                  <tr key={l.id}>
                    <td>{niceDate(l.date)}</td>
                    <td>
                      <span className={`pill ${loadTypePill(l.loadType)}`}>
                        {loadTypeLabel(l.loadType)}
                      </span>
                      <div className="muted">
                        {l.customerId ? customerName(db, l.customerId) : '—'}
                      </div>
                    </td>
                    <td>{productName(db, l.productId)}</td>
                    <td className="right">{fmtNum(l.kg)}</td>
                    <td className="right">{fmtNum(billed)}</td>
                    <td className="right">
                      <b>{fmtNum(rem)}</b>
                    </td>
                    <td>
                      <span className={`pill ${st.cls}`}>{st.label}</span>
                    </td>
                    <td>
                      <button
                        className="small"
                        type="button"
                        onClick={() => onOpenBillModal(l.id)}
                      >
                        ตัดบิล
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">ไม่มีรายการค้างตัดบิล</div>
        )}
      </div>
    </>
  );
}

export function BillTxPage({
  db,
  onSetPage,
  onOpenBillModal,
  onEditBill,
  onDeleteBill,
  onGoCollectBill,
  onEditLegacyBill,
  onExportCSV,
  onAlert,
  onConfirm,
}: {
  db: ShopDB;
  onSetPage: (p: PageId) => void;
  onOpenBillModal: (loadId: string) => void;
  onEditBill: (billId: string) => void;
  onDeleteBill: (billId: string) => void;
  onGoCollectBill: (billId: string) => void;
  onEditLegacyBill: (billId: string) => void;
  onExportCSV: (type: string) => void;
  onAlert: (msg: string, title?: string) => Promise<void>;
  onConfirm: (opts: { title: string; message: string; danger?: boolean }) => Promise<boolean>;
}) {
  const [q, setQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [customerIds, setCustomerIds] = useState<string[]>([]);
  const [collectSts, setCollectSts] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [view, setView] = useState<'flat' | 'byLoad'>('flat');

  const allRows = buildBillTransactions(db, {});
  const allKg = allRows.reduce((s, x) => s + num(x.b.kg), 0);
  const allTotal = allRows.reduce((s, x) => s + num(x.b.total), 0);

  const rows = buildBillTransactions(db, {
    q,
    dateFrom,
    dateTo,
    productIds,
    customerIds,
    collectSts,
    sources,
  });

  const kg = rows.reduce((s, x) => s + num(x.b.kg), 0);
  const total = rows.reduce((s, x) => s + num(x.b.total), 0);
  const got = rows.reduce((s, x) => s + x.info.got, 0);
  const remain = rows.reduce((s, x) => s + Math.max(0, x.info.remain), 0);

  const handleClear = () => {
    setQ('');
    setDateFrom('');
    setDateTo('');
    setProductIds([]);
    setCustomerIds([]);
    setCollectSts([]);
    setSources([]);
    setView('flat');
  };

  const handleExportFiltered = async () => {
    try {
      const out: unknown[][] = [
        [
          'เลขที่บิล',
          'วันที่บิล',
          'แหล่ง',
          'วันที่ขึ้นรถ',
          'ประเภทขึ้นรถ',
          'ทะเบียนรถ',
          'สินค้า',
          'ลูกค้า',
          'กก.',
          'ราคา/กก.',
          'ยอดบิล',
          'เก็บแล้ว',
          'ค้าง',
          'สถานะเก็บ',
          'ขึ้นรถ กก.',
          'ตัดแล้วจากขึ้นรถ',
          'เหลือขึ้นรถ',
          'สถานะขึ้นรถ',
          'หมายเหตุ',
          'billId',
          'loadId',
        ],
      ];
      rows.forEach((x) =>
        out.push([
          x.billNo,
          x.b.date || '',
          x.b.legacy ? 'บิลเก่า' : 'จากขึ้นรถ',
          x.load?.date || '',
          x.load ? loadTypeLabel(x.load.loadType) : '',
          x.load?.vehicle || '',
          x.productLabel,
          x.customerLabel,
          x.b.kg,
          x.b.priceKg,
          x.b.total,
          x.info.got,
          x.info.remain,
          x.info.label,
          x.loadKg || '',
          x.load ? x.billedOnLoad : '',
          x.load ? x.remainOnLoad : '',
          x.loadStatus ? x.loadStatus.label : '',
          x.b.note || '',
          x.b.id,
          x.b.loadId || '',
        ])
      );
      downloadCSV(out, `bill-transactions-${dateToday()}.csv`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert('ส่งออกไม่สำเร็จ: ' + (e?.message || String(err)));
    }
  };

  const handleTryDelete = async (b: Bill) => {
    if (db.collections.some((c) => c.billId === b.id)) {
      await onAlert('ลบไม่ได้ มีรายการเก็บเงินอ้างอิง — ลบรายการเก็บเงินก่อน');
      return;
    }
    if (
      await onConfirm({
        title: 'ยืนยันลบบิล',
        message: 'ยืนยันลบบิล?',
        danger: true,
      })
    ) {
      onDeleteBill(b.id);
    }
  };

  const renderFlatTable = (items: BillTxRow[]) => {
    if (!items.length)
      return <div className="empty">ไม่พบรายการตัดบิลตามเงื่อนไข</div>;
    const sumKg = items.reduce((s, x) => s + num(x.b.kg), 0);
    const sumTotal = items.reduce((s, x) => s + num(x.b.total), 0);
    const sumGot = items.reduce((s, x) => s + x.info.got, 0);
    const sumRemain = items.reduce((s, x) => s + Math.max(0, x.info.remain), 0);
    return (
      <div className="table-wrap">
        <table style={{ minWidth: '1100px' }}>
          <thead>
            <tr>
              <th>เลขที่บิล</th>
              <th>วันที่บิล</th>
              <th>อ้างอิงขึ้นรถ</th>
              <th>สินค้า</th>
              <th>ลูกค้า</th>
              <th className="right">กก. / ราคา</th>
              <th className="right">ยอดบิล</th>
              <th>สถานะเก็บ</th>
              <th>หมายเหตุ</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((x) => {
              const g = x.group;
              const groupHint =
                g && g.lineCount > 1
                  ? `กลุ่ม ${g.lineCount} รายการ · ค้างกลุ่ม ${moneyShort(
                      g.info.remain
                    )}`
                  : '';
              return (
                <tr key={x.b.id}>
                  <td>
                    <b>{x.billNo}</b>
                    {x.b.legacy && (
                      <div>
                        <span className="pill warn">บิลเก่า</span>
                      </div>
                    )}
                    <div className="muted">
                      id: {String(x.b.id).slice(-8)}
                    </div>
                  </td>
                  <td>{niceDate(x.b.date)}</td>
                  <td>
                    {x.loadLabel}
                    {x.load && (
                      <div className="muted">
                        ขึ้นรถ {fmtNum(x.loadKg)} · ตัดแล้ว{' '}
                        {fmtNum(x.billedOnLoad)} · เหลือ{' '}
                        {fmtNum(x.remainOnLoad)} กก.
                        {x.loadStatus && (
                          <>
                            {' · '}
                            <span className={`pill ${x.loadStatus.cls}`}>
                              {x.loadStatus.label}
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </td>
                  <td>{x.productLabel}</td>
                  <td>{x.customerLabel}</td>
                  <td className="right">
                    {fmtNum(x.b.kg)}
                    <div className="muted">{moneyShort(x.b.priceKg)} /กก.</div>
                  </td>
                  <td className="right">
                    <b>{money(x.b.total)}</b>
                  </td>
                  <td>
                    {num(x.b.total) <= 0 ? (
                      <span className="muted">—</span>
                    ) : (
                      <>
                        <span className={`pill ${x.info.cls}`}>
                          {x.info.label}
                        </span>
                        <div className="muted">
                          เก็บ {moneyShort(x.info.got)} · ค้าง{' '}
                          {moneyShort(Math.max(0, x.info.remain))}
                        </div>
                        {groupHint && <div className="muted">{groupHint}</div>}
                      </>
                    )}
                  </td>
                  <td>{x.b.note || '—'}</td>
                  <td className="quick-actions">
                    {(g ? g.info.key : x.info.key) !== 'done' &&
                      num(x.b.total) > 0 && (
                        <button
                          className="small"
                          type="button"
                          onClick={() => onGoCollectBill(x.b.id)}
                        >
                          เก็บเงิน
                        </button>
                      )}
                    {x.b.legacy ? (
                      <button
                        className="secondary small"
                        type="button"
                        onClick={() => onEditLegacyBill(x.b.id)}
                      >
                        แก้ไข
                      </button>
                    ) : (
                      x.load && (
                        <button
                          className="secondary small"
                          type="button"
                          onClick={() => onEditBill(x.b.id)}
                        >
                          แก้ไข
                        </button>
                      )
                    )}
                    <button
                      className="danger small"
                      type="button"
                      onClick={() => handleTryDelete(x.b)}
                    >
                      ลบ
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5}>
                <b>รวม {items.length} transaction</b>
              </td>
              <td className="right">
                <b>{fmtNum(sumKg)} กก.</b>
              </td>
              <td className="right">
                <b>{money(sumTotal)}</b>
              </td>
              <td colSpan={3} className="muted">
                เก็บแล้ว {moneyShort(sumGot)} · ค้าง {moneyShort(sumRemain)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderGrouped = () => {
    if (!rows.length)
      return <div className="empty">ไม่พบรายการตัดบิลตามเงื่อนไข</div>;
    const loadMap = new Map<string, { load: LoadItem; items: BillTxRow[] }>();
    const legacy: BillTxRow[] = [];
    rows.forEach((x) => {
      if (x.b.legacy || !x.load) {
        legacy.push(x);
        return;
      }
      if (!loadMap.has(x.load.id)) {
        loadMap.set(x.load.id, { load: x.load, items: [] });
      }
      loadMap.get(x.load.id)!.items.push(x);
    });
    const groups = [...loadMap.values()].sort((a, b) =>
      cmpStr(b.load.date, a.load.date)
    );

    return (
      <>
        {groups.map(({ load, items }) => {
          const billed = billedKg(db, load.id);
          const st = loadStatusFromBilled(load, billed);
          const sumKg = items.reduce((s, x) => s + num(x.b.kg), 0);
          const sumTotal = items.reduce((s, x) => s + num(x.b.total), 0);
          return (
            <div key={load.id} className="tx-group">
              <div className="tx-group-head">
                <div>
                  <h3>
                    🚚 ขึ้นรถ {niceDate(load.date)} ·{' '}
                    {productName(db, load.productId)}
                  </h3>
                  <div className="muted">
                    {loadTypeLabel(load.loadType)}
                    {load.customerId
                      ? ` · ลูกค้า ${customerName(db, load.customerId)}`
                      : ''}
                    {load.vehicle ? ` · รถ ${load.vehicle}` : ''}
                  </div>
                </div>
                <div className="right">
                  <div>
                    ขึ้นรถ <b>{fmtNum(load.kg)}</b> · ตัดแล้ว{' '}
                    <b>{fmtNum(billedKg(db, load.id))}</b> · เหลือ{' '}
                    <b>{fmtNum(remainingKg(db, load))}</b>
                  </div>
                  <div style={{ marginTop: '4px' }}>
                    <span className={`pill ${st.cls}`}>{st.label}</span>{' '}
                    <span className="pill blue">
                      {items.length} transaction
                    </span>{' '}
                    <span className="pill">
                      {moneyShort(sumTotal)} · {fmtNum(sumKg)} กก.
                    </span>
                  </div>
                  {st.key !== 'done' && (
                    <div
                      className="quick-actions"
                      style={{ marginTop: '6px', justifyContent: 'flex-end' }}
                    >
                      <button
                        className="small"
                        type="button"
                        onClick={() => onOpenBillModal(load.id)}
                      >
                        ตัดบิลเพิ่ม
                      </button>
                    </div>
                  )}
                </div>
              </div>
              {renderFlatTable(items)}
            </div>
          );
        })}
        {legacy.length > 0 && (
          <div className="tx-group">
            <div className="tx-group-head">
              <div>
                <h3>📜 บิลค้างเก่า / ไม่ผูกขึ้นรถ</h3>
              </div>
              <div className="right">
                <span className="pill warn">{legacy.length} transaction</span>{' '}
                <span className="pill">
                  {moneyShort(
                    legacy.reduce((s, x) => s + num(x.b.total), 0)
                  )}{' '}
                  บาท
                </span>
              </div>
            </div>
            {renderFlatTable(legacy)}
          </div>
        )}
      </>
    );
  };

  return (
    <>
      <FlowBar active="billing" />
      <div className="notice">
        แสดง <b>แต่ละ transaction การตัดบิล</b> · ตัวกรองเป็น multi-select
      </div>
      <div className="cards">
        <div className="card">
          <div className="stat-label">Transaction ทั้งหมด</div>
          <div className="stat">{db.bills.length}</div>
        </div>
        <div className="card">
          <div className="stat-label">น้ำหนักตัดบิล</div>
          <div className="stat" style={{ fontSize: '22px' }}>
            {fmtNum(allKg)} กก.
          </div>
        </div>
        <div className="card">
          <div className="stat-label">ยอดตัดบิล</div>
          <div className="stat" style={{ fontSize: '22px' }}>
            {money(allTotal)}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">ทางลัด</div>
          <div className="quick-actions" style={{ marginTop: '8px' }}>
            <button
              className="small"
              type="button"
              onClick={() => onSetPage('billing')}
            >
              ไปตัดบิล
            </button>
            <button
              className="secondary small"
              type="button"
              onClick={() => onExportCSV('bills')}
            >
              CSV บิล
            </button>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="section-head">
          <h2>รายการตัดบิล · แต่ละ transaction</h2>
          <div className="quick-actions">
            <button
              className="secondary small"
              type="button"
              onClick={handleExportFiltered}
            >
              ส่งออกตามตัวกรอง
            </button>
            <button
              className="secondary small"
              type="button"
              onClick={() => window.print()}
            >
              พิมพ์
            </button>
          </div>
        </div>

        <div className="toolbar no-print">
          <input
            placeholder="ค้นหาเลขบิล / ลูกค้า / สินค้า / รถ"
            style={{ minWidth: '200px' }}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
          <MultiSelect
            options={db.products.map((p) => ({ value: p.id, label: p.name }))}
            selected={productIds}
            onChange={setProductIds}
            allLabel="ทุกสินค้า"
          />
          <MultiSelect
            options={db.customers.map((c) => ({ value: c.id, label: c.name }))}
            selected={customerIds}
            onChange={setCustomerIds}
            allLabel="ทุกลูกค้า"
          />
          <MultiSelect
            options={[
              { value: 'pending', label: 'ค้างเก็บ' },
              { value: 'partial', label: 'เก็บบางส่วน' },
              { value: 'done', label: 'เก็บครบ' },
              { value: 'na', label: 'ไม่ต้องเก็บ' },
            ]}
            selected={collectSts}
            onChange={setCollectSts}
            allLabel="ทุกสถานะเก็บ"
          />
          <MultiSelect
            options={[
              { value: 'load', label: 'จากขึ้นรถ' },
              { value: 'legacy', label: 'บิลค้างเก่า' },
            ]}
            selected={sources}
            onChange={setSources}
            allLabel="ทุกแหล่ง"
          />
          <select
            value={view}
            onChange={(e) => setView(e.target.value as 'flat' | 'byLoad')}
          >
            <option value="flat">แบบรายการ</option>
            <option value="byLoad">จัดกลุ่มตามขึ้นรถ</option>
          </select>
          <button
            className="secondary small"
            type="button"
            onClick={handleClear}
          >
            ล้างตัวกรอง
          </button>
        </div>

        <div className="cards" style={{ margin: '0 0 12px' }}>
          <div className="card">
            <div className="stat-label">จำนวน transaction</div>
            <div className="stat" style={{ fontSize: '22px' }}>
              {rows.length}
            </div>
          </div>
          <div className="card">
            <div className="stat-label">น้ำหนักรวม</div>
            <div className="stat" style={{ fontSize: '22px' }}>
              {fmtNum(kg)} กก.
            </div>
          </div>
          <div className="card">
            <div className="stat-label">ยอดตัดบิล</div>
            <div className="stat" style={{ fontSize: '22px' }}>
              {money(total)}
            </div>
          </div>
          <div className="card">
            <div className="stat-label">เก็บแล้ว / ค้าง</div>
            <div className="stat" style={{ fontSize: '18px' }}>
              {moneyShort(got)}
            </div>
            <div className="stat-sub">ค้าง {money(remain)}</div>
          </div>
        </div>

        {view === 'byLoad' ? renderGrouped() : renderFlatTable(rows)}
      </div>
    </>
  );
}
