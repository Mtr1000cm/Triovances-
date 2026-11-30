'use strict';
{
/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = n => Math.round((+n + Number.EPSILON) * 100) / 100;
const fm = n => { n = +n || 0; if (Math.abs(n) < 0.005) n = 0; return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
const fq = n => { n = +n || 0; return n.toLocaleString('en-US', { maximumFractionDigits: 3 }); };
const plain = n => n == null || n === '' ? '' : String(Math.round(n * 1e6) / 1e6);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dmy = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
const nowIso = () => new Date().toISOString();
const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const normAr = s => String(s || '').replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\s./\-_،,]+/g, '').toLowerCase();
let DEVICE = 'dev'; try { DEVICE = localStorage.getItem('tv_device') || (localStorage.setItem('tv_device', uid('d')), localStorage.getItem('tv_device')); } catch (e) {}

const CODES = {
  O: { ar: 'طلبية', sign: 1, stock: -1, cust: true, goods: true },
  C: { ar: 'مردود مبيعات', sign: -1, stock: 1, cust: true, goods: true },
  CR: { ar: 'مردود نقدي', sign: 0, stock: 1, cust: true, goods: true, cashBack: true },
  S: { ar: 'عينة مجانية', sign: 0, stock: -1, cust: true, goods: true },
  D: { ar: 'بديل تالف', sign: 0, stock: -1, cust: true, goods: true },
  P1: { ar: 'دفعة', sign: -1, cust: true, money: true },
  P2: { ar: 'خصم كاش', sign: -1, cust: true, money: true },
  RF: { ar: 'رجّعنا للزبون كاش', sign: 1, cust: true, money: true },
  B: { ar: 'تالف بالمخزن', stock: -1, store: true },
  L: { ar: 'فاقد بالمخزن', stock: -1, store: true },
  M: { ar: 'شراء بضاعة', stock: 1, store: true, fin: true },
  XO: { ar: 'نقل بضاعة لدفتر آخر', stock: -1, store: true, fin: true },
  XI: { ar: 'بضاعة من دفتر آخر', stock: 1, store: true, fin: true },
  K: { ar: 'رأس مال من شريك', fin: true },
  W: { ar: 'سحب لشريك', fin: true },
  LN: { ar: 'تمويل من السوق', fin: true },
  LR: { ar: 'سداد تمويل', fin: true },
  SP: { ar: 'دفعة لمورد', fin: true },
  E: { ar: 'مصروف', fin: true },
  XS: { ar: 'تسوية بين الدفاتر', fin: true },
  FX: { ar: 'تحويل شيكل لدولار', fin: true },
  RS: { ar: 'حجز سيولة لشراء', fin: true }
};
const DEF_SETTINGS = {
  company: 'Triovances Medical', lines: ['Nablus', 'Nablus - West bank Palestine', '+970 59 22 66 575', 'Triovances.com', 'Triovances@hotmail.com'],
  vat: 16, docTitle: 'ESTIMATE', showPrev: true, showHeader: true, cashPct: 3, scriptUrl: '', syncKey: '', pdfToDrive: true, kp: true, logo: ''
};
const SEED_ITEMS = [
  { id: 'it_me', code: 'me', name: 'Glucovance Meter + 25 Strips', price: 53, cost: 29.9166667, tiers: '10+2,25+7,50+15,100+35', opening: 3000, active: true },
  { id: 'it_st', code: 'st', name: 'Glucovance 50 Strips (25+25)', price: 55, cost: 20.0166667, tiers: '10+2,25+8,50+20,100+45', opening: 4500, active: true }
];

/* ================= storage (IndexedDB) ================= */
const STORES = ['customers', 'items', 'txns'];
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const q = indexedDB.open('triovances', 1);
      q.onupgradeneeded = () => {
        const d = q.result;
        STORES.forEach(n => d.objectStoreNames.contains(n) || d.createObjectStore(n, { keyPath: 'id' }));
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
        if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'oid', autoIncrement: true });
        if (!d.objectStoreNames.contains('audit')) d.createObjectStore('audit', { keyPath: 'aid', autoIncrement: true });
      };
      q.onsuccess = () => { DB.db = q.result; DB.db.onversionchange = () => DB.db.close(); res(); };
      q.onerror = () => rej(q.error);
      q.onblocked = () => rej(new Error('قاعدة البيانات مفتوحة في نافذة أخرى'));
    });
  },
  req: r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }),
  all(store, limit) { return DB.req(DB.db.transaction(store).objectStore(store).getAll(null, limit)); },
  get(store, k) { return DB.req(DB.db.transaction(store).objectStore(store).get(k)); },
  count(store) { return DB.req(DB.db.transaction(store).objectStore(store).count()); },
  /* One atomic transaction: data + outbox (cloud queue) + audit. Resolves only after the browser confirms it is on disk. */
  write(changes, { queue = true, audit = true, extraOps = [] } = {}) {
    return new Promise((res, rej) => {
      const names = new Set(['outbox', 'audit']); changes.forEach(c => names.add(c.store));
      const tx = DB.db.transaction([...names], 'readwrite', { durability: 'strict' });
      const ts = nowIso();
      for (const c of changes) {
        if (c.del) tx.objectStore(c.store).delete(c.value.id ?? c.value.k);
        else tx.objectStore(c.store).put(c.value);
        if (queue && c.store !== 'meta') tx.objectStore('outbox').add({ store: c.store, id: c.value.id, action: c.del ? 'delete' : 'put', data: c.value, view: viewOf(c.store, c.value), ts, device: DEVICE });
        if (queue && c.store === 'meta' && c.value.k === 'settings') tx.objectStore('outbox').add({ store: 'settings', id: 'settings', action: 'put', data: { ...c.value.v, logo: '' }, view: {}, ts, device: DEVICE });
        if (audit) tx.objectStore('audit').add({ ts, action: c.action || (c.before ? 'تعديل' : 'إضافة'), store: c.store, id: c.value.id || c.value.k, before: c.before || null, after: c.del ? null : c.value });
      }
      for (const op of extraOps) tx.objectStore('outbox').add(op);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error || new Error('فشل الحفظ'));
      tx.onabort = () => rej(tx.error || new Error('أُلغي الحفظ'));
    });
  },
  clear(stores) {
    return new Promise((res, rej) => {
      const tx = DB.db.transaction(stores, 'readwrite');
      stores.forEach(s => tx.objectStore(s).clear());
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  }
};

/* ================= in-memory state ================= */
const S = { customers: new Map(), items: new Map(), txns: new Map(), settings: { ...DEF_SETTINGS } };
let D = { all: [], sorted: [], bal: new Map(), balBy: new Map(), lastPrice: new Map(), seqMax: {}, lastPay: new Map(), lastCash: new Map() };

const custLabel = c => c ? (c.city ? `${c.name} / ${c.city}` : c.name) : '—';
const cust = id => S.customers.get(id);
const item = id => S.items.get(id);
const codeLabel = t => `${t.code} - ${t.seq}`;
const lineNet = l => (+l.list || 0) * (1 - (+l.disc || 0));
const lineTotal = l => (+l.qty || 0) * lineNet(l);
const moneyOf = t => t.code === 'CR' ? -(+t.value || 0) : (+t.amount || 0);
const cmpTx = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);

function recompute() {
  const all = [...S.txns.values()];
  const seqMax = {};
  all.forEach(t => { seqMax[t.code] = Math.max(seqMax[t.code] || 0, +t.seq || 0); });
  const act = all.filter(t => !t.deleted).sort(cmpTx);
  const cb = curBook();
  const sorted = cb === 'all' ? act : act.filter(t => bookOf(t) === cb);
  const balBy = new Map(), lastPrice = new Map(), lastPay = new Map(), lastCash = new Map();
  for (const t of act) {
    if (t.customerId && CODES[t.code]?.cust) { const bk = bookOf(t); if (!balBy.has(bk)) balBy.set(bk, new Map()); const m = balBy.get(bk); m.set(t.customerId, (m.get(t.customerId) || 0) + (+t.amount || 0)); }
    if (t.code === 'O' && t.customerId) {
      for (const l of t.lines || []) lastPrice.set(t.customerId + '|' + l.itemId, { net: lineNet(l), list: l.list, disc: l.disc, label: codeLabel(t), date: t.date, qty: l.qty, bonus: l.bonus });
      if (t.cashPct) lastCash.set(t.customerId, t.cashPct);
    }
  }
  for (const t of sorted) if (t.code === 'P1') lastPay.set(t.customerId, t.date);
  const balAll = new Map(); balBy.forEach(m => m.forEach((v, k) => balAll.set(k, (balAll.get(k) || 0) + v)));
  const ib = new Map(), cnt = new Map();
  for (const t of act) { if (t.code === 'XO' || t.code === 'XI') continue; for (const l of t.lines || []) { const k = l.itemId + '|' + bookOf(t); cnt.set(k, (cnt.get(k) || 0) + 1); } }
  cnt.forEach((n, k) => { const [iid, bk] = k.split('|'); const cur = ib.get(iid); if (!cur || n > cur.n) ib.set(iid, { bk, n }); });
  const itemBookMap = new Map([...ib].map(([k, x]) => [k, x.bk]));
  const linked = new Map(); /* invoice id -> [{ p: payment, amt }] */
  for (const t of act) for (const a of t.applyTo || []) { if (!linked.has(a.id)) linked.set(a.id, []); linked.get(a.id).push({ p: t, amt: +a.amt || 0 }); }
  D = { linked, all: act, sorted, bal: cb === 'all' ? balAll : (balBy.get(cb) || new Map()), balBy, balAll, itemBook: itemBookMap, lastPrice, seqMax, lastPay, lastCash };
}
const balIn = (id, bk) => r2(D.balBy.get(bk)?.get(id) || 0);
const balOf = id => r2(D.bal.get(id) || 0);
const nextSeq = code => (D.seqMax[code] || 0) + 1;
/* balance before a transaction (before the whole payment pair) */
function prevBalance(t) {
  const bk = bookOf(t);
  const group = (t.pairId ? D.all.filter(x => x.pairId === t.pairId) : [t]).filter(x => bookOf(x) === bk);
  const first = group.reduce((a, b) => cmpTx(a, b) <= 0 ? a : b, group[0] || t);
  let b = 0;
  for (const x of D.all) { if (x === first || x.id === first.id) break; if (bookOf(x) === bk && x.customerId === t.customerId && CODES[x.code]?.cust) b += +x.amount || 0; }
  return r2(b);
}
/* customer-facing balance before a transaction: all books together (the customer doesn't care about partnerships) */
function prevBalanceAll(t) {
  const group = t.pairId ? D.all.filter(x => x.pairId === t.pairId) : [t];
  const first = group.reduce((a, b) => cmpTx(a, b) <= 0 ? a : b, group[0] || t);
  let b = 0;
  for (const x of D.all) { if (x === first || x.id === first.id) break; if (x.customerId === t.customerId && CODES[x.code]?.cust) b += +x.amount || 0; }
  return r2(b);
}
function itemsSummary(t) {
  return (t.lines || []).map(l => { const it = item(l.itemId); return `${fq(l.qty)}${l.bonus ? '+' + fq(l.bonus) : ''} ${it ? (it.code || it.name) : '?'}`; }).join(' ، ');
}
function pricesSummary(t) {
  return (t.lines || []).filter(l => lineNet(l) > 0).map(l => { const it = item(l.itemId); return `${it ? (it.code || '') : ''} ${fm(lineNet(l))}`; }).join(' ، ');
}
function viewOf(store, r) {
  if (store === 'txns') return { 'الكود': codeLabel(r), 'النوع': CODES[r.code]?.ar || r.code, 'العميل': custLabel(cust(r.customerId)), 'التاريخ': r.date, 'القيمة': r2(moneyOf(r)), 'الأصناف': itemsSummary(r), 'سعر الوحدة': pricesSummary(r), 'ملاحظة': r.note || '', 'طريقة الدفع': r.method || '', 'محذوف': r.deleted ? 'نعم' : '', 'الدفتر': bookName(bookOf(r)), 'الطرف': r.party ? (bookById(r.party)?.name || r.party) : '' };
  if (store === 'customers') return { 'الاسم': r.name, 'المدينة': r.city, 'الهاتف': r.phone || '', 'ملاحظة': r.note || '' };
  if (store === 'items') return { 'الصنف': r.name, 'الرمز': r.code, 'السعر': r.price, 'التكلفة': r.cost, 'رصيد افتتاحي': r.opening, 'البونص': r.tiers };
  return {};
}
function stockOf(itemId, upTo, bk = curBook()) {
  const it = item(itemId); const o = { opening: (bk === 'all' || bk === itemBook(itemId)) ? (+it?.opening || 0) : 0, M: 0, O: 0, Ob: 0, C: 0, S: 0, D: 0, B: 0, L: 0, XO: 0, XI: 0, CR: 0 };
  for (const t of D.all) {
    if (bk === 'all' ? (t.code === 'XO' || t.code === 'XI') : bookOf(t) !== bk) continue;
    if (upTo && t.date > upTo) continue;
    for (const l of t.lines || []) {
      if (l.itemId !== itemId || !CODES[t.code]?.stock) continue;
      const q = +l.qty || 0, b = +l.bonus || 0;
      if (t.code === 'O') { o.O += q; o.Ob += b; } else o[t.code] += q + b;
    }
  }
  o.remain = o.opening + o.M + o.XI + o.C + o.CR - o.O - o.Ob - o.S - o.D - o.B - o.L - o.XO;
  return o;
}

/* ================= persistence API ================= */
async function verify(changes) {
  for (const c of changes) {
    if (c.del || c.store === 'meta') continue;
    const back = await DB.get(c.store, c.value.id);
    if (!back || JSON.stringify(back) !== JSON.stringify(c.value)) throw new Error('فشل التحقق من الحفظ — أعد المحاولة');
  }
}
async function save(changes, opts) {
  if (VIEW) throw new Error('وضع العرض فقط — ما في تعديل');
  for (const c of changes) if (c.store === 'txns' && !c.del && !c.value.bookId) {
    const v = c.value;
    v.bookId = c.before ? bookOf(c.before) : v.lines?.length ? itemBook(v.lines[0].itemId) : v.customerId ? custBook(v.customerId) : (curBook() === 'all' ? firstBook() : curBook());
  }
  await DB.write(changes, opts);
  await verify(changes);
  for (const c of changes) {
    if (c.store === 'meta') { if (c.value.k === 'settings') S.settings = { ...DEF_SETTINGS, ...c.value.v }; continue; }
    if (c.del) S[c.store].delete(c.value.id); else S[c.store].set(c.value.id, c.value);
  }
  recompute();
  Sync.kick();
}
const saveSettings = v => save([{ store: 'meta', value: { k: 'settings', v }, before: { ...S.settings, logo: '' }, action: 'إعدادات' }]);

/* ================= UI primitives ================= */
function toast(msg, kind = '') {
  const d = document.createElement('div'); d.className = kind; d.textContent = msg; $('#toast').appendChild(d);
  setTimeout(() => d.remove(), kind === 'bad' ? 5200 : 2600);
}
let sheetEl = null;
function openSheet(html, onMount) {
  closeSheet();
  sheetEl = document.createElement('div'); sheetEl.className = 'ov';
  sheetEl.innerHTML = `<div class="sheet" role="dialog"><button class="x" aria-label="إغلاق">×</button>${html}</div>`;
  sheetEl.addEventListener('click', e => { if (e.target === sheetEl || e.target.classList.contains('x')) closeSheet(); });
  document.body.appendChild(sheetEl);
  onMount && onMount(sheetEl.firstElementChild);
  return sheetEl.firstElementChild;
}
function closeSheet() { if (sheetEl) { sheetEl.remove(); sheetEl = null; } }
function ask(title, msg, ok = 'تأكيد', danger = false) {
  return new Promise(res => {
    const s = openSheet(`<h3>${esc(title)}</h3><p>${esc(msg)}</p><div class="grid2"><button class="btn ghost" data-a="0">إلغاء</button><button class="btn ${danger ? 'danger' : ''}" data-a="1">${esc(ok)}</button></div>`);
    s.addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (a) { closeSheet(); res(a.dataset.a === '1'); } });
    sheetEl.addEventListener('click', e => { if (e.target === sheetEl) res(false); });
  });
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
async function shareFile(blob, name, text) {
  const f = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f], title: name, text: text || name }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancel'; }
  }
  download(blob, name); toast('تم تنزيل الملف — المشاركة غير مدعومة هنا'); return 'download';
}

/* ---- Excel-like number cells ---- */
function numIn(key, value, formula, extra = '') {
  const shown = formula ? formula : plain(value);
  return `<input class="in num${formula ? ' formula' : ''}" data-k="${esc(key)}" data-v="${value ?? ''}" data-f="${esc(formula || '')}" value="${esc(value == null ? '' : plain(value))}" data-shown="${esc(shown)}" ${S.settings.kp ? 'inputmode="none"' : 'inputmode="decimal"'} autocomplete="off" enterkeyhint="next" ${extra}>`;
}
const numVal = el => el.dataset.v === '' || el.dataset.v == null ? null : +el.dataset.v;
function commitNum(el, silent) {
  const raw = el.value.trim();
  if (raw === '') { el.dataset.v = ''; el.dataset.f = ''; el.classList.remove('err', 'formula'); el.dispatchEvent(new CustomEvent('numchange', { bubbles: true, detail: { value: null, formula: '' } })); return true; }
  const r = Calc.evaluate(raw);
  if (!r.ok) { el.classList.add('err'); if (!silent) toast('خطأ في المعادلة: ' + r.error, 'bad'); return false; }
  el.classList.remove('err');
  const f = r.formula ? (raw[0] === '=' ? raw : '=' + raw) : '';
  el.dataset.v = r.value; el.dataset.f = f; el.value = plain(r.value);
  el.classList.toggle('formula', !!f); el._committed = el.value;
  el.dispatchEvent(new CustomEvent('numchange', { bubbles: true, detail: { value: r.value, formula: f, raw } }));
  return true;
}
document.addEventListener('focusin', e => {
  const el = e.target.closest?.('input.num'); if (!el) { setTimeout(() => { if (!document.activeElement?.matches?.('input.num')) KP.hide(); }, 350); return; }
  if (el.dataset.f) el.value = el.dataset.f;
  const v0 = el.value; try { el.select(); } catch (x) {}
  setTimeout(() => { try { if (el.value === v0 && document.activeElement === el) el.select(); } catch (x) {} }, 0);
  if (S.settings.kp && matchMedia('(pointer:coarse)').matches) KP.show(el);
});
document.addEventListener('focusout', e => {
  const el = e.target.closest?.('input.num'); if (!el) return;
  if (el.value === el._committed) { if (el.dataset.f) el.value = plain(numVal(el)); } else commitNum(el);
  setTimeout(() => { if (!document.activeElement?.matches?.('input.num')) KP.hide(); }, 350);
});
document.addEventListener('keydown', e => {
  const el = e.target.closest?.('input.num'); if (!el || e.key !== 'Enter') return;
  e.preventDefault(); if (commitNum(el)) focusNext(el);
});
function focusNext(el) {
  const all = $$('input.num, input.in:not(.num)', $('#view')).filter(x => x.offsetParent);
  const i = all.indexOf(el); const n = all[i + 1];
  if (n) n.focus(); else el.blur();
}
const KP = {
  el: null, target: null,
  show(t) {
    this.target = t;
    if (!this.el) {
      const keys = ['7', '8', '9', '(', ')', '⌫', '4', '5', '6', '×', '÷', '%', '1', '2', '3', '+', '−', '=', '0', '.', 'C', '⌨', 'ok'];
      this.el = document.createElement('div'); this.el.className = 'kp';
      this.el.innerHTML = '<div class="disp"></div>' + keys.map(k => `<button type="button" data-k="${k}" class="${k === 'ok' ? 'ok' : /[\d.]/.test(k) ? '' : 'op'}">${k === 'ok' ? 'تم ✓' : k}</button>`).join('');
      this.el.addEventListener('pointerdown', e => e.preventDefault());
      this.el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) this.press(b.dataset.k); });
      document.body.appendChild(this.el);
    }
    this.el.hidden = false; document.body.classList.add('kpon'); this.preview();
    setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  },
  hide() { if (this.el) this.el.hidden = true; document.body.classList.remove('kpon'); },
  ins(s) {
    const t = this.target; if (!t) return;
    const a = t.selectionStart ?? t.value.length, b = t.selectionEnd ?? t.value.length;
    t.setRangeText(s, a, b, 'end'); this.preview();
  },
  press(k) {
    const t = this.target; if (!t || !t.isConnected) { this.hide(); return; }
    const map = { '×': '*', '÷': '/', '−': '-' };
    if (k === 'ok') { if (commitNum(t)) focusNext(t); return; }
    if (k === '⌫') { const a = t.selectionStart, b = t.selectionEnd; if (a !== b) t.setRangeText('', a, b, 'end'); else if (a > 0) t.setRangeText('', a - 1, a, 'end'); this.preview(); return; }
    if (k === 'C') { t.value = ''; this.preview(); return; }
    if (k === '⌨') { t.setAttribute('inputmode', 'text'); t.blur(); setTimeout(() => t.focus(), 80); this.hide(); return; }
    this.ins(map[k] || k);
  },
  preview() {
    if (!this.el || !this.target) return;
    const v = this.target.value; const r = Calc.evaluate(v);
    this.el.firstChild.textContent = v ? (r.ok ? (r.value == null ? '' : `${v}  →  ${plain(r.value)}`) : `${v}  ✗ ${r.error}`) : 'اكتب رقماً أو معادلة مثل ‎=12*53-3%';
  }
};
document.addEventListener('input', e => { if (e.target === KP.target) KP.preview(); });

