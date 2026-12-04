import type { PageId } from '../types/shop';
import type { StorageInfo } from '../lib/shopLogic';

export function FlowBar({ active }: { active: string }) {
  const steps: { id: PageId; n: number; t: string }[] = [
    { id: 'purchases', n: 1, t: 'บันทึกซื้อ' },
    { id: 'stock', n: 2, t: 'ดูสต็อก' },
    { id: 'loads', n: 3, t: 'ขึ้นรถ ตัดสต็อก' },
    { id: 'billing', n: 4, t: 'ตัดบิลกลับ' },
    { id: 'collections', n: 5, t: 'เก็บเงิน' },
  ];
  return (
    <div className="flow">
      {steps.map((s) => (
        <span key={s.id} className={`step ${s.id === active ? 'active' : ''}`}>
          <b>{s.n}.</b>
          {s.t}
        </span>
      ))}
    </div>
  );
}

export function StorageBanner({ info }: { info: StorageInfo | null }) {
  if (!info) return null;
  if (info.level === 'bad') {
    return (
      <div className="notice bad">
        <b>พื้นที่ใกล้เต็มมาก ({(info.ratio * 100).toFixed(0)}%)</b> — ควรสำรอง JSON
        แล้วล้างข้อมูลเก่าหรือ Reset ทันที
      </div>
    );
  }
  if (info.level === 'warn') {
    return (
      <div className="notice warn">
        <b>พื้นที่ใช้งานสูง ({(info.ratio * 100).toFixed(0)}%)</b> — แนะนำสำรอง JSON
        และลบประวัติเก่าที่ไม่ใช้
      </div>
    );
  }
  return null;
}
