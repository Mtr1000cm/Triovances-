/**
 * Triovances — Google Drive backend (Apps Script)
 * Every change made in the app is written here as:
 *   1) a row in sheet "Log" (append-only history, never edited)
 *   2) an up-to-date row in "Transactions" / "Customers" / "Items"
 *   3) PDF invoices in Drive folder "Triovances Accounting/Invoices"
 *   4) full JSON backups in "Triovances Accounting/Backups" (latest + one per day)
 *
 * Setup: change SECRET below, then Deploy > New deployment > Web app,
 *        Execute as: Me, Who has access: Anyone. Copy the /exec URL into the app.
 */
const SECRET = 'CHANGE-ME-123';          // ← غيّرها لكلمة سر خاصة فيك، ونفسها بالتطبيق
const ROOT_NAME = 'Triovances Accounting';
const SHEET_URL = '';                    // ← الصق هون رابط Google Sheet فاضي عملته إنت (إذا ترك فاضي بيعمل واحد لحاله)

function doGet(e) {
  const p = e.parameter || {};
  if (p.action === 'view') return viewOnly(p.vk);
  if (p.key !== SECRET) return out({ ok: false, error: 'كلمة السر غير صحيحة' });
  if (p.action === 'ping') return out({ ok: true, time: new Date().toISOString() });
  if (p.action === 'restore') {
    const ss = book();
    const read = name => {
      const sh = ss.getSheetByName(name); if (!sh || sh.getLastRow() < 2) return [];
      const v = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
      const jc = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf('json');
      return v.map(r => { try { return JSON.parse(r[jc]); } catch (x) { return null; } }).filter(Boolean);
    };
    const st = ss.getSheetByName('Settings');
    let settings = null; try { settings = JSON.parse(st.getRange(2, 3).getValue()); } catch (x) {}
    return out({ ok: true, customers: read('Customers'), items: read('Items'), txns: read('Transactions'), settings: settings });
  }
  return out({ ok: false, error: 'unknown action' });
}