/* ---- customer picker ---- */
function mountPicker(host, selId, onPick, { allowAdd = true, placeholder = 'اكتب اسم الصيدلية أو المدينة…' } = {}) {
  host.innerHTML = `<div class="pick"><input class="in" placeholder="${placeholder}" autocomplete="off" value="${esc(selId ? custLabel(cust(selId)) : '')}"><div class="drop" hidden></div></div>`;
  const inp = $('input', host), drop = $('.drop', host);
  let act = -1, opts = [];
  const draw = () => {
    const q = normAr(inp.value);
    const list = [...S.customers.values()].filter(c => !q || normAr(custLabel(c)).includes(q)).sort((a, b) => Math.abs(balOf(b.id)) - Math.abs(balOf(a.id))).slice(0, 40);
    opts = list.map(c => ({ id: c.id, html: `<span>${esc(custLabel(c))}</span><span class="money mute small">${fm(balOf(c.id))}</span>` }));
    if (allowAdd && inp.value.trim() && !list.some(c => normAr(custLabel(c)) === q)) opts.push({ add: inp.value.trim(), html: `<span class="add">+ تعريف عميل جديد: ${esc(inp.value.trim())}</span>` });
    drop.innerHTML = opts.map((o, i) => `<div data-i="${i}" class="${i === act ? 'act' : ''}${o.add ? ' add' : ''}">${o.html}</div>`).join('') || '<div class="mute">لا نتائج</div>';
    drop.hidden = false;
  };
  const choose = o => {
    drop.hidden = true;
    if (o.add) { quickCustomer(o.add, c => { inp.value = custLabel(c); onPick(c.id); }); return; }
    inp.value = custLabel(cust(o.id)); onPick(o.id);
  };
  inp.addEventListener('focus', () => { inp.select(); act = -1; draw(); });
  inp.addEventListener('input', () => { act = 0; draw(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { act = Math.min(opts.length - 1, act + 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { act = Math.max(0, act - 1); draw(); e.preventDefault(); }
    if (e.key === 'Enter' && opts[act]) { e.preventDefault(); choose(opts[act]); }
  });
  drop.addEventListener('pointerdown', e => e.preventDefault());
  drop.addEventListener('click', e => { const d = e.target.closest('[data-i]'); if (d) choose(opts[+d.dataset.i]); });
  inp.addEventListener('blur', () => setTimeout(() => { drop.hidden = true; if (selId && !inp.value.trim()) { inp.value = custLabel(cust(selId)); } }, 150));
}
function splitNameCity(s) { const p = s.split('/'); return { name: (p[0] || '').trim(), city: (p.slice(1).join('/') || '').trim() }; }
function cityList() { return [...new Set([...S.customers.values()].map(c => c.city).filter(Boolean))].sort(); }
function quickCustomer(text, cb) {
  const { name, city } = splitNameCity(text);
  const s = openSheet(`<h3>تعريف عميل جديد</h3>
    <label class="f"><span>اسم الصيدلية / المستودع</span><input class="in" id="qn" value="${esc(name)}"></label>
    <label class="f"><span>المدينة</span><input class="in" id="qc" list="cities" value="${esc(city)}"></label>
    <datalist id="cities">${cityList().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <button class="btn wide" id="qs">حفظ واختيار</button>`);
  setTimeout(() => $(city ? '#qn' : '#qc', s).focus(), 60);
  const go = async () => { const c = await addCustomer($('#qn', s).value, $('#qc', s).value); if (c) { closeSheet(); cb(c); } };
  $('#qs', s).onclick = go; $('#qc', s).onkeydown = e => { if (e.key === 'Enter') go(); };
}
async function addCustomer(name, city, extra = {}) {
  name = String(name || '').replace(/\s+/g, ' ').trim(); city = String(city || '').replace(/\s+/g, ' ').trim();
  if (!name) { toast('اكتب اسم العميل', 'bad'); return null; }
  const key = normAr(name + city);
  const dup = [...S.customers.values()].find(c => normAr(c.name + c.city) === key);
  if (dup) { toast('العميل موجود مسبقاً: ' + custLabel(dup)); return dup; }
  const c = { id: uid('c'), name, city, phone: '', note: '', ...extra, createdAt: nowIso(), updatedAt: nowIso() };
  await save([{ store: 'customers', value: c }]);
  toast('تم تعريف ' + custLabel(c) + ' ✓', 'ok');
  return c;
}

/* ================= documents & PDF ================= */
function logoSrc() { return S.settings.logo || 'logo.jpg'; }
function docHead({ title, code, date, customer, kind, showHeader }) {
  const st = S.settings;
  return `<div class="hdr"><div class="hl" style="flex:1">
    ${showHeader ? `<div class="co">${esc(st.company)}</div>${st.lines.map(l => `<div>${esc(l)}</div>`).join('')}` : ''}
    <div class="ttl">${esc(title)}</div><div>${esc(code || '')}</div><div>Date:</div><div>${esc(date)}</div>
    <div>Address - Customer</div><div class="cust">${esc(customer)}</div></div>
    ${showHeader ? `<img class="lg" src="${esc(logoSrc())}" alt="">` : ''}</div><hr>${kind ? `<div class="kind">${esc(kind)}</div>` : ''}`;
}
function invoiceDoc(t, { showPrev, showHeader }) {
  const v = 1 + (+S.settings.vat || 0) / 100, c = CODES[t.code];
  const sign = t.code === 'C' || t.code === 'CR' ? -1 : 1;
  const rows = (t.lines || []).map(l => {
    const it = item(l.itemId); const ex = (+l.list || 0) / v;
    return `<tr><td>${esc(it?.name || '?')}</td><td class="n">${fq(l.qty)}</td><td class="n">${fq(l.bonus || 0)}</td><td class="n">${fm(ex)}</td><td class="n">${(r2((+l.disc || 0) * 10000) / 100).toFixed(2)}%</td><td class="n">${fm(sign * lineTotal(l) / v)}</td></tr>`;
  }).join('');
  const total = t.code === 'CR' ? -(+t.value || 0) : (+t.amount || 0), ex = total / v, prev = prevBalanceAll(t);
  const kind = { CR: 'مردود مبيعات نقدي — تم إرجاع المبلغ للزبون كاش', C: 'مردود مبيعات', S: 'Sample', D: 'بديل تالف / Replacement' }[t.code] || '';
  return `<div class="doc">${docHead({ title: S.settings.docTitle, code: codeLabel(t), date: t.date, customer: custLabel(cust(t.customerId)), kind, showHeader })}
    <table><thead><tr><th>Name</th><th class="n">Quantity</th><th class="n">Bonus</th><th class="n">Cost +</th><th class="n">Discount</th><th class="n">Total Value</th></tr></thead><tbody>${rows}</tbody></table>
    ${t.note ? `<div style="margin-top:8px;direction:rtl;text-align:right">ملاحظة: ${esc(t.note)}</div>` : ''}
    <div class="sumrow"><div class="sig">ختم / التوقيع :</div><div class="sum"><div><span>Total</span><span>${fm(ex)}</span></div><div><span>+Vat ${S.settings.vat}%</span><span>${fm(total - ex)}</span></div>
    <div class="ln"><span>Total Value</span><span>${fm(total)}</span></div>
    ${showPrev ? `<div class="ln"><span>رصيد حساب سابق</span><span>${fm(prev)}</span></div><div><span><b>الرصيد الحالي</b></span><span><b>${fm(prev + (t.code === 'CR' ? 0 : total))}</b></span></div>` : ''}</div></div>
    <div class="foot">${esc(c?.ar || '')} ${esc(codeLabel(t))}</div></div>`;
}
function receiptDoc(group, { showPrev, showHeader }) {
  const t0 = group[0];
  const prev = prevBalanceAll(t0);
  const sum = group.reduce((a, t) => a + (+t.amount || 0), 0);
  const rows = group.map(t => `<tr><td class="ar">${esc(CODES[t.code].ar)}${t.method && t.code === 'P1' ? ' — ' + esc(t.method) : ''}${t.note ? ' — ' + esc(t.note) : ''}</td><td>${esc(codeLabel(t))}</td><td class="n">${fm(t.code === 'RF' ? t.amount : -t.amount)}</td></tr>`).join('');
  const isRF = group.every(t => t.code === 'RF');
  return `<div class="doc">${docHead({ title: isRF ? 'REFUND / سند صرف' : 'PAYMENT RECEIPT / سند قبض', code: group.map(codeLabel).join('  ،  '), date: t0.date, customer: custLabel(cust(t0.customerId)), showHeader })}
    <table><thead><tr><th>البيان</th><th>Code</th><th class="n">Amount ₪</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="sumrow"><div class="sig">ختم / التوقيع :</div><div class="sum"><div class="ln"><span>Total</span><span>${fm(isRF ? sum : -sum)}</span></div>
    ${showPrev ? `<div><span>رصيد حساب سابق</span><span>${fm(prev)}</span></div><div class="ln"><span>الرصيد الحالي</span><span>${fm(prev + sum)}</span></div>` : ''}</div></div></div>`;
}
function statementRows(cid, from, to) {
  let open = 0; const rows = [];
  for (const t of D.all) {
    if (t.customerId !== cid || !CODES[t.code]?.cust) continue;
    if (from && t.date < from) { open += +t.amount || 0; continue; }
    if (to && t.date > to) continue;
    rows.push(t);
  }
  return { open: r2(open), rows };
}
function statementDoc(cid, from, to, showHeader) {
  const { open, rows } = statementRows(cid, from, to);
  let run = open, dr = 0, cr = 0;
  const tr = rows.map(t => {
    run += +t.amount || 0; const a = +t.amount || 0; if (a > 0) dr += a; else cr -= a;
    const desc = CODES[t.code].ar + (t.lines?.length ? ' — ' + itemsSummary(t) : '') + (t.note ? ' — ' + t.note : '');
    return `<tr><td>${dmy(t.date)}</td><td>${esc(codeLabel(t))}</td><td class="ar">${esc(desc)}</td><td class="n">${a > 0 ? fm(a) : ''}</td><td class="n">${a < 0 ? fm(-a) : ''}</td><td class="n">${fm(run)}</td></tr>`;
  }).join('');
  return `<div class="doc">${docHead({ title: 'STATEMENT OF ACCOUNT / كشف حساب', code: (from ? 'From ' + dmy(from) : 'From start') + (to ? '  To ' + dmy(to) : '  To ' + dmy(today())), date: today(), customer: custLabel(cust(cid)), showHeader })}
    <table class="st"><thead><tr><th>Date</th><th>Code</th><th>البيان</th><th class="n">مدين</th><th class="n">دائن</th><th class="n">الرصيد</th></tr></thead>
    <tbody><tr><td></td><td></td><td class="ar">رصيد افتتاحي</td><td></td><td></td><td class="n">${fm(open)}</td></tr>${tr}</tbody></table>
    <div class="sum"><div><span>مجموع مدين</span><span>${fm(dr)}</span></div><div><span>مجموع دائن</span><span>${fm(cr)}</span></div><div class="ln"><span>الرصيد الحالي</span><span>${fm(run)}</span></div></div></div>`;
}
let BAL_INV = true;
function balancesDoc(list, showHeader) {
  const tot = list.reduce((a, x) => a + (x.raw ?? x.b), 0);
  const invRows = c => !BAL_INV ? '' : openInvoices(c.id).map(x => `<tr style="color:#666;font-size:12px"><td></td><td class="ar" style="padding-inline-start:18px">${esc(codeLabel(x.t))} · ${dmy(x.t.date)} · <bdi dir="ltr">${esc(itemsSummary(x.t))}</bdi></td><td></td><td class="n">${fm(x.rem)}</td></tr>`).join('');
  return `<div class="doc">${docHead({ title: 'CUSTOMER BALANCES / أرصدة العملاء', code: '', date: today(), customer: 'كل العملاء', showHeader })}
    <table class="st"><thead><tr><th>#</th><th>العميل</th><th>آخر دفعة</th><th class="n">الرصيد</th></tr></thead><tbody>
    ${list.map((x, i) => `<tr style="font-weight:700"><td>${i + 1}</td><td class="ar">${esc(custLabel(x.c))}</td><td>${dmy(D.lastPay.get(x.c.id) || '')}</td><td class="n">${fm(x.b)}</td></tr>${x.b > 0 ? invRows(x.c) : ''}`).join('')}</tbody></table>
    <div class="sum"><div class="ln"><span>المجموع</span><span>${fm(tot)}</span></div></div></div>`;
}
const loadJs = src => new Promise((res, rej) => { const x = document.createElement('script'); x.src = src; x.onload = res; x.onerror = () => rej(new Error('تعذر تحميل ' + src)); document.head.appendChild(x); });
async function makePdf(html) {
  if (!window.htmlToImage) await loadJs('html-to-image.js');
  if (!window.jspdf) await loadJs('jspdf.umd.min.js');
  const host = $('#render'); host.innerHTML = html;
  const node = host.firstElementChild;
  await document.fonts.ready;
  await Promise.all($$('img', node).map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  /* safe places to cut a page: below each table row / block, so no line is ever split */
  const top0 = node.getBoundingClientRect().top;
  const cuts = [...new Set($$('tr, .sum > div, .sumrow, .hdr, hr, .kind, .foot, .doc > div', node).map(e => Math.round(e.getBoundingClientRect().bottom - top0)))].sort((a, b) => a - b);
  const cssH = node.offsetHeight;
  const PR = 1.6, canvas = await htmlToImage.toCanvas(node, { pixelRatio: PR, backgroundColor: '#ffffff', width: 794 });
  const { jsPDF } = window.jspdf; const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  const pw = 595.28, ph = 841.89, M = 42;                  /* ~1.5 cm white margin top and bottom of every page */
  const k = pw / 794;                                     /* css px -> pt */
  const room = (ph - 2 * M) / k;                          /* css px of content per page */
  let y = 0, first = true;
  while (y < cssH - 1) {
    let end = y + room;
    if (end < cssH) { const c = cuts.filter(v => v > y + 40 && v <= end).pop(); if (c) end = c; } else end = cssH;
    const sh = Math.round((end - y) * PR), sl = document.createElement('canvas'); sl.width = canvas.width; sl.height = sh;
    const cx = sl.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, sl.width, sh); cx.drawImage(canvas, 0, Math.round(y * PR), canvas.width, sh, 0, 0, canvas.width, sh);
    if (!first) pdf.addPage();
    pdf.addImage(sl.toDataURL('image/jpeg', 0.82), 'JPEG', 0, first ? 0 : M, pw, (end - y) * k);
    y = end; first = false;
  }
  return pdf.output('blob');
}
const blobB64 = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b); });
async function pdfFlow(html, name, text, how = 'share') {
  toast('جاري تجهيز PDF…');
  try {
    const blob = await makePdf(html);
    if (false) {
      await DB.write([], { audit: false, extraOps: [{ store: 'pdf', id: name, action: 'put', data: { name, b64: await blobB64(blob) }, view: {}, ts: nowIso(), device: DEVICE }] });
      Sync.kick();
    }
    if (how === 'download') download(blob, name); else await shareFile(blob, name, text);
  } catch (e) { console.error(e); toast('تعذر إنشاء PDF: ' + e.message, 'bad'); }
}
function printHtml(html) { $('#render').innerHTML = html; setTimeout(() => window.print(), 150); }
const safeName = s => String(s).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
function docActions(prefix) {
  return `<div class="grid3" style="margin-top:10px"><button class="btn" data-doc="${prefix}share">مشاركة PDF</button><button class="btn alt" data-doc="${prefix}dl">تنزيل PDF</button><button class="btn ghost" data-doc="${prefix}print">طباعة</button></div>`;
}
function bindDoc(root, prefix, getHtml, name, text) {
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-doc]'); if (!b || !b.dataset.doc.startsWith(prefix)) return;
    const act = b.dataset.doc.slice(prefix.length);
    const html = getHtml();
    if (act === 'print') printHtml(html); else pdfFlow(html, name(), text?.(), act === 'dl' ? 'download' : 'share');
  });
}
function openTxnDoc(t) {
  const isPay = CODES[t.code].money;
  const group = isPay ? (t.pairId ? D.sorted.filter(x => x.pairId === t.pairId).sort(cmpTx) : [t]) : [t];
  const st = { showPrev: t.showPrev ?? S.settings.showPrev, showHeader: t.showHeader ?? S.settings.showHeader };
  const html = () => isPay ? receiptDoc(group, st) : invoiceDoc(t, st);
  const s = openSheet(`<h3>${esc(CODES[t.code].ar)} ${esc(codeLabel(t))}</h3><div class="mute small">${esc(custLabel(cust(t.customerId)))}</div>
    <label class="sw"><input type="checkbox" id="dp" ${st.showPrev ? 'checked' : ''}> إظهار الحساب السابق</label>
    <label class="sw"><input type="checkbox" id="dh" ${st.showHeader ? 'checked' : ''}> إظهار ترويسة ولوجو Triovances</label>
    ${docActions('t')}`);
  $('#dp', s).onchange = e => st.showPrev = e.target.checked;
  $('#dh', s).onchange = e => st.showHeader = e.target.checked;
  bindDoc(s, 't', html, () => safeName(`${codeLabel(group[0])} ${custLabel(cust(t.customerId))} ${t.date}.pdf`), () => `${custLabel(cust(t.customerId))} — ${codeLabel(t)}`);
}

/* ================= Sync to Google Drive (step 2) ================= */
const Sync = {
  busy: false, err: '', last: null, pending: 0, timer: null, fails: 0, nextTry: 0,
  kick() { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 400); },
  async refresh() { try { this.pending = await DB.count('outbox'); } catch (e) {} chip(); },
  async post(payload) {
    const r = await fetch(S.settings.scriptUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow' });
    const txt = await r.text(); let j; try { j = JSON.parse(txt); } catch (e) { throw new Error('رد غير متوقع من Google — تأكد من الرابط والنشر'); }
    if (!j.ok) throw new Error(j.error || 'رفض الخادم'); return j;
  },
  async flush(force) {
    await this.refresh();
    if (this.busy || !S.settings.scriptUrl || !navigator.onLine) return;
    if (!force && Date.now() < this.nextTry) return;
    this.busy = true; chip();
    try { await new Promise(res => { const tx = DB.db.transaction('outbox', 'readwrite'); const st = tx.objectStore('outbox'); st.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; if (c.value.store === 'pdf') c.delete(); c.continue(); }; tx.oncomplete = res; tx.onerror = res; }); } catch (e) {}
    try {
      for (let guard = 0; guard < 60; guard++) {
        const ops = await DB.all('outbox', 150); if (!ops.length) break;
        const batch = []; let size = 0;
        for (const op of ops) { const n = JSON.stringify(op).length; if (batch.length && size + n > 1500000) break; batch.push(op); size += n; }
        const j = await this.post({ key: S.settings.syncKey, device: DEVICE, ops: batch });
        const got = new Set(j.received || []);
        await new Promise((res, rej) => { const tx = DB.db.transaction('outbox', 'readwrite'); batch.forEach(o => got.has(o.oid) && tx.objectStore('outbox').delete(o.oid)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
        if (!got.size) throw new Error('لم يتم تأكيد الاستلام');
      }
      const lastSnap = +localStorage.getItem('tv_snap') || 0;
      if (force || Date.now() - lastSnap > 24 * 60 * 60 * 1000) { await this.post({ key: S.settings.syncKey, device: DEVICE, ops: [], snapshot: snapshot() }); try { localStorage.setItem('tv_snap', Date.now()); } catch (e) {} }
      this.err = ''; this.last = new Date(); this.fails = 0; this.nextTry = 0;
      try { localStorage.setItem('tv_last', this.last.toISOString()); } catch (e) {}
    } catch (e) { this.err = e.message || 'خطأ'; this.fails++; this.nextTry = Date.now() + Math.min(30 * 60e3, 30e3 * 2 ** Math.min(this.fails, 6)); }
    this.busy = false; await this.refresh();
    if (route() === 'settings') renderSyncBox();
  }
};
function chip() {
  const c = $('#syncChip'); const st = S.settings; c.className = 'chip';
  if (!st.scriptUrl) { c.textContent = 'محلي فقط ⚠'; c.classList.add('warn'); }
  else if (Sync.busy) c.textContent = '☁ جاري الرفع…';
  else if (Sync.err) { c.textContent = '⚠ ' + (navigator.onLine ? 'خطأ مزامنة' : 'بدون إنترنت') + (Sync.pending ? ' · ' + Sync.pending : ''); c.classList.add(navigator.onLine ? 'bad' : 'warn'); }
  else if (!navigator.onLine) { c.textContent = '✈ أوفلاين' + (Sync.pending ? ' · ' + Sync.pending + ' بانتظار' : ''); c.classList.add('warn'); }
  else if (Sync.pending) { c.textContent = '⏳ ' + Sync.pending + ' للرفع'; c.classList.add('warn'); }
  else c.textContent = '☁ Drive ✓';
}
function snapshot() {
  return { app: 'triovances', version: 1, exportedAt: nowIso(), device: DEVICE, customers: [...S.customers.values()], items: [...S.items.values()], txns: [...S.txns.values()], settings: { ...S.settings, logo: '' } };
}

/* ================= routing ================= */
const route = () => (location.hash || '#home').slice(1).split('-')[0] || 'home';
const go = r => { if (location.hash === '#' + r) render(); else location.hash = r; };
window.addEventListener('hashchange', () => { closeSheet(); KP.hide(); render(); });
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) go(b.dataset.r); });
$('#syncChip').onclick = () => go('settings');
function setTabs(r) {
  if (VIEW) { $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.r === r)); return; }
  const map = { partners: 'more', customers: 'more', items: 'more', statement: 'more', balances: 'more', stock: 'more', settings: 'more', audit: 'more' };
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.r === (map[r] || r)));
}
let LAST_R = null;
function render() {
  const r = route(); setTabs(r); KP.hide();
  const y = r === LAST_R ? window.scrollY : 0; LAST_R = r; /* same page re-drawn (after a save) → stay where you were */
  const old = $('#view'); const v = old.cloneNode(false); old.replaceWith(v);
  if (VIEW && !['balances', 'statement', 'txns'].includes(r)) { history.replaceState(null, '', '#balances'); return render(); }
  const views = { home: vHome, invoice: vInvoice, payment: vPayment, txns: vTxns, more: vMore, customers: vCustomers, items: vItems, statement: vStatement, balances: vBalances, partners: vPartners, books: v => { go('more'); bookSheet(); }, stock: vStock, settings: vSettings, audit: vAudit };
  try { (views[r] || vHome)(v); } catch (e) { console.error(e); v.innerHTML = `<div class="card"><b>خطأ في العرض:</b> ${esc(e.message)}</div>`; }
  window.scrollTo(0, y); if (y) requestAnimationFrame(() => window.scrollTo(0, y));
}

/* ================= HOME ================= */
function vHome(v) {
  const m = today().slice(0, 7);
  let market = 0, salesM = 0, colM = 0, cashM = 0;
  D.bal.forEach(b => market += b);
  for (const t of D.sorted) if (t.date.startsWith(m)) { if (t.code === 'O' || t.code === 'C' || t.code === 'CR') salesM += moneyOf(t); if (t.code === 'P1') colM -= t.amount; if (t.code === 'RF') colM -= t.amount; if (t.code === 'P2') cashM -= t.amount; }
  const recent = [...D.sorted].sort((a, b) => b.updatedAt > a.updatedAt ? 1 : -1).slice(0, 8);
  const top = [...S.customers.values()].map(c => ({ c, b: balOf(c.id) })).filter(x => x.b > 0.005).sort((a, b) => b.b - a.b).slice(0, 6);
  const stock = [...S.items.values()].filter(i => i.active !== false && usedInBook(i.id)).map(i => ({ i, s: stockOf(i.id) }));
  v.innerHTML = `${!S.txns.size ? `<div class="notice"><b>أهلاً!</b> لنقل بياناتك القديمة من الإكسل: الإعدادات ← استيراد نسخة احتياطية (ملف JSON المرفق)، أو استعادة من Google Drive.</div>` : ''}
  ${!S.settings.scriptUrl ? `<div class="notice">⚠ الحفظ حالياً على هذا الجهاز فقط. فعّل Google Drive من <a href="#settings">الإعدادات</a> حتى تنحفظ كل حركة نسخة ثانية.</div>` : ''}
  <div class="kpis"><div class="kpi hero"><div class="l">رصيد السوق — ${esc(bookName(curBook()))}</div><div class="v money">₪ ${fm(market)}</div></div>
  ${(() => { const fs = (curBook() === 'all' ? books() : [bookById(curBook())]).map(b => finOf(b.id)); const cash = fs.reduce((a, f) => a + f.cash, 0), usd = fs.reduce((a, f) => a + f.usd, 0); const res = {}; fs.forEach(f => Object.entries(f.res).forEach(([n, R]) => { const x = res[n] || (res[n] = { ils: 0, usd: 0 }); x.ils += R.ils; x.usd += R.usd; })); const resH = Object.entries(res).filter(([, R]) => R.ils > 0.004 || R.usd > 0.004).map(([n, R]) => `<div class="kpi" style="grid-column:1/-1"><div class="l">🔒 محجوز لشراء ${esc(n)}</div><div class="v money" style="font-size:20px">₪ ${fm(R.ils)}${R.usd > 0.004 ? ' · $ ' + fm(R.usd) : ''}</div></div>`).join(''); return `<div class="kpi" data-go="partners"><div class="l">كاش شيكل معنا</div><div class="v money">₪ ${fm(cash)}</div></div><div class="kpi" data-go="partners"><div class="l">كاش دولار معنا</div><div class="v money">$ ${fm(usd)}</div></div>${resH}`; })()}
  <div class="kpi"><div class="l">مبيعات هذا الشهر</div><div class="v money">${fm(salesM)}</div></div>
  <div class="kpi"><div class="l">تحصيل هذا الشهر (كاش)</div><div class="v money">${fm(colM)}</div><div class="small mute">خصم كاش: <span class="money">${fm(cashM)}</span></div></div></div>
  <div class="grid3" style="margin-bottom:12px"><button class="btn" data-go="invoice">+ فاتورة</button><button class="btn navy" data-go="payment">+ دفعة</button><button class="btn alt" data-go="customers">+ عميل</button></div>
  ${(() => { const fx = D.sorted.filter(t => t.code === 'FX'); if (!fx.length) return ''; const ils = fx.reduce((a, t) => a + (+t.amount || 0), 0), usd = fx.reduce((a, t) => a + (+t.usd || 0), 0); return `<div class="card"><h3>💱 تحويل لدولار</h3><div class="tot"><span>حوّلنا شيكل</span><b class="money">₪ ${fm(ils)}</b></div><div class="tot"><span>استلمنا دولار</span><b class="money">$ ${fm(usd)}</b></div><div class="tot"><span>معدل السعر</span><b class="money">${usd ? (ils / usd).toFixed(4) : '—'}</b></div></div>`; })()}
  <div class="card"><h3>المخزون المتبقي</h3>${stock.map(({ i, s }) => `<div class="tot"><span>${esc(i.name)}</span><b class="money">${fq(s.remain)}</b></div><div class="bar"><i style="width:${Math.max(0, Math.min(100, s.remain / ((s.opening + s.M + s.XI) || 1) * 100))}%"></i></div>`).join('<div style="height:8px"></div>') || '<div class="mute">لا أصناف</div>'}</div>
  <div class="card"><h3>أعلى الأرصدة</h3><div class="list">${top.map(x => `<div class="it" data-stmt="${x.c.id}"><div class="main"><div class="t1">${esc(custLabel(x.c))}</div><div class="t2">آخر دفعة: ${dmy(D.lastPay.get(x.c.id)) || '—'}</div></div><div class="amt money">${fm(x.b)}</div></div>`).join('') || '<div class="empty">لا أرصدة</div>'}</div></div>
  <div class="card"><h3>آخر الحركات</h3><div class="list">${recent.map(txRow).join('') || '<div class="empty">لا حركات بعد</div>'}</div></div>`;
  bindCommon(v);
}
function txRow(t, bal) {
  const c = CODES[t.code];
  const ps = t.lines?.length && c.goods ? pricesSummary(t) : '';
  const sub = esc(dmy(t.date)) + (t.lines?.length ? ` · <bdi dir="ltr">${esc(itemsSummary(t))}${ps ? ' @ ' + esc(ps) : ''}</bdi>` : '') + (t.note ? ' · ' + esc(t.note) : '');
  return `<div class="it" data-tx="${t.id}"><div class="main"><div class="t1"><span class="tag ${t.code}">${esc(codeLabel(t))}</span> ${esc(c.cust ? custLabel(cust(t.customerId)) : c.ar + partyLabel(t))}${t.deleted ? ' <span class="tag C">محذوفة</span>' : ''}${reconOf(t.id) ? ' <span class="tag O">✓ مطابق</span>' : ''}${linkBadge(t)}</div><div class="t2">${esc(c.cust ? c.ar + ' · ' : '')}${sub}</div></div><div style="text-align:left"><div class="amt money ${moneyOf(t) > 0 ? 'pos' : moneyOf(t) < 0 ? 'neg' : 'mute'}">${fm(moneyOf(t))}</div>${bal != null ? `<div class="small mute money">رصيد ${fm(bal)}</div>` : ''}</div></div>`;
}
/* invoice: how much is covered by payments linked to it */
const invLinked = id => r2((D.linked.get(id) || []).reduce((a, x) => a + x.amt, 0));
function linkBadge(t) {
  if (t.deleted) return '';
  if (t.code === 'P1' || t.code === 'P2') {
    const ids = (t.applyTo || []).map(a => S.txns.get(a.id)).filter(Boolean);
    if (!ids.length) return ` <span class="tag nl">غير مربوطة</span>`;
    /* what was left on each invoice right after this payment */
    return ids.map(o => { const L = (D.linked.get(o.id) || []).filter(x => !x.p.deleted && cmpTx(x.p, t) <= 0); const rem = r2((+o.amount || 0) - L.reduce((a, x) => a + x.amt, 0));
      return ` <span class="tag lk">🔗 <bdi dir="ltr">${esc(codeLabel(o))}</bdi> · ${rem <= 0.004 ? '✓ تسكّرت' : 'باقي ' + fm(rem)}</span>`; }).join('');
  }
  if (t.code === 'O' && D.linked.has(t.id)) { const rem = r2((+t.amount || 0) - invLinked(t.id)); return rem <= 0.004 ? ' <span class="tag lk">🔗 مسكّرة</span>' : ` <span class="tag lk">🔗 باقي ${fm(rem)}</span>`; }
  return '';
}
function bindCommon(v) {
  v.addEventListener('click', e => {
    const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go);
    const tx = e.target.closest('[data-tx]'); if (tx) return txDetail(S.txns.get(tx.dataset.tx));
    const st = e.target.closest('[data-stmt]'); if (st) { STM.cid = st.dataset.stmt; go('statement'); }
  });
}

