import type { PageId, ShopDB } from '../../types/shop';
import {
  buildBilledKgMap,
  cmpStr,
  collectableGroups,
  customerName,
  dateToday,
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
  totals,
  type StorageInfo,
} from '../../lib/shopLogic';
import { FlowBar, StorageBanner } from '../ShopWidgets';

export function StockTable({
  db,
  compact = false,
  onGoLoadFromStock,
}: {
  db: ShopDB;
  compact?: boolean;
  onGoLoadFromStock: (productId: string) => void;
}) {
  const t = totals(db);
  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>สินค้า</th>
              <th className="right">คงเหลือ (กก.)</th>
              <th className="right">เทียบหน่วย*</th>
              <th>สถานะ</th>
              <th>ไปยัง</th>
            </tr>
          </thead>
          <tbody>
            {db.products.length ? (
              db.products.map((p) => {
                const kg = t.stock[p.id] || 0;
                return (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td className="right">
                      <b>{fmtNum(kg)}</b>
                    </td>
                    <td className="right">
                      {p.unitKg ? `${fmtNum(kg / p.unitKg)} หน่วย` : '—'}
                    </td>
                    <td>
                      {kg < 0 ? (
                        <span className="pill bad">ติดลบ</span>
                      ) : kg === 0 ? (
                        <span className="pill warn">หมด</span>
                      ) : (
                        <span className="pill">มีสินค้า</span>
                      )}
                    </td>
                    <td>
                      <button
                        className="small"
                        type="button"
                        onClick={() => onGoLoadFromStock(p.id)}
                      >
                        ไปขึ้นรถ (ตัดสต็อก)
                      </button>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={5} className="empty">
                  ยังไม่มีสินค้า
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {compact && (
        <div className="muted" style={{ marginTop: '8px' }}>
          * กก./หน่วยจากตั้งค่า · สต็อก = ซื้อ − ขึ้นรถ − เคลมที่ตัด
        </div>
      )}
    </>
  );
}

export function DashboardPage({
  db,
  storageInfo,
  onSetPage,
  onOpenBillModal,
  onGoCollectGroup,
  onGoLoadFromStock,
}: {
  db: ShopDB;
  storageInfo: StorageInfo | null;
  onSetPage: (p: PageId) => void;
  onOpenBillModal: (loadId: string) => void;
  onGoCollectGroup: (groupKey: string) => void;
  onGoLoadFromStock: (productId: string) => void;
}) {
  const t = totals(db);
  const today = dateToday();
  const loadToday = db.loads.filter((x) => x.date === today);
  const expToday = (db.expenses || []).filter((x) => x.date === today);
  const billedMap = buildBilledKgMap(db);
  const open = db.loads
    .map((l) => {
      const billed = billedMap.get(l.id) || 0;
      return {
        l,
        billed,
        rem: remainingKg(db, l, billed),
        st: loadStatusFromBilled(l, billed),
      };
    })
    .filter((x) => x.rem > 0.0005 || x.st.key === 'over')
    .sort((a, b) => cmpStr(a.l.date, b.l.date));
  const pendingGroups = collectableGroups(db).slice(0, 8);

  return (
    <>
      <div className="notice">
        ลำดับงาน: <b>ซื้อเข้า</b> → ดูสต็อก → <b>ขึ้นรถ</b> → ตัดบิลกลับ →{' '}
        <b>เก็บเงิน</b> · เลขบิลเดียวกันวันเดียวกัน <b>รวมยอดตั้งเก็บ</b>
      </div>
      <FlowBar active="dashboard" />
      <StorageBanner info={storageInfo} />
      <div className="cards">
        <div className="card">
          <div className="stat-label">ยอดซื้อสะสม</div>
          <div className="stat">{money(t.purchase)}</div>
          <div className="stat-sub">{db.purchases.length} รายการ</div>
        </div>
        <div className="card">
          <div className="stat-label">ยอดตัดบิล</div>
          <div className="stat">{money(t.billSales)}</div>
          <div className="stat-sub">
            {db.bills.length} บิล · {fmtNum(t.billedTotalKg)} กก.
          </div>
        </div>
        <div className="card">
          <div className="stat-label">ค้างเก็บเงิน</div>
          <div className="stat">{money(t.pendingCollect)}</div>
          <div className="stat-sub">
            {t.pendingCollectCount} กลุ่มบิล · เก็บแล้ว {money(t.collected)}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">ค่าใช้จ่ายอื่นๆ</div>
          <div className="stat">{money(t.expenses)}</div>
          <div className="stat-sub">
            วันนี้ {money(expToday.reduce((s, r) => s + num(r.amount), 0))} ·
            ขึ้นรถวันนี้ {fmtNum(loadToday.reduce((s, r) => s + num(r.kg), 0))}{' '}
            กก.
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="section-head">
          <h2>
            บิลค้างเก็บเงิน{' '}
            <span
              className="muted"
              style={{ fontSize: '13px', fontWeight: 500 }}
            >
              (รวมเลขบิล+วันเดียวกัน)
            </span>
          </h2>
          <button
            className="secondary small"
            type="button"
            onClick={() => onSetPage('collections')}
          >
            ไปหน้าเก็บเงิน
          </button>
        </div>
        {pendingGroups.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>เลขที่บิล</th>
                  <th>วันที่</th>
                  <th>ลูกค้า</th>
                  <th>รายการ</th>
                  <th className="right">ยอดรวม</th>
                  <th className="right">เก็บแล้ว</th>
                  <th className="right">ค้าง</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pendingGroups.map((g) => (
                  <tr key={g.key}>
                    <td>
                      <b>{g.billNo}</b>
                      {g.legacy && <div className="muted">บิลค้างเก่า</div>}
                      {g.lineCount > 1 && (
                        <div className="muted">{g.lineCount} รายการรวม</div>
                      )}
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
                      <button
                        className="small"
                        type="button"
                        onClick={() => onGoCollectGroup(g.key)}
                      >
                        เก็บเงิน
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">ไม่มีบิลค้างเก็บ</div>
        )}
      </div>

      <div className="panel">
        <div className="section-head">
          <h2>รายการขึ้นรถ-ส่งลูกค้า ที่ยังตัดบิลไม่ครบ</h2>
          <div className="quick-actions">
            <button
              className="secondary small"
              type="button"
              onClick={() => onSetPage('billTx')}
            >
              ดูรายการตัดบิล
            </button>
            <button
              className="secondary small"
              type="button"
              onClick={() => onSetPage('billing')}
            >
              ไปหน้าตัดบิล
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
                  <th className="right">ตัดบิลแล้ว</th>
                  <th className="right">เหลือ</th>
                  <th>สถานะ</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {open.slice(0, 10).map(({ l, billed, rem, st }) => (
                  <tr key={l.id}>
                    <td>{niceDate(l.date)}</td>
                    <td>
                      <span className={`pill ${loadTypePill(l.loadType)}`}>
                        {loadTypeLabel(l.loadType)}
                      </span>
                    </td>
                    <td>
                      {productName(db, l.productId)}
                      {l.customerId && (
                        <div className="muted">
                          {customerName(db, l.customerId)}
                        </div>
                      )}
                    </td>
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
          <div className="empty">ไม่มีรายการรอตัดบิล</div>
        )}
      </div>

      <div className="panel">
        <div className="section-head">
          <h2>สต็อกคงเหลือ</h2>
          <button
            className="secondary small"
            type="button"
            onClick={() => onSetPage('stock')}
          >
            ไปแท็บสต็อก
          </button>
        </div>
        <StockTable
          db={db}
          compact
          onGoLoadFromStock={onGoLoadFromStock}
        />
      </div>
    </>
  );
}

export function StockPage({
  db,
  onSetPage,
  onGoLoadFromStock,
  onExportCSV,
}: {
  db: ShopDB;
  onSetPage: (p: PageId) => void;
  onGoLoadFromStock: (productId: string) => void;
  onExportCSV: (type: string) => void;
}) {
  const t = totals(db);
  return (
    <>
      <FlowBar active="stock" />
      <div className="panel">
        <div className="section-head">
          <h2>สต็อกในร้าน</h2>
          <div className="quick-actions">
            <button type="button" onClick={() => onSetPage('loads')}>
              ไปขึ้นรถ (ตัดสต็อก)
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() => onExportCSV('stock')}
            >
              ส่งออก CSV
            </button>
          </div>
        </div>
        <div className="notice">
          สูตร: <b>ซื้อ − ขึ้นรถ − เคลมที่ตัดสต็อก</b>
        </div>
        <StockTable db={db} onGoLoadFromStock={onGoLoadFromStock} />
      </div>
      <div className="cards">
        <div className="card">
          <div className="stat-label">ขึ้นรถสะสม</div>
          <div className="stat" style={{ fontSize: '22px' }}>
            {fmtNum(t.loadKg)} กก.
          </div>
        </div>
        <div className="card">
          <div className="stat-label">ตัดบิลแล้ว</div>
          <div className="stat" style={{ fontSize: '22px' }}>
            {fmtNum(t.billedTotalKg)} กก.
          </div>
        </div>
        <div className="card">
          <div className="stat-label">รอตัดบิล</div>
          <div className="stat" style={{ fontSize: '22px' }}>
            {fmtNum(t.openKg)} กก.
          </div>
        </div>
        <div className="card">
          <div className="stat-label">ค่าใช้จ่ายอื่นๆ</div>
          <div className="stat" style={{ fontSize: '22px' }}>
            {money(t.expenses)}
          </div>
        </div>
      </div>
    </>
  );
}
