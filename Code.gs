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

function doGet(e) {
  const p = e.parameter || {};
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

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const p = JSON.parse(e.postData.contents);
    if (p.key !== SECRET) return out({ ok: false, error: 'كلمة السر غير صحيحة' });
    const ss = book(), received = [];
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
      writeFile(f, 'backup_latest.json', json);
      writeFile(f, 'backup_' + Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'yyyy-MM-dd') + '.json', json);
    }
    SpreadsheetApp.flush();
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
  const ss = SpreadsheetApp.create('Triovances — سجل الحسابات');
  DriveApp.getFileById(ss.getId()).moveTo(root());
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
