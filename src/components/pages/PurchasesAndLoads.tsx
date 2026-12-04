import { useEffect, useState, type FormEvent } from 'react';
import type { LoadItem, Purchase, ShopDB } from '../../types/shop';
import {
  OPEN_LOAD_STATUSES,
  addDaysYMD,
  billedKg,
  buildBilledKgMap,
  cmpStr,
  customerName,
  dateToday,
  fmtNum,
  getOpenCarryCandidates,
  loadStatusFromBilled,
  loadTypeLabel,
  loadTypePill,
  money,
  moneyShort,
  niceDate,
  num,
  productName,
  remainingKg,
  supplierName,
  uid,
} from '../../lib/shopLogic';
import { MultiSelect } from '../MultiSelect';
import { FlowBar } from '../ShopWidgets';

export function PurchasesPage({
  db,
  onSavePurchase,
  onDeletePurchase,
  onExportCSV,
  onAlert,
  onConfirm,
}: {
  db: ShopDB;
  onSavePurchase: (item: Purchase) => void;
  onDeletePurchase: (id: string) => void;
  onExportCSV: (type: string) => void;
  onAlert: (msg: string, title?: string) => Promise<void>;
  onConfirm: (opts: { title: string; message: string; danger?: boolean }) => Promise<boolean>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingRow = editingId ? db.purchases.find((x) => x.id === editingId) || null : null;

  const [date, setDate] = useState(dateToday());
  const [productId, setProductId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [unit, setUnit] = useState('kg');
  const [qty, setQty] = useState('');
  const [unitKg, setUnitKg] = useState('');
  const [priceKg, setPriceKg] = useState('');
  const [note, setNote] = useState('');

  const [filterText, setFilterText] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterProducts, setFilterProducts] = useState<string[]>([]);
  const [filterSuppliers, setFilterSuppliers] = useState<string[]>([]);

  useEffect(() => {
    if (editingRow) {
      setDate(editingRow.date || dateToday());
      setProductId(editingRow.productId || '');
      setSupplierId(editingRow.supplierId || '');
      setUnit(editingRow.unit || 'kg');
      setQty(String(editingRow.qty ?? ''));
      setUnitKg(String(editingRow.unitKg ?? ''));
      setPriceKg(String(editingRow.priceKg ?? ''));
      setNote(editingRow.note || '');
    } else {
      setDate(dateToday());
      setProductId('');
      setSupplierId('');
      setUnit('kg');
      setQty('');
      setUnitKg('');
      setPriceKg('');
      setNote('');
    }
  }, [editingId, editingRow]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const qVal = num(qty);
    const uKg = unit === 'kg' ? 1 : num(unitKg);
    if (unit !== 'kg' && uKg <= 0) {
      await onAlert('กรุณาระบุกิโลกรัมต่อหน่วย');
      return;
    }
    const kg = qVal * uKg;
    const pKg = num(priceKg);
    onSavePurchase({
      id: editingId || uid(),
      date,
      productId,
      supplierId,
      unit,
      qty: qVal,
      unitKg: uKg,
      kg,
      priceKg: pKg,
      total: kg * pKg,
      note,
    });
    setEditingId(null);
    setQty('');
    setUnitKg('');
    setPriceKg('');
    setNote('');
  };

  const filtered = db.purchases
    .filter((r) => {
      if (filterDate && r.date !== filterDate) return false;
      if (filterProducts.length && !filterProducts.includes(r.productId)) return false;
      if (filterSuppliers.length && !filterSuppliers.includes(r.supplierId)) return false;
      return `${productName(db, r.productId)} ${supplierName(db, r.supplierId)}`
        .toLowerCase()
        .includes(filterText.toLowerCase());
    })
    .sort((a, b) => cmpStr(b.date, a.date));

  return (
    <>
      <FlowBar active="purchases" />
      <div className="grid2">
        <div className="panel">
          <h2>{editingRow ? 'แก้ไข' : 'เพิ่ม'}รายการซื้อ</h2>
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
              <label>Supplier *</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                required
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
              <label>หน่วย *</label>
              <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="kg">กิโลกรัม</option>
                <option value="sack">กระสอบ</option>
                <option value="crate">ลัง</option>
              </select>
            </div>
            <div className="field">
              <label>จำนวนหน่วย *</label>
              <input
                type="number"
                min="0.001"
                step="0.001"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>กก. ต่อกระสอบ/ลัง</label>
              <input
                type="number"
                min="0.001"
                step="0.001"
                required={unit !== 'kg'}
                value={unitKg}
                onChange={(e) => setUnitKg(e.target.value)}
              />
            </div>
            <div className="field">
              <label>ต้นทุนต่อกก. (บาท) *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={priceKg}
                onChange={(e) => setPriceKg(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>หมายเหตุ</label>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="form-actions">
              <button type="submit">บันทึกซื้อ</button>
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
              <h2>ประวัติซื้อ</h2>
              <span className="pill">{db.purchases.length} รายการ</span>
            </div>
            <div className="toolbar">
              <input
                placeholder="ค้นหาสินค้า / supplier"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
              />
              <MultiSelect
                options={db.products.map((p) => ({ value: p.id, label: p.name }))}
                selected={filterProducts}
                onChange={setFilterProducts}
                allLabel="ทุกสินค้า"
              />
              <MultiSelect
                options={db.suppliers.map((s) => ({ value: s.id, label: s.name }))}
                selected={filterSuppliers}
                onChange={setFilterSuppliers}
                allLabel="ทุก Supplier"
              />
              <button
                className="secondary"
                type="button"
                onClick={() => onExportCSV('purchases')}
              >
                ส่งออก CSV
              </button>
            </div>
            {filtered.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>วันที่</th>
                      <th>สินค้า</th>
                      <th>Supplier</th>
                      <th className="right">จำนวน</th>
                      <th className="right">ต้นทุน/กก.</th>
                      <th className="right">ยอดรวม</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => {
                      const unitLabel =
                        r.unit === 'kg' ? 'กก.' : r.unit === 'sack' ? 'กระสอบ' : 'ลัง';
                      return (
                        <tr key={r.id}>
                          <td>{niceDate(r.date)}</td>
                          <td>
                            {productName(db, r.productId)}
                            <div className="muted">{r.note || ''}</div>
                          </td>
                          <td>{supplierName(db, r.supplierId)}</td>
                          <td className="right">
                            {num(r.qty)} {unitLabel}
                            <div className="muted">= {fmtNum(r.kg)} กก.</div>
                          </td>
                          <td className="right">{moneyShort(r.priceKg)}</td>
                          <td className="right">
                            <b>{money(r.total)}</b>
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
                                    title: 'ยืนยันลบรายการซื้อ',
                                    message: 'ยืนยันลบรายการซื้อ?',
                                    danger: true,
                                  })
                                ) {
                                  onDeletePurchase(r.id);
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
              <div className="empty">ยังไม่มีรายการซื้อ</div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export function LoadsPage({
  db,
  preloadProductId,
  onClearPreloadProduct,
  onSaveLoad,
  onDeleteLoad,
  onCarryForward,
  onOpenBillModal,
  onExportCSV,
  onAlert,
  onConfirm,
}: {
  db: ShopDB;
  preloadProductId: string;
  onClearPreloadProduct: () => void;
  onSaveLoad: (item: LoadItem) => void;
  onDeleteLoad: (id: string) => void;
  onCarryForward: (ids: string[], toDate: string) => Promise<void>;
  onOpenBillModal: (loadId: string) => void;
  onExportCSV: (type: string) => void;
  onAlert: (msg: string, title?: string) => Promise<void>;
  onConfirm: (opts: { title: string; message: string; danger?: boolean }) => Promise<boolean>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingRow = editingId ? db.loads.find((x) => x.id === editingId) || null : null;

  const [date, setDate] = useState(dateToday());
  const [productId, setProductId] = useState(preloadProductId || '');
  const [kgSend, setKgSend] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [note, setNote] = useState('');

  const [carryTargetDate, setCarryTargetDate] = useState(() =>
    addDaysYMD(dateToday(), 1)
  );
  const openCandidates = getOpenCarryCandidates(db);
  const openKgSum = openCandidates.reduce((s, x) => s + x.rem, 0);
  const [carrySelected, setCarrySelected] = useState<string[]>(() =>
    openCandidates.map((x) => x.l.id)
  );
  const [carryPreviewOpen, setCarryPreviewOpen] = useState(false);

  const [filterText, setFilterText] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterStatuses, setFilterStatuses] = useState<string[]>([
    ...OPEN_LOAD_STATUSES,
  ]);
  const [filterProducts, setFilterProducts] = useState<string[]>([]);
  const [filterCustomers, setFilterCustomers] = useState<string[]>([]);

  useEffect(() => {
    setCarrySelected(getOpenCarryCandidates(db).map((x) => x.l.id));
  }, [db.loads, db.bills]);

  useEffect(() => {
    if (preloadProductId) {
      setProductId(preloadProductId);
      onClearPreloadProduct();
    }
  }, [preloadProductId, onClearPreloadProduct]);

  useEffect(() => {
    if (editingRow) {
      setDate(editingRow.date || dateToday());
      setProductId(editingRow.productId || '');
      setKgSend(String(editingRow.kg ?? ''));
      setCustomerId(editingRow.customerId || '');
      setVehicle(editingRow.vehicle || '');
      setNote(editingRow.note || '');
    } else {
      setDate(dateToday());
      if (!preloadProductId) setProductId('');
      setKgSend('');
      setCustomerId('');
      setVehicle('');
      setNote('');
    }
  }, [editingId, editingRow]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const kgVal = num(kgSend);
    if (!productId) {
      await onAlert('เลือกสินค้า');
      return;
    }
    if (kgVal <= 0) {
      await onAlert('จำนวนต้องมากกว่า 0');
      return;
    }
    if (editingRow) {
      const billed = billedKg(db, editingRow.id);
      if (kgVal + 0.0005 < billed) {
        await onAlert(`ลดน้ำหนักไม่ได้ ต่ำกว่ายอดตัดบิลแล้ว (${billed} กก.)`);
        return;
      }
      onSaveLoad({
        ...editingRow,
        date,
        productId,
        customerId,
        vehicle,
        note,
        loadType: 'ส่งลูกค้า',
        unit: 'kg',
        qty: kgVal,
        unitKg: 1,
        kg: kgVal,
      });
      setEditingId(null);
      return;
    }
    onSaveLoad({
      id: uid(),
      date,
      loadType: 'ส่งลูกค้า',
      productId,
      customerId,
      unit: 'kg',
      qty: kgVal,
      unitKg: 1,
      kg: kgVal,
      vehicle,
      note,
    });
    setKgSend('');
    setNote('');
  };

  const selectedCarryList = openCandidates.filter((x) =>
    carrySelected.includes(x.l.id)
  );
  const selectedCarrySum = selectedCarryList.reduce((s, x) => s + x.rem, 0);

  const handleConfirmCarry = async () => {
    if (!carryTargetDate) {
      await onAlert('เลือกวันที่ยกไป');
      return;
    }
    if (!selectedCarryList.length) {
      await onAlert('เลือกรายการที่ยกยอดก่อน');
      return;
    }
    const lines = selectedCarryList
      .map(
        (x) =>
          `- ${niceDate(x.l.date)} ${productName(db, x.l.productId)}: ค้าง ${fmtNum(
            x.rem
          )} กก.`
      )
      .join('\n');
    const ok1 = await onConfirm({
      title: 'ยืนยันการทำรายการยกยอดค้างตัดบิล',
      message: `ไปวันที่: ${niceDate(carryTargetDate)}\nจำนวน: ${
        selectedCarryList.length
      } รายการ\nรวม: ${fmtNum(
        selectedCarrySum
      )} กก.\n\n${lines}\n\nระบบจะลดยอดวันเดิมเหลือเท่าที่ตัดบิลแล้ว แล้วสร้างรายการวันใหม่`,
      danger: true,
    });
    if (!ok1) return;
    const ok2 = await onConfirm({
      title: 'ยืนยันอีกครั้ง',
      message: 'ยืนยันอีกครั้ง: ทำรายการยกยอดเลยหรือไม่?',
      danger: true,
    });
    if (!ok2) return;
    await onCarryForward(
      selectedCarryList.map((x) => x.l.id),
      carryTargetDate
    );
    setCarryPreviewOpen(false);
  };

  const billedMap = buildBilledKgMap(db);
  const filteredLoads = db.loads
    .filter((r) => {
      if (filterDate && r.date !== filterDate) return false;
      const billed = billedMap.get(r.id) || 0;
      if (
        filterStatuses.length &&
        !filterStatuses.includes(loadStatusFromBilled(r, billed).key)
      )
        return false;
      if (filterProducts.length && !filterProducts.includes(r.productId)) return false;
      if (filterCustomers.length && !filterCustomers.includes(r.customerId || ''))
        return false;
      return `${productName(db, r.productId)} ${loadTypeLabel(
        r.loadType
      )} ${customerName(db, r.customerId)} ${r.vehicle || ''} ${r.note || ''}`
        .toLowerCase()
        .includes(filterText.toLowerCase());
    })
    .sort((a, b) => cmpStr(b.date, a.date));

  return (
    <>
      <FlowBar active="loads" />
      <div className="notice">
        หน้านี้เปิดมาแสดง <b>คงค้างตัดบิล</b> เป็นค่าเริ่มต้น · ใช้ปุ่ม{' '}
        <b>ยืนยันยกยอดไปวันถัดไป</b> เมื่อต้องการยกยอดค้าง
      </div>

      <div className="grid2">
        <div className="panel">
          <h2>{editingRow ? 'แก้ไข' : 'บันทึก'}ขึ้นรถ (ตัดสต็อก)</h2>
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
              <label>จำนวนขึ้นรถ-ส่งลูกค้า (กก.) *</label>
              <div className="qty-card">
                <div className="hint">ตัดสต็อกทันที · รอตัดบิลกลับทีหลัง</div>
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={kgSend}
                  onChange={(e) => setKgSend(e.target.value)}
                  placeholder="0"
                  required
                />
              </div>
            </div>
            <div className="field">
              <label>ลูกค้า</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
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
              <label>ทะเบียนรถ / รอบส่ง</label>
              <input
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value)}
              />
            </div>
            <div className="field">
              <label>หมายเหตุ</label>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="form-actions">
              <button type="submit">บันทึกขึ้นรถ</button>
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
              <h2>การทำรายการ · ยกยอดค้างตัดบิล</h2>
              <span className="pill warn">
                {openCandidates.length} รายการ · {fmtNum(openKgSum)} กก.
              </span>
            </div>
            <div className="notice warn">
              ใช้เมื่อสิ้นวันยังตัดบิลไม่ครบ · ระบบจะ <b>ลดยอดขึ้นรถวันเดิม</b>{' '}
              เหลือเท่าที่ตัดบิลแล้ว แล้ว <b>สร้างรายการขึ้นรถวันถัดไป</b> = ยอดค้าง
              (สต็อกสุทธิไม่เปลี่ยน) · ต้องกดยืนยัน
            </div>
            <div className="form-grid">
              <div className="field">
                <label>วันที่ยกไป *</label>
                <input
                  type="date"
                  value={carryTargetDate}
                  onChange={(e) =>
                    setCarryTargetDate(e.target.value || addDaysYMD(dateToday(), 1))
                  }
                />
              </div>
              <div
                className="check-list"
                style={{ maxHeight: '220px', overflow: 'auto' }}
              >
                {openCandidates.length ? (
                  openCandidates.map((x) => {
                    const checked = carrySelected.includes(x.l.id);
                    return (
                      <label key={x.l.id}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCarrySelected((prev) =>
                              checked
                                ? prev.filter((id) => id !== x.l.id)
                                : [...prev, x.l.id]
                            )
                          }
                        />
                        <span>
                          <b>{niceDate(x.l.date)}</b> ·{' '}
                          {productName(db, x.l.productId)}
                          {x.l.customerId
                            ? ` · ${customerName(db, x.l.customerId)}`
                            : ''}
                          <div className="muted">
                            ขึ้นรถ {fmtNum(x.l.kg)} · ตัดแล้ว {fmtNum(x.billed)} ·{' '}
                            <b>ค้าง {fmtNum(x.rem)} กก.</b> ·{' '}
                            <span className={`pill ${x.st.cls}`}>
                              {x.st.label}
                            </span>
                            {x.l.carriedFrom ? ' · ยกมาจากก่อนหน้า' : ''}
                          </div>
                        </span>
                      </label>
                    );
                  })
                ) : (
                  <div className="empty">ไม่มียอดค้างตัดบิลให้ยก</div>
                )}
              </div>
              <div className="form-actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    setCarrySelected(openCandidates.map((x) => x.l.id))
                  }
                >
                  เลือกทั้งหมด
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setCarrySelected([])}
                >
                  ไม่เลือก
                </button>
                <button
                  type="button"
                  onClick={() => setCarryPreviewOpen(true)}
                >
                  ดูสรุปก่อนยืนยัน
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={handleConfirmCarry}
                >
                  ยืนยันยกยอดไปวันถัดไป
                </button>
              </div>
              {carryPreviewOpen && (
                <div className="muted" style={{ marginTop: '8px' }}>
                  {selectedCarryList.length ? (
                    <>
                      จะยก <b>{selectedCarryList.length}</b> รายการ รวม{' '}
                      <b>{fmtNum(selectedCarrySum)} กก.</b> ไปวันที่{' '}
                      <b>{niceDate(carryTargetDate)}</b>
                      {selectedCarryList.map((x) => (
                        <div key={x.l.id}>
                          • {niceDate(x.l.date)} {productName(db, x.l.productId)}:
                          ค้าง {fmtNum(x.rem)} → วันใหม่ {fmtNum(x.rem)} /
                          วันเดิมเหลือ {fmtNum(x.billed)}
                        </div>
                      ))}
                    </>
                  ) : (
                    <span style={{ color: 'var(--red)' }}>
                      ยังไม่ได้เลือกรายการ
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="section-head">
          <h2>ประวัติขึ้นรถ</h2>
          <div className="quick-actions">
            <span className="pill">ค่าเริ่มต้น: คงค้างตัดบิล</span>
            <span className="pill">{db.loads.length} รายการ</span>
          </div>
        </div>
        <div className="toolbar">
          <input
            placeholder="ค้นหา"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />
          <MultiSelect
            options={[
              { value: 'pending', label: 'รอตัดบิล' },
              { value: 'partial', label: 'ตัดบางส่วน' },
              { value: 'over', label: 'บิลเกิน' },
              { value: 'done', label: 'ตัดครบ' },
            ]}
            selected={filterStatuses}
            onChange={setFilterStatuses}
            allLabel="ทุกสถานะ"
          />
          <MultiSelect
            options={db.products.map((p) => ({ value: p.id, label: p.name }))}
            selected={filterProducts}
            onChange={setFilterProducts}
            allLabel="ทุกสินค้า"
          />
          <MultiSelect
            options={db.customers.map((c) => ({ value: c.id, label: c.name }))}
            selected={filterCustomers}
            onChange={setFilterCustomers}
            allLabel="ทุกลูกค้า"
          />
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
          />
          <button
            className="secondary"
            type="button"
            onClick={() => onExportCSV('loads')}
          >
            ส่งออก CSV
          </button>
        </div>

        {filteredLoads.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>วันที่</th>
                  <th>ประเภท</th>
                  <th>สินค้า</th>
                  <th className="right">ขึ้นรถ</th>
                  <th className="right">ตัดบิลแล้ว</th>
                  <th className="right">เหลือ</th>
                  <th>สถานะ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filteredLoads.map((r) => {
                  const billed = billedMap.get(r.id) || 0;
                  const rem = remainingKg(db, r, billed);
                  const st = loadStatusFromBilled(r, billed);
                  return (
                    <tr key={r.id}>
                      <td>
                        {niceDate(r.date)}
                        {r.vehicle && (
                          <div className="muted">รถ: {r.vehicle}</div>
                        )}
                        {r.carriedFrom && <div className="muted">↩ ยกยอด</div>}
                      </td>
                      <td>
                        <span className={`pill ${loadTypePill(r.loadType)}`}>
                          {loadTypeLabel(r.loadType)}
                        </span>
                        {r.customerId && (
                          <div className="muted">
                            {customerName(db, r.customerId)}
                          </div>
                        )}
                      </td>
                      <td>
                        {productName(db, r.productId)}
                        <div className="muted">{r.note || ''}</div>
                      </td>
                      <td className="right">
                        <b>{fmtNum(r.kg)}</b>
                      </td>
                      <td className="right">{fmtNum(billed)}</td>
                      <td className="right">
                        <b>{fmtNum(rem)}</b>
                      </td>
                      <td>
                        <span className={`pill ${st.cls}`}>{st.label}</span>
                      </td>
                      <td>
                        <div className="quick-actions">
                          <button
                            className="small"
                            type="button"
                            onClick={() => onOpenBillModal(r.id)}
                          >
                            ตัดบิล
                          </button>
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
                              if (db.bills.some((b) => b.loadId === r.id)) {
                                await onAlert(
                                  'ลบไม่ได้ มีบิลอ้างอิง — ลบบิลก่อน'
                                );
                                return;
                              }
                              if (
                                await onConfirm({
                                  title: 'ยืนยันลบรายการขึ้นรถ',
                                  message: 'ยืนยันลบรายการขึ้นรถ?',
                                  danger: true,
                                })
                              ) {
                                onDeleteLoad(r.id);
                              }
                            }}
                          >
                            ลบ
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            ไม่พบรายการตามตัวกรอง (ค่าเริ่มต้น = คงค้างตัดบิล)
          </div>
        )}
      </div>
    </>
  );
}
