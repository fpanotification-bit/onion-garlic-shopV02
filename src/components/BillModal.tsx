import { useState, type FormEvent } from 'react';
import type { Bill, LoadItem, ShopDB } from '../types/shop';
import {
  billedKg,
  dateToday,
  fmtNum,
  num,
  productName,
  remainingKg,
  uid,
} from '../lib/shopLogic';

interface BillModalProps {
  db: ShopDB;
  load: LoadItem;
  editingBill: Bill | null;
  onSave: (bill: Bill) => void;
  onClose: () => void;
  onAlert: (msg: string, title?: string) => void;
}

export function BillModal({
  db,
  load,
  editingBill,
  onSave,
  onClose,
  onAlert,
}: BillModalProps) {
  const rem =
    remainingKg(db, load) +
    (editingBill && editingBill.loadId === load.id ? num(editingBill.kg) : 0);

  const [date, setDate] = useState(editingBill?.date || dateToday());
  const [billNo, setBillNo] = useState(editingBill?.billNo || '');
  const [customerId, setCustomerId] = useState(
    editingBill?.customerId || load.customerId || ''
  );
  const [kg, setKg] = useState(
    editingBill?.kg != null ? String(editingBill.kg) : rem > 0 ? String(rem) : ''
  );
  const [priceKg, setPriceKg] = useState(
    editingBill?.priceKg != null ? String(editingBill.priceKg) : ''
  );
  const [note, setNote] = useState(editingBill?.note || '');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const kgVal = num(kg);
    const priceVal = num(priceKg);
    if (kgVal <= 0) {
      onAlert('น้ำหนักต้องมากกว่า 0');
      return;
    }
    const cleanBillNo = billNo.trim();
    if (!cleanBillNo) {
      onAlert('กรุณาระบุเลขที่บิล');
      return;
    }
    onSave({
      id: editingBill?.id || uid(),
      loadId: load.id,
      legacy: false,
      date,
      billNo: cleanBillNo,
      productId: load.productId,
      customerId: customerId || load.customerId || '',
      kg: kgVal,
      priceKg: priceVal,
      total: kgVal * priceVal,
      note,
    });
  };

  return (
    <div
      className="modal-back"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal">
        <h3>
          {editingBill ? 'แก้ไขบิล' : 'ตัดบิลกลับ'} · {productName(db, load.productId)}
        </h3>
        <div className="notice">
          ขึ้นรถ <b>{fmtNum(load.kg)}</b> · ตัดแล้ว{' '}
          <b>{fmtNum(billedKg(db, load.id))}</b> · เหลือ{' '}
          <b>{fmtNum(remainingKg(db, load))}</b> กก.
        </div>
        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label>วันที่บิล *</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>เลขที่บิล *</label>
            <input
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              placeholder="เช่น B-001"
              required
            />
            <div className="muted" style={{ marginTop: '4px' }}>
              เลขเดียวกันวันเดียวกันจะรวมยอดตั้งเก็บเงิน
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
            <label>น้ำหนักตามบิล (กก.) *</label>
            <input
              type="number"
              min="0.001"
              step="0.001"
              value={kg}
              onChange={(e) => setKg(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>ราคาขายต่อกก. *</label>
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
            <button type="submit">บันทึกตัดบิล</button>
            <button type="button" className="secondary" onClick={onClose}>
              ปิด
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
