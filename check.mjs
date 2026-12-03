import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const imports = {};
const pointer = {};
const block = {
  style: { top: '60px', height: '30px' },
  dataset: { col: 'plan', id: 'entry', start: '420', end: '450' },
  classList: { add() {}, remove() {} },
  setPointerCapture() {},
  addEventListener(type, callback) { pointer[type] = callback; },
  removeEventListener(type) { delete pointer[type]; }
};
let saved;
let failWrite = false;
const context = {
  window: { addEventListener() {} },
  document: {
    readyState: 'loading',
    getElementById(id) {
      if (id === 'json-import-input') return { addEventListener(type, callback) { imports[type] = callback; } };
      if (id === 'schedule-timeline') return { querySelectorAll: () => [block] };
      return null;
    }
  },
  localStorage: {
    getItem: () => null,
    setItem(key, value) {
      if (failWrite) throw Error('storage full');
      saved = value;
    }
  },
  FileReader: class {
    readAsText(file) {
      this.result = file;
      this.onload();
    }
  },
  setInterval() {}
};
const run = code => runInNewContext(code, context);
run(script);
run(`render = () => {}; closeModal = () => {};
  let editCalls = 0; openPlanBlockModal = () => { editCalls++; };`);
const sample = run('JSON.stringify(state)');
const importBackup = file => imports.change({ target: { files: [file] } });
importBackup('{"days":{},"inbox":{}}');
assert.equal(saved, undefined);
assert.equal(run('JSON.stringify(state)'), sample);
const candidate = JSON.parse(sample);
candidate.weeklyReflections = {};
failWrite = true;
importBackup(JSON.stringify(candidate));
assert.equal(run('JSON.stringify(state)'), sample);
failWrite = false;
importBackup(JSON.stringify(candidate));
assert.equal(run('JSON.stringify(state)'), saved);
assert.deepEqual(JSON.parse(saved).weeklyReflections, {});

run(`const day = getDayData(ui.selectedDate);
  day.entries = [{ id: 'entry', type: 'task', text: '계획', planStart: '07:00', planEnd: '07:30' }];
  day.actuals = [
    { linkedEntryId: 'entry', start: '07:00', end: '07:10', kept: true },
    { linkedEntryId: 'entry', text: '추가 실행', start: '07:10', end: '07:30', kept: false },
    { text: '계획 외 실행', start: '09:00', end: '09:20', kept: false },
    { linkedEntryId: 'deleted', text: '삭제된 계획', start: '10:05', end: '10:15', kept: true }
  ];
  downloadFile = content => { globalThis.csv = content; };
  exportCSV();
  attachScheduleDragListeners();`);
for (const time of ['07:00-07:10', '07:10-07:30', '09:00-09:20', '10:05-10:15']) {
  assert.equal(context.csv.split(time).length, 2);
}
const press = () => pointer.pointerdown({
  stopPropagation() {}, target: { closest: () => null }, clientY: 100, pointerId: 1
});
const beforeDrag = saved;
press();
pointer.pointercancel({ type: 'pointercancel' });
assert.equal(run('editCalls'), 0);
press();
pointer.pointermove({ clientY: 120 });
assert.equal(block.style.top, '80px');
pointer.pointercancel({ type: 'pointercancel' });
assert.equal(block.style.top, '60px');
assert.equal(block.style.height, '30px');
assert.equal(saved, beforeDrag);
assert.equal(run('day.entries[0].planStart'), '07:00');
press();
pointer.pointermove({ clientY: 120 });
pointer.pointerup({ type: 'pointerup' });
assert.equal(run('day.entries[0].planStart'), '07:20');
assert.notEqual(saved, beforeDrag);
console.log('Backup restore, CSV export, and drag checks passed.');
