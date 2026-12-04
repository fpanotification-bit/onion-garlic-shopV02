import { useEffect, useState, type FormEvent } from 'react';
import type { Bill, Collection, Expense, ReportMode, ShopDB } from '../../types/shop';
import {
  EXPENSE_CATS,
  PAY_METHODS,
  allocateCollectionToGroup,
  billCollectInfo,
  billDisplayNo,
  billGroupKey,
  cmpStr,
  collectableGroups,
  customerName,
  dateToday,
  downloadCSV,
  ensureBillNo,
  fmtNum,
  getBillGroup,
  getBillGroupByBillId,
  getReportRange,
  money,
  moneyShort,
  niceDate,
  num,
  parseYMD,
  productName,
  toYMD,
  totals,
  uid,
} from '../../lib/shopLogic';
import { MultiSelect } from '../MultiSelect';
import { FlowBar } from '../ShopWidgets';

export function CollectionsPage({
  db,
  initialBillId,
  initialGroupKey,
  initialEditLegacyBillId,
  onClearInitialTarget,
  onSaveCollections,
  onDeleteCollection,
  onSaveLegacyBill,
  onExportCSV,
  onAlert,
  onConfirm,
}: {
  db: ShopDB;
  initialBillId: string | null;
  initialGroupKey: string | null;
  initialEditLegacyBillId: string | null;
  onClearInitialTarget: () => void;
  onSaveCollections: (items: Collection[], replaceId?: string) => void;
  onDeleteCollection: (id: string) => void;
  onSaveLegacyBill: (bill: Bill) => void;
  onExportCSV: (type: string) => void;
  onAlert: (msg: string, title?: string) => Promise<void>;
  onConfirm: (opts: { title: string; message: string; danger?: boolean }) => Promise<boolean>;
}) {
  const t = totals(db);
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const editCol = editingColId
    ? db.collections.find((x) => x.id === editingColId) || null
    : null;

  const [selectedGroupKey, setSelectedGroupKey] = useState<string>(() => {
    if (initialGroupKey) return initialGroupKey;
    if (initialBillId) {
      const g = getBillGroupByBillId(db, initialBillId);
      return g ? g.key : '';
    }
    return '';
  });
  const [billSearch, setBillSearch] = useState('');
  const [colDate, setColDate] = useState(dateToday());
  const [colAmount, setColAmount] = useState('');
  const [colMethod, setColMethod] = useState('สด');
  const [colStatus, setColStatus] = useState('เก็บแล้ว');
  const [colNote, setColNote] = useState('');

  const [editingLegacyId, setEditingLegacyId] = useState<string | null>(
    initialEditLegacyBillId
  );
  const legacyEdit = editingLegacyId
    ? db.bills.find((x) => x.id === editingLegacyId && x.legacy) || null
    : null;
  const [legDate, setLegDate] = useState(dateToday());
  const [legBillNo, setLegBillNo] = useState('');
  const [legCustomerId, setLegCustomerId] = useState('');
  const [legProductId, setLegProductId] = useState('');
  const [legKg, setLegKg] = useState('');
  const [legTotal, setLegTotal] = useState('');
  const [legNote, setLegNote] = useState('คีย์บิลเก่า');

  const [filterText, setFilterText] = useState('');
  const [filterMethods, setFilterMethods] = useState<string[]>([]);
  const [filterStatuses, setFilterStatuses] = useState<string[]>([]);
  const [filterDate, setFilterDate] = useState('');

  const [reportMode, setReportMode] = useState<ReportMode>('week');
  const [reportAnchor, setReportAnchor] = useState(dateToday());

  useEffect(() => {
    if (initialGroupKey) {
      setSelectedGroupKey(initialGroupKey);
      const g = getBillGroup(db, initialGroupKey);
      if (g && g.info.remain > 0) setColAmount(String(g.info.remain));
      onClearInitialTarget();
    } else if (initialBillId) {
      const g = getBillGroupByBillId(db, initialBillId);
      if (g) {
        setSelectedGroupKey(g.key);
        if (g.info.remain > 0) setColAmount(String(g.info.remain));
      }
      onClearInitialTarget();
    }
  }, [initialBillId, initialGroupKey, db, onClearInitialTarget]);

  useEffect(() => {
    if (initialEditLegacyBillId) {
      setEditingLegacyId(initialEditLegacyBillId);
      onClearInitialTarget();
    }
  }, [initialEditLegacyBillId, onClearInitialTarget]);

  useEffect(() => {
    if (editCol) {
      const g = getBillGroupByBillId(db, editCol.billId);
      if (g) setSelectedGroupKey(g.key);
      setColDate(editCol.date || dateToday());
      setColAmount(String(editCol.amount ?? ''));
      setColMethod(editCol.method || 'สด');
      setColStatus(editCol.status || 'เก็บแล้ว');
      setColNote(editCol.note || '');
    }
  }, [editingColId, editCol, db]);

  useEffect(() => {
    if (legacyEdit) {
      setLegDate(legacyEdit.date || dateToday());
      setLegBillNo(legacyEdit.billNo || '');
      setLegCustomerId(legacyEdit.customerId || '');
      setLegProductId(legacyEdit.productId || '');
      setLegKg(String(legacyEdit.kg ?? ''));
      setLegTotal(String(legacyEdit.total ?? ''));
      setLegNote(legacyEdit.note || 'คีย์บิลเก่า');
    } else {
      setLegDate(dateToday());
      setLegBillNo('');
      setLegCustomerId('');
      setLegProductId('');
      setLegKg('');
      setLegTotal('');
      setLegNote('คีย์บิลเก่า');
    }
  }, [editingLegacyId, legacyEdit]);

  const selectedGroup = editCol
    ? getBillGroupByBillId(db, editCol.billId)
    : selectedGroupKey
    ? getBillGroup(db, selectedGroupKey)
    : null;

  const pendingAll = collectableGroups(db);
  const filteredPending = pendingAll.filter((g) => {
    const q = billSearch.toLowerCase().trim();
    return (
      !q ||
      `${g.billNo} ${g.customerLabel} ${g.productSummary}`
        .toLowerCase()
        .includes(q)
    );
  });
  const pickList = [...filteredPending];
  if (selectedGroup && !pickList.some((g) => g.key === selectedGroup.key)) {
    pickList.unshift(selectedGroup);
  }

  const selectGroup = (key: string) => {
    setSelectedGroupKey(key);
    const g = getBillGroup(db, key);
    if (g && !editCol) {
      setColAmount(g.info.remain > 0 ? String(g.info.remain) : '');
    }
  };

  const handleSaveCollection = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) {
      await onAlert('เลือกบิลก่อน');
      return;
    }
    const amount = num(colAmount);
    if (amount <= 0) {
      await onAlert('จำนวนเงินต้องมากกว่า 0');
      return;
    }
    const meta = {
      date: colDate,
      method: colMethod || 'สด',
      status: colStatus || 'เก็บแล้ว',
      note: colNote || '',
    };

    if (editCol) {
      const bill =
        db.bills.find((b) => b.id === editCol.billId) || selectedGroup.bills[0];
      if (!bill) return;
      ensureBillNo(bill);
      if (meta.status === 'เก็บแล้ว') {
        const info = billCollectInfo(db, bill, editCol.id);
        if (amount > info.remain + 0.009) {
          const ok = await onConfirm({
            title: 'จำนวนเงินเกินยอดค้าง',
            message: 'จำนวนเงินเกินยอดค้าง — บันทึกต่อหรือไม่?',
          });
          if (!ok) return;
        }
      }
      onSaveCollections(
        [
          {
            ...editCol,
            date: meta.date,
            billId: bill.id,
            billNo: billDisplayNo(bill),
            customerId: bill.customerId || '',
            productId: bill.productId || '',
            kg: num(bill.kg),
            amount,
            method: meta.method,
            status: meta.status,
            note: meta.note,
          },
        ],
        editCol.id
      );
      setEditingColId(null);
      setSelectedGroupKey('');
      setColAmount('');
      setColNote('');
      return;
    }

    if (meta.status === 'เก็บแล้ว' && amount > selectedGroup.info.remain + 0.009) {
      const ok = await onConfirm({
        title: 'จำนวนเงินเกินยอดค้างกลุ่ม',
        message: 'จำนวนเงินเกินยอดค้างกลุ่ม — บันทึกต่อหรือไม่?',
      });
      if (!ok) return;
    }

    if (meta.status === 'ค้างเก็บ') {
      const bill = selectedGroup.bills[0];
      onSaveCollections([
        {
          id: uid(),
          date: meta.date,
          billId: bill.id,
          billNo: billDisplayNo(bill),
          customerId: bill.customerId || '',
          productId: bill.productId || '',
          kg: num(bill.kg),
          amount,
          method: meta.method,
          status: 'ค้างเก็บ',
          note:
            meta.note ||
            (selectedGroup.lineCount > 1
              ? `กลุ่ม ${selectedGroup.billNo}`
              : ''),
        },
      ]);
    } else {
      const rows = allocateCollectionToGroup(db, selectedGroup, amount, meta);
      if (!rows.length) {
        await onAlert('ไม่มียอดค้างในกลุ่มนี้');
        return;
      }
      onSaveCollections(rows);
    }
    setSelectedGroupKey('');
    setColAmount('');
    setColNote('');
  };

  const handleSaveLegacy = async (e: FormEvent) => {
    e.preventDefault();
    const bn = legBillNo.trim();
    const tot = num(legTotal);
    if (!bn) {
      await onAlert('กรุณาระบุเลขที่บิล');
      return;
    }
    if (tot <= 0) {
      await onAlert('ยอดบิลต้องมากกว่า 0');
      return;
    }
    const obj: Bill = {
      id: editingLegacyId || uid(),
      loadId: '',
      legacy: true,
      date: legDate,
      billNo: bn,
      productId: legProductId || '',
      customerId: legCustomerId || '',
      kg: num(legKg),
      priceKg: 0,
      total: tot,
      note: legNote || 'คีย์บิลเก่า',
    };
    onSaveLegacyBill(obj);
    setEditingLegacyId(null);
    setSelectedGroupKey(billGroupKey(obj));
    setColAmount(String(obj.total));
  };

  const filteredCollections = db.collections
    .filter((c) => {
      if (filterDate && c.date !== filterDate) return false;
      if (filterMethods.length && !filterMethods.includes(c.method))
        return false;
      if (filterStatuses.length && !filterStatuses.includes(c.status))
        return false;
      return `${c.billNo || ''} ${customerName(db, c.customerId)} ${productName(
        db,
        c.productId
      )} ${c.note || ''}`
        .toLowerCase()
        .includes(filterText.toLowerCase());
    })
    .sort(
      (a, b) => cmpStr(b.date, a.date) || cmpStr(b.id, a.id)
    );

  const sumAll = filteredCollections.reduce((s, c) => s + num(c.amount), 0);
  const sumDone = filteredCollections
    .filter((c) => c.status === 'เก็บแล้ว')
    .reduce((s, c) => s + num(c.amount), 0);
  const sumPending = filteredCollections
    .filter((c) => c.status !== 'เก็บแล้ว')
    .reduce((s, c) => s + num(c.amount), 0);
  const byMethodSummary = PAY_METHODS.map((m) => ({
    m,
    amount: filteredCollections
      .filter((c) => c.method === m)
      .reduce((s, c) => s + num(c.amount), 0),
  })).filter((x) => x.amount > 0);

  const range = getReportRange(reportMode, reportAnchor);
  const colsInRange = db.collections.filter(
    (c) => c.date >= range.start && c.date <= range.end && c.status === 'เก็บแล้ว'
  );
  const byMethodRange = PAY_METHODS.map((m) => ({
    m,
    amount: colsInRange
      .filter((c) => c.method === m)
      .reduce((s, c) => s + num(c.amount), 0),
  }));
  const rangeGot = colsInRange.reduce((s, c) => s + num(c.amount), 0);
  const pendingAllAmount = pendingAll.reduce(
    (s, g) => s + Math.max(0, g.info.remain),
    0
  );

  const shiftReport = (dir: number) => {
    const d = parseYMD(reportAnchor || dateToday());
    if (reportMode === 'day') d.setDate(d.getDate() + dir);
    else if (reportMode === 'week') d.setDate(d.getDate() + 7 * dir);
    else d.setMonth(d.getMonth() + dir);
    setReportAnchor(toYMD(d));
  };

  const exportCollectReportCSV = async () => {
    try {
      const cols = db.collections.filter(
        (c) => c.date >= range.start && c.date <= range.end
      );
      const rows: unknown[][] = [
        [
          'วันที่',
          'เลขที่บิล',
          'ลูกค้า',
          'สินค้า',
          'กก.',
          'จำนวนเงิน',
          'วิธี',
          'สถานะ',
          'หมายเหตุ',
        ],
        ...cols.map((c) => [
          c.date,
          c.billNo,
          customerName(db, c.customerId),
          productName(db, c.productId),
          c.kg,
          c.amount,
          c.method,
          c.status,
          c.note,
        ]),
      ];
      rows.push([]);
      rows.push(['--- บิลคงค้างปัจจุบัน ---']);
      rows.push([
        'เลขที่บิล',
        'วันที่บิล',
        'ลูกค้า',
        'จำนวนรายการ',
        'ยอดรวม',
        'เก็บแล้ว',
        'ค้าง',
        'สถานะ',
        'รายละเอียด',
      ]);
      pendingAll.forEach((g) =>
        rows.push([
          g.billNo,
          g.date,
          g.customerLabel,
          g.lineCount,
          g.info.total,
          g.info.got,
          g.info.remain,
          g.info.label,
          g.productSummary,
        ])
      );
      downloadCSV(
        rows,
        `collections-${reportMode}-${range.start}-to-${range.end}.csv`
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      await onAlert('ส่งออกไม่สำเร็จ: ' + (e?.message || String(err)));
    }
  };

  return (
    <>
      <FlowBar active="collections" />
      <div className="notice">
        เลือก <b>เลขที่บิล</b> แล้วบันทึกการเก็บเงิน ·
        ยอดรวมด้านล่างประวัติจะเปลี่ยนตามตัวกรอง
      </div>

      <div className="cards">
        <div className="card">
          <div className="stat-label">เก็บแล้วสะสม</div>
          <div className="stat">{money(t.collected)}</div>
        </div>
        <div className="card">
          <div className="stat-label">ค้างเก็บ</div>
          <div className="stat">{money(t.pendingCollect)}</div>
          <div className="stat-sub">{t.pendingCollectCount} กลุ่มบิล</div>
        </div>
        <div className="card">
          <div className="stat-label">ยอดตัดบิล</div>
          <div className="stat">{money(t.billSales)}</div>
        </div>
        <div className="card">
          <div className="stat-label">รายการเก็บเงิน</div>
          <div className="stat">{db.collections.length}</div>
        </div>
      </div>

      <div className="grid2">
        <div className="panel">
          <h2>{editCol ? 'แก้ไข' : 'บันทึก'}เก็บเงิน</h2>
          <form className="form-grid" onSubmit={handleSaveCollection}>
            {pendingAll.length || selectedGroup ? (
              <div className="field">
                <label>ค้นหา / เลือกบิล</label>
                <input
                  placeholder="พิมพ์เลขที่บิล หรือชื่อลูกค้า"
                  value={billSearch}
                  onChange={(e) => setBillSearch(e.target.value)}
                />
                <div
                  style={{
                    maxHeight: '260px',
                    overflow: 'auto',
                    marginTop: '8px',
                  }}
                >
                  {pickList.length ? (
                    pickList.map((g) => (
                      <div
                        key={g.key}
                        className={`bill-pick ${
                          selectedGroup?.key === g.key ? 'active' : ''
                        }`}
                        onClick={() => selectGroup(g.key)}
                      >
                        <div className="row">
                          <div>
                            <b>{g.billNo}</b> · {niceDate(g.date)}
                            {g.lineCount > 1 && (
                              <>
                                {' · '}
                                <span className="pill blue">
                                  {g.lineCount} รายการ
                                </span>
                              </>
                            )}
                            {g.legacy && (
                              <>
                                {' · '}
                                <span className="pill warn">เก่า</span>
                              </>
                            )}
                            <div className="muted">{g.productSummary}</div>
                            <div className="muted">{g.customerLabel}</div>
                          </div>
                          <div className="right">
                            <b>{moneyShort(g.info.remain)}</b>
                            <div className="muted">
                              จาก {moneyShort(g.info.total)}
                            </div>
                            <span className={`pill ${g.info.cls}`}>
                              {g.info.label}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="muted">ไม่พบบิล</div>
                  )}
                </div>
              </div>
            ) : (
              <div className="empty">ไม่มีบิลค้างเก็บ</div>
            )}

            <div>
              {selectedGroup ? (
                <div className="notice">
                  <b>เลขที่บิล:</b> {selectedGroup.billNo} ·{' '}
                  {niceDate(selectedGroup.date)}
                  {selectedGroup.lineCount > 1 && (
                    <>
                      {' · '}
                      <span className="pill blue">
                        รวม {selectedGroup.lineCount} รายการ
                      </span>
                    </>
                  )}
                  {selectedGroup.legacy && (
                    <>
                      {' · '}
                      <span className="pill warn">บิลค้างเก่า</span>
                    </>
                  )}
                  <br />
                  ลูกค้า: <b>{selectedGroup.customerLabel}</b>
                  <br />
                  ยอดรวม <b>{money(selectedGroup.info.total)}</b> · เก็บแล้ว{' '}
                  <b>{money(selectedGroup.info.got)}</b> · ค้าง{' '}
                  <b>{money(Math.max(0, selectedGroup.info.remain))}</b>
                  <span
                    className={`pill ${selectedGroup.info.cls}`}
                    style={{ marginLeft: '6px' }}
                  >
                    {selectedGroup.info.label}
                  </span>
                  {selectedGroup.lineCount > 1 && (
                    <div className="bill-lines">
                      {selectedGroup.lines.map((x) => {
                        const name = x.b.productId
                          ? productName(db, x.b.productId)
                          : x.b.legacy
                          ? 'บิลเก่า'
                          : '—';
                        return (
                          <div key={x.b.id}>
                            <span>
                              {name} · {fmtNum(x.b.kg)} กก.
                            </span>
                            <span>
                              ค้าง {moneyShort(Math.max(0, x.info.remain))} /{' '}
                              {moneyShort(x.info.total)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="notice warn">ยังไม่ได้เลือกบิล</div>
              )}
            </div>

            <div className="field">
              <label>วันที่เก็บ *</label>
              <input
                type="date"
                value={colDate}
                onChange={(e) => setColDate(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>จำนวนเงินที่เก็บ (บาท) *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={colAmount}
                onChange={(e) => setColAmount(e.target.value)}
                required
              />
              <div className="muted" style={{ marginTop: '4px' }}>
                หลายรายการในกลุ่ม — กระจายยอดอัตโนมัติ (FIFO)
              </div>
            </div>
            <div className="field">
              <label>วิธีรับเงิน *</label>
              <select
                value={colMethod}
                onChange={(e) => setColMethod(e.target.value)}
                required
              >
                {PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>สถานะ</label>
              <select
                value={colStatus}
                onChange={(e) => setColStatus(e.target.value)}
              >
                <option value="เก็บแล้ว">เก็บแล้ว</option>
                <option value="ค้างเก็บ">ค้างเก็บ (จดไว้ก่อน)</option>
              </select>
            </div>
            <div className="field">
              <label>หมายเหตุ</label>
              <textarea
                value={colNote}
                onChange={(e) => setColNote(e.target.value)}
              />
            </div>
            <div className="form-actions">
              <button type="submit">บันทึกเก็บเงิน</button>
              {editCol && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setEditingColId(null);
                    setSelectedGroupKey('');
                    setColAmount('');
                    setColNote('');
                  }}
                >
                  ยกเลิก
                </button>
              )}
              <button
                type="button"
                className="secondary"
                onClick={async () => {
                  if (!selectedGroup) {
                    await onAlert('เลือกบิลก่อน');
                    return;
                  }
                  setColAmount(String(Math.max(0, selectedGroup.info.remain)));
                }}
              >
                ใส่ยอดค้างทั้งหมด
              </button>
            </div>
          </form>
        </div>

        <div>
          <div className="panel">
            <div className="section-head">
              <h2>ประวัติเก็บเงิน</h2>
              <div className="quick-actions">
                <span className="pill">{db.collections.length} รายการ</span>
                <button
                  className="secondary small"
                  type="button"
                  onClick={() => onExportCSV('collections')}
                >
                  ส่งออก CSV
                </button>
              </div>
            </div>
            <div className="toolbar">
              <input
                placeholder="ค้นหาเลขบิล / ลูกค้า"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
              <MultiSelect
                options={PAY_METHODS.map((m) => ({ value: m, label: m }))}
                selected={filterMethods}
                onChange={setFilterMethods}
                allLabel="ทุกวิธี"
              />
              <MultiSelect
                options={[
                  { value: 'เก็บแล้ว', label: 'เก็บแล้ว' },
                  { value: 'ค้างเก็บ', label: 'ค้างเก็บ' },
                ]}
                selected={filterStatuses}
                onChange={setFilterStatuses}
                allLabel="ทุกสถานะ"
              />
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
              />
            </div>
            {filteredCollections.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>วันที่เก็บ</th>
                      <th>เลขที่บิล</th>
                      <th>ลูกค้า</th>
                      <th className="right">จำนวน</th>
                      <th>วิธี</th>
                      <th>สถานะ</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCollections.map((c) => {
                      const bill = db.bills.find((b) => b.id === c.billId);
                      return (
                        <tr key={c.id}>
                          <td>{niceDate(c.date)}</td>
                          <td>
                            <b>{c.billNo || billDisplayNo(bill)}</b>
                            <div className="muted">
                              {c.productId
                                ? productName(db, c.productId)
                                : '—'}{' '}
                              · {fmtNum(c.kg || bill?.kg)} กก.
                            </div>
                            {c.note && <div className="muted">{c.note}</div>}
                          </td>
                          <td>
                            {customerName(db, c.customerId || bill?.customerId)}
                          </td>
                          <td className="right">
                            <b>{money(c.amount)}</b>
                          </td>
                          <td>
                            <span className="pill blue">{c.method}</span>
                          </td>
                          <td>
                            <span
                              className={`pill ${
                                c.status === 'เก็บแล้ว' ? '' : 'warn'
                              }`}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td className="quick-actions">
                            <button
                              className="secondary small"
                              type="button"
                              onClick={() => setEditingColId(c.id)}
                            >
                              แก้ไข
                            </button>
                            <button
                              className="danger small"
                              type="button"
                              onClick={async () => {
                                if (
                                  await onConfirm({
                                    title: 'ยืนยันลบรายการเก็บเงิน',
                                    message: 'ยืนยันลบรายการเก็บเงิน?',
                                    danger: true,
                                  })
                                ) {
                                  onDeleteCollection(c.id);
                                }
                              }}
                            >
                              ลบ
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty">ยังไม่มีรายการเก็บเงิน</div>
            )}

            <div className="filter-sum">
              <div className="fs-item">
                <div className="fs-label">จำนวนรายการ (ตามตัวกรอง)</div>
                <div className="fs-val">{filteredCollections.length}</div>
              </div>
              <div className="fs-item">
                <div className="fs-label">รวมจำนวนเงิน</div>
                <div className="fs-val">{money(sumAll)}</div>
              </div>
              <div className="fs-item">
                <div className="fs-label">เฉพาะสถานะเก็บแล้ว</div>
                <div className="fs-val" style={{ color: 'var(--green)' }}>
                  {money(sumDone)}
                </div>
              </div>
              <div className="fs-item">
                <div className="fs-label">สถานะค้างเก็บ (จดไว้)</div>
                <div className="fs-val" style={{ color: 'var(--amber)' }}>
                  {money(sumPending)}
                </div>
              </div>
              {byMethodSummary.length > 0 && (
                <div className="fs-item" style={{ flex: 1, minWidth: '180px' }}>
                  <div className="fs-label">แยกตามวิธีรับเงิน</div>
                  <div
                    className="fs-val"
                    style={{ fontSize: '14px', fontWeight: 650 }}
                  >
                    {byMethodSummary
                      .map((x) => `${x.m} ${moneyShort(x.amount)}`)
                      .join(' · ')}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid2">
        <div className="panel">
          <h2>{legacyEdit ? 'แก้ไข' : 'คีย์'}บิลค้างเก่า</h2>
          <div className="notice warn">
            สำหรับบิลเก่าที่ยังค้างเก็บ ไม่อ้างอิงการขึ้นรถ
          </div>
          <form className="form-grid" onSubmit={handleSaveLegacy}>
            <div className="field">
              <label>วันที่บิล *</label>
              <input
                type="date"
                value={legDate}
                onChange={(e) => setLegDate(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>เลขที่บิล *</label>
              <input
                value={legBillNo}
                onChange={(e) => setLegBillNo(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>ลูกค้า</label>
              <select
                value={legCustomerId}
                onChange={(e) => setLegCustomerId(e.target.value)}
              >
                <option value="">ไม่ระบุ</option>
                {db.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>สินค้า (ถ้ามี)</label>
              <select
                value={legProductId}
                onChange={(e) => setLegProductId(e.target.value)}
              >
                <option value="">ไม่ระบุ</option>
                {db.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>น้ำหนัก (กก.)</label>
              <input
                type="number"
                min="0"
                step="0.001"
                value={legKg}
                onChange={(e) => setLegKg(e.target.value)}
              />
            </div>
            <div className="field">
              <label>ยอดบิลค้าง (บาท) *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={legTotal}
                onChange={(e) => setLegTotal(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>หมายเหตุ</label>
              <textarea
                value={legNote}
                onChange={(e) => setLegNote(e.target.value)}
              />
            </div>
            <div className="form-actions">
              <button type="submit">
                {legacyEdit ? 'บันทึกแก้ไข' : 'เพิ่มบิลค้างเก่า'}
              </button>
              {legacyEdit && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setEditingLegacyId(null)}
                >
                  ยกเลิก
                </button>
              )}
            </div>
          </form>
        </div>
        <div></div>
      </div>

      <div className="panel">
        <div className="section-head">
          <h2>รายงานเก็บเงิน</h2>
          <div className="quick-actions no-print">
            <button
              className="secondary small"
              type="button"
              onClick={exportCollectReportCSV}
            >
              ส่งออก CSV ช่วงนี้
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
        <div className="report-controls no-print">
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
            วันนี้
          </button>
          <button
            className="secondary small"
            type="button"
            onClick={() => shiftReport(1)}
          >
            ▶
          </button>
        </div>
        <div className="report-title">
          <div className="range">
            {niceDate(range.start)}
            {range.start !== range.end ? ` ถึง ${niceDate(range.end)}` : ''}
          </div>
        </div>
        <div className="cards" style={{ marginTop: '8px' }}>
          <div className="card">
            <div className="stat-label">เก็บได้ช่วงนี้</div>
            <div className="stat" style={{ fontSize: '22px' }}>
              {money(rangeGot)}
            </div>
            <div className="stat-sub">{colsInRange.length} รายการ</div>
          </div>
          <div className="card">
            <div className="stat-label">ค้างเก็บทั้งหมด</div>
            <div
              className="stat"
              style={{ fontSize: '22px', color: 'var(--amber)' }}
            >
              {money(pendingAllAmount)}
            </div>
          </div>
          <div className="card">
            <div className="stat-label">สด</div>
            <div className="stat" style={{ fontSize: '20px' }}>
              {money(byMethodRange.find((x) => x.m === 'สด')?.amount || 0)}
            </div>
          </div>
          <div className="card">
            <div className="stat-label">โอน / เช็ค</div>
            <div className="stat" style={{ fontSize: '20px' }}>
              {money(
                (byMethodRange.find((x) => x.m === 'โอน')?.amount || 0) +
                  (byMethodRange.find((x) => x.m === 'เช็ค')?.amount || 0)
              )}
            </div>
          </div>
        </div>

        {pendingAll.length ? (
          <>
            <div className="section-head" style={{ marginTop: '8px' }}>
              <h2 style={{ fontSize: '16px', margin: 0 }}>บิลคงค้าง</h2>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>เลขที่บิล</th>
                    <th>วันที่บิล</th>
                    <th>ลูกค้า</th>
                    <th>รายการ</th>
                    <th className="right">ยอดรวม</th>
                    <th className="right">เก็บแล้ว</th>
                    <th className="right">ค้าง</th>
                    <th>สถานะ</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {pendingAll.map((g) => (
                    <tr key={g.key}>
                      <td>
                        <b>{g.billNo}</b>
                        {g.legacy && <div className="muted">เก่า</div>}
                      </td>
                      <td>{niceDate(g.date)}</td>
                      <td>{g.customerLabel}</td>
                      <td className="muted">{g.productSummary}</td>
                      <td className="right">{moneyShort(g.info.total)}</td>
                      <td className="right">{moneyShort(g.info.got)}</td>
                      <td className="right">
                        <b>{moneyShort(g.info.remain)}</b>
                      </td>
                      <td>
                        <span className={`pill ${g.info.cls}`}>
                          {g.info.label}
                        </span>
                      </td>
                      <td>
                        <button
                          className="small"
                          type="button"
                          onClick={() => {
                            selectGroup(g.key);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                        >
                          เลือก
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={6}>รวมค้าง</td>
                    <td className="right">
                      <b>{moneyShort(pendingAllAmount)}</b>
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        ) : (
          <div className="empty">ไม่มีบิลค้างเก็บ 🎉</div>
        )}
      </div>
    </>
  );
}

export function ExpensesPage({
  db,
  onSaveExpense,
  onDeleteExpense,
  onExportCSV,
  onAlert,
  onConfirm,
}: {
  db: ShopDB;
  onSaveExpense: (item: Expense) => void;
  onDeleteExpense: (id: string) => void;
  onExportCSV: (type: string) => void;
  onAlert: (msg: string, title?: string) => Promise<void>;
  onConfirm: (opts: { title: string; message: string; danger?: boolean }) => Promise<boolean>;
}) {
  const list = db.expenses || [];
  const sumAll = list.reduce((s, x) => s + num(x.amount), 0);

  const [editingId, setEditingId] = useState<string | null>(null);
  const editingRow = editingId ? list.find((x) => x.id === editingId) || null : null;

  const [date, setDate] = useState(dateToday());
  const [category, setCategory] = useState(EXPENSE_CATS[0]);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const [filterText, setFilterText] = useState('');
  const [filterCats, setFilterCats] = useState<string[]>([]);
  const [filterDate, setFilterDate] = useState('');

  useEffect(() => {
    if (editingRow) {
      setDate(editingRow.date || dateToday());
      setCategory(editingRow.category || EXPENSE_CATS[0]);
      setAmount(String(editingRow.amount ?? ''));
      setNote(editingRow.note || '');
    } else {
      setDate(dateToday());
      setCategory(EXPENSE_CATS[0]);
      setAmount('');
      setNote('');
    }
  }, [editingId, editingRow]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amt = num(amount);
    if (amt <= 0) {
      await onAlert('จำนวนเงินต้องมากกว่า 0');
      return;
    }
    onSaveExpense({
      id: editingId || uid(),
      date,
      category: category || 'อื่นๆ',
      amount: amt,
      note,
    });
    setEditingId(null);
    setAmount('');
    setNote('');
  };

  const filtered = list
    .filter((r) => {
      if (filterDate && r.date !== filterDate) return false;
      if (filterCats.length && !filterCats.includes(r.category)) return false;
      return `${r.category} ${r.note || ''}`
        .toLowerCase()
        .includes(filterText.toLowerCase());
    })
    .sort((a, b) => cmpStr(b.date, a.date));

  return (
    <>
      <div className="notice">
        บันทึกค่าใช้จ่ายนอกเหนือต้นทุนซื้อสินค้า · ตัวกรอง multi-select
      </div>
      <div className="cards">
        <div className="card">
          <div className="stat-label">ค่าใช้จ่ายสะสม</div>
          <div className="stat">{money(sumAll)}</div>
        </div>
        <div className="card">
          <div className="stat-label">จำนวนรายการ</div>
          <div className="stat">{list.length}</div>
        </div>
        <div className="card">
          <div className="stat-label">วันนี้</div>
          <div className="stat">
            {money(
              list
                .filter((x) => x.date === dateToday())
                .reduce((s, x) => s + num(x.amount), 0)
            )}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">เดือนนี้</div>
          <div className="stat">
            {money(
              list
                .filter((x) => String(x.date || '').startsWith(dateToday().slice(0, 7)))
                .reduce((s, x) => s + num(x.amount), 0)
            )}
          </div>
        </div>
      </div>

      <div className="grid2">
        <div className="panel">
          <h2>{editingRow ? 'แก้ไข' : 'เพิ่ม'}ค่าใช้จ่าย</h2>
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
              <label>หมวด *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
              >
                {EXPENSE_CATS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>จำนวนเงิน (บาท) *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>หมายเหตุ</label>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="form-actions">
              <button type="submit">บันทึกค่าใช้จ่าย</button>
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

        <div>
          <div className="panel">
            <div className="section-head">
              <h2>รายการค่าใช้จ่าย</h2>
              <div className="quick-actions">
                <span className="pill">
                  {list.length} รายการ · รวม {money(sumAll)}
                </span>
                <button
                  className="secondary small"
                  type="button"
                  onClick={() => onExportCSV('expenses')}
                >
                  ส่งออก CSV
                </button>
              </div>
            </div>
            <div className="toolbar">
              <input
                placeholder="ค้นหาหมวด / หมายเหตุ"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
              <MultiSelect
                options={EXPENSE_CATS.map((c) => ({ value: c, label: c }))}
                selected={filterCats}
                onChange={setFilterCats}
                allLabel="ทุกหมวด"
              />
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
              />
            </div>
            {filtered.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>วันที่</th>
                      <th>หมวด</th>
                      <th className="right">จำนวน</th>
                      <th>หมายเหตุ</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => (
                      <tr key={r.id}>
                        <td>{niceDate(r.date)}</td>
                        <td>
                          <span className="pill blue">{r.category}</span>
                        </td>
                        <td className="right">
                          <b>{money(r.amount)}</b>
                        </td>
                        <td>{r.note || ''}</td>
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
                                  title: 'ยืนยันลบรายการค่าใช้จ่าย',
                                  message: 'ยืนยันลบรายการค่าใช้จ่าย?',
                                  danger: true,
                                })
                              ) {
                                onDeleteExpense(r.id);
                              }
                            }}
                          >
                            ลบ
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>รวม</td>
                      <td className="right">
                        <b>
                          {money(
                            filtered.reduce((s, x) => s + num(x.amount), 0)
                          )}
                        </b>
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <div className="empty">ยังไม่มีค่าใช้จ่าย</div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
