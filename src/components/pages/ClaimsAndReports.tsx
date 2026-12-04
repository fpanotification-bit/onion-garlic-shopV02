import { useEffect, useState, type FormEvent } from 'react';
import type { Claim, ReportMode, ShopDB } from '../../types/shop';
import {
  DAY_TH,
  buildLedger,
  buildSalesReport,
  cmpStr,
  dateToday,
  downloadCSV,
  fmtNum,
  getReportRange,
  money,
  moneyShort,
  niceDate,
  num,
  parseYMD,
  productName,
  round2,
  supplierName,
  toYMD,
  uid,
} from '../../lib/shopLogic';

export function ClaimsPage({
  db,
  onSaveClaim,
  onDeleteClaim,
  onExportCSV,
  onConfirm,
}: {
  db: ShopDB;
  onSaveClaim: (item: Claim) => void;
  onDeleteClaim: (id: string) => void;
  onExportCSV: (type: string) => void;
  onConfirm: (opts: { title: string; message: string; danger?: boolean }) => Promise<boolean>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingRow = editingId ? db.claims.find((x) => x.id === editingId) || null : null;

  const [date, setDate] = useState(dateToday());
  const [productId, setProductId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [kg, setKg] = useState('');
  const [claimValue, setClaimValue] = useState('');
  const [reason, setReason] = useState('เน่าเสีย');
  const [status, setStatus] = useState('รอดำเนินการ');
  const [deductStock, setDeductStock] = useState('yes');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (editingRow) {
      setDate(editingRow.date || dateToday());
      setProductId(editingRow.productId || '');
      setSupplierId(editingRow.supplierId || '');
      setKg(String(editingRow.kg ?? ''));
      setClaimValue(String(editingRow.claimValue ?? ''));
      setReason(editingRow.reason || 'เน่าเสีย');
      setStatus(editingRow.status || 'รอดำเนินการ');
      setDeductStock(editingRow.deductStock ? 'yes' : 'no');
      setNote(editingRow.note || '');
    } else {
      setDate(dateToday());
      setProductId('');
      setSupplierId('');
      setKg('');
      setClaimValue('');
      setReason('เน่าเสีย');
      setStatus('รอดำเนินการ');
      setDeductStock('yes');
      setNote('');
    }
  }, [editingId, editingRow]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSaveClaim({
      id: editingId || uid(),
      date,
      productId,
      supplierId,
      kg: num(kg),
      claimValue: num(claimValue),
      reason,
      status,
      deductStock: deductStock === 'yes',
      note,
    });
    setEditingId(null);
    setKg('');
    setClaimValue('');
    setNote('');
  };

  const sorted = [...db.claims].sort((a, b) => cmpStr(b.date, a.date));

  return (
    <div className="grid2">
      <div className="panel">
        <h2>{editingRow ? 'แก้ไข' : 'บันทึก'}เคลมของเสีย</h2>
        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label>วันที่ *</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>สินค้า *</label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              required
            >
              <option value="">เลือกสินค้า</option>
              {db.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Supplier</label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="">เลือก Supplier</option>
              {db.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>น้ำหนักของเสีย (กก.) *</label>
            <input
              type="number"
              min="0"
              step=".001"
              value={kg}
              onChange={(e) => setKg(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>มูลค่าเคลม (บาท) *</label>
            <input
              type="number"
              min="0"
              step=".01"
              value={claimValue}
              onChange={(e) => setClaimValue(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>สาเหตุ *</label>
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              <option>เน่าเสีย</option>
              <option>ช้ำ/เสียหาย</option>
              <option>น้ำหนักขาด</option>
              <option>คุณภาพไม่ตรง</option>
              <option>อื่น ๆ</option>
            </select>
          </div>
          <div className="field">
            <label>สถานะชดเชย</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option>รอดำเนินการ</option>
              <option>ชดเชยแล้ว</option>
              <option>ไม่อนุมัติ</option>
            </select>
          </div>
          <div className="field">
            <label>ตัดออกจากสต็อก?</label>
            <select
              value={deductStock}
              onChange={(e) => setDeductStock(e.target.value)}
            >
              <option value="yes">ตัดสต็อก</option>
              <option value="no">ไม่ตัดสต็อก</option>
            </select>
          </div>
          <div className="field">
            <label>หมายเหตุ</label>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="form-actions">
            <button type="submit">บันทึกเคลม</button>
            {editingRow && (
              <button
                type="button"
                className="secondary"
                onClick={() => setEditingId(null)}
              >
                ยกเลิก
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="panel">
        <div className="section-head">
          <h2>รายการเคลม</h2>
          <button
            className="secondary small"
            type="button"
            onClick={() => onExportCSV('claims')}
          >
            ส่งออก CSV
          </button>
        </div>
        {sorted.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>วันที่</th>
                  <th>สินค้า / Supplier</th>
                  <th>สาเหตุ</th>
                  <th className="right">กก.</th>
                  <th className="right">มูลค่า</th>
                  <th>สถานะ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.id}>
                    <td>{niceDate(r.date)}</td>
                    <td>
                      {productName(db, r.productId)}
                      <div className="muted">
                        {supplierName(db, r.supplierId)}
                      </div>
                    </td>
                    <td>
                      {r.reason}
                      <div className="muted">{r.note || ''}</div>
                    </td>
                    <td className="right">{fmtNum(r.kg)}</td>
                    <td className="right">{money(r.claimValue)}</td>
                    <td>
                      <span
                        className={`pill ${
                          r.status === 'ชดเชยแล้ว' ? '' : 'warn'
                        }`}
                      >
                        {r.status}
                      </span>
                      {r.deductStock && <div className="muted">ตัดสต็อก</div>}
                    </td>
                    <td className="quick-actions">
                      <button
                        className="secondary small"
                        type="button"
                        onClick={() => setEditingId(r.id)}
                      >
                        แก้ไข
                      </button>
                      <button
                        className="danger small"
                        type="button"
                        onClick={async () => {
                          if (
                            await onConfirm({
                              title: 'ยืนยันลบรายการเคลม',
                              message: 'ยืนยันลบรายการเคลม?',
                              danger: true,
                            })
                          ) {
                            onDeleteClaim(r.id);
                          }
                        }}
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
          <div className="empty">ยังไม่มีรายการเคลม</div>
        )}
      </div>
    </div>
  );
}

export function ReportsPage({
  db,
  onAlert,
}: {
  db: ShopDB;
  onAlert: (msg: string, title?: string) => Promise<void>;
}) {
  const [reportMode, setReportMode] = useState<ReportMode>('week');
  const [reportAnchor, setReportAnchor] = useState(dateToday());

  const range = getReportRange(reportMode, reportAnchor);
  const { start, end, days, titleSuffix } = range;
  const inRange = (r: { date: string }) => r.date >= start && r.date <= end;

  const buys = db.purchases.filter(inRange);
  const bills = db.bills.filter((b) => inRange(b) && !b.legacy);
  const claims = db.claims.filter(inRange);
  const sumBuy = buys.reduce((s, r) => s + num(r.total), 0);
  const sumSale = bills.reduce((s, r) => s + num(r.total), 0);
  const sumClaim = claims.reduce((s, r) => s + num(r.claimValue), 0);
  const sumComp = claims
    .filter((c) => c.status === 'ชดเชยแล้ว')
    .reduce((s, r) => s + num(r.claimValue), 0);
  const sumExp = (db.expenses || [])
    .filter(inRange)
    .reduce((s, r) => s + num(r.amount), 0);

  const ledger = buildLedger(db, range);
  const totalsRow = {
    open: ledger.reduce((s, r) => s + r.open, 0),
    buy: ledger.reduce((s, r) => s + r.buy, 0),
    total: ledger.reduce((s, r) => s + r.total, 0),
    dayKg: days.map((_, i) => ledger.reduce((s, r) => s + r.dayKg[i], 0)),
    waste: ledger.reduce((s, r) => s + r.waste, 0),
    remain: ledger.reduce((s, r) => s + r.remain, 0),
  };

  const jumpLabel =
    reportMode === 'day'
      ? 'วันนี้'
      : reportMode === 'week'
      ? 'วันนี้ / สัปดาห์นี้'
      : 'เดือนนี้';

  const shiftReport = (dir: number) => {
    const d = parseYMD(reportAnchor || dateToday());
    if (reportMode === 'day') d.setDate(d.getDate() + dir);
    else if (reportMode === 'week') d.setDate(d.getDate() + 7 * dir);
    else d.setMonth(d.getMonth() + dir);
    setReportAnchor(toYMD(d));
  };

  const exportLedgerCSV = async () => {
    try {
      const rows: unknown[][] = [
        ['สินค้า', 'ยกยอด', 'ซื้อเพิ่ม', 'รวม', ...days, 'ของเสีย', 'เหลือ', 'ขายออกทั้งช่วง'],
      ];
      ledger.forEach((r) =>
        rows.push([
          r.product.name,
          r.open,
          r.buy,
          r.total,
          ...r.dayKg,
          r.waste,
          r.remain,
          r.sold,
        ])
      );
      downloadCSV(rows, `ledger-${reportMode}-${start}-to-${end}.csv`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert('ส่งออกไม่สำเร็จ: ' + (e?.message || String(err)));
    }
  };

  return (
    <>
      <div className="panel no-print">
        <div className="section-head">
          <h2>รายงานสต็อกแบบสมุด</h2>
          <div className="quick-actions">
            <button
              className="secondary"
              type="button"
              onClick={exportLedgerCSV}
            >
              ส่งออก CSV
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() => window.print()}
            >
              พิมพ์
            </button>
          </div>
        </div>
        <div className="report-controls">
          <label>
            รูปแบบ
            <select
              value={reportMode}
              onChange={(e) => setReportMode(e.target.value as ReportMode)}
            >
              <option value="day">รายวัน</option>
              <option value="week">รายสัปดาห์</option>
              <option value="month">รายเดือน</option>
            </select>
          </label>
          <label>
            เลือกวันที่
            <input
              type="date"
              value={reportAnchor}
              onChange={(e) => {
                if (e.target.value) setReportAnchor(e.target.value);
              }}
            />
          </label>
          <button
            className="secondary small"
            type="button"
            onClick={() => shiftReport(-1)}
          >
            ◀
          </button>
          <button
            className="secondary small"
            type="button"
            onClick={() => setReportAnchor(dateToday())}
          >
            {jumpLabel}
          </button>
          <button
            className="secondary small"
            type="button"
            onClick={() => shiftReport(1)}
          >
            ▶
          </button>
        </div>
      </div>

      <div className="cards">
        <div className="card">
          <div className="stat-label">ยอดซื้อช่วงนี้</div>
          <div className="stat">{money(sumBuy)}</div>
        </div>
        <div className="card">
          <div className="stat-label">ยอดขายช่วงนี้</div>
          <div className="stat">{money(sumSale)}</div>
        </div>
        <div className="card">
          <div className="stat-label">ค่าใช้จ่ายอื่นๆ</div>
          <div className="stat">{money(sumExp)}</div>
        </div>
        <div className="card">
          <div className="stat-label">เคลม / ชดเชย</div>
          <div className="stat">{money(sumClaim)}</div>
          <div className="stat-sub">ชดเชยแล้ว {money(sumComp)}</div>
        </div>
      </div>

      <div className="panel">
        <div className="report-title">
          <h2>รายงานสต็อก{titleSuffix}</h2>
          <div className="range">
            {niceDate(start)}
            {start !== end ? ` ถึง ${niceDate(end)}` : ''}
          </div>
          <div className="unit-note">
            หน่วย: กก. · ช่องวัน = ขายออก (จากขึ้นรถ)
          </div>
        </div>
        <div className="table-wrap">
          <table
            className="ledger"
            style={{ minWidth: `${Math.max(900, 420 + days.length * 70)}px` }}
          >
            <thead>
              <tr>
                <th>สินค้า</th>
                <th className="num open">ยกยอด</th>
                <th className="num">ซื้อเพิ่ม</th>
                <th className="num">รวม</th>
                {days.map((d) => {
                  const dt = parseYMD(d);
                  if (reportMode === 'month') {
                    return (
                      <th key={d} className="daycol">
                        {dt.getDate()}
                        <div
                          className="muted"
                          style={{ fontWeight: 500, fontSize: '10px' }}
                        >
                          {DAY_TH[dt.getDay()]}
                        </div>
                      </th>
                    );
                  }
                  return (
                    <th key={d} className="daycol">
                      {DAY_TH[dt.getDay()]}{' '}
                      {String(dt.getDate()).padStart(2, '0')}/
                      {String(dt.getMonth() + 1).padStart(2, '0')}
                    </th>
                  );
                })}
                <th className="num waste">ของเสีย</th>
                <th className="num remain">เหลือ</th>
              </tr>
            </thead>
            <tbody>
              {ledger.length ? (
                ledger.map((r) => (
                  <tr key={r.product.id}>
                    <td>
                      <b>{r.product.name}</b>
                    </td>
                    <td className="num open">{fmtNum(r.open)}</td>
                    <td className="num">{fmtNum(r.buy)}</td>
                    <td className="num">
                      <b>{fmtNum(r.total)}</b>
                    </td>
                    {r.dayKg.map((v, idx) => (
                      <td key={days[idx]} className="daycol num">
                        {v ? fmtNum(v) : '0'}
                      </td>
                    ))}
                    <td className="num waste">{fmtNum(r.waste)}</td>
                    <td className="num remain">{fmtNum(r.remain)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={20} className="empty">
                    ยังไม่มีสินค้า
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <td>รวมทั้งหมด</td>
                <td className="num open">{fmtNum(totalsRow.open)}</td>
                <td className="num">{fmtNum(totalsRow.buy)}</td>
                <td className="num">{fmtNum(totalsRow.total)}</td>
                {totalsRow.dayKg.map((v, idx) => (
                  <td key={days[idx]} className="daycol num">
                    {fmtNum(v)}
                  </td>
                ))}
                <td className="num waste">{fmtNum(totalsRow.waste)}</td>
                <td className="num remain">{fmtNum(totalsRow.remain)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </>
  );
}

export function SalesPage({
  db,
  onAlert,
}: {
  db: ShopDB;
  onAlert: (msg: string, title?: string) => Promise<void>;
}) {
  const [salesMode, setSalesMode] = useState<ReportMode>('week');
  const [salesAnchor, setSalesAnchor] = useState(dateToday());

  const range = getReportRange(salesMode, salesAnchor);
  const { start, end, titleSuffix } = range;
  const rows = buildSalesReport(db, range);
  const sumExp = (db.expenses || [])
    .filter((r) => r.date >= start && r.date <= end)
    .reduce((s, r) => s + num(r.amount), 0);
  const sum = rows.reduce(
    (a, r) => ({
      soldKg: a.soldKg + r.soldKg,
      salesBaht: a.salesBaht + r.salesBaht,
      costBaht: a.costBaht + r.costBaht,
      profitBaht: a.profitBaht + r.profitBaht,
      billCount: a.billCount + r.billCount,
    }),
    { soldKg: 0, salesBaht: 0, costBaht: 0, profitBaht: 0, billCount: 0 }
  );
  const netProfit = sum.profitBaht - sumExp;
  const jumpLabel =
    salesMode === 'day'
      ? 'วันนี้'
      : salesMode === 'week'
      ? 'วันนี้ / สัปดาห์นี้'
      : 'เดือนนี้';
  const profitCls = (n: number) => (n >= 0 ? 'profit-pos' : 'profit-neg');

  const shiftSales = (dir: number) => {
    const d = parseYMD(salesAnchor || dateToday());
    if (salesMode === 'day') d.setDate(d.getDate() + dir);
    else if (salesMode === 'week') d.setDate(d.getDate() + 7 * dir);
    else d.setMonth(d.getMonth() + dir);
    setSalesAnchor(toYMD(d));
  };

  const exportSalesCSV = async () => {
    try {
      const out: unknown[][] = [
        [
          'สินค้า',
          'ขาย (กก.)',
          'ราคาขายเฉลี่ย/กก.',
          'ขายทั้งสิ้น',
          'ต้นทุน/กก.',
          'ต้นทุนขาย',
          'กำไร',
          'มาร์จิน %',
          'จำนวนบิล',
        ],
      ];
      rows.forEach((r) => {
        const margin =
          r.salesBaht > 0 ? ((r.profitBaht / r.salesBaht) * 100).toFixed(2) : '';
        out.push([
          r.product.name,
          r.soldKg,
          round2(r.avgSale),
          round2(r.salesBaht),
          round2(r.costPerKg),
          round2(r.costBaht),
          round2(r.profitBaht),
          margin,
          r.billCount,
        ]);
      });
      out.push([
        'รวมทั้งหมด',
        sum.soldKg,
        sum.soldKg > 0 ? round2(sum.salesBaht / sum.soldKg) : 0,
        round2(sum.salesBaht),
        '',
        round2(sum.costBaht),
        round2(sum.profitBaht),
        sum.salesBaht > 0
          ? ((sum.profitBaht / sum.salesBaht) * 100).toFixed(2)
          : '',
        sum.billCount,
      ]);
      out.push([]);
      out.push(['ค่าใช้จ่ายอื่นๆ', '', '', '', '', '', round2(sumExp)]);
      out.push(['กำไรสุทธิ', '', '', '', '', '', round2(sum.profitBaht - sumExp)]);
      downloadCSV(out, `sales-${salesMode}-${start}-to-${end}.csv`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert('ส่งออกไม่สำเร็จ: ' + (e?.message || String(err)));
    }
  };

  return (
    <>
      <div className="panel no-print">
        <div className="section-head">
          <h2>รายงานขาย / ต้นทุน / กำไร</h2>
          <div className="quick-actions">
            <button
              className="secondary"
              type="button"
              onClick={exportSalesCSV}
            >
              ส่งออก CSV
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() => window.print()}
            >
              พิมพ์
            </button>
          </div>
        </div>
        <div className="report-controls">
          <label>
            รูปแบบ
            <select
              value={salesMode}
              onChange={(e) => setSalesMode(e.target.value as ReportMode)}
            >
              <option value="day">รายวัน</option>
              <option value="week">รายสัปดาห์</option>
              <option value="month">รายเดือน</option>
            </select>
          </label>
          <label>
            เลือกวันที่
            <input
              type="date"
              value={salesAnchor}
              onChange={(e) => {
                if (e.target.value) setSalesAnchor(e.target.value);
              }}
            />
          </label>
          <button
            className="secondary small"
            type="button"
            onClick={() => shiftSales(-1)}
          >
            ◀
          </button>
          <button
            className="secondary small"
            type="button"
            onClick={() => setSalesAnchor(dateToday())}
          >
            {jumpLabel}
          </button>
          <button
            className="secondary small"
            type="button"
            onClick={() => shiftSales(1)}
          >
            ▶
          </button>
        </div>
      </div>

      <div className="cards">
        <div className="card">
          <div className="stat-label">ขายทั้งสิ้น</div>
          <div className="stat">{money(sum.salesBaht)}</div>
          <div className="stat-sub">
            {fmtNum(sum.soldKg)} กก. · {sum.billCount} บิล
          </div>
        </div>
        <div className="card">
          <div className="stat-label">ต้นทุนขาย</div>
          <div className="stat">{money(sum.costBaht)}</div>
        </div>
        <div className="card">
          <div className="stat-label">กำไรขั้นต้น</div>
          <div className={`stat ${profitCls(sum.profitBaht)}`}>
            {money(sum.profitBaht)}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">กำไรสุทธิ</div>
          <div className={`stat ${profitCls(netProfit)}`}>
            {money(netProfit)}
          </div>
          <div className="stat-sub">ค่าใช้จ่าย {money(sumExp)}</div>
        </div>
      </div>

      <div className="panel">
        <div className="report-title">
          <h2>รายงานขาย{titleSuffix}</h2>
          <div className="range">
            {niceDate(start)}
            {start !== end ? ` ถึง ${niceDate(end)}` : ''}
          </div>
        </div>
        <div className="table-wrap">
          <table className="sales-table" style={{ minWidth: '900px' }}>
            <thead>
              <tr>
                <th>สินค้า</th>
                <th className="num">ขาย (กก.)</th>
                <th className="num">ราคาขายเฉลี่ย/กก.</th>
                <th className="num">ขายทั้งสิ้น</th>
                <th className="num cost">ต้นทุน/กก.</th>
                <th className="num cost">ต้นทุนขาย</th>
                <th className="num profit">กำไร</th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((r) => {
                  const has = r.soldKg > 0 || r.salesBaht > 0;
                  return (
                    <tr
                      key={r.product.id}
                      style={has ? undefined : { opacity: 0.55 }}
                    >
                      <td>
                        <b>{r.product.name}</b>
                        <div className="muted">{r.billCount} บิล</div>
                      </td>
                      <td className="num">{fmtNum(r.soldKg)}</td>
                      <td className="num">{moneyShort(r.avgSale)}</td>
                      <td className="num">
                        <b>{moneyShort(r.salesBaht)}</b>
                      </td>
                      <td className="num cost">{moneyShort(r.costPerKg)}</td>
                      <td className="num cost">
                        <b>{moneyShort(r.costBaht)}</b>
                      </td>
                      <td className={`num profit ${profitCls(r.profitBaht)}`}>
                        <b>{moneyShort(r.profitBaht)}</b>
                        <div className="muted" style={{ fontSize: '11px' }}>
                          {r.salesBaht > 0
                            ? `${((r.profitBaht / r.salesBaht) * 100).toFixed(
                                1
                              )}%`
                            : '—'}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="empty">
                    ยังไม่มีสินค้า
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <td>รวมทั้งหมด</td>
                <td className="num">{fmtNum(sum.soldKg)}</td>
                <td className="num">
                  {sum.soldKg > 0
                    ? moneyShort(sum.salesBaht / sum.soldKg)
                    : '0.00'}
                </td>
                <td className="num">
                  <b>{moneyShort(sum.salesBaht)}</b>
                </td>
                <td className="num cost">—</td>
                <td className="num cost">
                  <b>{moneyShort(sum.costBaht)}</b>
                </td>
                <td className={`num profit ${profitCls(sum.profitBaht)}`}>
                  <b>{moneyShort(sum.profitBaht)}</b>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </>
  );
}