/* ================= INVOICE (O / C / S / D) ================= */
let INV = null;
const newLine = itemId => { const it = item(itemId) || [...S.items.values()].find(i => i.active !== false); return { itemId: it?.id || '', qty: null, bonus: null, list: it ? +it.price : null, disc: 0, _f: {} }; };
const lastPM = () => { try { return localStorage.getItem('tv_pm') || 'inc'; } catch (e) { return 'inc'; } };
const newInv = (code = 'O') => ({ id: null, priceMode: lastPM(), code, customerId: '', date: today(), lines: [newLine()], cashPct: 0, note: '', showPrev: S.settings.showPrev, showHeader: S.settings.showHeader, _f: {} });
function tiersOf(it) { return String(it?.tiers || '').split(/[,،]/).map(s => s.split('+').map(Number)).filter(a => a.length === 2 && a.every(isFinite)).sort((a, b) => a[0] - b[0]); }
function vInvoice(v) {
  if (!INV) { try { INV = JSON.parse(localStorage.getItem('tv_inv') || 'null'); } catch (e) {} if (!INV || INV.id) INV = newInv(); }
  const I = INV, edit = !!I.id;
  const PM = I.priceMode || 'inc', FX = PM === 'exc' ? 1 / (1 + (+S.settings.vat || 0) / 100) : 1; /* shown = stored(incl. VAT) × FX */
  const seqLabel = edit ? codeLabel(S.txns.get(I.id) || I) : `${I.code} - ${nextSeq(I.code)}`;
  v.innerHTML = `<h2>${edit ? 'تعديل ' + esc(seqLabel) : 'فاتورة / حركة بضاعة'}</h2><div class="small mute" style="margin:-8px 2px 10px">📒 ${esc(bookName(edit ? bookOf(S.txns.get(I.id)) : curBook()))}</div>${!edit && bookById(curBook())?.closed ? '<div class="notice">⚠ هالدفتر مسكّر — بدّل الدفتر من فوق (اضغط على الاسم) قبل ما تسجل مبيعات جديدة.</div>' : ''}
  <div class="card"><div class="seg" id="ivType">${['O', 'C', 'S', 'D', ...(I.code === 'CR' ? ['CR'] : [])].map(k => `<button data-c="${k}" class="${I.code === k ? 'on' : ''}">${CODES[k].ar}</button>`).join('')}</div>
  ${I.code === 'O' || I.code === 'C' || I.code === 'CR' ? `<div class="seg" id="ivPM" style="margin-top:8px"><button data-pm="inc" class="${PM === 'inc' ? 'on' : ''}">الأسعار شاملة الضريبة</button><button data-pm="exc" class="${PM === 'exc' ? 'on' : ''}">الأسعار قبل الضريبة (+${S.settings.vat}%)</button></div>` : ''}
  <div style="height:10px"></div>
  <label class="f"><span>العميل</span><div id="ivCust"></div></label>
  <div id="ivBal" class="small"></div>
  <div class="grid2"><label class="f"><span>التاريخ</span><input type="date" class="in" id="ivDate" value="${esc(I.date)}"></label>
  <label class="f"><span>رقم الحركة</span><input class="in" dir="ltr" value="${esc(seqLabel)}" disabled></label></div></div>
  <div id="ivLines"></div>
  <button class="btn alt wide" id="ivAdd" style="margin-bottom:12px">+ إضافة صنف</button>
  <div class="card">
  ${I.code === 'O' ? `<label class="f"><span>خصم الكاش المتفق عليه % (للتذكير عند الدفع)</span>${numIn('cashPct', I.cashPct ? r2(I.cashPct * 100) : 0, I._f.cashPct)}</label>` : ''}
  <label class="f"><span>ملاحظة</span><input class="in" id="ivNote" value="${esc(I.note)}"></label>
  <label class="sw"><input type="checkbox" id="ivPrev" ${I.showPrev ? 'checked' : ''}> إظهار الحساب السابق في الفاتورة</label>
  <label class="sw"><input type="checkbox" id="ivHead" ${I.showHeader ? 'checked' : ''}> إظهار ترويسة ولوجو Triovances</label>
  <div id="ivTot"></div>
  <div class="grid2" style="margin-top:10px">${edit ? '<button class="btn ghost" id="ivCancel">إلغاء التعديل</button>' : '<button class="btn ghost" id="ivClear">تفريغ</button>'}<button class="btn" id="ivSave">${edit ? 'حفظ التعديل' : 'حفظ'}</button></div>
  <button class="btn alt wide" id="ivPrevw" style="margin-top:8px">معاينة PDF قبل الحفظ</button></div>
  <div id="ivDone"></div>`;
  mountPicker($('#ivCust', v), I.customerId, id => { I.customerId = id; persistInv(); drawLines(); drawTot(); });
  $('#ivType', v).onclick = e => { const b = e.target.closest('[data-c]'); if (!b || edit) { if (edit && b) toast('لا يمكن تغيير نوع حركة محفوظة — احذفها وسجّل جديدة'); return; } I.code = b.dataset.c; if (I.code === 'S' || I.code === 'D') I.lines.forEach(l => l.disc = 1); else I.lines.forEach(l => { if (l.disc === 1) l.disc = 0; }); persistInv(); render(); };
  if ($('#ivPM', v)) $('#ivPM', v).onclick = e => { const b = e.target.closest('[data-pm]'); if (!b) return; I.priceMode = b.dataset.pm; try { localStorage.setItem('tv_pm', I.priceMode); } catch (x) {} I.lines.forEach(l => { l._f = { qty: l._f?.qty, bonus: l._f?.bonus }; }); persistInv(); render(); };
  $('#ivDate', v).onchange = e => { I.date = e.target.value || today(); persistInv(); drawTot(); };
  $('#ivNote', v).oninput = e => { I.note = e.target.value; persistInv(); };
  $('#ivPrev', v).onchange = e => { I.showPrev = e.target.checked; persistInv(); drawTot(); };
  $('#ivHead', v).onchange = e => { I.showHeader = e.target.checked; persistInv(); };
  $('#ivAdd', v).onclick = () => { const used = new Set(I.lines.map(l => l.itemId)); const nx = [...S.items.values()].find(i => i.active !== false && !used.has(i.id)); const l = newLine(nx?.id); if (I.code === 'S' || I.code === 'D') l.disc = 1; I.lines.push(l); persistInv(); drawLines(); drawTot(); };
  v.addEventListener('numchange', e => {
    const el = e.target, k = el.dataset.k, val = e.detail.value, f = e.detail.formula;
    if (k === 'cashPct') { I.cashPct = (val || 0) / 100; I._f.cashPct = f; persistInv(); return; }
    const m = /^l(\d+)\.(\w+)$/.exec(k || ''); if (!m) return;
    const l = I.lines[+m[1]]; const fld = m[2]; l._f = l._f || {};
    if (fld === 'disc') {
      let pct = val || 0;
      const raw = String(e.detail.raw || '');
      if (/[%٪]/.test(raw) || (pct > 0 && pct < 1)) {           // 29.25% or 0.2925 → 29.25 %
        pct = Math.round(pct * 100 * 1e6) / 1e6;
        el.value = plain(r2(pct * 100) / 100); el.dataset.v = r2(pct * 100) / 100; el.dataset.f = ''; el.classList.remove('formula'); f && (l._f.disc = '');
        if (!/[%٪]/.test(raw)) toast(`اعتبرت ${plain(val)} = خصم ${plain(r2(pct * 100) / 100)}%`);
        l.disc = pct / 100; l._f.disc = ''; l._f.net = '';
      } else { l.disc = pct / 100; l._f.disc = f; l._f.net = ''; }
    }
    else if (fld === 'net') { const netInc = (val || 0) / FX; l.disc = l.list ? 1 - netInc / l.list : 0; l._f.net = f; l._f.disc = ''; }
    else if (fld === 'list') { l.list = val == null ? null : val / FX; l._f.list = f; }
    else { l[fld] = val; l._f[fld] = f; }
    persistInv(); drawLineCalc(+m[1]); drawTot();
  });
  if ($('#ivClear', v)) $('#ivClear', v).onclick = async () => { if (await ask('تفريغ الفاتورة؟', 'سيتم مسح المدخلات غير المحفوظة.', 'تفريغ', true)) { INV = newInv(I.code); persistInv(); render(); } };
  if ($('#ivCancel', v)) $('#ivCancel', v).onclick = () => { INV = newInv(); persistInv(); go('txns'); };
  $('#ivSave', v).onclick = () => saveInvoice(v);
  $('#ivPrevw', v).onclick = () => { const t = buildInvTxn(true); if (!t) return; S.txns.set('__preview', t); recompute(); const html = invoiceDoc(t, I); S.txns.delete('__preview'); recompute(); pdfFlow(html, 'معاينة.pdf', '', 'download'); };
  function drawLines() {
    const box = $('#ivLines', v); const free = I.code === 'S' || I.code === 'D';
    box.innerHTML = I.lines.map((l, i) => {
      const it = item(l.itemId); const lp = I.customerId && D.lastPrice.get(I.customerId + '|' + l.itemId);
      const tier = tiersOf(it).filter(t => (l.qty || 0) >= t[0]).pop();
      return `<div class="line" data-i="${i}">
      <div class="row" style="margin-bottom:8px"><select class="in" data-it="${i}" style="flex:1">${[...S.items.values()].filter(x => x.active !== false || x.id === l.itemId).map(x => `<option value="${x.id}" ${x.id === l.itemId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      ${I.lines.length > 1 ? `<button class="btn danger sm" data-rm="${i}" aria-label="حذف">حذف</button>` : ''}</div>
      <div class="grid2"><label class="f"><span>الكمية</span>${numIn(`l${i}.qty`, l.qty, l._f?.qty)}</label><label class="f"><span>بونص (مجاني)</span>${numIn(`l${i}.bonus`, l.bonus, l._f?.bonus)}</label></div>
      ${free ? '' : `<div class="grid3"><label class="f"><span>${PM === 'exc' ? 'السعر قبل ض' : 'السعر شامل ض'}</span>${numIn(`l${i}.list`, l.list == null ? null : Math.round(l.list * FX * 1e4) / 1e4, l._f?.list)}</label><label class="f"><span>خصم %</span>${numIn(`l${i}.disc`, r2(l.disc * 1e4) / 100, l._f?.disc)}</label><label class="f"><span>الصافي ${PM === 'exc' ? 'قبل ض' : 'شامل ض'}</span>${numIn(`l${i}.net`, Math.round(lineNet(l) * FX * 1e4) / 1e4, l._f?.net)}</label></div>`}
      <div class="row">${lp && !free ? `<button class="hint" data-lp="${i}">آخر سعر له: ${fm(lp.net * FX)} (${esc(lp.label)} ${dmy(lp.date)})</button>` : ''}
      ${tier ? `<button class="hint" data-tier="${i}" data-b="${tier[1] * Math.floor((l.qty || 0) / tier[0])}">بونص الشريحة ${tier[0]}+${tier[1]} ← ${tier[1] * Math.floor((l.qty || 0) / tier[0])}</button>` : ''}</div>
      <div class="tot b" data-lt="${i}"></div></div>`;
    }).join('');
    I.lines.forEach((_, i) => drawLineCalc(i));
  }
  function drawLineCalc(i) {
    const l = I.lines[i], box = $(`[data-lt="${i}"]`, v); if (!box) return;
    const free = I.code === 'S' || I.code === 'D';
    box.innerHTML = free ? `<span>كمية خارجة من المخزن</span><span class="money">${fq((l.qty || 0) + (l.bonus || 0))}</span>` : `<span>إجمالي السطر</span><span class="money">${fm(lineTotal(l))}</span>`;
    const net = $(`[data-k="l${i}.net"]`, v), disc = $(`[data-k="l${i}.disc"]`, v);
    if (net && document.activeElement !== net) { const nv = Math.round(lineNet(l) * FX * 1e4) / 1e4; net.dataset.v = nv; if (!l._f?.net) { net.value = plain(nv); net.dataset.f = ''; net.classList.remove('formula'); } }
    if (disc && document.activeElement !== disc) { const dv = r2(l.disc * 1e4) / 100; disc.dataset.v = dv; if (!l._f?.disc) { disc.value = plain(dv); disc.dataset.f = ''; disc.classList.remove('formula'); } }
  }
  function drawTot() {
    const sgn = CODES[I.code].sign; const raw = I.lines.reduce((a, l) => a + lineTotal(l), 0);
    const amount = r2(sgn * raw); const vv = 1 + S.settings.vat / 100;
    const prev = I.customerId ? (edit ? prevBalanceAll(S.txns.get(I.id)) : totalBal(I.customerId)) : 0;
    $('#ivBal', v).innerHTML = I.customerId ? `<div class="okbox">الرصيد ${edit ? 'قبل هذه الحركة' : 'الحالي'}: <span class="money">${fm(prev)}</span> ₪</div>` : '';
    if (I.code === 'CR') { const val = r2(raw); $('#ivTot', v).innerHTML = `<div class="tot"><span>المجموع قبل الضريبة</span><span class="money">${fm(val / vv)}</span></div><div class="tot"><span>الضريبة ${S.settings.vat}%</span><span class="money">${fm(val - val / vv)}</span></div>
       <div class="tot big"><span>بترجع للزبون كاش</span><span class="money">${fm(val)}</span></div><div class="small mute">البضاعة بترجع للمخزن، والمبلغ بيطلع من الكاش، ورصيد الزبون ما بيتغيّر.</div>`; return; }
    $('#ivTot', v).innerHTML = sgn === 0 ? `<div class="tot"><span>القيمة المالية</span><b class="money">0.00</b></div>` :
      `<div class="tot"><span>المجموع قبل الضريبة</span><span class="money">${fm(amount / vv)}</span></div><div class="tot"><span>الضريبة ${S.settings.vat}%</span><span class="money">${fm(amount - amount / vv)}</span></div>
       <div class="tot big"><span>${I.code === 'C' ? 'قيمة المردود' : 'قيمة الفاتورة'}</span><span class="money">${fm(amount)}</span></div>
       ${I.customerId ? `<div class="tot"><span>الرصيد بعد ${edit ? 'التعديل' : 'الحفظ'}</span><b class="money">${fm(prev + amount)}</b></div>` : ''}`;
  }
  $('#ivLines', v).addEventListener('change', e => { const s = e.target.closest('[data-it]'); if (!s) return; const l = I.lines[+s.dataset.it]; const it = item(s.value); l.itemId = s.value; if (I.code !== 'S' && I.code !== 'D') { l.list = +it.price; l.disc = 0; l._f = {}; } persistInv(); drawLines(); drawTot(); });
  $('#ivLines', v).addEventListener('click', e => {
    const rm = e.target.closest('[data-rm]'); if (rm) { I.lines.splice(+rm.dataset.rm, 1); persistInv(); drawLines(); drawTot(); return; }
    const lp = e.target.closest('[data-lp]'); if (lp) { const l = I.lines[+lp.dataset.lp]; const p = D.lastPrice.get(I.customerId + '|' + l.itemId); l.list = p.list; l.disc = p.disc; l._f = { qty: l._f?.qty, bonus: l._f?.bonus }; persistInv(); drawLines(); drawTot(); toast('تم تطبيق نفس السعر السابق'); return; }
    const tr = e.target.closest('[data-tier]'); if (tr) { const l = I.lines[+tr.dataset.tier]; l.bonus = +tr.dataset.b; l._f.bonus = ''; persistInv(); drawLines(); drawTot(); }
  });
  drawLines(); drawTot();
}
function persistInv() { try { localStorage.setItem('tv_inv', JSON.stringify(INV)); } catch (e) {} }
function buildInvTxn(preview) {
  const I = INV;
  if (!I.customerId || !cust(I.customerId)) { toast('اختر العميل', 'bad'); return null; }
  const lines = I.lines.filter(l => (l.qty || 0) > 0 || (l.bonus || 0) > 0);
  if (!lines.length) { toast('أدخل كمية لصنف واحد على الأقل', 'bad'); return null; }
  if (lines.some(l => !item(l.itemId))) { toast('صنف غير معرّف', 'bad'); return null; }
  if ($$('#view input.num.err').length) { toast('صحّح الخانات الحمراء أولاً', 'bad'); return null; }
  const free = I.code === 'S' || I.code === 'D';
  const clean = lines.map(l => ({ itemId: l.itemId, qty: +l.qty || 0, bonus: +l.bonus || 0, list: free ? 0 : +l.list || 0, disc: free ? 0 : +l.disc || 0 }));
  const amount = r2(CODES[I.code].sign * clean.reduce((a, l) => a + lineTotal(l), 0));
  const old = I.id ? S.txns.get(I.id) : null;
  return { ...(old || {}), id: old ? old.id : (preview ? '__preview' : uid('t')), code: I.code, seq: old ? old.seq : nextSeq(I.code), customerId: I.customerId, date: I.date || today(), lines: clean, amount, value: r2(clean.reduce((a, l) => a + lineTotal(l), 0)), cashPct: I.code === 'O' ? +I.cashPct || 0 : 0, note: I.note.trim(), showPrev: I.showPrev, showHeader: I.showHeader, createdAt: old ? old.createdAt : nowIso(), updatedAt: nowIso(), deleted: false };
}
async function saveInvoice(v) {
  const btn = $('#ivSave', v); if (btn.disabled) return;
  const t0 = buildInvTxn(); if (!t0) return;
  const groups = new Map(); for (const l of t0.lines) { const bk = itemBook(l.itemId); if (!groups.has(bk)) groups.set(bk, []); groups.get(bk).push(l); }
  let parts;
  if (groups.size > 1) {
    if (INV.id) return toast('الفاتورة فيها أصناف من شراكتين — احذفها وسجّلها من جديد', 'bad');
    if (!await ask('أصناف من شراكتين', `الفاتورة فيها أصناف ${[...groups.keys()].map(bookName).join(' و ')}. رح تنحفظ كفاتورتين منفصلتين، كل وحدة لشراكتها.`, 'تمام')) return;
    let n = nextSeq(t0.code), ts = Date.now();
    parts = [...groups].map(([bk, lines]) => { const amount = r2(CODES[t0.code].sign * lines.reduce((a, l) => a + lineTotal(l), 0)); return { ...t0, id: uid('t'), seq: n++, bookId: bk, lines, amount, value: r2(lines.reduce((a, l) => a + lineTotal(l), 0)), createdAt: new Date(ts++).toISOString() }; });
  } else parts = [{ ...t0, bookId: [...groups.keys()][0] }];
  const t = parts[0];
  for (const l of t0.lines) { const s = stockOf(l.itemId, null, itemBook(l.itemId)); const was = INV.id ? (S.txns.get(INV.id).lines || []).filter(x => x.itemId === l.itemId).reduce((a, x) => a + x.qty + x.bonus, 0) : 0; if (CODES[t.code].stock < 0 && s.remain + was - l.qty - l.bonus < 0) { if (!await ask('المخزون غير كافٍ', `${item(l.itemId).name}: المتبقي ${fq(s.remain + was)} فقط. هل تريد الحفظ رغم ذلك؟`, 'احفظ رغم ذلك')) return; } }
  btn.disabled = true;
  try {
    const before = INV.id ? S.txns.get(INV.id) : null;
    await save(parts.map(x => ({ store: 'txns', value: x, before: before && x.id === before.id ? before : undefined })));
    if (parts.length > 1) toast('✓ انحفظت كفاتورتين: ' + parts.map(codeLabel).join(' + '), 'ok');
    INV = newInv(t.code); persistInv();
    render(); v = $('#view');
    toast('✓ محفوظ على الجهاز ' + codeLabel(t) + (S.settings.scriptUrl ? ' — جاري الرفع لـ Drive' : ''), 'ok');
    const box = $('#ivDone', v);
    box.innerHTML = `<div class="card"><div class="okbox">✓ تم حفظ ${esc(CODES[t.code].ar)} ${esc(codeLabel(t))} — ${esc(custLabel(cust(t.customerId)))} — <span class="money">${fm(t.amount)}</span></div>${docActions('d')}</div>`;
    bindDoc(box, 'd', () => invoiceDoc(t, t), () => safeName(`${codeLabel(t)} ${custLabel(cust(t.customerId))} ${t.date}.pdf`), () => `${custLabel(cust(t.customerId))} — ${codeLabel(t)}`);
    box.scrollIntoView({ behavior: 'smooth' });
  } catch (e) { toast('لم يتم الحفظ: ' + e.message, 'bad'); btn.disabled = false; }
}

/* ================= PAYMENT (P1 + P2) ================= */
let PAY = null;
const newPay = () => ({ customerId: '', date: today(), mode: 'pay', paid: null, gross: null, disc: 0, pct: null, rest: 'disc', method: 'نقدي', note: '', fifo: false, sel: new Set(), _f: {} });
function payAlloc(P, total) {
  /* commercial rule: an unassigned payment settles the oldest open invoice first, whatever partnership it belongs to */
  const out = new Map(); let rem = r2(total);
  for (const x of openInvoices(P.customerId)) { if (rem <= 0.004) break; const a = r2(Math.min(x.rem, rem)); out.set(x.bk, r2((out.get(x.bk) || 0) + a)); rem = r2(rem - a); }
  if (rem > 0.004) { const bk = curBook() !== 'all' ? curBook() : custBook(P.customerId); out.set(bk, r2((out.get(bk) || 0) + rem)); }
  return [...out].map(([bk, amt]) => ({ bk, amt }));
}
function planPay(P, cash) {
  const p = P.pct; const lines = []; const groups = new Map(); let left = r2(cash);
  const g = bk => { if (!groups.has(bk)) groups.set(bk, { bk, cash: 0, disc: 0, applyCash: [], applyDisc: [] }); return groups.get(bk); };
  const open = openInvoices(P.customerId);
  const sel = P.sel.size ? open.filter(x => P.sel.has(x.t.id)) : open;
  const rest = P.sel.size ? open.filter(x => !P.sel.has(x.t.id)) : [];
  for (const x of sel) {
    if (left <= 0.004) break;
    const d = p ? r2((+x.t.amount || 0) * p) : 0, need = r2(Math.max(0, x.rem - d));
    const G = g(x.bk);
    if (left + 0.004 >= need) { G.cash = r2(G.cash + need); G.applyCash.push({ id: x.t.id, amt: need }); if (d > 0) { G.disc = r2(G.disc + d); G.applyDisc.push({ id: x.t.id, amt: d }); } lines.push({ t: x.t, cash: need, disc: d, closed: true }); left = r2(left - need); }
    else { G.cash = r2(G.cash + left); G.applyCash.push({ id: x.t.id, amt: left }); lines.push({ t: x.t, cash: left, disc: 0, closed: false, rem: r2(x.rem - left) }); left = 0; }
  }
  for (const x of rest) { if (left <= 0.004) break; const a = r2(Math.min(x.rem, left)); const G = g(x.bk); G.cash = r2(G.cash + a); G.applyCash.push({ id: x.t.id, amt: a }); lines.push({ t: x.t, cash: a, disc: 0, closed: a >= x.rem - 0.004, rem: r2(x.rem - a) }); left = r2(left - a); }
  if (left > 0.004) { const G = g(curBook() !== 'all' ? curBook() : custBook(P.customerId)); G.cash = r2(G.cash + left); lines.push({ t: null, cash: left, disc: 0 }); }
  return { groups: [...groups.values()], lines, disc: r2([...groups.values()].reduce((a, x) => a + x.disc, 0)) };
}
const totalBal = cid => r2(books().reduce((a, b) => a + balIn(cid, b.id), 0));
/* open invoices of a customer (all books): payments linked to an invoice close it first, the rest closes the oldest */
function openInvoices(cid) {
  const out = [];
  for (const b of books()) {
    const txs = D.all.filter(t => t.customerId === cid && bookOf(t) === b.id && CODES[t.code]?.cust);
    const debits = txs.filter(t => (+t.amount || 0) > 0);
    const rem = new Map(debits.map(t => [t.id, +t.amount]));
    let pool = 0;
    for (const t of txs) {
      const a = +t.amount || 0; if (a >= 0) continue;
      let left = -a;
      for (const ap of t.applyTo || []) { if (!rem.has(ap.id)) continue; const take = Math.min(+ap.amt || 0, rem.get(ap.id), left); rem.set(ap.id, rem.get(ap.id) - take); left -= take; }
      pool += left;
    }
    for (const t of debits) { if (pool <= 0) break; const take = Math.min(pool, rem.get(t.id)); rem.set(t.id, rem.get(t.id) - take); pool -= take; }
    for (const t of debits) { const r = r2(rem.get(t.id)); if (r > 0.004) out.push({ t, bk: b.id, rem: r }); }
  }
  return out.sort((a, b) => cmpTx(a.t, b.t));
}
function selAlloc(P, total) {
  const list = openInvoices(P.customerId).filter(x => P.sel.has(x.t.id));
  let rem = r2(total); const by = new Map();
  for (const x of list) {
    if (rem <= 0.004) break;
    const take = r2(Math.min(x.rem, rem)); rem = r2(rem - take);
    if (!by.has(x.bk)) by.set(x.bk, { bk: x.bk, amt: 0, apply: [] });
    const g = by.get(x.bk); g.amt = r2(g.amt + take); g.apply.push({ id: x.t.id, amt: take });
  }
  const out = [...by.values()];
  if (rem > 0.004) for (const a of payAlloc(P, rem)) { const g = out.find(o => o.bk === a.bk); if (g) g.amt = r2(g.amt + a.amt); else out.push({ ...a, apply: [] }); }
  return out;
}
function vPayment(v) {
  if (!PAY) PAY = newPay();
  const P = PAY; if (!(P.sel instanceof Set)) P.sel = new Set();
  if (P.mode !== 'rf') P.mode = 'pay';
  if (!P.rest) P.rest = 'disc';
  v.innerHTML = `<h2>${P.mode === 'rf' ? 'رجّعنا مصاري للزبون' : 'تسجيل دفعة'}</h2>
  <div class="card"><label class="f"><span>العميل</span><div id="pyCust"></div></label><div id="pyBal"></div><div id="pyInv"></div>
  ${P.mode === 'rf' ? `<label class="f"><span>المبلغ اللي رجّعناه للزبون ₪</span>${numIn('paid', P.paid, P._f.paid)}</label>` : `
  <div class="grid3"><label class="f"><span>المبلغ ₪</span>${numIn('gross', P.gross)}</label><label class="f"><span>خصم كاش (₪ أو %)</span>${numIn('disc', P.disc || null)}</label><label class="f"><span>الصافي اللي دفعه ₪</span>${numIn('paid', P.paid, P._f.paid)}</label></div>
  <div class="small mute" style="margin:-4px 0 8px">عبّي أي خانتين والثالثة بتنحسب لحالها. للخصم بالنسبة اكتب مثلاً 3%</div>`}
  <div id="pyRest"></div>
  <div class="grid2" style="margin-top:6px"><label class="f"><span>التاريخ</span><input type="date" class="in" id="pyDate" value="${esc(P.date)}"></label>
  <label class="f"><span>طريقة الدفع</span><select class="in" id="pyMeth">${['نقدي', 'شيك', 'تحويل بنكي', 'أخرى'].map(m => `<option ${m === P.method ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>
  <label class="f"><span>ملاحظة (رقم الشيك…)</span><input class="in" id="pyNote" value="${esc(P.note)}"></label>
  <div id="pyPrev"></div><button class="btn wide" id="pySave" style="margin-top:10px">حفظ</button>
  <div style="text-align:center;margin-top:12px"><a href="#" id="pyRf" class="small">${P.mode === 'rf' ? '← رجوع لتسجيل دفعة' : 'رجّعت مصاري للزبون؟ (سند صرف)'}</a></div></div><div id="pyDone"></div>`;
  const selSum = () => r2(openInvoices(P.customerId).filter(x => P.sel.has(x.t.id)).reduce((a, x) => a + x.rem, 0));
  const calc = () => {
    const paid = r2(+P.paid || 0);
    if (P.mode === 'rf') return { cash: paid, disc: 0 };
    if (P.pct != null && P.customerId) return { cash: paid, disc: planPay(P, paid).disc };
    return { cash: paid, disc: r2(Math.max(0, +P.disc || 0)) };
  };
  const drawInv = () => {
    const box = $('#pyInv', v);
    if (!P.customerId || P.mode === 'rf') { box.innerHTML = ''; return; }
    const list = openInvoices(P.customerId);
    for (const id of [...P.sel]) if (!list.some(x => x.t.id === id)) P.sel.delete(id);
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="line" style="margin-bottom:12px"><div class="row" style="justify-content:space-between"><b>الفواتير المفتوحة</b><span class="small mute">اختياري: علّم الفاتورة اللي بيدفع عنها</span></div>
      ${list.map(x => { const t = x.t; const ps = pricesSummary(t); return `<label class="it" style="cursor:pointer;align-items:flex-start"><input type="checkbox" data-inv="${t.id}" ${P.sel.has(t.id) ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--pri);margin-top:3px">
        <div class="main"><div class="t1"><span class="tag ${t.code}">${esc(codeLabel(t))}</span> <span class="small">${dmy(t.date)}</span>${books().length > 1 ? ` <span class="small mute">· ${esc(bookName(x.bk))}</span>` : ''}</div>
        <div style="color:#6b7b7f;font-size:12.5px;line-height:1.4"><bdi dir="ltr">${esc(itemsSummary(t))}${ps ? ' @ ' + esc(ps) : ''}</bdi></div></div>
        <div class="amt" style="text-align:left"><div class="money">${fm(x.rem)}</div>${Math.abs(x.rem - t.amount) > 0.004 ? `<div class="small mute money">من ${fm(t.amount)}</div>` : ''}</div></label>`; }).join('')}</div>`;
  };
  const draw = () => {
    drawInv();
    const tb = P.customerId ? totalBal(P.customerId) : 0;
    $('#pyBal', v).innerHTML = P.customerId ? `<div class="okbox">الرصيد: <span class="money">${fm(tb)}</span> ₪</div>` : '';
    const { cash, disc } = calc(); const ss = P.sel.size ? selSum() : 0;
    $('#pyRest', v).innerHTML = P.mode !== 'rf' && P.sel.size ? `<div class="line" style="margin-bottom:6px"><div class="tot"><span>قيمة الفواتير المختارة</span><b class="money">${fm(ss)}</b></div>${ss - cash - disc > 0.004 ? `<div class="tot"><span>بيضل عليها</span><b class="money">${fm(ss - cash - disc)}</b></div>` : '<div class="small" style="color:var(--pri)">✓ بتتسكّر بالكامل</div>'}</div>` : '';
    if (P.mode === 'rf') {
      $('#pyPrev', v).innerHTML = P.customerId ? `<div class="card" style="background:var(--pri2);border:0;margin:6px 0 0"><div class="small mute">بتستعملها لما الزبون إله رصيد (دافع زيادة) ورجّعتله ياه كاش.</div><div class="tot big"><span>الرصيد بعد الحفظ</span><b class="money">${fm(tb + cash)}</b></div></div>` : '';
      return;
    }
    const tot = r2(cash + disc);
    const plan = P.pct != null && P.customerId && cash > 0 ? planPay(P, cash) : null;
    $('#pyPrev', v).innerHTML = P.customerId && tot > 0 ? `<div class="card" style="background:var(--pri2);border:0;margin:6px 0 0">
      ${plan ? plan.lines.map(l => `<div class="small" style="padding:3px 0;border-bottom:1px solid var(--line)">${l.t ? `<b>${esc(codeLabel(l.t))}</b> (${fm(l.t.amount)}): دفعة <b class="money">${fm(l.cash)}</b>${l.disc ? ` + خصم كاش <b class="money">${fm(l.disc)}</b>` : ''} ${l.closed ? '← ✓ بتتسكّر' : `← بيضل عليها <span class="money">${fm(l.rem)}</span>${P.pct ? ' (الخصم لما تتسكّر)' : ''}`}` : `دفعة على الحساب <b class="money">${fm(l.cash)}</b>`}</div>`).join('') : ''}
      <div class="tot"><span><span class="tag P1">P1</span> دفعة (كاش)</span><b class="money">${fm(cash)}</b></div>
      ${disc > 0 ? `<div class="tot"><span><span class="tag P2">P2</span> خصم كاش</span><b class="money">${fm(disc)}</b></div>` : ''}

      <div class="tot big"><span>الرصيد بعد الحفظ</span><b class="money">${fm(tb - tot)}</b></div></div>` : '';

  };
  mountPicker($('#pyCust', v), P.customerId, id => { P.customerId = id; P.sel = new Set(); draw(); });
  $('#pyInv', v).addEventListener('change', e => {
    const c = e.target.closest('[data-inv]'); if (!c) return;
    if (c.checked) P.sel.add(c.dataset.inv); else P.sel.delete(c.dataset.inv);
    if (P.pct != null) { const pl = planPay(P, +P.paid || 0); P.disc = pl.disc; P.gross = r2((+P.paid || 0) + pl.disc); setF('gross', P.gross); }
    else if (P.sel.size && P.paid == null) { P.gross = selSum(); P.grossUser = false; P.paid = r2(P.gross - (+P.disc || 0)); setF('gross', P.gross); setF('paid', P.paid); }
    draw();
  });
  const setF = (k, val) => { const el = $(`[data-k="${k}"]`, v); if (!el || document.activeElement === el) return; el.value = val == null ? '' : plain(val); el.dataset.v = val == null ? '' : val; el.dataset.f = ''; el.classList.remove('formula', 'err'); el._committed = el.value; };
  const sync3 = from => {
    const g = P.gross, d = +P.disc || 0, n = P.paid;
    if (from === 'paid') { if (P.grossUser && g != null && g >= n) { P.disc = r2(g - n); } else { P.gross = r2((n || 0) + d); } }
    else { if (g != null) P.paid = r2(g - d); }
    setF('gross', P.gross); setF('disc', P.disc || null); setF('paid', P.paid);
  };
  v.addEventListener('numchange', e => {
    const k = e.target.dataset.k, val = e.detail.value;
    if (k === 'paid') { P.paid = val; P._f.paid = e.detail.formula; if (P.mode !== 'rf') { if (P.pct != null) { const pl = planPay(P, +val || 0); P.disc = pl.disc; P.gross = r2((+val || 0) + pl.disc); setF('gross', P.gross); } else sync3('paid'); } }
    else if (k === 'gross') { P.gross = val; P.grossUser = val != null; P.pct = null; sync3('gross'); }
    else if (k === 'disc') {
      const raw = String(e.detail.raw || '');
      if (/[%٪]/.test(raw) && val) { P.pct = val; const el = $('[data-k="disc"]', v); if (el) { el.value = plain(r2(val * 1e4) / 100) + '%'; el.dataset.f = ''; el.classList.remove('formula'); el._committed = el.value; } const pl = planPay(P, +P.paid || 0); P.disc = pl.disc; P.gross = r2((+P.paid || 0) + pl.disc); setF('gross', P.gross); }
      else { P.pct = null; P.disc = val || 0; sync3('disc'); }
    }
    else return;
    draw();
  });
  $('#pyDate', v).onchange = e => P.date = e.target.value || today();
  $('#pyMeth', v).onchange = e => P.method = e.target.value;
  $('#pyNote', v).oninput = e => P.note = e.target.value;
  $('#pyRf', v).onclick = e => { e.preventDefault(); P.mode = P.mode === 'rf' ? 'pay' : 'rf'; P.sel = new Set(); render(); };
  $('#pySave', v).onclick = async () => {
    const btn = $('#pySave', v); if (btn.disabled) return;
    if (!P.customerId) return toast('اختر العميل', 'bad');
    if ($$('#view input.num.err').length) return toast('صحّح الخانات الحمراء أولاً', 'bad');
    const { cash, disc } = calc();
    if (cash < 0) return toast('المبلغ بالسالب', 'bad');
    if (cash <= 0 && disc <= 0) return toast('اكتب المبلغ اللي دفعه', 'bad');
    btn.disabled = true;
    if (P.mode === 'rf') {
      const t = { id: uid('t'), code: 'RF', seq: nextSeq('RF'), bookId: (books().map(b => ({ b: b.id, v: balIn(P.customerId, b.id) })).sort((a, b) => a.v - b.v)[0] || {}).b || firstBook(), customerId: P.customerId, date: P.date, lines: [], amount: r2(cash), method: P.method, note: P.note.trim(), createdAt: nowIso(), updatedAt: nowIso(), deleted: false };
      try {
        await save([{ store: 'txns', value: t }]); const keepCust = P.customerId; PAY = newPay(); PAY.customerId = keepCust;
        render(); v = $('#view'); toast('✓ محفوظ ' + codeLabel(t), 'ok');
        const box = $('#pyDone', v); const st = { showPrev: S.settings.showPrev, showHeader: S.settings.showHeader };
        box.innerHTML = `<div class="card"><div class="okbox">✓ ${esc(codeLabel(t))}: <span class="money">${fm(t.amount)}</span></div>${docActions('r')}</div>`;
        bindDoc(box, 'r', () => receiptDoc([t], st), () => safeName(`${codeLabel(t)} ${custLabel(cust(t.customerId))} ${t.date}.pdf`), () => `سند صرف — ${custLabel(cust(t.customerId))}`);
      } catch (e) { toast('لم يتم الحفظ: ' + e.message, 'bad'); btn.disabled = false; }
      return;
    }
    const tot = r2(cash + disc);
    if (P.pct != null) {
      const pl = planPay(P, cash); const pairId = pl.groups.length > 1 || pl.disc > 0 ? uid('pr') : undefined; let ts = Date.now(); const out = [];
      let s1 = nextSeq('P1'), s2 = nextSeq('P2');
      for (const G of pl.groups) {
        const codes = G.applyCash.map(x => codeLabel(S.txns.get(x.id))).join('، ');
        const n = [codes ? 'عن ' + codes : '', P.note.trim()].filter(Boolean).join(' — ');
        if (G.cash > 0) out.push({ id: uid('t'), code: 'P1', seq: s1++, bookId: G.bk, customerId: P.customerId, date: P.date, lines: [], amount: -G.cash, method: P.method, note: n, applyTo: G.applyCash, pairId, createdAt: new Date(ts++).toISOString(), updatedAt: nowIso(), deleted: false });
        if (G.disc > 0) out.push({ id: uid('t'), code: 'P2', seq: s2++, bookId: G.bk, customerId: P.customerId, date: P.date, lines: [], amount: -G.disc, method: '', note: `خصم كاش ${fm(P.pct * 100)}% عن ` + G.applyDisc.map(x => codeLabel(S.txns.get(x.id))).join('، '), applyTo: G.applyDisc, pairId, createdAt: new Date(ts++).toISOString(), updatedAt: nowIso(), deleted: false });
      }
      try {
        await save(out.map(t => ({ store: 'txns', value: t })));
        const keepCust = P.customerId; PAY = newPay(); PAY.customerId = keepCust; render(); v = $('#view');
        toast('✓ محفوظ ' + out.map(codeLabel).join(' + '), 'ok');
        const box = $('#pyDone', v); const st = { showPrev: S.settings.showPrev, showHeader: S.settings.showHeader };
        box.innerHTML = `<div class="card"><div class="okbox">✓ ${out.map(t => `${esc(codeLabel(t))}: <span class="money">${fm(-t.amount)}</span>`).join(' · ')}</div>${docActions('r')}</div>`;
        bindDoc(box, 'r', () => receiptDoc(out, st), () => safeName(`${out.map(codeLabel).join(' ')} ${custLabel(cust(out[0].customerId))} ${out[0].date}.pdf`), () => `سند قبض — ${custLabel(cust(out[0].customerId))}`);
      } catch (e) { toast('لم يتم الحفظ: ' + e.message, 'bad'); btn.disabled = false; }
      return;
    }
    const alloc = P.sel.size ? selAlloc(P, tot) : payAlloc(P, tot);
    const pairId = (cash > 0 && disc > 0) || alloc.length > 1 ? uid('pr') : undefined; let ts = Date.now(); const out = [];
    let s1 = nextSeq('P1'), s2 = nextSeq('P2'), cashLeft = cash;
    const discNote = disc > 0 ? `خصم كاش ${fm(disc / tot * 100)}%` : '';
    alloc.forEach((a, i) => {
      const ci = i === alloc.length - 1 ? r2(cashLeft) : r2(a.amt * cash / tot); const di = r2(a.amt - ci); cashLeft = r2(cashLeft - ci);
      const codes = (a.apply || []).map(x => codeLabel(S.txns.get(x.id))).join('، ');
      const n = [codes ? 'عن ' + codes : '', P.note.trim()].filter(Boolean).join(' — ');
      const ap = f => (a.apply || []).map(x => ({ id: x.id, amt: r2(x.amt * f) }));
      if (ci > 0) out.push({ id: uid('t'), code: 'P1', seq: s1++, bookId: a.bk, customerId: P.customerId, date: P.date, lines: [], amount: -ci, method: P.method, note: n, applyTo: ap(a.amt ? ci / a.amt : 0), pairId, createdAt: new Date(ts++).toISOString(), updatedAt: nowIso(), deleted: false });
      if (di > 0) out.push({ id: uid('t'), code: 'P2', seq: s2++, bookId: a.bk, customerId: P.customerId, date: P.date, lines: [], amount: -di, method: '', note: [discNote, n].filter(Boolean).join(' — '), applyTo: ap(a.amt ? di / a.amt : 0), pairId, createdAt: new Date(ts++).toISOString(), updatedAt: nowIso(), deleted: false });
    });
    try {
      await save(out.map(t => ({ store: 'txns', value: t })));
      const keepCust = P.customerId; PAY = newPay(); PAY.customerId = keepCust;
      render(); v = $('#view');
      toast('✓ محفوظ على الجهاز ' + out.map(codeLabel).join(' + '), 'ok');
      const box = $('#pyDone', v); const st = { showPrev: S.settings.showPrev, showHeader: S.settings.showHeader };
      box.innerHTML = `<div class="card"><div class="okbox">✓ ${out.map(t => `${esc(codeLabel(t))}: <span class="money">${fm(-t.amount)}</span>`).join(' · ')}</div>${docActions('r')}</div>`;
      bindDoc(box, 'r', () => receiptDoc(out, st), () => safeName(`${out.map(codeLabel).join(' ')} ${custLabel(cust(out[0].customerId))} ${out[0].date}.pdf`), () => `سند قبض — ${custLabel(cust(out[0].customerId))}`);
    } catch (e) { toast('لم يتم الحفظ: ' + e.message, 'bad'); btn.disabled = false; }
  };
  draw();
}

/* ================= TRANSACTIONS ================= */
const TXF = { q: '', cid: '', code: '', from: '', to: '', del: false, open: false, n: 80, recon: false, rs: 'un' };
const RSEL = new Set();
const reconOf = id => (S.settings.recon || {})[id];
const RECON_CODES = ['P1', 'RF'];
function reconSum(ok) { const s = D.sorted.filter(t => RECON_CODES.includes(t.code) && !!reconOf(t.id) === ok).reduce((a, t) => a + Math.abs(+t.amount || 0), 0); return '· ₪ ' + fm(s); }
function txMatch(t, q) { return !q || normAr(custLabel(cust(t.customerId)) + codeLabel(t) + (t.note || '') + CODES[t.code].ar + itemsSummary(t) + (t.lines || []).map(l => item(l.itemId)?.name || '').join(' ')).includes(q) || normAr(codeLabel(t)) === q; }
function txQuery() {
  const q = normAr(TXF.q);
  const ok = t => (!TXF.cid || t.customerId === TXF.cid) && (!TXF.code || (TXF.code === 'NL' ? (t.code === 'P1' || t.code === 'P2') && !t.applyTo?.length : t.code === TXF.code)) && (!TXF.from || t.date >= TXF.from) && (!TXF.to || t.date <= TXF.to) && txMatch(t, q);
  if (TXF.cid && !TXF.open && !TXF.del && !TXF.recon) {
    let bal = 0; const rows = [];
    for (const t of D.all) {
      if (t.customerId !== TXF.cid || !CODES[t.code]?.cust) continue;
      if (TXF.from && t.date < TXF.from) { bal += moneyOf(t); continue; }
      bal += moneyOf(t);
      if (ok(t)) rows.push({ t, bal: r2(bal) });
      if (!TXF.to || t.date <= TXF.to) rows.end = r2(bal);
    }
    rows.open = r2(D.all.filter(t => t.customerId === TXF.cid && CODES[t.code]?.cust && TXF.from && t.date < TXF.from).reduce((a, t) => a + moneyOf(t), 0));
    return rows;
  }
  if (TXF.open) {
    const rows = []; for (const c of S.customers.values()) for (const x of openInvoices(c.id)) if (ok(x.t)) rows.push({ t: x.t, rem: x.rem });
    return rows.sort((a, b) => (custLabel(cust(a.t.customerId))).localeCompare(custLabel(cust(b.t.customerId)), 'ar') || cmpTx(a.t, b.t));
  }
  const src = TXF.del ? [...S.txns.values()].filter(t => t.deleted) : D.sorted;
  const rk = t => !TXF.recon || (TXF.rs === 'un' ? !reconOf(t.id) : !!reconOf(t.id));
  return src.filter(t => ok(t) && rk(t)).sort((a, b) => -cmpTx(a, b)).map(t => ({ t }));
}
function txReportDoc(rows, showHeader) {
  if (TXF.cid && rows.length && rows[0].bal != null) {
    const c = cust(TXF.cid); let dr = 0, cr = 0;
    const tr = rows.map(({ t, bal }) => { const a = moneyOf(t); if (a > 0) dr += a; else cr -= a; const ps = t.lines?.length && CODES[t.code]?.goods ? pricesSummary(t) : '';
      return `<tr><td>${dmy(t.date)}</td><td>${esc(codeLabel(t))}</td><td class="ar">${esc(CODES[t.code].ar)}${t.lines?.length ? ' — <bdi dir="ltr">' + esc(itemsSummary(t)) + (ps ? ' @ ' + esc(ps) : '') + '</bdi>' : ''}${t.note ? ' — ' + esc(t.note) : ''}</td><td class="n">${a > 0 ? fm(a) : ''}</td><td class="n">${a < 0 ? fm(-a) : ''}</td><td class="n"><b>${fm(bal)}</b></td></tr>`; }).join('');
    return `<div class="doc">${docHead({ title: 'STATEMENT OF ACCOUNT / كشف حساب', code: (TXF.from ? 'من ' + dmy(TXF.from) : 'من البداية') + (TXF.to ? ' إلى ' + dmy(TXF.to) : ''), date: today(), customer: custLabel(c), showHeader })}
      <table class="st"><thead><tr><th>التاريخ</th><th>الكود</th><th>البيان</th><th class="n">مدين</th><th class="n">دائن</th><th class="n">الرصيد</th></tr></thead>
      <tbody>${TXF.from ? `<tr><td></td><td></td><td class="ar">رصيد سابق</td><td></td><td></td><td class="n"><b>${fm(rows.open || 0)}</b></td></tr>` : ''}${tr}</tbody></table>
      <div class="sum"><div><span>مجموع مدين</span><span>${fm(dr)}</span></div><div><span>مجموع دائن</span><span>${fm(cr)}</span></div><div class="ln"><span>الرصيد</span><span>${fm(rows[rows.length - 1].bal)}</span></div></div></div>`;
  }
  const filt = [TXF.q && `بحث: ${TXF.q}`, TXF.code && CODES[TXF.code]?.ar, TXF.open && 'المفتوح فقط (اللي لسا عليه)', TXF.del && 'المحذوفة', TXF.from && 'من ' + dmy(TXF.from), TXF.to && 'إلى ' + dmy(TXF.to)].filter(Boolean).join(' · ') || 'كل الحركات';
  let tot = 0, lastC = null;
  const body = rows.map(({ t, rem }) => {
    const v = rem != null ? rem : moneyOf(t); tot += v;
    const ps = t.lines?.length && CODES[t.code]?.goods ? pricesSummary(t) : '';
    let sub = '';
    if (TXF.open && t.customerId !== lastC) { const cs = rows.filter(r => r.t.customerId === t.customerId).reduce((a, r) => a + r.rem, 0); sub = `<tr style="background:#eef4f2;font-weight:700"><td colspan="4" class="ar">${esc(custLabel(cust(t.customerId)))}</td><td class="n">${fm(cs)}</td></tr>`; lastC = t.customerId; }
    return sub + `<tr><td>${dmy(t.date)}</td><td>${esc(codeLabel(t))}</td><td class="ar">${TXF.open ? '' : esc(custLabel(cust(t.customerId)) || CODES[t.code].ar)}</td><td><bdi dir="ltr">${esc(itemsSummary(t))}${ps ? ' @ ' + esc(ps) : ''}</bdi>${t.note ? ' <span style="color:#666">' + esc(t.note) + '</span>' : ''}</td><td class="n">${fm(v)}</td></tr>`;
  }).join('');
  return `<div class="doc">${docHead({ title: 'REPORT / كشف', code: filt, date: today(), customer: TXF.q || 'كل الزبائن', showHeader })}
    <table class="st"><thead><tr><th>التاريخ</th><th>الكود</th><th>${TXF.open ? '' : 'الزبون'}</th><th>الأصناف</th><th class="n">${TXF.open ? 'الباقي' : 'القيمة'}</th></tr></thead><tbody>${body}</tbody></table>
    <div class="sum"><div class="ln"><span>${rows.length} ${TXF.open ? 'فاتورة مفتوحة' : 'حركة'} — المجموع</span><span>${fm(tot)}</span></div></div></div>`;
}
function vTxns(v) {
  v.innerHTML = `<h2>الحركات والكشوفات</h2><div class="card">
  <div class="row" style="gap:6px;margin-bottom:8px;flex-wrap:nowrap"><div id="tcust" style="flex:1"></div>${TXF.cid ? '<button class="btn ghost sm" id="tcx" style="height:46px">× كل الزبائن</button>' : ''}</div>
  <input class="in" id="tq" placeholder="🔎 ابحث: زبون، مدينة، صنف (ve / me)، رقم فاتورة…" value="${esc(TXF.q)}">
  <div class="seg" id="tc" style="margin-top:8px"><button data-c="">الكل</button>${VIEW ? '' : '<button data-c="open">المفتوح فقط</button><button data-c="NL">🔗 دفعات غير مربوطة</button>'}${(VIEW ? VIEW_CODES : Object.keys(CODES)).map(k => `<button data-c="${k}">${k} ${CODES[k].ar}</button>`).join('')}${VIEW ? '' : '<button data-c="del">المحذوفة</button>'}</div>
  <div class="grid2" style="margin-top:8px"><label class="f"><span>من</span><input type="date" class="in" id="tf" value="${TXF.from}"></label><label class="f"><span>إلى</span><input type="date" class="in" id="tt" value="${TXF.to}"></label></div>
  ${VIEW ? '' : `<button class="btn ${TXF.recon ? '' : 'alt'} wide" id="trc" style="margin:4px 0 8px">${TXF.recon ? '✓ وضع مطابقة الكاش — اضغط للخروج' : '💵 مطابقة كاش مع المندوب'}</button>`}
  ${TXF.recon ? `<div class="seg" id="trs" style="margin-bottom:8px"><button data-rs="un" class="${TXF.rs === 'un' ? 'on' : ''}">لسا ما تطابق ${reconSum(false)}</button><button data-rs="ok" class="${TXF.rs === 'ok' ? 'on' : ''}">المطابق ${reconSum(true)}</button></div>` : ''}
  ${TXF.cid && !VIEW ? '<button class="btn alt wide" id="tlv" style="margin-top:8px">🔗 الطلبيات ودفعاتها (ربط)</button>' : ''}
  <div id="tsum"></div>${docActions('x')}</div><div class="card"><div class="list" id="tl"></div><button class="btn ghost wide" id="tmore" hidden>عرض المزيد</button></div>`;
  const draw = () => {
    $$('#tc button', v).forEach(b => b.classList.toggle('on', TXF.del ? b.dataset.c === 'del' : TXF.open ? b.dataset.c === 'open' : b.dataset.c === TXF.code));
    const q = normAr(TXF.q); const rows = txQuery(); const list = rows.map(r => r.t);
    if (rows.length && rows[0].bal != null) {
      $('#tsum', v).innerHTML = `<div class="okbox" style="margin:8px 0">كشف حساب: ${esc(custLabel(cust(TXF.cid)))} — الرصيد <span class="money">${fm(rows.end ?? rows[rows.length - 1].bal)}</span> ₪${TXF.from ? ` · رصيد سابق <span class="money">${fm(rows.open)}</span>` : ''}${TXF.code || TXF.q || TXF.to ? `<br>المعروض: ${rows.length} حركة · المجموع <span class="money">${fm(rows.reduce((a, r) => a + moneyOf(r.t), 0))}</span>` : ''}</div>`;
      $('#tl', v).innerHTML = rows.map(({ t, bal }) => txRow(t, bal)).join('');
      $('#tmore', v).hidden = true; return;
    }
    const sums = {}; rows.forEach(r => sums[r.t.code] = (sums[r.t.code] || 0) + (r.rem != null ? r.rem : moneyOf(r.t)));
    const qIt = q ? [...S.items.values()].filter(i => normAr(i.name).includes(q) || normAr(i.code) === q) : [];
    const qtyLine = qIt.length === 1 && !TXF.open ? (() => { const id = qIt[0].id; let out = 0; list.forEach(t => { const k = CODES[t.code]?.stock || 0; if (k < 0) (t.lines || []).forEach(l => { if (l.itemId === id) out += (+l.qty || 0) + (+l.bonus || 0); }); }); return ` · طالع من المخزن: <b>${fq(out)}</b> ${esc(qIt[0].name)}`; })() : '';
    $('#tsum', v).innerHTML = `<div class="small mute" style="margin:6px 0">${rows.length} ${TXF.open ? 'فاتورة مفتوحة' : 'حركة'}${qtyLine} · ${Object.entries(sums).filter(([, s]) => Math.abs(s) > 0.004).map(([k, s]) => `<span class="tag ${k}">${k}</span> <span class="money">${fm(s)}</span>`).join(' &nbsp; ')}</div>`;
    if (TXF.recon) {
      $('#tl', v).innerHTML = rows.slice(0, TXF.n).map(({ t }) => `<label class="it" style="cursor:pointer;align-items:center"><input type="checkbox" data-rc="${t.id}" ${RSEL.has(t.id) ? 'checked' : ''} style="width:24px;height:24px;accent-color:var(--pri)">
        <div class="main"><div class="t1"><span class="tag ${t.code}">${esc(codeLabel(t))}</span> ${esc(custLabel(cust(t.customerId)) || CODES[t.code].ar)}</div><div class="t2">${dmy(t.date)}${t.method ? ' · ' + esc(t.method) : ''}${reconOf(t.id) ? ' · ✓ مطابق ' + dmy(reconOf(t.id)) : ''}</div></div>
        <div class="amt money">${fm(Math.abs(moneyOf(t)))}</div></label>`).join('') || '<div class="empty">ما في إشي</div>';
      $('#tmore', v).hidden = rows.length <= TXF.n; drawBar(); return;
    }
    $('#tl', v).innerHTML = rows.slice(0, TXF.n).map(r => r.rem != null ? txRow({ ...r.t, amount: r.rem, value: r.rem, note: (r.t.note ? r.t.note + ' · ' : '') + 'الباقي من ' + fm(r.t.amount) }) : txRow(r.t)).join('') || '<div class="empty">لا نتائج</div>';
    $('#tmore', v).hidden = rows.length <= TXF.n;
  };
  const bar = document.createElement('div'); bar.id = 'rbar';
  bar.style.cssText = 'position:fixed;inset-inline:0;bottom:calc(62px + env(safe-area-inset-bottom));z-index:24;background:var(--card);border-top:2px solid var(--pri);box-shadow:0 -6px 18px rgba(0,0,0,.12);padding:8px 12px;display:none';
  v.appendChild(bar);
  function drawBar() {
    if (!TXF.recon) { bar.style.display = 'none'; return; }
    const sel = [...RSEL].map(id => S.txns.get(id)).filter(Boolean); const sum = sel.reduce((a, t) => a + Math.abs(moneyOf(t)), 0);
    bar.style.display = 'block';
    bar.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:6px"><b>مختار ${sel.length}</b><b class="money" style="font-size:20px">₪ ${fm(sum)}</b></div>
      <div class="grid3"><button class="btn ghost sm" id="rall">تحديد الكل</button>${TXF.rs === 'un' && sel.length === 1 ? '<button class="btn ghost sm" id="rold" style="grid-column:1/-1">✓ هاي وكل اللي أقدم منها مطابقين</button>' : ''}<button class="btn ghost sm" id="rnone">مسح التحديد</button>${TXF.rs === 'un' ? `<button class="btn sm" id="rok" ${sel.length ? '' : 'disabled'}>✓ مطابق</button>` : `<button class="btn danger sm" id="rundo" ${sel.length ? '' : 'disabled'}>إلغاء المطابقة</button>`}</div>`;
    $('#rall', bar).onclick = () => { txQuery().forEach(r => RSEL.add(r.t.id)); draw(); };
    $('#rnone', bar).onclick = () => { RSEL.clear(); draw(); };
    if ($('#rold', bar)) $('#rold', bar).onclick = () => { const t0 = sel[0]; txQuery().forEach(r => { if (cmpTx(r.t, t0) <= 0) RSEL.add(r.t.id); }); draw(); };
    const setRecon = async on => {
      const m = { ...(S.settings.recon || {}) }; const ids = [...RSEL];
      ids.forEach(id => { if (on) m[id] = today(); else delete m[id]; });
      try { await saveSettings({ ...S.settings, recon: m }); toast(on ? `✓ تطابق ${ids.length} — ₪ ${fm(sum)}` : 'تم إلغاء المطابقة', 'ok'); RSEL.clear(); draw(); } catch (e) { toast(e.message, 'bad'); }
    };
    if ($('#rok', bar)) $('#rok', bar).onclick = async () => { if (await ask('تأكيد المطابقة', `${sel.length} حركة بمجموع ₪ ${fm(sum)} — مطابقة مع المندوب؟`, 'مطابق')) setRecon(true); };
    if ($('#rundo', bar)) $('#rundo', bar).onclick = () => setRecon(false);
  }
  $('#tl', v).addEventListener('change', e => { const c = e.target.closest('[data-rc]'); if (!c) return; if (c.checked) RSEL.add(c.dataset.rc); else RSEL.delete(c.dataset.rc); drawBar(); });
  if ($('#trc', v)) $('#trc', v).onclick = () => { TXF.recon = !TXF.recon; RSEL.clear(); if (TXF.recon) { TXF.code = 'P1'; TXF.open = false; TXF.del = false; TXF.rs = 'un'; } render(); };
  if ($('#trs', v)) $('#trs', v).onclick = e => { const b = e.target.closest('[data-rs]'); if (!b) return; TXF.rs = b.dataset.rs; RSEL.clear(); render(); };
  mountPicker($('#tcust', v), TXF.cid, id => { TXF.cid = id; TXF.open = false; TXF.code = ''; render(); }, { allowAdd: false, placeholder: '👤 اختار زبون ← كشف حسابه' });
  if ($('#tlv', v)) $('#tlv', v).onclick = () => linkView(TXF.cid);
  if ($('#tcx', v)) $('#tcx', v).onclick = () => { TXF.cid = ''; render(); };
  $('#tq', v).oninput = e => { TXF.q = e.target.value; TXF.n = 80; draw(); };
  $('#tc', v).onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; const c = b.dataset.c; TXF.del = c === 'del'; TXF.open = c === 'open'; TXF.code = TXF.del || TXF.open ? '' : c; draw(); };
  $('#tf', v).onchange = e => { TXF.from = e.target.value; draw(); };
  $('#tt', v).onchange = e => { TXF.to = e.target.value; draw(); };
  $('#tmore', v).onclick = () => { TXF.n += 150; draw(); };
  if (TXF.recon) v.style.paddingBottom = '130px';
  bindDoc(v, 'x', () => txReportDoc(txQuery(), S.settings.showHeader), () => safeName(`كشف ${TXF.q || (TXF.open ? 'السوق' : 'الحركات')} ${today()}.pdf`), () => 'كشف — ' + (TXF.q || 'كل الزبائن'));
  bindCommon(v); draw();
}
function txDetail(t) {
  if (!t) return;
  const c = CODES[t.code], prev = c.cust ? prevBalance(t) : 0;
  const lines = (t.lines || []).map(l => `<tr><td>${esc(item(l.itemId)?.name || '?')}</td><td class="n">${fq(l.qty)}</td><td class="n">${fq(l.bonus || 0)}</td><td class="n">${fm(l.list)}</td><td class="n">${(r2((l.disc || 0) * 1e4) / 100).toFixed(2)}%</td><td class="n">${fm(lineNet(l))}</td></tr>`).join('');
  const s = openSheet(`<h3><span class="tag ${t.code}">${esc(codeLabel(t))}</span> ${esc(c.ar)}</h3>
    <div class="b">${esc(c.cust ? custLabel(cust(t.customerId)) : c.ar + partyLabel(t))}</div><div class="small mute" ${VIEW ? 'hidden' : ''}>📒 ${esc(bookName(bookOf(t)))}${books().length > 1 && !t.deleted ? ' · <a href="#" id="xm">نقل لدفتر آخر</a>' : ''}</div><div class="mute small">${dmy(t.date)}${t.method ? ' · ' + esc(t.method) : ''}${t.note ? ' · ' + esc(t.note) : ''}</div>
    ${t.priceNote ? `<div class="small mute">ملاحظة سعر من الإكسل: ${esc(t.priceNote)}</div>` : ''}
    ${lines ? `<div class="scroll" style="margin:10px 0"><table class="t"><thead><tr><th>الصنف</th><th class="n">كمية</th><th class="n">بونص</th><th class="n">السعر</th><th class="n">خصم</th><th class="n">الصافي</th></tr></thead><tbody>${lines}</tbody></table></div>` : ''}
    <div class="tot big"><span>القيمة</span><span class="money">${fm(t.amount)}</span></div>
    ${c.cust ? `<div class="tot"><span>الرصيد قبلها</span><span class="money">${fm(prev)}</span></div><div class="tot"><span>الرصيد بعدها</span><span class="money">${fm(prev + (+t.amount || 0))}</span></div>` : ''}
    <div class="small mute" style="margin:6px 0">أُنشئت ${esc(new Date(t.createdAt).toLocaleString('en-GB'))} · آخر تعديل ${esc(new Date(t.updatedAt).toLocaleString('en-GB'))}</div>
    ${!VIEW && (t.code === 'P1' || t.code === 'P2') && !t.deleted ? `<button class="btn ghost wide" id="xl" style="margin-top:8px">🔗 ربط بفاتورة${t.applyTo?.length ? ' (مربوطة: ' + t.applyTo.map(x => esc(codeLabel(S.txns.get(x.id) || { code: '?', seq: '' }))).join('، ') + ')' : ''}</button>` : ''}
    ${VIEW ? (c.cust ? '<button class="btn alt wide" id="xd" style="margin-top:8px">PDF / مشاركة</button>' : '') : `<div class="grid3" style="margin-top:8px">${t.deleted ? '<button class="btn" id="xr">استرجاع</button>' : `<button class="btn" id="xe">تعديل</button>${c.cust ? '<button class="btn alt" id="xd">PDF / طباعة</button>' : ''}<button class="btn danger" id="xx">حذف</button>`}</div>`}`);
  if ($('#xe', s)) $('#xe', s).onclick = () => editTxn(t);
  if ($('#xm', s)) $('#xm', s).onclick = e => { e.preventDefault(); moveTxnSheet(t); };
  if ($('#xl', s)) $('#xl', s).onclick = () => linkSheet(t);
  if ($('#xd', s)) $('#xd', s).onclick = () => openTxnDoc(t);
  if ($('#xx', s)) $('#xx', s).onclick = async () => {
    const grp = t.pairId ? [...S.txns.values()].filter(x => x.pairId === t.pairId && !x.deleted) : [t];
    if (!await ask('حذف الحركة؟', `سيتم حذف ${grp.map(codeLabel).join(' + ')} (تبقى محفوظة في سجل المحذوفات ويمكن استرجاعها).`, 'حذف', true)) return;
    try { await save(grp.map(x => ({ store: 'txns', value: { ...x, deleted: true, updatedAt: nowIso() }, before: x, action: 'حذف' }))); toast('تم الحذف'); render(); } catch (e) { toast(e.message, 'bad'); }
  };
  if ($('#xr', s)) $('#xr', s).onclick = async () => { try { await save([{ store: 'txns', value: { ...t, deleted: false, updatedAt: nowIso() }, before: t, action: 'استرجاع' }]); closeSheet(); toast('تم الاسترجاع', 'ok'); render(); } catch (e) { toast(e.message, 'bad'); } };
}
function editTxn(t) {
  const c = CODES[t.code];
  if (c.goods) {
    INV = { id: t.id, code: t.code, customerId: t.customerId, date: t.date, lines: t.lines.map(l => ({ ...l, _f: {} })), cashPct: t.cashPct || 0, note: t.note || '', showPrev: t.showPrev ?? S.settings.showPrev, showHeader: t.showHeader ?? S.settings.showHeader, _f: {} };
    persistInv(); closeSheet(); go('invoice'); return;
  }
  if (t.code === 'XO' || t.code === 'XI') return toast('النقل بين الدفاتر ما بيتعدّل — احذفه وسجّله من جديد', 'bad');
  if (c.fin) { closeSheet(); return finForm(t.code, t); }
  const s = openSheet(`<h3>تعديل ${esc(codeLabel(t))} — ${esc(c.ar)}</h3>
    ${c.cust ? '<label class="f"><span>العميل</span><div id="ec"></div></label>' : ''}
    ${c.store ? `<label class="f"><span>الصنف</span><select class="in" id="ei">${[...S.items.values()].map(i => `<option value="${i.id}" ${t.lines?.[0]?.itemId === i.id ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
      <label class="f"><span>الكمية</span>${numIn('q', t.lines?.[0]?.qty || 0)}</label>` : `<label class="f"><span>المبلغ</span>${numIn('a', Math.abs(t.amount))}</label>`}
    <label class="f"><span>التاريخ</span><input type="date" class="in" id="ed" value="${esc(t.date)}"></label>
    ${t.code === 'P1' ? `<label class="f"><span>طريقة الدفع</span><select class="in" id="em">${['نقدي', 'شيك', 'تحويل بنكي', 'أخرى'].map(m => `<option ${m === t.method ? 'selected' : ''}>${m}</option>`).join('')}</select></label>` : ''}
    <label class="f"><span>ملاحظة</span><input class="in" id="en" value="${esc(t.note || '')}"></label>
    <button class="btn wide" id="es">حفظ التعديل</button>`);
  let cid = t.customerId;
  if (c.cust) mountPicker($('#ec', s), cid, id => cid = id, { allowAdd: false });
  $('#es', s).onclick = async () => {
    const n = { ...t, customerId: cid, date: $('#ed', s).value || t.date, note: $('#en', s).value.trim(), updatedAt: nowIso() };
    if (c.store) { const q = numVal($('[data-k="q"]', s)); if (!(q > 0)) return toast('الكمية غير صحيحة', 'bad'); n.lines = [{ ...(t.lines?.[0] || {}), itemId: $('#ei', s).value, qty: q, bonus: 0, list: 0, disc: 0 }]; }
    else { const a = numVal($('[data-k="a"]', s)); if (!(a > 0)) return toast('المبلغ غير صحيح', 'bad'); n.amount = (c.sign === 1 ? 1 : -1) * r2(a); }
    if ($('#em', s)) n.method = $('#em', s).value;
    try { await save([{ store: 'txns', value: n, before: t }]); closeSheet(); toast('✓ تم حفظ التعديل', 'ok'); render(); } catch (e) { toast(e.message, 'bad'); }
  };
}

/* ================= MORE menu ================= */
function vMore(v) {
  const it = [['partners', 'الشراكة: الشركاء ورأس المال', 'مين حط قديش، الربح، الكاش، الديون علينا'], ['books', 'الدفاتر (الشراكات)', `الحالي: ${esc(bookName(curBook()))} — بدّل أو أضف دفتر`], ['customers', 'تعريف العملاء', 'إضافة صيدلية بالاسم والمدينة'], ['statement', 'كشف حساب عميل', 'الحركات والرصيد المتحرك، PDF'], ['balances', 'أرصدة كل العملاء', 'كشف شامل للديون'], ['items', 'الأصناف والأسعار', 'تعريف صنف، سعر، تكلفة، بونص'], ['stock', 'المخزون والأرباح', 'المتبقي، قيمة المبيع، التكلفة، الربح'], ['settings', 'الإعدادات و Google Drive', 'الترويسة، المزامنة، النسخ الاحتياطي'], ['audit', 'سجل العمليات + استرجاع المفقود', 'كل إضافة وتعديل وحذف — ورجّع أي حركة اختفت']];
  v.innerHTML = `<h2>المزيد</h2><div class="card"><div class="list">${it.map(([r, a, b]) => `<div class="it" data-go="${r}"><div class="main"><div class="t1">${a}</div><div class="t2">${b}</div></div><div class="mute">‹</div></div>`).join('')}</div></div>`;
  bindCommon(v);
}

/* ================= CUSTOMERS ================= */
function vCustomers(v) {
  v.innerHTML = `<h2>تعريف عميل</h2><div class="card">
  <div class="grid2"><label class="f"><span>اسم الصيدلية</span><input class="in" id="cn" placeholder="ص. أسامة"></label>
  <label class="f"><span>المدينة</span><input class="in" id="cc" list="cities2" placeholder="نابلس" enterkeyhint="done"></label></div>
  <datalist id="cities2">${cityList().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
  <button class="btn wide" id="cs">حفظ العميل</button><div class="small mute" style="margin-top:6px">تقدر تكتب "ص. الحياة / طولكرم" بخانة الاسم مباشرة.</div></div>
  <div class="card"><input class="in" id="cq" placeholder="بحث في ${S.customers.size} عميل…"><div class="list" id="cl" style="margin-top:6px"></div></div>`;
  const draw = () => {
    const q = normAr($('#cq', v).value);
    const l = [...S.customers.values()].filter(c => !q || normAr(custLabel(c) + c.phone).includes(q)).sort((a, b) => (a.city + a.name).localeCompare(b.city + b.name, 'ar'));
    $('#cl', v).innerHTML = l.slice(0, 300).map(c => `<div class="it" data-c="${c.id}"><div class="main"><div class="t1">${esc(custLabel(c))}</div><div class="t2">${esc(c.phone || '')}</div></div><div class="amt money ${balOf(c.id) > 0 ? 'pos' : ''}">${fm(balOf(c.id))}</div></div>`).join('') || '<div class="empty">لا عملاء</div>';
  };
  const add = async () => {
    let n = $('#cn', v).value, c = $('#cc', v).value;
    if (n.includes('/') && !c) ({ name: n, city: c } = splitNameCity(n));
    const r = await addCustomer(n, c); if (r) { $('#cn', v).value = ''; $('#cc', v).value = ''; $('#cn', v).focus(); draw(); }
  };
  $('#cs', v).onclick = add; $('#cc', v).onkeydown = e => { if (e.key === 'Enter') add(); };
  $('#cn', v).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#cc', v).focus(); } };
  $('#cq', v).oninput = draw;
  $('#cl', v).onclick = e => { const d = e.target.closest('[data-c]'); if (d) custEdit(cust(d.dataset.c), draw); };
  draw();
}
function custEdit(c, after) {
  const s = openSheet(`<h3>${esc(custLabel(c))}</h3><div class="okbox">الرصيد: <span class="money">${fm(balOf(c.id))}</span></div>
    <label class="f"><span>الاسم</span><input class="in" id="en" value="${esc(c.name)}"></label>
    <label class="f"><span>المدينة</span><input class="in" id="ec" value="${esc(c.city)}"></label>
    <label class="f"><span>الهاتف (واتساب)</span><input class="in" dir="ltr" id="ep" inputmode="tel" value="${esc(c.phone || '')}"></label>
    <label class="f"><span>ملاحظة</span><input class="in" id="eo" value="${esc(c.note || '')}"></label>
    <div class="grid3"><button class="btn" id="es">حفظ</button><button class="btn alt" id="est">كشف حساب</button><button class="btn navy" id="ei">فاتورة له</button></div>`);
  $('#es', s).onclick = async () => {
    const n = { ...c, name: $('#en', s).value.replace(/\s+/g, ' ').trim(), city: $('#ec', s).value.replace(/\s+/g, ' ').trim(), phone: $('#ep', s).value.trim(), note: $('#eo', s).value.trim(), updatedAt: nowIso() };
    if (!n.name) return toast('الاسم مطلوب', 'bad');
    try { await save([{ store: 'customers', value: n, before: c }]); closeSheet(); toast('✓ تم الحفظ', 'ok'); after && after(); } catch (e) { toast(e.message, 'bad'); }
  };
  $('#est', s).onclick = () => { STM.cid = c.id; closeSheet(); go('statement'); };
  $('#ei', s).onclick = () => { INV = newInv('O'); INV.customerId = c.id; persistInv(); closeSheet(); go('invoice'); };
}

/* ================= STATEMENT ================= */
const STM = { cid: '', from: '', to: '', showHeader: null };
function vStatement(v) {
  if (STM.showHeader == null) STM.showHeader = S.settings.showHeader;
  v.innerHTML = `<h2>كشف حساب</h2>
  <div class="small mute" style="margin:-6px 2px 10px">لكشف السوق أو صنف أو مدينة: صفحة <a href="#txns">الحركات</a> ← ابحث ← «المفتوح فقط» ← طباعة.</div><div class="card"><div id="sc"></div>
  <div class="grid2" style="margin-top:8px"><label class="f"><span>من</span><input type="date" class="in" id="sf" value="${STM.from}"></label><label class="f"><span>إلى</span><input type="date" class="in" id="st" value="${STM.to}"></label></div>
  <label class="sw"><input type="checkbox" id="sh" ${STM.showHeader ? 'checked' : ''}> إظهار ترويسة ولوجو Triovances</label></div><div id="sb"></div>`;
  mountPicker($('#sc', v), STM.cid, id => { STM.cid = id; draw(); }, { allowAdd: false, placeholder: '🔎 ابحث عن زبون: اكتب اسمه أو مدينته' });
  $('#sf', v).onchange = e => { STM.from = e.target.value; draw(); };
  $('#st', v).onchange = e => { STM.to = e.target.value; draw(); };
  $('#sh', v).onchange = e => STM.showHeader = e.target.checked;
  function draw() {
    const box = $('#sb', v); if (!STM.cid) { box.innerHTML = '<div class="empty">اختر العميل</div>'; return; }
    const { open, rows } = statementRows(STM.cid, STM.from, STM.to); let run = open;
    box.innerHTML = `<div class="card"><div class="tot"><span>رصيد افتتاحي</span><b class="money">${fm(open)}</b></div>
      <div class="scroll"><table class="t"><thead><tr><th>التاريخ</th><th>الكود</th><th>البيان</th><th class="n">القيمة</th><th class="n">الرصيد</th></tr></thead><tbody>
      ${rows.map(t => { run += +t.amount || 0; return `<tr data-tx="${t.id}"><td style="white-space:nowrap">${dmy(t.date)}</td><td><span class="tag ${t.code}">${esc(codeLabel(t))}</span></td><td>${esc(CODES[t.code].ar)}${t.lines?.length ? '<br><span class="small mute">' + esc(itemsSummary(t)) + (CODES[t.code].sign ? ' @ ' + esc(pricesSummary(t)) : '') + '</span>' : ''}${t.note ? '<br><span class="small mute">' + esc(t.note) + '</span>' : ''}</td><td class="n ${t.amount > 0 ? 'pos' : 'neg'}">${fm(t.amount)}</td><td class="n b">${fm(run)}</td></tr>`; }).join('')}</tbody></table></div>
      <div class="tot big"><span>الرصيد ${STM.to ? 'في ' + dmy(STM.to) : 'الحالي'}</span><span class="money">${fm(run)}</span></div>${docActions('s')}</div>`;
  }
  bindDoc(v, 's', () => statementDoc(STM.cid, STM.from, STM.to, STM.showHeader), () => safeName(`كشف حساب ${custLabel(cust(STM.cid))} ${today()}.pdf`), () => `كشف حساب — ${custLabel(cust(STM.cid))}`);
  bindCommon(v); draw();
}

/* ================= BALANCES ================= */
function vBalances(v) {
  const city = v.dataset.city || '';
  const all = [...S.customers.values()].map(c => ({ c, b: balOf(c.id), raw: D.bal.get(c.id) || 0 })).filter(x => Math.abs(x.b) > 0.004);
  const cities = [...new Set(all.map(x => x.c.city))].sort();
  const draw = (cty) => {
    const list = all.filter(x => !cty || x.c.city === cty).sort((a, b) => b.b - a.b);
    let tot = list.reduce((a, x) => a + x.raw, 0);
    if (!cty) { tot = 0; D.bal.forEach(x => { tot += x; }); }
    v.innerHTML = `<h2>أرصدة العملاء</h2><div class="kpis"><div class="kpi hero"><div class="l">${cty ? 'مجموع ' + esc(cty) : 'مجموع ديون السوق'} (${list.length} عميل)</div><div class="v money">₪ ${fm(tot)}</div></div></div>
    <div class="card"><select class="in" id="bc"><option value="">كل المدن</option>${cities.map(c => `<option ${c === cty ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <div class="list" style="margin-top:6px">${list.map(x => { const lp = D.lastPay.get(x.c.id); const days = lp ? Math.round((new Date(today()) - new Date(lp)) / 864e5) : null; return `<div class="it" data-stmt="${x.c.id}"><div class="main"><div class="t1">${esc(custLabel(x.c))}</div><div class="t2">آخر دفعة: ${lp ? dmy(lp) + ` (قبل ${days} يوم)` : 'لا يوجد'}</div></div><div class="amt money ${x.b > 0 ? 'pos' : 'neg'}">${fm(x.b)}</div></div>`; }).join('') || '<div class="empty">لا أرصدة</div>'}</div>${docActions('b')}</div>`;
    $('#bc', v).onchange = e => draw(e.target.value);
    const dcard = v.querySelector('[data-doc="bshare"]')?.closest('.grid3');
    if (dcard) dcard.insertAdjacentHTML('beforebegin', `<label class="sw"><input type="checkbox" id="binv" ${BAL_INV ? 'checked' : ''}> اطبع تحت كل زبون فواتيره المفتوحة (للمندوب)</label>`);
    if ($('#binv', v)) $('#binv', v).onchange = e => { BAL_INV = e.target.checked; };
    v._list = list;
  };
  draw(city); bindCommon(v);
  bindDoc(v, 'b', () => balancesDoc(v._list, S.settings.showHeader), () => `أرصدة العملاء ${today()}.pdf`);
}

/* ================= ITEMS ================= */
function vItems(v) {
  v.innerHTML = `<h2>الأصناف والأسعار</h2><div class="card"><div class="list">${[...S.items.values()].map(i => { const s = stockOf(i.id); return `<div class="it" data-i="${i.id}"><div class="main"><div class="t1">${esc(i.name)} ${i.active === false ? '<span class="tag B">موقوف</span>' : ''}</div><div class="t2">رمز ${esc(i.code)} · سعر ${fm(i.price)} · تكلفة ${fm(i.cost)} · بونص ${esc(i.tiers || '—')}</div></div><div class="amt money">${fq(s.remain)}</div></div>`; }).join('')}</div>
  <button class="btn wide" id="ia" style="margin-top:8px">+ تعريف صنف جديد</button></div>`;
  $('#ia', v).onclick = () => itemEdit(null);
  v.querySelector('.list').onclick = e => { const d = e.target.closest('[data-i]'); if (d) itemEdit(item(d.dataset.i)); };
}
function itemEdit(it) {
  const n = it || { id: uid('it'), code: '', name: '', price: 0, cost: 0, tiers: '', opening: 0, active: true };
  const s = openSheet(`<h3>${it ? 'تعديل صنف' : 'صنف جديد'}</h3>
    <label class="f"><span>اسم الصنف</span><input class="in" id="nn" value="${esc(n.name)}"></label>
    <div class="grid2"><label class="f"><span>رمز مختصر (me / st)</span><input class="in" id="nc" value="${esc(n.code)}"></label><label class="f"><span>البونص (10+2,25+7…)</span><input class="in" dir="ltr" id="nt" value="${esc(n.tiers)}"></label></div>
    <div class="grid3"><label class="f"><span>سعر البيع (شامل ض)</span>${numIn('price', n.price)}</label><label class="f"><span>التكلفة للقطعة</span>${numIn('cost', n.cost)}</label><label class="f"><span>رصيد افتتاحي</span>${numIn('opening', n.opening)}</label></div>
    ${books().length > 1 ? `<label class="f"><span>تابع لأي شراكة</span><select class="in" id="nb">${books().map(b => `<option value="${b.id}" ${b.id === (it ? itemBook(it.id) : (curBook() === 'all' ? books()[books().length - 1].id : curBook())) ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>` : ''}
    <label class="sw"><input type="checkbox" id="na" ${n.active !== false ? 'checked' : ''}> صنف فعّال</label>
    <button class="btn wide" id="ns">حفظ</button><div class="small mute" style="margin-top:6px">تغيير السعر هنا يؤثر على الفواتير الجديدة فقط، والفواتير القديمة تبقى بسعرها.</div>`);
  $('#ns', s).onclick = async () => {
    const g = k => numVal($(`[data-k="${k}"]`, s));
    const x = { ...n, name: $('#nn', s).value.trim(), code: $('#nc', s).value.trim(), tiers: $('#nt', s).value.trim(), price: g('price') || 0, cost: g('cost') || 0, opening: g('opening') || 0, active: $('#na', s).checked, updatedAt: nowIso(), createdAt: n.createdAt || nowIso() };
    if ($('#nb', s)) x.bookId = $('#nb', s).value;
    if (!x.name) return toast('اسم الصنف مطلوب', 'bad');
    try { await save([{ store: 'items', value: x, before: it }]); closeSheet(); toast('✓ تم الحفظ', 'ok'); render(); } catch (e) { toast(e.message, 'bad'); }
  };
}

/* ================= STOCK & PROFIT ================= */
const PRF = { from: '', to: '' };
function vStock(v) {
  const inR = t => (!PRF.from || t.date >= PRF.from) && (!PRF.to || t.date <= PRF.to);
  let sales = 0, ret = 0, cashD = 0, coll = 0, exp = 0;
  const per = {};
  for (const i of S.items.values()) per[i.id] = { O: 0, Ob: 0, C: 0, S: 0, D: 0, B: 0, L: 0, M: 0, val: 0 };
  for (const t of D.sorted) {
    if (!inR(t)) continue;
    if (t.code === 'O') sales += +t.amount; if (t.code === 'C' || t.code === 'CR') ret += moneyOf(t); if (t.code === 'P2') cashD += +t.amount; if (t.code === 'P1' || t.code === 'RF') coll -= +t.amount; if (t.code === 'E') exp += +t.amount;
    for (const l of t.lines || []) { const p = per[l.itemId]; if (!p) continue; if (t.code === 'O') { p.O += +l.qty || 0; p.Ob += +l.bonus || 0; p.val += lineTotal(l); } else if (t.code === 'CR') p.C += (+l.qty || 0) + (+l.bonus || 0); else if (p[t.code] != null) p[t.code] += (+l.qty || 0) + (+l.bonus || 0); if (t.code === 'C' || t.code === 'CR') p.val -= lineTotal(l); }
  }
  let cogs = 0, freeCost = 0;
  const cards = [...S.items.values()].filter(i => usedInBook(i.id) || i.active !== false && !D.sorted.length).map(i => {
    const p = per[i.id], s = stockOf(i.id), cost = avgCost(i.id);
    const soldNet = p.O + p.Ob - p.C; const c1 = soldNet * cost, c2 = (p.S + p.D + p.B + p.L) * cost; cogs += c1; freeCost += c2;
    return `<div class="card"><h3>${esc(i.name)}</h3><div class="grid3">
      ${[['افتتاحي', s.opening], ['وارد', s.M + s.XI], ['المتبقي الآن', s.remain]].map(([a, b]) => `<div class="kpi"><div class="l">${a}</div><div class="v money">${fq(b)}</div></div>`).join('')}</div>
      <div class="scroll" style="margin-top:8px"><table class="t"><tbody>
      <tr><td>مباع (كمية)</td><td class="n">${fq(p.O)}</td></tr><tr><td>بونص مجاني</td><td class="n">${fq(p.Ob)}</td></tr><tr><td>مردود</td><td class="n">${fq(p.C)}</td></tr>
      <tr><td>عينات</td><td class="n">${fq(p.S)}</td></tr><tr><td>بديل تالف</td><td class="n">${fq(p.D)}</td></tr><tr><td>تالف / فاقد بالمخزن</td><td class="n">${fq(p.B + p.L)}</td></tr>
      <tr><td>قيمة المبيع (صافي المردود)</td><td class="n b">${fm(p.val)}</td></tr><tr><td>تكلفة المباع (متوسط ${fm(cost)} للقطعة)</td><td class="n">${fm(c1)}</td></tr>
      <tr><td>الفرق (ربح الصنف قبل خصم الكاش)</td><td class="n b">${fm(p.val - c1)}</td></tr><tr><td>قيمة المتبقي بالتكلفة</td><td class="n">${fm(s.remain * cost)}</td></tr></tbody></table></div>
      <div class="grid3" style="margin-top:8px"><button class="btn alt sm" data-mv="M" data-it="${i.id}">+ شراء</button><button class="btn ghost sm" data-itx="${esc(i.name)}">كل فواتيره</button><button class="btn ghost sm" data-mv="B" data-it="${i.id}">تالف بالمخزن</button><button class="btn ghost sm" data-mv="L" data-it="${i.id}">فاقد</button></div></div>`;
  }).join('');
  const net = sales + ret + cashD; const profit = net - cogs - freeCost - exp; const vat = (sales + ret) - (sales + ret) / (1 + S.settings.vat / 100);
  let market = 0; D.bal.forEach(b => market += b);
  v.innerHTML = `<h2>المخزون والأرباح</h2><div class="small mute" style="margin:-8px 2px 10px">📒 ${esc(bookName(curBook()))}</div><div class="card"><div class="grid2"><label class="f"><span>من</span><input type="date" class="in" id="pf" value="${PRF.from}"></label><label class="f"><span>إلى</span><input type="date" class="in" id="pt" value="${PRF.to}"></label></div></div>
  <div class="kpis"><div class="kpi hero"><div class="l">الربح الإجمالي ${PRF.from || PRF.to ? 'للفترة' : 'منذ البداية'}</div><div class="v money">₪ ${fm(profit)}</div><div class="small" style="color:#d8f1ea">${net ? (r2(profit / net * 1e4) / 100) : 0}% من صافي المبيعات</div></div>
  <div class="kpi"><div class="l">قيمة المبيع</div><div class="v money">${fm(sales)}</div></div><div class="kpi"><div class="l">التحصيل (كاش)</div><div class="v money">${fm(coll)}</div></div></div>
  <div class="card"><table class="t"><tbody>
  <tr><td>المبيعات (طلبيات O)</td><td class="n">${fm(sales)}</td></tr><tr><td>المردود (C)</td><td class="n">${fm(ret)}</td></tr><tr><td>خصم الكاش (P2)</td><td class="n">${fm(cashD)}</td></tr>
  <tr><td class="b">صافي المبيعات</td><td class="n b">${fm(net)}</td></tr><tr><td>تكلفة البضاعة المباعة + البونص</td><td class="n">${fm(-cogs)}</td></tr><tr><td>تكلفة العينات والبدائل والتالف</td><td class="n">${fm(-freeCost)}</td></tr><tr><td>المصاريف (E)</td><td class="n">${fm(-exp)}</td></tr>
  <tr><td class="b">الربح الإجمالي</td><td class="n b">${fm(profit)}</td></tr><tr><td class="mute">منها ضريبة ${S.settings.vat}% ضمن المبيعات</td><td class="n mute">${fm(vat)}</td></tr><tr><td class="mute">الربح بعد طرح الضريبة</td><td class="n mute">${fm(profit - vat)}</td></tr>
  <tr><td>رصيد السوق (غير محصّل) الآن</td><td class="n">${fm(market)}</td></tr></tbody></table></div>${cards}
  <div class="card"><h3>حركات المخزن (استيراد / تالف / فاقد)</h3><div class="list">${D.sorted.filter(t => CODES[t.code].store).reverse().slice(0, 30).map(txRow).join('') || '<div class="empty">لا حركات</div>'}</div></div>`;
  $('#pf', v).onchange = e => { PRF.from = e.target.value; render(); };
  $('#pt', v).onchange = e => { PRF.to = e.target.value; render(); };
  v.onclick = e => { const ix = e.target.closest('[data-itx]'); if (ix) { TXF.q = ix.dataset.itx; TXF.code = ''; TXF.del = false; return go('txns'); } const b = e.target.closest('[data-mv]'); if (!b) return; if (b.dataset.mv === 'M') finForm('M', null, b.dataset.it); else stockMove(b.dataset.mv, b.dataset.it); };
  bindCommon(v);
}
function stockMove(code, itemId) {
  const s = openSheet(`<h3>${esc(CODES[code].ar)} — ${esc(item(itemId).name)}</h3>
    <label class="f"><span>الكمية</span>${numIn('q', null)}</label><label class="f"><span>التاريخ</span><input type="date" class="in" id="md" value="${today()}"></label>
    <label class="f"><span>ملاحظة</span><input class="in" id="mn"></label><button class="btn wide" id="ms">حفظ ${code} - ${nextSeq(code)}</button>`);
  setTimeout(() => $('[data-k="q"]', s).focus(), 80);
  $('#ms', s).onclick = async () => {
    const q = numVal($('[data-k="q"]', s)); if (!(q > 0)) return toast('أدخل الكمية', 'bad');
    const t = { id: uid('t'), code, seq: nextSeq(code), customerId: '', date: $('#md', s).value || today(), lines: [{ itemId, qty: q, bonus: 0, list: 0, disc: 0 }], amount: 0, note: $('#mn', s).value.trim(), createdAt: nowIso(), updatedAt: nowIso(), deleted: false };
    try { await save([{ store: 'txns', value: t }]); closeSheet(); toast('✓ ' + codeLabel(t), 'ok'); render(); } catch (e) { toast(e.message, 'bad'); }
  };
}

/* ================= SETTINGS / SYNC / BACKUP ================= */
function vSettings(v) {
  const st = S.settings;
  v.innerHTML = `<h2>الإعدادات</h2>
  <div class="card" id="syncBox"></div>
  <div class="card"><h3>Google Drive — الحفظ الثاني</h3>
  <label class="f"><span>رابط Apps Script (Web app URL)</span><input class="in" dir="ltr" id="su" value="${esc(st.scriptUrl)}" placeholder="https://script.google.com/macros/s/…/exec"></label>
  <label class="f"><span>كلمة السر (نفس SECRET بالسكربت)</span><input class="in" dir="ltr" id="sk" value="${esc(st.syncKey)}"></label>
  <div class="small mute" style="margin:4px 0 8px">ملفات PDF ما بتنحفظ على Drive — التطبيق بيطلعها من جديد بأي وقت من بيانات الفاتورة نفسها.</div>
  <details style="margin-bottom:10px"><summary class="b" style="cursor:pointer;padding:6px 0">طريقة تفعيل Google Drive (مرة وحدة)</summary>
  <ol class="small" style="padding-inline-start:20px;line-height:1.9">
  <li>افتح <b>script.google.com</b> من حسابك ← New project.</li>
  <li>امسح الموجود والصق السكربت (زر النسخ تحت)، وغيّر <b>SECRET</b> لكلمة سر خاصة فيك.</li>
  <li>اختر الدالة <b>setup</b> واضغط Run ← وافق على الصلاحيات.</li>
  <li>Deploy ← New deployment ← Web app. Execute as: <b>Me</b> · Who has access: <b>Anyone</b> ← Deploy.</li>
  <li>انسخ رابط Web app (ينتهي بـ /exec) والصقه هون مع كلمة السر ← «حفظ واختبار».</li></ol>
  <button class="btn alt sm" id="cgs">نسخ سكربت Google</button></details>
  <div class="grid3"><button class="btn" id="ss">حفظ واختبار</button><button class="btn alt" id="sn">مزامنة الآن</button><button class="btn ghost" id="sr">استعادة من Drive</button></div></div>
  <div class="card"><h3>رابط المندوب (عرض فقط)</h3><div class="small mute" style="margin-bottom:8px">المندوب بيفتح الرابط وبيشوف أرصدة الزبائن وفواتيرهم والأصناف — بدون أسماء الشراكات، بدون تكلفة، وما بيقدر يسجّل ولا يعدّل إشي. بيحتاج سكربت Google محدّث.</div>
   <div class="grid2"><button class="btn" id="vlk">${st.viewKey ? 'نسخ / مشاركة الرابط' : 'إنشاء رابط للمندوب'}</button>${st.viewKey ? '<button class="btn danger" id="vlx">إلغاء الرابط القديم</button>' : ''}</div></div>
  <div class="card"><h3>الترويسة والفاتورة</h3>
  <label class="f"><span>اسم الشركة (الشريط الأصفر)</span><input class="in" id="hc" value="${esc(st.company)}"></label>
  <label class="f"><span>أسطر العنوان (سطر لكل معلومة)</span><textarea class="in" id="hl" style="height:120px;direction:ltr">${esc(st.lines.join('\n'))}</textarea></label>
  <div class="grid2"><label class="f"><span>عنوان المستند</span><input class="in" id="ht" value="${esc(st.docTitle)}"></label><label class="f"><span>الضريبة %</span>${numIn('vat', st.vat)}</label></div>
  <label class="f"><span>خصم الكاش الافتراضي %</span>${numIn('cashPct', st.cashPct)}</label>
  <label class="f"><span>اللوجو</span><input type="file" accept="image/*" class="in" id="hg" style="padding-top:8px"></label>
  <label class="sw"><input type="checkbox" id="hh" ${st.showHeader ? 'checked' : ''}> إظهار الترويسة واللوجو افتراضياً</label>
  <label class="sw"><input type="checkbox" id="hp" ${st.showPrev ? 'checked' : ''}> إظهار الحساب السابق افتراضياً</label>
  <label class="sw"><input type="checkbox" id="hk" ${st.kp ? 'checked' : ''}> لوحة أرقام الحاسبة (+ − × ÷ %) بدل كيبورد الجوال</label>
  <button class="btn wide" id="hs">حفظ الإعدادات</button></div>
  <div class="card"><h3>نسخ احتياطي</h3><div class="grid2"><button class="btn alt" id="be">نسخة JSON كاملة</button><button class="btn alt" id="bx">تصدير Excel</button></div>
  <label class="f" style="margin-top:10px"><span>استيراد نسخة احتياطية (JSON) — يستبدل البيانات الحالية</span><input type="file" accept=".json,application/json" class="in" id="bi" style="padding-top:8px"></label>
  <div class="small mute" id="persist"></div></div>`;
  renderSyncBox();
  navigator.storage?.persisted?.().then(p => { $('#persist', v).textContent = p ? '✓ المتصفح يحمي بيانات التطبيق من المسح التلقائي.' : '⚠ أضف التطبيق للشاشة الرئيسية لتثبيت الحماية من المسح التلقائي.'; });
  const saveSync = async () => { await saveSettings({ ...S.settings, scriptUrl: $('#su', v).value.trim(), syncKey: $('#sk', v).value.trim(), pdfToDrive: false }); };
  $('#ss', v).onclick = async () => {
    await saveSync(); if (!S.settings.scriptUrl) return toast('تم الحفظ (بدون Drive)');
    try { const r = await fetch(S.settings.scriptUrl + '?action=ping&key=' + encodeURIComponent(S.settings.syncKey)); const j = await r.json(); if (!j.ok) throw new Error(j.error); toast('✓ الاتصال بـ Google Drive ناجح', 'ok'); Sync.flush(true); }
    catch (e) { toast('فشل الاتصال: ' + e.message, 'bad'); }
  };
  $('#sn', v).onclick = async () => { await saveSync(); await Sync.flush(true); toast(Sync.err ? 'فشل: ' + Sync.err : '✓ تمت المزامنة', Sync.err ? 'bad' : 'ok'); };
  $('#sr', v).onclick = restoreFromDrive;
  const repLink = () => location.origin + location.pathname + '?rv=' + encodeURIComponent(S.settings.scriptUrl) + '&rk=' + S.settings.viewKey;
  $('#vlk', v).onclick = async () => {
    if (!S.settings.scriptUrl) return toast('فعّل Google Drive أول', 'bad');
    if (!S.settings.viewKey) { await saveSettings({ ...S.settings, viewKey: uid('v').replace('v_', '') + Math.random().toString(36).slice(2, 8) }); await Sync.flush(); }
    const link = repLink(), text = 'رابط أرصدة الزبائن (عرض فقط):\n' + link;
    try { if (navigator.share) await navigator.share({ title: 'Triovances — للمندوب', text }); else { await navigator.clipboard.writeText(link); toast('✓ انسخ الرابط', 'ok'); } }
    catch (e) { try { await navigator.clipboard.writeText(link); toast('✓ انسخ الرابط', 'ok'); } catch (x) { toast(link); } }
    render();
  };
  if ($('#vlx', v)) $('#vlx', v).onclick = async () => { if (!await ask('إلغاء رابط المندوب؟', 'الرابط القديم بيوقف يشتغل، وبتقدر تعمل رابط جديد.', 'إلغاء الرابط', true)) return; await saveSettings({ ...S.settings, viewKey: '' }); await Sync.flush(); toast('تم إلغاء الرابط'); render(); };
  $('#cgs', v).onclick = async () => { try { const t = (await (await fetch('Code.gs', { cache: 'no-cache' })).text()).replace("'CHANGE-ME-123'", "'" + (S.settings.syncKey || 'CHANGE-ME-123') + "'"); await navigator.clipboard.writeText(t); toast('✓ تم نسخ السكربت', 'ok'); } catch (e) { toast('تعذر النسخ — افتح ملف Code.gs من الحزمة', 'bad'); } };
  $('#hs', v).onclick = async () => {
    const g = k => numVal($(`[data-k="${k}"]`, v));
    let logo = S.settings.logo; const f = $('#hg', v).files[0];
    if (f) logo = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
    await saveSettings({ ...S.settings, company: $('#hc', v).value.trim(), lines: $('#hl', v).value.split('\n').map(s => s.trim()).filter(Boolean), docTitle: $('#ht', v).value.trim(), vat: g('vat') ?? 16, cashPct: g('cashPct') ?? 0, showHeader: $('#hh', v).checked, showPrev: $('#hp', v).checked, kp: $('#hk', v).checked, logo });
    applyLogo(); toast('✓ تم حفظ الإعدادات', 'ok'); render();
  };
  $('#be', v).onclick = async () => { const audit = await DB.all('audit'); shareFile(new Blob([JSON.stringify({ ...snapshot(), audit })], { type: 'application/json' }), `triovances-backup-${today()}.json`); };
  $('#bx', v).onclick = exportExcel;
  $('#bi', v).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await importBackup(JSON.parse(await f.text())); } catch (er) { toast('ملف غير صالح: ' + er.message, 'bad'); } e.target.value = ''; };
}
function renderSyncBox() {
  const b = $('#syncBox'); if (!b) return;
  const last = (() => { try { return localStorage.getItem('tv_last'); } catch (e) { return null; } })();
  b.innerHTML = `<h3>حالة الحفظ</h3>
  <div class="tot"><span>① الحفظ على الجهاز</span><b style="color:var(--pri)">✓ فوري — ${S.txns.size} حركة، ${S.customers.size} عميل</b></div>
  <div class="tot"><span>② Google Drive</span><b>${!S.settings.scriptUrl ? '<span style="color:var(--amber)">غير مفعّل</span>' : Sync.pending ? `<span style="color:var(--amber)">${Sync.pending} بانتظار الرفع</span>` : '<span style="color:var(--pri)">✓ كل شيء مرفوع</span>'}</b></div>
  <div class="small mute">آخر مزامنة: ${last ? new Date(last).toLocaleString('en-GB') : '—'} ${Sync.err ? ' · <span style="color:var(--red)">' + esc(Sync.err) + '</span>' : ''} ${navigator.onLine ? '' : ' · بدون إنترنت — سترفع تلقائياً عند الاتصال'}</div>`;
}
async function importBackup(d, { fromDrive = false } = {}) {
  if (!d || !Array.isArray(d.txns) || !Array.isArray(d.customers)) throw new Error('بنية الملف غير معروفة');
  const ok = await ask('استبدال البيانات؟', `سيتم تحميل ${d.customers.length} عميل و ${d.txns.length} حركة و ${(d.items || []).length} صنف بدل البيانات الحالية على هذا الجهاز (${S.txns.size} حركة). ننصح بأخذ نسخة JSON قبلها.`, 'استبدال', true);
  if (!ok) return;
  const before = snapshot();
  await DB.clear(['customers', 'items', 'txns']);
  const changes = [...d.customers.map(v => ({ store: 'customers', value: v })), ...(d.items || []).map(v => ({ store: 'items', value: v })), ...d.txns.map(v => ({ store: 'txns', value: v }))];
  S.customers.clear(); S.items.clear(); S.txns.clear();
  d.customers.forEach(c => S.customers.set(c.id, c)); (d.items || []).forEach(i => S.items.set(i.id, i)); d.txns.forEach(t => S.txns.set(t.id, t)); recompute();
  await DB.write(changes, { queue: !fromDrive, audit: false });
  await DB.write([{ store: 'meta', value: { k: 'import_' + Date.now(), v: { at: nowIso(), prevCount: before.txns.length } } }], { queue: false, audit: true });
  if (d.settings && !fromDrive) { await saveSettings({ ...S.settings, ...d.settings, scriptUrl: S.settings.scriptUrl, syncKey: S.settings.syncKey, logo: S.settings.logo, mig_cap1: d.settings.mig_cap1, mig_rec1: d.settings.mig_rec1 }); }
  await loadAll(); try { await runMigrations(); } catch (e) { console.error(e); } toast(`✓ تم تحميل ${d.txns.length} حركة`, 'ok'); Sync.flush(true); go('home');
}
async function restoreFromDrive() {
  if (!S.settings.scriptUrl) return toast('أدخل رابط السكربت أولاً', 'bad');
  if (Sync.pending && !await ask('يوجد حركات غير مرفوعة', `${Sync.pending} حركة لم ترفع بعد وستضيع إذا استعدت الآن. متابعة؟`, 'متابعة', true)) return;
  toast('جاري التحميل من Drive…');
  try { const r = await fetch(S.settings.scriptUrl + '?action=restore&key=' + encodeURIComponent(S.settings.syncKey)); const j = await r.json(); if (!j.ok) throw new Error(j.error); await importBackup(j, { fromDrive: true }); }
  catch (e) { toast('فشل: ' + e.message, 'bad'); }
}
async function exportExcel() {
  try {
    if (!window.XLSX) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'xlsx.full.min.js'; s.onload = res; s.onerror = () => rej(new Error('تعذر تحميل مكتبة Excel')); document.head.appendChild(s); });
    const wb = XLSX.utils.book_new(); const run = new Map();
    const tx = D.all.map(t => { const c = cust(t.customerId); const rk = bookOf(t) + '|' + t.customerId; if (CODES[t.code].cust) run.set(rk, (run.get(rk) || 0) + (+t.amount || 0)); return { 'الدفتر': bookName(bookOf(t)), 'الكود': codeLabel(t), 'النوع': CODES[t.code].ar, 'الطرف': t.party ? (bookById(t.party)?.name || t.party) : '', 'العميل': custLabel(c), 'التاريخ': t.date, 'القيمة': r2(t.amount), 'رصيد العميل بعدها': CODES[t.code].cust ? r2(run.get(rk)) : '', 'الأصناف': itemsSummary(t), 'سعر الوحدة': pricesSummary(t), 'خصم كاش متفق %': t.cashPct ? r2(t.cashPct * 100) : '', 'طريقة الدفع': t.method || '', 'ملاحظة': t.note || '' }; });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tx), 'الحركات');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...S.customers.values()].map(c => ({ 'العميل': custLabel(c), 'الاسم': c.name, 'المدينة': c.city, 'الهاتف': c.phone || '', 'الرصيد': balOf(c.id), 'آخر دفعة': D.lastPay.get(c.id) || '' }))), 'العملاء');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...S.items.values()].map(i => { const s = stockOf(i.id); return { 'الصنف': i.name, 'السعر': i.price, 'التكلفة': i.cost, 'افتتاحي': s.opening, 'مستورد': s.M, 'مباع': s.O, 'بونص': s.Ob, 'مردود': s.C, 'عينات': s.S, 'بديل': s.D, 'تالف': s.B, 'فاقد': s.L, 'المتبقي': s.remain }; })), 'المخزون');
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    await shareFile(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `triovances-${today()}.xlsx`);
  } catch (e) { toast(e.message, 'bad'); }
}
/* every save is also written to the local audit log; rebuild anything that is in the log but no longer in the data */
async function findLost() {
  const all = await DB.all('audit'); const last = new Map();
  for (const a of all) { if (!['txns', 'customers', 'items'].includes(a.store) || !a.after || !a.after.id) continue; last.set(a.store + '|' + a.after.id, a.after); }
  const lost = { txns: [], customers: [], items: [] };
  last.forEach((v, k) => { const st = k.split('|')[0]; if (!S[st].has(v.id)) lost[st].push(v); });
  return lost;
}
async function recoverSheet() {
  const L = await findLost(); const n = L.txns.length + L.customers.length + L.items.length;
  if (!n) return openSheet(`<h3>استرجاع حركات مفقودة</h3><div class="okbox">✓ ما في ولا حركة مفقودة — كل اللي انسجل على هالجوال موجود.</div>`);
  const tx = L.txns.filter(t => !t.deleted).sort(cmpTx);
  const qty = {}; tx.forEach(t => (t.lines || []).forEach(l => { if ((CODES[t.code]?.stock || 0) < 0) qty[l.itemId] = (qty[l.itemId] || 0) + (+l.qty || 0) + (+l.bonus || 0); }));
  const s = openSheet(`<h3>لقيت ${tx.length} حركة مفقودة</h3>
    <div class="small mute" style="margin-bottom:8px">هدول انسجلوا على هالجوال وبعدين اختفوا (غالباً من استيراد أو استعادة نسخة قديمة). ${L.customers.length ? `+ ${L.customers.length} عميل. ` : ''}${L.items.length ? `+ ${L.items.length} صنف.` : ''}</div>
    ${Object.keys(qty).length ? `<div class="okbox">${Object.entries(qty).map(([id, q]) => `${esc(item(id)?.name || L.items.find(i => i.id === id)?.name || '?')}: <b>${fq(q)}</b>`).join(' · ')}</div>` : ''}
    <div class="list" style="max-height:45vh;overflow:auto">${tx.map(t => `<div class="it"><div class="main"><div class="t1"><span class="tag ${t.code}">${esc(codeLabel(t))}</span> ${esc(custLabel(cust(t.customerId) || L.customers.find(c => c.id === t.customerId)))}</div><div class="t2">${dmy(t.date)} · <bdi dir="ltr">${esc(itemsSummary(t))}</bdi></div></div><div class="amt money">${fm(t.amount)}</div></div>`).join('')}</div>
    <button class="btn wide" id="rcv" style="margin-top:10px">رجّع الكل</button>`);
  $('#rcv', s).onclick = async () => {
    const ch = [...L.items.map(v => ({ store: 'items', value: v, action: 'استرجاع' })), ...L.customers.map(v => ({ store: 'customers', value: v, action: 'استرجاع' })), ...L.txns.map(v => ({ store: 'txns', value: { ...v, updatedAt: nowIso() }, action: 'استرجاع' }))];
    try { await save(ch); closeSheet(); toast(`✓ رجعت ${tx.length} حركة`, 'ok'); render(); } catch (e) { toast(e.message, 'bad'); }
  };
}
async function vAudit(v) {
  v.innerHTML = `<h2>سجل كل العمليات</h2><button class="btn wide" id="rcvb" style="margin-bottom:12px">🔎 دوّر على حركات مفقودة ورجّعها</button><div class="card"><div class="list" id="al"><div class="empty">…</div></div></div>`;
  $('#rcvb', v).onclick = recoverSheet;
  const tx = DB.db.transaction('audit'); const out = [];
  tx.objectStore('audit').openCursor(null, 'prev').onsuccess = e => {
    const c = e.target.result;
    if (c && out.length < 300) { out.push(c.value); c.continue(); return; }
    $('#al', v).innerHTML = out.map(a => { const r = a.after || a.before || {}; const lbl = a.store === 'txns' ? `${r.code} - ${r.seq} · ${custLabel(cust(r.customerId))} · ${fm(r.amount)}` : a.store === 'customers' ? custLabel(r) : a.store === 'items' ? r.name : a.id; return `<div class="it"><div class="main"><div class="t1">${esc(a.action)} — ${esc(lbl)}</div><div class="t2">${esc(new Date(a.ts).toLocaleString('en-GB'))}${a.before && a.after && a.store === 'txns' && a.before.amount !== a.after.amount ? ` · القيمة: ${fm(a.before.amount)} ← ${fm(a.after.amount)}` : ''}${a.before && a.after && a.before.date !== a.after.date ? ` · التاريخ: ${a.before.date} ← ${a.after.date}` : ''}</div></div></div>`; }).join('') || '<div class="empty">لا يوجد</div>';
  };
}

/* ================= BOOKS (الدفاتر / الشراكات) ================= */
const DEF_BOOK = { id: 'b1', name: 'الشراكة الأولى (شريكين)', from: '', partners: [{ name: 'الشريك الأول', share: 50 }, { name: 'الشريك الثاني', share: 50 }] };
function books() { return (S.settings.books && S.settings.books.length) ? S.settings.books : [DEF_BOOK]; }
function bookById(id) { return books().find(b => b.id === id); }
function firstBook() { return books()[0].id; }
function bookOf(t) { return (t && t.bookId) || firstBook(); }
function bookName(id) { return id === 'all' ? 'كل الحسابات' : (bookById(id)?.name || '—'); }
let CUR_BOOK = null;
function curBook() {
  if (!CUR_BOOK) { try { CUR_BOOK = localStorage.getItem('tv_book2'); } catch (e) {} }
  if (CUR_BOOK !== 'all' && !bookById(CUR_BOOK)) CUR_BOOK = 'all';
  return CUR_BOOK;
}
/* the partnership an item belongs to (set on the item, otherwise guessed from where it was sold) */
function itemBook(itemId) {
  const it = item(itemId);
  if (it?.bookId && bookById(it.bookId)) return it.bookId;
  return D.itemBook?.get(itemId) || firstBook();
}
/* the book a new customer-facing money movement belongs to when nothing else decides it */
function custBook(cid) {
  const last = [...D.all].reverse().find(t => t.customerId === cid && CODES[t.code]?.cust);
  return last ? bookOf(last) : firstBook();
}
function setBook(id) { CUR_BOOK = id; try { localStorage.setItem('tv_book2', id); } catch (e) {} INV = null; PAY = null; recompute(); applyBook(); render(); }
function applyBook() { const s = $('#topSub'); if (s) s.textContent = '📒 ' + bookName(curBook()) + ' ▾'; }
function partyLabel(t) { return t.party ? ' — ' + (bookById(t.party)?.name || t.party) : ''; }

function usedInBook(itemId, bk = curBook()) { const s = stockOf(itemId, null, bk); return ['opening', 'M', 'O', 'Ob', 'C', 'S', 'D', 'B', 'L', 'XO', 'XI'].some(k => Math.abs(s[k]) > 1e-9); }
/* weighted-average cost of an item inside one book */
function avgCost(itemId, bk = curBook()) {
  const it = item(itemId); let q = 0, v = 0;
  if (bk === 'all' || bk === itemBook(itemId)) { q += +it?.opening || 0; v += (+it?.opening || 0) * (+it?.cost || 0); }
  for (const t of D.all) {
    if (bk === 'all' ? t.code !== 'M' : (bookOf(t) !== bk || (t.code !== 'M' && t.code !== 'XI'))) continue;
    for (const l of t.lines || []) if (l.itemId === itemId) { const c = l.cost != null ? +l.cost : (+it?.cost || 0); q += +l.qty || 0; v += (+l.qty || 0) * c; }
  }
  return q > 0 ? v / q : (+it?.cost || 0);
}

function reservesOf(bk) { const f = finOf(bk); return Object.entries(f.res).filter(([, R]) => R.ils > 0.004 || R.usd > 0.004); }
/* full financial picture of one book */
function finOf(bk = curBook()) {
  const f = { sales: 0, ret: 0, cashD: 0, coll: 0, exp: 0, cogs: 0, free: 0, inv: 0, recv: 0, usd: 0, usdCost: 0, res: {}, cap: {}, wd: {}, loans: {}, sup: {}, inter: 0, cash: 0 };
  const add = (o, k, x) => { o[k] = (o[k] || 0) + x; };
  for (const t of D.all) {
    const a = +t.amount || 0, p = t.party || '—';
    if (bookOf(t) !== bk) { if (t.code === 'XS' && t.party === bk) { f.inter -= a; f.cash += a; } continue; }
    switch (t.code) {
      case 'O': f.sales += a; break;
      case 'C': f.ret += a; break;
      case 'CR': f.ret -= +t.value || 0; f.cash -= +t.value || 0; break;
      case 'P2': f.cashD += a; break;
      case 'P1': f.coll -= a; f.cash -= a; break;
      case 'RF': f.coll -= a; f.cash -= a; break;
      case 'K': add(f.cap, p, a); if (!t.inKind) f.cash += a; break;
      case 'W': add(f.wd, p, a); f.cash -= a; break;
      case 'LN': add(f.loans, p, a); f.cash += a; break;
      case 'LR': add(f.loans, p, -a); f.cash -= a; break;
      case 'M': add(f.sup, p, a); break;
      case 'SP': { const u = +t.usd || 0, il = t.ils != null ? +t.ils : a; add(f.sup, p, -a); f.cash -= il; f.usd -= u; f.usdCost -= u * (+t.rate || 0);
        if (t.fromRes) { const R = f.res[t.fromRes] || (f.res[t.fromRes] = { ils: 0, usd: 0 }); R.ils -= il; R.usd -= u; } break; }
      case 'RS': { const R = f.res[p] || (f.res[p] = { ils: 0, usd: 0 }); R.ils += a; R.usd += +t.usd || 0; break; }
      case 'E': f.exp += a; f.cash -= a; break;
      case 'XO': f.inter += a; break;
      case 'XI': f.inter -= a; break;
      case 'XS': f.inter += a; f.cash -= a; break;
      case 'FX': f.cash -= a; f.usd += +t.usd || 0; f.usdCost += a; break;
    }
  }
  for (const it of S.items.values()) {
    const c = avgCost(it.id, bk), s = stockOf(it.id, null, bk);
    f.cogs += (s.O + s.Ob - s.C - s.CR) * c; f.free += (s.S + s.D + s.B + s.L) * c; f.inv += s.remain * c;
  }
  (D.balBy.get(bk) || new Map()).forEach(x => { f.recv += x; });
  const sum = o => Object.values(o).reduce((a, x) => a + x, 0);
  f.net = f.sales + f.ret + f.cashD; f.profit = f.net - f.cogs - f.free - f.exp;
  f.assets = f.cash + f.usdCost + f.recv + f.inv + Math.max(f.inter, 0);
  f.liab = sum(f.loans) + sum(f.sup) + Math.max(-f.inter, 0);
  f.equity = f.assets - f.liab; f.booked = sum(f.cap) + f.profit - sum(f.wd); f.diff = f.equity - f.booked;
  return f;
}

function bookSheet() {
  const s = openSheet(`<h3>الدفاتر (الشراكات)</h3><div class="small mute" style="margin-bottom:8px">اشتغل دايماً على «كل الحسابات». التطبيق بيوزّع كل فاتورة ودفعة على شراكتها حسب الصنف لحاله. افتح دفتر معيّن بس إذا بدك تشوف أرقامه لحاله.</div>
  <div class="list"><div class="it" data-b="all"><div class="main"><div class="t1">${curBook() === 'all' ? '✅ ' : ''}كل الحسابات</div><div class="t2">الفواتير والدفعات وكشف الحساب والأرصدة — كلها مع بعض</div></div></div>${books().map(b => `<div class="it" data-b="${b.id}"><div class="main"><div class="t1">${b.id === curBook() ? '✅ ' : ''}${esc(b.name)}${b.closed ? ' <span class="tag B">مسكّر</span>' : ''}</div><div class="t2">${b.from ? 'من ' + dmy(b.from) + ' · ' : ''}${(b.partners || []).map(p => esc(p.name) + ' ' + fq(p.share) + '%').join(' · ')}</div></div><button class="btn ghost sm" data-e="${b.id}">تعديل</button></div>`).join('')}</div>
  <button class="btn wide" id="bn" style="margin-top:10px">+ دفتر جديد (شراكة جديدة)</button>`);
  s.addEventListener('click', e => {
    const ed = e.target.closest('[data-e]'); if (ed) { bookEdit(bookById(ed.dataset.e)); return; }
    const it = e.target.closest('[data-b]'); if (it) { closeSheet(); setBook(it.dataset.b); toast('📒 ' + bookName(it.dataset.b)); }
  });
  $('#bn', s).onclick = () => bookEdit(null);
}
function bookEdit(b) {
  const isNew = !b;
  const B = b ? JSON.parse(JSON.stringify(b)) : { id: uid('b'), name: '', from: today(), partners: [{ name: '', share: 0 }], closed: false };
  if (!B.partners || !B.partners.length) B.partners = [{ name: '', share: 0 }];
  const s = openSheet(`<h3>${isNew ? 'دفتر جديد (شراكة جديدة)' : 'تعديل الدفتر'}</h3>
   <label class="f"><span>اسم الدفتر</span><input class="in" id="bnm" value="${esc(B.name)}" placeholder="مثلاً: الشراكة الثانية (3 شركاء)"></label>
   <label class="f"><span>تاريخ البداية</span><input type="date" class="in" id="bfr" value="${esc(B.from || '')}"></label>
   <h3 style="margin-top:6px">الشركاء ونسبة كل واحد من الربح</h3><div id="bps"></div>
   <button class="btn alt sm" id="bpa">+ شريك</button><div id="bsum" class="small" style="margin:6px 0"></div>
   ${isNew ? `<div class="card" style="margin-top:10px"><b>انقل فواتير صنف معيّن لهالدفتر (اختياري)</b><div class="small mute">مثلاً فنتولين: كل الحركات اللي فيها هالصنف بتنتقل للدفتر الجديد.</div>${[...S.items.values()].map(i => `<label class="sw"><input type="checkbox" class="bmi" value="${i.id}"> ${esc(i.name)}</label>`).join('')}</div>`
      : `<label class="sw"><input type="checkbox" id="bcl" ${B.closed ? 'checked' : ''}> الدفتر مسكّر (بس تحصيل ديون قديمة، بدون مبيعات جديدة)</label>`}
   <button class="btn wide" id="bsv" style="margin-top:10px">حفظ</button>`);
  const tot = () => B.partners.reduce((a, p) => a + (+p.share || 0), 0);
  const sum = () => { const t = tot(); $('#bsum', s).innerHTML = Math.abs(t - 100) < 0.01 ? '✓ مجموع النسب 100%' : `<span style="color:var(--red)">مجموع النسب ${fq(t)}% — لازم يكون 100%</span>`; };
  const rows = () => {
    $('#bps', s).innerHTML = B.partners.map((p, i) => `<div style="display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr) auto;gap:8px;align-items:end"><label class="f"><span>اسم الشريك</span><input class="in bpn" data-i="${i}" value="${esc(p.name)}"></label><label class="f"><span>النسبة %</span>${numIn('ps' + i, p.share)}</label><button class="btn danger sm" data-rm="${i}" style="margin-bottom:8px" aria-label="حذف">×</button></div>`).join('');
    sum();
  };
  s.addEventListener('input', e => { if (e.target.classList.contains('bpn')) B.partners[+e.target.dataset.i].name = e.target.value; });
  s.addEventListener('numchange', e => { const m = /^ps(\d+)$/.exec(e.target.dataset.k || ''); if (m) { B.partners[+m[1]].share = e.detail.value || 0; sum(); } });
  s.addEventListener('click', e => { const r = e.target.closest('[data-rm]'); if (r) { B.partners.splice(+r.dataset.rm, 1); rows(); } });
  $('#bpa', s).onclick = () => { B.partners.push({ name: '', share: 0 }); rows(); };
  rows();
  $('#bsv', s).onclick = async () => {
    B.name = $('#bnm', s).value.trim(); B.from = $('#bfr', s).value; if ($('#bcl', s)) B.closed = $('#bcl', s).checked;
    B.partners = B.partners.filter(p => String(p.name).trim()).map(p => ({ name: String(p.name).trim(), share: +p.share || 0 }));
    if (!B.name) return toast('اكتب اسم الدفتر', 'bad');
    const moveIds = $$('.bmi:checked', s).map(x => x.value);
    const t = tot();
    if (B.partners.length && Math.abs(t - 100) > 0.01 && !await ask('مجموع النسب مش 100%', `المجموع ${fq(t)}%. بدك تحفظ هيك وتعدّل بعدين؟`, 'احفظ')) return;
    const list = books().map(x => x.id === B.id ? B : x); if (isNew) list.push(B);
    try {
      await saveSettings({ ...S.settings, books: list });
      if (isNew) {
        if (moveIds.length) {
          const mv = D.all.filter(x => (x.lines || []).some(l => moveIds.includes(l.itemId)) && x.code !== 'XO' && x.code !== 'XI');
          if (mv.length) await save(mv.map(x => ({ store: 'txns', value: { ...x, bookId: B.id, updatedAt: nowIso() }, before: x, action: 'نقل لدفتر' })));
          await save(moveIds.map(id => item(id)).filter(Boolean).map(it => ({ store: 'items', value: { ...it, bookId: B.id, updatedAt: nowIso() }, before: it })));
          toast(`✓ انتقلت ${mv.length} حركة للدفتر الجديد`);
        }
        PBOOK = B.id;
      }
      closeSheet(); recompute(); applyBook(); render(); toast('✓ تم حفظ الدفتر', 'ok');
    } catch (e) { toast(e.message, 'bad'); }
  };
}
function linkSheet(t0, after) {
  /* payments of this customer that can be linked together (same partnership); the clicked one + its cash discount of the same day are pre-selected */
  const pays = D.all.filter(x => x.customerId === t0.customerId && (x.code === 'P1' || x.code === 'P2') && bookOf(x) === bookOf(t0)).sort(cmpTx);
  const PS = new Set([t0.id, ...pays.filter(x => x.id !== t0.id && x.date === t0.date && (!x.applyTo || !x.applyTo.length)).map(x => x.id)]);
  const s = openSheet(`<h3>ربط دفعة بفاتورة</h3><div class="small mute" style="margin-bottom:6px">① علّم الدفعة وخصم الكاش تبعها مع بعض &nbsp; ② علّم الفاتورة — بيطلعلك بس الفواتير اللي قبل تاريخ الدفعة.</div>
    <div class="line"><b>الدفعات</b><div class="list" id="lkp"></div></div><div class="line"><b>الفواتير</b><div class="list" id="lki"></div></div>
    <div class="tot b" id="lks"></div><button class="btn wide" id="lksv" style="margin-top:8px">حفظ الربط</button>`);
  let rows = [], remOf = () => 0, total = 0, chosen = [];
  const val = id => numVal($(`[data-k="lk${id}"]`, s)) || 0;
  const setv = (id, v) => { const el = $(`[data-k="lk${id}"]`, s); if (!el) return; el.value = v ? plain(v) : ''; el.dataset.v = v || ''; el._committed = el.value; };
  const draw = () => {
    chosen = pays.filter(x => PS.has(x.id)); total = r2(chosen.reduce((a, x) => a + Math.abs(+x.amount || 0), 0));
    const lastDate = chosen.map(x => x.date).sort().pop() || t0.date;
    $('#lkp', s).innerHTML = pays.filter(x => PS.has(x.id) || ((!x.applyTo || !x.applyTo.length) && Math.abs(new Date(x.date) - new Date(t0.date)) <= 7 * 864e5)).map(x => `<label class="it" style="align-items:center"><input type="checkbox" data-lp="${x.id}" ${PS.has(x.id) ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--pri)"><div class="main"><div class="t1"><span class="tag ${x.code}">${esc(codeLabel(x))}</span> ${dmy(x.date)}</div><div class="t2">${esc(x.note || '')}${x.applyTo?.length ? ' · مربوطة حالياً' : ''}</div></div><div class="amt money">${fm(Math.abs(x.amount))}</div></label>`).join('');
    /* what is still unpaid on each invoice counting only payments explicitly linked to it (other than the ones being linked now) */
    const ids = new Set(chosen.map(x => x.id)); const linked = new Map();
    D.all.forEach(x => { if (x.customerId !== t0.customerId || ids.has(x.id)) return; (x.applyTo || []).forEach(a => linked.set(a.id, (linked.get(a.id) || 0) + (+a.amt || 0))); if (x.code === 'C') linked.set(x.id, 0); });
    const mine = new Map(); chosen.forEach(x => (x.applyTo || []).forEach(a => mine.set(a.id, (mine.get(a.id) || 0) + a.amt)));
    remOf = x => r2(Math.max(0, (+x.amount || 0) - (linked.get(x.id) || 0)));
    rows = D.all.filter(x => x.customerId === t0.customerId && x.code === 'O' && x.date <= lastDate && (remOf(x) > 0.004 || mine.has(x.id))).sort(cmpTx);
    $('#lki', s).innerHTML = rows.map(x => `<label class="it" style="align-items:center"><input type="checkbox" data-lk="${x.id}" ${mine.has(x.id) ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--pri)"><div class="main"><div class="t1">${esc(codeLabel(x))} · ${dmy(x.date)}</div><div class="t2"><bdi dir="ltr">${esc(itemsSummary(x))}</bdi> · الطلبية ${fm(x.amount)}</div><div class="t2">قبل: <b class="money">${fm(remOf(x))}</b> ← بعد الربط: <b class="money" data-af="${x.id}">${fm(remOf(x))}</b></div></div><div style="width:110px">${numIn('lk' + x.id, mine.get(x.id) ? r2(mine.get(x.id)) : null)}</div></label>`).join('') || '<div class="empty">ما في فواتير مفتوحة قبل هالتاريخ</div>';
    if (!mine.size && !draw.done) { /* nothing linked yet: suggest the oldest invoices that still have a balance */
      let left = total; for (const x of rows) { if (left <= 0.004) break; const take = r2(Math.min(remOf(x), left)); if (take <= 0) continue; $(`[data-lk="${x.id}"]`, s).checked = true; setv(x.id, take); left = r2(left - take); }
    }
    draw.done = true; sum();
  };
  const sum = () => {
    let tot = 0;
    rows.forEach(x => { const on = $(`[data-lk="${x.id}"]`, s)?.checked; const a = on ? val(x.id) : 0; tot += a; const af = r2(remOf(x) - a), el = $(`[data-af="${x.id}"]`, s);
      if (el) { el.textContent = af <= 0.004 && on ? '✓ تسكّرت' : fm(af); el.style.color = af < -0.004 ? '#b03a2e' : on ? '#1b7a3d' : ''; } });
    const left = r2(total - tot);
    $('#lks', s).innerHTML = `<span>الدفعات المختارة <b class="money">${fm(total)}</b> · المربوط <b class="money">${fm(tot)}</b></span><span style="color:${Math.abs(left) <= 0.004 ? '#1b7a3d' : '#b03a2e'}">${Math.abs(left) <= 0.004 ? '✓ مطابق' : 'ضايل ' + fm(left)}</span>`; return tot;
  };
  s.addEventListener('change', e => {
    const p = e.target.closest('[data-lp]'); if (p) { if (p.checked) PS.add(p.dataset.lp); else PS.delete(p.dataset.lp); if (!PS.size) PS.add(t0.id); draw.done = false; draw(); return; }
    const c = e.target.closest('[data-lk]'); if (!c) return; const id = c.dataset.lk;
    if (c.checked) { const used = rows.reduce((a, x) => a + (x.id !== id && $(`[data-lk="${x.id}"]`, s).checked ? val(x.id) : 0), 0); setv(id, r2(Math.max(0, Math.min(remOf(S.txns.get(id)), total - used)))); } else setv(id, null);
    sum();
  });
  s.addEventListener('numchange', sum); draw();
  $('#lksv', s).onclick = async () => {
    const alloc = rows.filter(x => $(`[data-lk="${x.id}"]`, s).checked && val(x.id) > 0).map(x => ({ id: x.id, amt: r2(val(x.id)) }));
    if (alloc.reduce((a, x) => a + x.amt, 0) > total + 0.004) return toast('المربوط أكثر من الدفعات', 'bad');
    /* split the invoice amounts across the chosen payments: cash first, then the cash discount */
    const order = [...chosen].sort((a, b) => (a.code === 'P1' ? 0 : 1) - (b.code === 'P1' ? 0 : 1) || cmpTx(a, b));
    const left = new Map(order.map(x => [x.id, Math.abs(+x.amount || 0)])); const ap = new Map(order.map(x => [x.id, []]));
    for (const a of alloc) { let need = a.amt; for (const x of order) { if (need <= 0.004) break; const take = r2(Math.min(need, left.get(x.id))); if (take > 0) { ap.get(x.id).push({ id: a.id, amt: take }); left.set(x.id, r2(left.get(x.id) - take)); need = r2(need - take); } } }
    const ch = chosen.map(x => ({ store: 'txns', value: { ...x, applyTo: ap.get(x.id), updatedAt: nowIso() }, before: x, action: 'ربط بفاتورة' }));
    try { await save(ch); closeSheet(); toast('✓ تم الربط: ' + alloc.map(a => codeLabel(S.txns.get(a.id))).join('، '), 'ok'); render(); if (after) after(); } catch (e) { toast(e.message, 'bad'); }
  };
}
/* smart view: every order with the payments linked to it, what's left, and the payments not linked yet */
function linkView(cid) {
  const inv = D.all.filter(x => x.customerId === cid && x.code === 'O').sort(cmpTx);
  const free = D.all.filter(x => x.customerId === cid && (x.code === 'P1' || x.code === 'P2') && !x.applyTo?.length).sort(cmpTx);
  const pr = (p, amt) => `<div class="it" data-lpay="${p.id}" style="padding:6px 4px"><div class="main"><div class="t2"><span class="tag ${p.code}">${esc(codeLabel(p))}</span> ${dmy(p.date)}${p.code === 'P2' ? ' · خصم كاش' : ''}</div></div><div class="money small">${fm(amt)}</div></div>`;
  const card = x => { const L = D.linked.get(x.id) || [], rem = r2((+x.amount || 0) - invLinked(x.id));
    return `<div class="card" style="padding:10px;margin-bottom:8px;${rem <= 0.004 ? 'border-inline-start:4px solid #1b7a3d' : L.length ? 'border-inline-start:4px solid #e0a000' : ''}">
      <div class="row" style="justify-content:space-between"><b><span class="tag O">${esc(codeLabel(x))}</span> ${dmy(x.date)}</b><b class="money">${fm(x.amount)}</b></div>
      <div class="small mute"><bdi dir="ltr">${esc(itemsSummary(x))}</bdi></div>
      ${L.map(l => pr(l.p, l.amt)).join('')}
      <div class="row small" style="justify-content:space-between;margin-top:4px"><span>${rem <= 0.004 ? '✓ مسكّرة' : L.length ? 'باقي' : 'ما انربط عليها إشي'}</span><b class="money">${rem <= 0.004 ? '' : fm(rem)}</b></div></div>`; };
  const s = openSheet(`<h3>🔗 ${esc(custLabel(cust(cid)))}</h3>
    ${free.length ? `<div class="notice" style="margin-bottom:8px">⬇ ${free.length} دفعة لسا مش مربوطة — اضغط عليها لتربطها</div><div class="list" style="margin-bottom:10px">${free.map(p => `<div class="it" data-lfree="${p.id}"><div class="main"><div class="t1"><span class="tag ${p.code}">${esc(codeLabel(p))}</span> ${dmy(p.date)}</div><div class="t2">${p.code === 'P2' ? 'خصم كاش' : 'دفعة'}${p.note ? ' · ' + esc(p.note) : ''}</div></div><div class="amt money">${fm(Math.abs(p.amount))}</div><span class="tag nl">ربط ‹</span></div>`).join('')}</div>` : '<div class="okbox" style="margin-bottom:8px">✓ كل الدفعات مربوطة</div>'}
    <b>الطلبيات</b>${inv.map(card).join('') || '<div class="empty">ما في طلبيات</div>'}`);
  s.addEventListener('click', e => {
    const f = e.target.closest('[data-lfree]') || e.target.closest('[data-lpay]'); if (!f) return;
    const t = S.txns.get(f.dataset.lfree || f.dataset.lpay); closeSheet(); linkSheet(t, () => linkView(cid));
  });
}
function moveTxnSheet(t) {
  if (t.code === 'XO' || t.code === 'XI') return toast('النقل بين الدفاتر ما بينقل — احذفه وسجّله من جديد', 'bad');
  const bk = bookOf(t);
  const grp = (t.pairId ? D.all.filter(x => x.pairId === t.pairId) : [t]).filter(x => bookOf(x) === bk);
  const s = openSheet(`<h3>نقل ${esc(grp.map(codeLabel).join(' + '))}</h3><div class="small mute">من «${esc(bookName(bk))}» إلى:</div>
    <div class="list">${books().filter(b => b.id !== bk).map(b => `<div class="it" data-to="${b.id}"><div class="main"><div class="t1">${esc(b.name)}</div></div><div class="mute">‹</div></div>`).join('')}</div>`);
  s.addEventListener('click', async e => {
    const it = e.target.closest('[data-to]'); if (!it) return;
    try { await save(grp.map(x => ({ store: 'txns', value: { ...x, bookId: it.dataset.to, updatedAt: nowIso() }, before: x, action: 'نقل لدفتر' }))); closeSheet(); toast('✓ انتقلت لـ ' + bookName(it.dataset.to), 'ok'); render(); } catch (er) { toast(er.message, 'bad'); }
  });
}

/* ---- money movements: capital, loans, suppliers, expenses, transfers ---- */
const FIN_HELP = {
  K: 'شريك حط مصاري بالشراكة', W: 'شريك أخذ مصاري من الشراكة (سحب أو حصّته من الربح)',
  LN: 'أخذتوا مصاري من حدا بالسوق عشان تشتغلوا فيها', LR: 'رجّعتوا جزء من التمويل لصاحبه',
  M: 'اشتريتوا بضاعة من مورد: المخزون بيزيد، وبيصير علينا للمورد لحد ما ندفعله', SP: 'دفعتوا للمورد من اللي علينا',
  E: 'أي مصروف: شحن، جمرك، مواصلات، تخزين…', RS: 'حطّينا جزء من الكاش (شيكل أو دولار) على جنب لشراء صنف معيّن — بيضل معنا بس محجوز، ولما نشتري بندفع منه', FX: 'حوّلنا جزء من الكاش لدولار: الشيكل بينقص، والدولار بيزيد بسعر الصرف اللي بتحدده', XS: 'دفعتوا مصاري من هالدفتر لدفتر ثاني (تسوية بين الشراكتين)',
  XO: 'نقل البضاعة اللي ضلّت لدفتر ثاني بسعر التكلفة — كأن الشراكة الجديدة اشترتها من القديمة'
};
function finForm(code, t, itemId, bkArg) {
  const bk = t ? bookOf(t) : (bkArg || (itemId ? itemBook(itemId) : (curBook() === 'all' ? (PBOOK && bookById(PBOOK) ? PBOOK : books()[books().length - 1].id) : curBook()))); const b = bookById(bk);
  const partners = (b?.partners || []).map(p => p.name);
  const partiesOf = codes => [...new Set(D.all.filter(x => codes.includes(x.code)).map(x => x.party).filter(Boolean))];
  const lists = { K: partners, W: partners, LN: partiesOf(['LN', 'LR']), LR: partiesOf(['LN', 'LR']), SP: partiesOf(['M', 'SP']), M: partiesOf(['M', 'SP']), E: [...new Set(['شحن', 'جمرك', 'مواصلات', 'تخزين', 'تسويق', 'رسوم', 'أخرى', ...partiesOf(['E'])])] };
  if (code === 'FX') lists.FX = [...new Set(['صرّاف', ...partiesOf(['FX'])])];
  if (code === 'RS') lists.RS = [...new Set([...partiesOf(['RS']), ...[...S.items.values()].map(i => i.name)])];
  const resList = reservesOf(bk);
  const resSel = (code === 'M' && !t) || code === 'SP' ? (resList.length ? `<label class="f"><span>ندفع من</span><select class="in" id="frs"><option value="">الكاش العادي</option>${resList.map(([n, R]) => `<option value="${esc(n)}" ${t?.fromRes === n ? 'selected' : ''}>المحجوز لـ ${esc(n)} (₪ ${fm(R.ils)}${R.usd > 0.004 ? ' + $ ' + fm(R.usd) : ''})</option>`).join('')}</select></label>` : '') : '';
  const partyLbl = { RS: 'محجوز لشراء (اسم الصنف)', FX: 'عند مين حوّلنا (صرّاف…)', K: 'الشريك', W: 'الشريك', LN: 'من مين (صاحب التمويل)', LR: 'لمين (صاحب التمويل)', SP: 'المورد', M: 'المورد', E: 'نوع المصروف' }[code];
  const others = books().filter(x => x.id !== bk);
  const l0 = t?.lines?.[0] || {};
  let body = '';
  if (code === 'XS' || code === 'XO') {
    if (!others.length) return toast('لازم يكون في دفتر ثاني أول — من «الدفاتر»', 'bad');
    body += `<label class="f"><span>${code === 'XS' ? 'دفعنا للدفتر' : 'انقل للدفتر'}</span><select class="in" id="fb">${others.map(x => `<option value="${x.id}" ${t?.party === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`;
  } else {
    body += `<label class="f"><span>${partyLbl}</span><input class="in" id="fp" list="fpl" autocomplete="off" value="${esc(t?.party || (code === 'FX' ? 'صرّاف' : ''))}"><datalist id="fpl">${(lists[code] || []).map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>`;
    if ((code === 'K' || code === 'W') && partners.length) body += `<div class="row" style="margin:-4px 0 8px">${partners.map(n => `<button type="button" class="hint" data-pn="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
  }
  const iid0 = l0.itemId || itemId || [...S.items.values()][0]?.id;
  if (code === 'M' || code === 'XO') {
    const defQ = code === 'XO' ? r2(stockOf(iid0, null, bk).remain * 1000) / 1000 : (l0.qty ?? null);
    const defC = code === 'XO' ? Math.round(avgCost(iid0, bk) * 1e4) / 1e4 : (l0.cost ?? null);
    body += `<label class="f"><span>الصنف</span><select class="in" id="fi">${[...S.items.values()].map(i => `<option value="${i.id}" ${i.id === iid0 ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
      <div class="grid2"><label class="f"><span>الكمية</span>${numIn('q', defQ)}</label><label class="f"><span>تكلفة القطعة ₪</span>${numIn('c', defC)}</label></div><div class="tot b" id="fv"></div>`;
    if (code === 'M' && !t) body += `${resSel}<div class="grid2"><label class="f"><span>دفعنا للمورد الآن ₪</span>${numIn('paid', null)}</label><label class="f"><span>ودولار $</span>${numIn('paidU', null)}</label></div>`;
  } else if (code === 'FX') {
    body += `<div class="grid3"><label class="f"><span>شيكل اللي طلعت ₪</span>${numIn('a', t ? t.amount : null)}</label><label class="f"><span>دولار اللي استلمنا $</span>${numIn('u', t ? t.usd : null)}</label><label class="f"><span>سعر الصرف</span>${numIn('r', t ? t.rate : null)}</label></div><div class="small mute" style="margin:-4px 0 8px">عبّي أي خانتين والثالثة بتنحسب.</div>`;
  } else if (code === 'RS') {
    body += `<div class="grid2"><label class="f"><span>شيكل ₪</span>${numIn('a', t ? t.amount || null : null)}</label><label class="f"><span>دولار $</span>${numIn('u', t ? t.usd || null : null)}</label></div>`;
  } else if (code === 'SP') {
    body += resSel + `<div class="grid2"><label class="f"><span>دفعنا شيكل ₪</span>${numIn('a', t ? (t.ils ?? t.amount) : null)}</label><label class="f"><span>ودفعنا دولار $</span>${numIn('u', t ? t.usd || null : null)}</label></div><div class="tot b" id="spv"></div>`;
  } else body += `<label class="f"><span>المبلغ ₪</span>${numIn('a', t ? t.amount : null)}</label>`;
  body += `<label class="f"><span>التاريخ</span><input type="date" class="in" id="fd" value="${esc(t?.date || today())}"></label><label class="f"><span>ملاحظة</span><input class="in" id="fn" value="${esc(t?.note || '')}"></label>`;
  const s = openSheet(`<h3>${t ? 'تعديل ' + esc(codeLabel(t)) + ' — ' : ''}${esc(CODES[code].ar)}</h3><div class="small mute" style="margin-bottom:10px">${esc(FIN_HELP[code] || '')} · 📒 ${esc(bookName(bk))}</div>${body}<button class="btn wide" id="fs">حفظ</button>`);
  const g = k => { const el = $(`[data-k="${k}"]`, s); return el ? numVal(el) : null; };
  const showV = () => { const fv = $('#fv', s); if (fv) fv.innerHTML = `<span>القيمة</span><span class="money">${fm((g('q') || 0) * (g('c') || 0))}</span>`; };
  const usdRate = () => { const f = finOf(bk); return f.usd > 0.004 ? f.usdCost / f.usd : 0; };
  const put = (k, val) => { const el = $(`[data-k="${k}"]`, s); if (!el) return; el.value = val == null ? '' : plain(val); el.dataset.v = val == null ? '' : val; el.dataset.f = ''; el.classList.remove('formula'); el._committed = el.value; };
  const showFx = k => {
    if (code === 'FX') { const a = g('a'), u = g('u'), r = g('r');
      if (k === 'r' && r > 0) { if (a > 0) put('u', r2(a / r)); else if (u > 0) put('a', r2(u * r)); }
      else if (k === 'a' || k === 'u') { if (a > 0 && u > 0) put('r', Math.round(a / u * 1e4) / 1e4); else if (r > 0 && a > 0) put('u', r2(a / r)); else if (r > 0 && u > 0) put('a', r2(u * r)); } }
    if (code === 'SP' && $('#spv', s)) { const a = g('a') || 0, u = g('u') || 0, rt = usdRate(); $('#spv', s).innerHTML = `<span>بينزل من دين المورد</span><span class="money">₪ ${fm(a + u * rt)}</span>${u > 0 ? `<div class="small mute" style="width:100%">الدولار محسوب على متوسط سعرنا ${fm(rt)} — معنا $ ${fm(finOf(bk).usd)}</div>` : ''}`; }
  };
  s.addEventListener('numchange', e => { showV(); showFx(e.target.dataset.k); }); showV(); showFx();
  s.addEventListener('click', e => { const pn = e.target.closest('[data-pn]'); if (pn) $('#fp', s).value = pn.dataset.pn; });
  if ($('#fi', s) && code === 'XO') $('#fi', s).onchange = e => {
    const q = $('[data-k="q"]', s), c = $('[data-k="c"]', s);
    const qv = r2(stockOf(e.target.value, null, bk).remain * 1000) / 1000, cv = Math.round(avgCost(e.target.value, bk) * 1e4) / 1e4;
    q.value = plain(qv); q.dataset.v = qv; c.value = plain(cv); c.dataset.v = cv; showV();
  };
  $('#fs', s).onclick = async () => {
    if ($$('input.num.err', s).length) return toast('صحّح الخانات الحمراء', 'bad');
    const date = $('#fd', s).value || today(), note = $('#fn', s).value.trim();
    const party = (code === 'XS' || code === 'XO') ? $('#fb', s).value : ($('#fp', s).value || '').replace(/\s+/g, ' ').trim();
    if (!party) return toast('عبّي خانة «' + (partyLbl || 'الدفتر') + '»', 'bad');
    const base = { customerId: '', date, note, party, updatedAt: nowIso(), deleted: false };
    const out = [];
    if (code === 'M' || code === 'XO') {
      const q = g('q'), c = g('c'), iid = $('#fi', s).value;
      if (!(q > 0)) return toast('أدخل الكمية', 'bad');
      if (c == null || c < 0) return toast('أدخل تكلفة القطعة', 'bad');
      if (code === 'XO' && q > stockOf(iid, null, bk).remain + 1e-9 && !await ask('الكمية أكبر من المتبقي', `المتبقي ${fq(stockOf(iid, null, bk).remain)} فقط. متابعة؟`, 'متابعة')) return;
      const lines = [{ itemId: iid, qty: q, bonus: 0, list: 0, disc: 0, cost: c }], amount = r2(q * c);
      if (t) out.push({ ...t, ...base, lines, amount });
      else if (code === 'M') {
        const paid = r2(g('paid') || 0), pu = r2(g('paidU') || 0); const pairId = paid > 0 || pu > 0 ? uid('pr') : undefined;
        out.push({ id: uid('t'), code: 'M', seq: nextSeq('M'), bookId: bk, lines, amount, pairId, createdAt: nowIso(), ...base });
        if (paid > 0 || pu > 0) { const f0 = finOf(bk), rt = f0.usd > 0.004 ? f0.usdCost / f0.usd : 0; const fr = $('#frs', s)?.value || '';
          out.push({ id: uid('t'), code: 'SP', seq: nextSeq('SP'), bookId: bk, lines: [], ils: paid, usd: pu, rate: pu ? rt : 0, amount: r2(paid + pu * rt), fromRes: fr || undefined, pairId, createdAt: new Date(Date.now() + 1).toISOString(), ...base, note: [pu ? `$ ${fm(pu)}` : '', fr ? 'من المحجوز لـ ' + fr : '', note].filter(Boolean).join(' — ') }); }
      } else {
        const pairId = uid('pr');
        out.push({ id: uid('t'), code: 'XO', seq: nextSeq('XO'), bookId: bk, lines, amount, pairId, createdAt: nowIso(), ...base });
        out.push({ id: uid('t'), code: 'XI', seq: nextSeq('XI'), bookId: party, lines, amount, pairId, createdAt: new Date(Date.now() + 1).toISOString(), ...base, party: bk });
      }
    } else {
      if (code === 'SP') {
        const ils = r2(g('a') || 0), usd = r2(g('u') || 0); if (!(ils > 0 || usd > 0)) return toast('أدخل المبلغ', 'bad');
        const f0 = finOf(bk); if (usd > f0.usd + (t?.usd || 0) + 0.004 && !await ask('دولار مش كافي', `معنا $ ${fm(f0.usd)} بس. متابعة؟`, 'متابعة')) return;
        const rt = f0.usd > 0.004 ? f0.usdCost / f0.usd : (t?.rate || 0);
        const fr = $('#frs', s)?.value || '';
        const sp = { ils, usd, rate: usd ? rt : 0, amount: r2(ils + usd * rt), fromRes: fr || undefined, note: (fr ? 'من المحجوز لـ ' + fr + ' ' : '') + [usd ? `$ ${fm(usd)}` : '', ils && usd ? `+ ₪ ${fm(ils)}` : '', note].filter(Boolean).join(' ') };
        if (t) out.push({ ...t, ...base, ...sp }); else out.push({ id: uid('t'), code, seq: nextSeq(code), bookId: bk, lines: [], createdAt: nowIso(), ...base, ...sp });
      } else if (code === 'RS') {
        const ils = r2(g('a') || 0), usd = r2(g('u') || 0); if (!(ils > 0 || usd > 0)) return toast('أدخل المبلغ', 'bad');
        const rs = { amount: ils, usd, note: [usd ? `$ ${fm(usd)}` : '', note].filter(Boolean).join(' — ') };
        if (t) out.push({ ...t, ...base, ...rs }); else out.push({ id: uid('t'), code, seq: nextSeq(code), bookId: bk, lines: [], createdAt: nowIso(), ...base, ...rs });
      } else {
      const a = g('a'); if (!(a > 0)) return toast('أدخل المبلغ', 'bad');
      if (code === 'FX') {
        const usd = r2(g('u') || 0); if (!(usd > 0)) return toast('عبّي خانتين من الثلاثة', 'bad');
        const rt = Math.round(a / usd * 1e4) / 1e4, fx = { amount: r2(a), rate: rt, usd, note: [`$ ${fm(usd)} @ ${rt}`, note].filter(Boolean).join(' — ') };
        if (t) out.push({ ...t, ...base, ...fx }); else out.push({ id: uid('t'), code, seq: nextSeq(code), bookId: bk, lines: [], createdAt: nowIso(), ...base, ...fx });
      } else if (t) out.push({ ...t, ...base, amount: r2(a) });
      else out.push({ id: uid('t'), code, seq: nextSeq(code), bookId: bk, lines: [], amount: r2(a), createdAt: nowIso(), ...base });
      }
    }
    try {
      await save(out.map(x => ({ store: 'txns', value: x, before: t && x.id === t.id ? t : undefined })));
      closeSheet(); toast('✓ محفوظ ' + out.map(codeLabel).join(' + '), 'ok'); render();
    } catch (e) { toast(e.message, 'bad'); }
  };
}

let PBOOK = null;
function vPartners(v) {
  if (curBook() !== 'all') PBOOK = curBook();
  if (!bookById(PBOOK)) PBOOK = books()[books().length - 1].id;
  const bk = PBOOK, b = bookById(bk), f = finOf(bk);
  const ps = b.partners || [];
  const names = [...new Set([...ps.map(p => p.name), ...Object.keys(f.cap), ...Object.keys(f.wd)])];
  const shareOf = n => +(ps.find(p => p.name === n)?.share || 0);
  const row = (a, val, cls = '') => `<div class="tot ${cls}"><span>${a}</span><b class="money">${fm(val)}</b></div>`;
  const nz = o => Object.entries(o).filter(([, x]) => Math.abs(x) > 0.004);
  const btns = [['K', 'شريك حط مصاري'], ['W', 'شريك أخذ مصاري'], ['LN', 'أخذنا تمويل من السوق'], ['LR', 'رجّعنا تمويل'], ['M', 'اشترينا بضاعة'], ['SP', 'دفعنا لمورد'], ['E', 'مصروف'], ['XO', 'نقل بضاعة لدفتر ثاني'], ['XS', 'دفعنا لدفتر ثاني'], ['FX', 'حوّلنا شيكل لدولار'], ['RS', 'حجز سيولة لشراء صنف']];
  v.innerHTML = `<h2>الشراكة</h2>${books().length > 1 ? `<div class="seg" id="pbs" style="margin:-4px 0 12px">${books().map(x => `<button data-pb="${x.id}" class="${x.id === bk ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>` : ''}<div class="small mute" style="margin:-4px 2px 10px">${(b.partners || []).map(p => esc(p.name)).join(' · ')} — <a href="#" id="pbk">الدفاتر</a></div>
  <div class="kpis"><div class="kpi hero"><div class="l">ربح الشراكة لحد اليوم</div><div class="v money">₪ ${fm(f.profit)}</div>
   <div class="small" style="color:#d8f1ea">صافي مبيعات ${fm(f.net)} − تكلفة البضاعة ${fm(f.cogs + f.free)} − مصاريف ${fm(f.exp)}</div></div></div>
  <div class="card"><h3>👥 الشركاء</h3>${names.length ? names.map(n => { const cap = f.cap[n] || 0, wd = f.wd[n] || 0, sh = f.profit * shareOf(n) / 100; return `<div class="line"><div class="row" style="justify-content:space-between"><b>${esc(n)}</b><span class="tag O">${fq(shareOf(n))}% من الربح</span></div>${row('حط رأس مال', cap)}${row('نصيبه من الربح', sh)}${row('أخذ (سحوبات)', -wd)}${row('حقّه الكلي بالشراكة', cap + sh - wd, 'big')}</div>`; }).join('') : '<div class="empty">ما في شركاء — اضغط «تعديل الشركاء»</div>'}
   <button class="btn ghost sm" id="ped">تعديل الشركاء والنسب</button></div>
  <div class="card"><h3>💰 وين المصاري؟ (اللي إلنا)</h3>${row('كاش شيكل — المفروض يكون معكم', f.cash)}${Object.entries(f.res).filter(([, R]) => R.ils > 0.004 || R.usd > 0.004).map(([n, R]) => `<div class="tot small"><span>&nbsp;&nbsp;منه محجوز لشراء ${esc(n)}</span><span class="money">₪ ${fm(R.ils)}${R.usd > 0.004 ? ' · $ ' + fm(R.usd) : ''}</span></div>`).join('')}${f.usd > 0.004 ? `<div class="tot"><span>كاش دولار 💵 <span class="small mute">(كلّفنا ₪ ${fm(f.usdCost)}، معدل ${fm(f.usdCost / f.usd)})</span></span><b class="money">$ ${fm(f.usd)}</b></div>` : ''}${row('ديون على الصيدليات', f.recv)}${row('بضاعة بالمخزن (بسعر التكلفة)', f.inv)}${f.inter > 0.004 ? row('إلنا عند دفتر ثاني', f.inter) : ''}${row('المجموع', f.assets, 'big')}</div>
  <div class="card"><h3>📌 علينا لمين؟</h3>${nz(f.loans).map(([n, x]) => row('تمويل: ' + esc(n), x)).join('')}${nz(f.sup).map(([n, x]) => row('مورد: ' + esc(n), x)).join('')}${f.inter < -0.004 ? row('علينا لدفتر ثاني', -f.inter) : ''}${f.liab > 0.004 ? row('المجموع', f.liab, 'big') : '<div class="small mute">ما في ديون مسجّلة علينا</div>'}</div>
  <div class="card"><h3>⚖️ الميزان</h3>${row('اللي إلنا − اللي علينا', f.equity)}${row('حق الشركاء (رأس مال + ربح − سحوبات)', f.booked)}
   ${Math.abs(f.diff) < 1 ? '<div class="okbox">✓ الحساب موزون — كل شيكل معروف وين راح</div>' : `<div class="notice">في <b class="money">${fm(f.diff)}</b> ₪ مش مفسّرة. ${f.diff > 0 ? 'غالباً رأس مال حطّيتوه (أو بضاعة أول طلبية) ولسا ما سجلتوه — سجّله «شريك حط مصاري».' : 'غالباً مصاريف أو دفعات لسا ما انسجلت.'}</div>`}</div>
  <div class="card"><h3>➕ سجّل حركة مالية</h3><div class="grid2">${btns.map(([c, l]) => `<button class="btn alt" data-fin="${c}" style="height:auto;min-height:48px;padding:8px">${l}</button>`).join('')}</div></div>
  <div class="card"><h3>آخر الحركات المالية</h3><div class="list">${D.all.filter(t => CODES[t.code].fin && bookOf(t) === bk).reverse().slice(0, 40).map(txRow).join('') || '<div class="empty">لسا ما في حركات مالية بهالدفتر</div>'}</div></div>`;
  v.addEventListener('click', e => { const fb = e.target.closest('[data-fin]'); if (fb) finForm(fb.dataset.fin, null, null, bk); const pb = e.target.closest('[data-pb]'); if (pb) { PBOOK = pb.dataset.pb; if (curBook() !== 'all') setBook('all'); else render(); } });
  $('#ped', v).onclick = () => bookEdit(bookById(bk));
  $('#pbk', v).onclick = e => { e.preventDefault(); bookSheet(); };
  bindCommon(v);
}


/* ================= VIEW-ONLY MODE (sales rep) ================= */
const VIEW = (() => {
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('owner')) { localStorage.removeItem('tv_view'); localStorage.removeItem('tv_view_data'); history.replaceState(null, '', location.pathname + '#home'); return null; }
    if (q.get('rv') && q.get('rk')) { localStorage.setItem('tv_view', JSON.stringify({ u: q.get('rv'), k: q.get('rk') })); history.replaceState(null, '', location.pathname + location.hash); }
    const v = JSON.parse(localStorage.getItem('tv_view') || 'null');
    return v && v.u && v.k ? v : null;
  } catch (e) { return null; }
})();
const VIEW_CODES = ['O', 'C', 'CR', 'S', 'D', 'P1', 'P2', 'RF'];
function applyViewData(d) {
  S.customers = new Map((d.customers || []).map(c => [c.id, c]));
  S.items = new Map((d.items || []).map(i => [i.id, i]));
  S.txns = new Map((d.txns || []).filter(t => VIEW_CODES.includes(t.code) && !t.deleted).map(t => [t.id, { ...t, bookId: undefined }]));
  S.settings = { ...DEF_SETTINGS, ...(d.settings || {}), scriptUrl: '', syncKey: '', books: [] };
  CUR_BOOK = 'all'; recompute();
}
async function viewLoad(silent) {
  try {
    const r = await fetch(VIEW.u + '?action=view&vk=' + encodeURIComponent(VIEW.k), { cache: 'no-store' });
    const j = await r.json(); if (!j.ok) throw new Error(j.error || 'رفض');
    applyViewData(j); try { localStorage.setItem('tv_view_data', JSON.stringify({ ...j, at: nowIso() })); } catch (e) {}
    if (!silent) toast('✓ محدّث الآن', 'ok'); return true;
  } catch (e) {
    let cached = null; try { cached = JSON.parse(localStorage.getItem('tv_view_data') || 'null'); } catch (x) {}
    if (cached) { applyViewData(cached); toast('بدون اتصال — آخر تحديث ' + new Date(cached.at).toLocaleString('en-GB'), 'bad'); return true; }
    $('#view').innerHTML = `<div class="card"><b>ما قدرت أجيب البيانات:</b> ${esc(e.message)}<br>تأكد من الإنترنت، أو اطلب رابط جديد.</div>`; return false;
  }
}
async function bootView() {
  $('#tabs').innerHTML = `<button data-r="balances"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h10"/></svg>الأرصدة</button>
    <button data-r="statement"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h6"/></svg>كشف حساب</button>
    <button data-r="txns"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>بحث وكشوفات</button>`;
  $('#tabs').style.gridTemplateColumns = 'repeat(3,1fr)';
  $('#topSub').textContent = 'عرض فقط — أرصدة الزبائن';
  const c = $('#syncChip'); c.className = 'chip'; c.textContent = '🔄 تحديث'; c.onclick = async () => { c.textContent = '…'; await viewLoad(); c.textContent = '🔄 تحديث'; render(); };
  if (!['balances', 'statement', 'txns'].includes(route())) history.replaceState(null, '', '#balances');
  if (await viewLoad(true)) render();
  /* the owner's own phone opened the rep link by mistake: offer the way back (his data is untouched) */
  try {
    await DB.open(); const n = await DB.count('txns');
    if (n > 0) {
      const d = document.createElement('div'); d.className = 'notice'; d.style.margin = '10px 12px 0';
      d.innerHTML = `هاد الجوال فيه حساباتك (${n} حركة) — إنت فاتح رابط المندوب. <button class="btn sm" id="vexit">رجوع للوضع العادي</button>`;
      $('.top').after(d);
      $('#vexit').onclick = () => { try { localStorage.removeItem('tv_view'); localStorage.removeItem('tv_view_data'); } catch (e) {} location.replace(location.pathname + '?owner=1'); };
    }
  } catch (e) {}
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}

/* ================= one-time setup the owner asked for (runs once, never twice) ================= */
async function runMigrations() {
  const st = S.settings; const done = [];
  /* 1) capital: partnership 1 = cost of the first Glucovance stock; Ventolin partnership = Kazem paid the whole Ventolin purchase */
  if (!st.mig_cap1 && books().length > 1 && !D.all.some(t => t.code === 'K')) {
    const out = []; let ts = Date.now();
    const b1 = bookById(firstBook()), first = D.all[0]?.date || today();
    const val1 = r2([...S.items.values()].filter(i => itemBook(i.id) === b1.id).reduce((a, i) => a + (+i.opening || 0) * (+i.cost || 0), 0));
    const ps1 = (b1.partners || []).length ? b1.partners : [{ name: 'الشريك الأول', share: 50 }, { name: 'الشريك الثاني', share: 50 }];
    const tot1 = ps1.reduce((a, p) => a + (+p.share || 0), 0) || 100;
    if (val1 > 0) ps1.forEach(p => out.push({ id: uid('t'), code: 'K', seq: 0, bookId: b1.id, customerId: '', date: first, lines: [], amount: r2(val1 * (+p.share || 0) / tot1), party: p.name, note: 'رأس المال: قيمة بضاعة الجلوكوفانس الأولى (بضاعة مش كاش)', inKind: true, createdAt: new Date(ts++).toISOString(), updatedAt: nowIso(), deleted: false }));
    for (const b of books().slice(1)) {
      const kz = (b.partners || []).find(p => /كاظم/.test(p.name)); if (!kz) continue;
      const buys = D.all.filter(t => t.code === 'M' && bookOf(t) === b.id);
      const owed = new Map(); buys.forEach(t => owed.set(t.party, (owed.get(t.party) || 0) + (+t.amount || 0)));
      D.all.filter(t => t.code === 'SP' && bookOf(t) === b.id).forEach(t => owed.set(t.party, (owed.get(t.party) || 0) - (+t.amount || 0)));
      const total = r2(buys.reduce((a, t) => a + (+t.amount || 0), 0)); if (total <= 0) continue;
      const d0 = buys.map(t => t.date).sort()[0] || today();
      out.push({ id: uid('t'), code: 'K', seq: 0, bookId: b.id, customerId: '', date: d0, lines: [], amount: total, party: kz.name, note: 'رأس مال الفنتولين — دفعه كاظم كامل', createdAt: new Date(ts++).toISOString(), updatedAt: nowIso(), deleted: false });
      owed.forEach((x, sup) => { if (x > 0.004) out.push({ id: uid('t'), code: 'SP', seq: 0, bookId: b.id, customerId: '', date: d0, lines: [], amount: r2(x), ils: r2(x), usd: 0, party: sup, note: 'دفعها كاظم للمورد من رأس ماله', createdAt: new Date(ts++).toISOString(), updatedAt: nowIso(), deleted: false }); });
    }
    let k = nextSeq('K'), sp = nextSeq('SP'); out.forEach(t => { t.seq = t.code === 'K' ? k++ : sp++; });
    if (out.length) { await save(out.map(v => ({ store: 'txns', value: v, action: 'إضافة رأس المال' }))); done.push(`سجّلت رأس المال (${out.filter(t => t.code === 'K').length} حركة)`); }
    await saveSettings({ ...S.settings, mig_cap1: nowIso() });
  }
  /* 2) cash matching: in each partnership, everything older than the last payment matched yesterday counts as already matched */
  if (!S.settings.mig_rec1) {
    const rec = { ...(S.settings.recon || {}) }; let n = 0;
    for (const b of books()) {
      const pays = D.all.filter(t => RECON_CODES.includes(t.code) && bookOf(t) === b.id);
      const matched = pays.filter(t => rec[t.id]); if (!matched.length) continue;
      const last = matched.reduce((a, t) => cmpTx(a, t) >= 0 ? a : t);
      pays.forEach(t => { if (!rec[t.id] && cmpTx(t, last) < 0) { rec[t.id] = '2026-11-29'; n++; } });
    }
    await saveSettings({ ...S.settings, recon: rec, mig_rec1: nowIso() });
    if (n) done.push(`اعتبرت ${n} دفعة قديمة مطابقة`);
  }
  if (done.length) toast('✓ ' + done.join(' · '), 'ok');
}
/* ================= boot ================= */
function applyLogo() { $('#topLogo').src = logoSrc(); }
async function loadAll() {
  const [cs, is, ts, meta] = await Promise.all([DB.all('customers'), DB.all('items'), DB.all('txns'), DB.get('meta', 'settings')]);
  S.customers = new Map(cs.map(c => [c.id, c])); S.items = new Map(is.map(i => [i.id, i])); S.txns = new Map(ts.map(t => [t.id, t]));
  S.settings = { ...DEF_SETTINGS, ...(meta?.v || {}) };
  recompute();
}
async function boot() {
  if (VIEW) return bootView();
  try {
    await DB.open(); await loadAll();
    if (!S.items.size && !S.txns.size) { await save(SEED_ITEMS.map(i => ({ store: 'items', value: { ...i, createdAt: nowIso(), updatedAt: nowIso() } })), { queue: false }); }
    try { await navigator.storage?.persist?.(); } catch (e) {}
    try { await runMigrations(); } catch (e) { console.error(e); toast('تعذر الإعداد: ' + e.message, 'bad'); }
    applyLogo(); applyBook(); $('.top h1').style.cursor = 'pointer'; $('.top h1').onclick = bookSheet; render(); Sync.flush();
    let framed = false; try { framed = window.self !== window.top; } catch (e) { framed = true; }
    if (framed) { const n = document.createElement('div'); n.className = 'notice'; n.style.margin = '10px 12px 0'; n.innerHTML = '<b>نسخة معاينة داخل Claude:</b> تقدر تجرب كل الصفحات، لكن مشاركة PDF والحفظ على Google Drive والعمل أوفلاين تشتغل فقط بعد تثبيت النسخة الكاملة على رابطك الخاص.'; document.querySelector('.top').after(n); }
    setInterval(() => Sync.flush(), 30000);
    addEventListener('online', () => { chip(); Sync.flush(); }); addEventListener('offline', chip);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
      const hadCtrl = !!navigator.serviceWorker.controller;
      let reloaded = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadCtrl || reloaded || $('.sheet') || INV?.id) return; reloaded = true; toast('✓ تم تحديث التطبيق'); setTimeout(() => location.reload(), 900); });
    }
  } catch (e) {
    console.error(e);
    $('#view').innerHTML = `<div class="card"><b>تعذّر فتح قاعدة البيانات:</b> ${esc(e.message)}<br>أغلق النوافذ الأخرى للتطبيق وأعد التحميل.</div>`;
  }
}
window.addEventListener('error', e => toast('خطأ: ' + (e.message || ''), 'bad'));
window.addEventListener('unhandledrejection', e => toast('خطأ: ' + (e.reason?.message || e.reason || ''), 'bad'));
window.__tv = { S, D: () => D, stockOf, balOf, Calc: window.Calc, snapshot };
boot();
}