/** Read-only data for the sales rep link: customers, prices and customer movements only (no costs, partners or capital). */
function viewOnly(vk) {
  const ss = book(); let settings = {};
  try { settings = JSON.parse(ss.getSheetByName('Settings').getRange(2, 3).getValue()); } catch (x) {}
  if (!settings.viewKey || vk !== settings.viewKey) return out({ ok: false, error: 'الرابط غير صالح أو انلغى' });
  const read = name => {
    const sh = ss.getSheetByName(name); if (!sh || sh.getLastRow() < 2) return [];
    const v = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
    const jc = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf('json');
    return v.map(r => { try { return JSON.parse(r[jc]); } catch (x) { return null; } }).filter(Boolean);
  };
  const codes = ['O', 'C', 'CR', 'S', 'D', 'P1', 'P2', 'RF'];
  return out({
    ok: true,
    customers: read('Customers').map(c => ({ id: c.id, name: c.name, city: c.city, phone: c.phone || '' })),
    items: read('Items').map(i => ({ id: i.id, name: i.name, code: i.code, price: i.price })),
    txns: read('Transactions').filter(t => !t.deleted && codes.indexOf(t.code) >= 0).map(t => ({ id: t.id, code: t.code, seq: t.seq, customerId: t.customerId, date: t.date, lines: (t.lines || []).map(l => ({ itemId: l.itemId, qty: l.qty, bonus: l.bonus, list: l.list, disc: l.disc })), amount: t.amount, value: t.value, note: t.note || '', pairId: t.pairId, applyTo: t.applyTo, createdAt: t.createdAt })),
    settings: { company: settings.company, lines: settings.lines, vat: settings.vat, docTitle: settings.docTitle, showHeader: settings.showHeader, showPrev: settings.showPrev }
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const p = JSON.parse(e.postData.contents);
    if (p.key !== SECRET) return out({ ok: false, error: 'كلمة السر غير صحيحة' });
    const ss = book(), received = [];
    /* never apply the same change twice, even if the phone re-sends it after a timeout */
    const props = PropertiesService.getScriptProperties(), lastKey = 'last_' + p.device;
    const lastOid = +(props.getProperty(lastKey) || 0);
    const fresh = (p.ops || []).filter(op => { if (+op.oid <= lastOid) { received.push(op.oid); return false; } return true; });
    p.ops = fresh;
    const log = sheet(ss, 'Log', ['server time', 'device', 'client time', 'store', 'action', 'id', 'summary', 'json']);
    const logRows = [];
    (p.ops || []).forEach(op => {
      if (op.store === 'pdf') {
        const f = sub('Invoices');
        const old = f.getFilesByName(op.data.name); while (old.hasNext()) old.next().setTrashed(true);
        f.createFile(Utilities.newBlob(Utilities.base64Decode(op.data.b64), 'application/pdf', op.data.name));
        logRows.push([new Date(), p.device, op.ts, 'pdf', 'save', op.data.name, '', '']);
      } else if (op.store === 'settings') {
        const sh = sheet(ss, 'Settings', ['id', 'updatedAt', 'json']);
        sh.getRange(2, 1, 1, 3).setValues([['settings', op.ts, JSON.stringify(op.data)]]);
        logRows.push([new Date(), p.device, op.ts, 'settings', op.action, 'settings', '', '']);
      } else {
        const name = { txns: 'Transactions', customers: 'Customers', items: 'Items' }[op.store];
        if (!name) { received.push(op.oid); return; }
        upsert(ss, name, op);
        const v = op.view || {};
        logRows.push([new Date(), p.device, op.ts, op.store, op.action, op.id, Object.keys(v).map(k => k + ': ' + v[k]).join(' | ').slice(0, 500), JSON.stringify(op.data).slice(0, 45000)]);
      }
      received.push(op.oid);
    });
    if (logRows.length) log.getRange(log.getLastRow() + 1, 1, logRows.length, 8).setValues(logRows);
    if (p.snapshot) {
      const f = sub('Backups'), json = JSON.stringify(p.snapshot);
      writeFile(f, 'backup_' + Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'yyyy-MM-dd') + '.json', json);
    }
    SpreadsheetApp.flush();
    const maxOid = Math.max(lastOid, ...fresh.map(op => +op.oid || 0));
    if (maxOid > lastOid) props.setProperty(lastKey, String(maxOid));
    return out({ ok: true, received: received, time: new Date().toISOString() });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally { lock.releaseLock(); }
}

function upsert(ss, name, op) {
  const viewKeys = Object.keys(op.view || {});
  const sh = sheet(ss, name, ['id', 'updatedAt'].concat(viewKeys).concat(['json']));
  const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const row = header.map(h => h === 'id' ? op.id : h === 'updatedAt' ? (op.data.updatedAt || op.ts) : h === 'json' ? JSON.stringify(op.data) : (op.view && h in op.view ? op.view[h] : ''));
  const hit = sh.getRange('A:A').createTextFinder(op.id).matchEntireCell(true).findNext();
  if (op.action === 'delete') { if (hit) sh.deleteRow(hit.getRow()); return; }
  if (hit) sh.getRange(hit.getRow(), 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
}

function sheet(ss, name, header) {
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold'); sh.setFrozenRows(1); sh.setRightToLeft(true); }
  return sh;
}
function root() {
  const it = DriveApp.getFoldersByName(ROOT_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(ROOT_NAME);
}
function sub(n) { const r = root(), it = r.getFoldersByName(n); return it.hasNext() ? it.next() : r.createFolder(n); }
function book() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SS_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (x) {} }
  const ss = SHEET_URL ? SpreadsheetApp.openByUrl(SHEET_URL) : SpreadsheetApp.create('Triovances — سجل الحسابات');
  try { DriveApp.getFileById(ss.getId()).moveTo(root()); } catch (x) {}
  props.setProperty('SS_ID', ss.getId());
  return ss;
}
function writeFile(folder, name, content) {
  const it = folder.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(content); else folder.createFile(name, content, 'application/json');
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** Run once from the editor to authorize Drive + Sheets and create the folders. */
function setup() { book(); sub('Invoices'); sub('Backups'); Logger.log('Ready: ' + root().getUrl()); }
