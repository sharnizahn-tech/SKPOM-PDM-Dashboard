// Usage (needs: npm i pdfjs-dist@3.11.174 in this folder or on NODE_PATH):
//   node tools/add-pdf-months.js "path/Predictive Maintenance Rpt-SKPOM-September 2026.pdf" [more.pdf ...]
// Adds each consultant PDF as a month to data.js: overview alarm status per machine + Level 3/4 analysis sections.
// Existing entries for the same month are replaced. Machines are matched to the sheet by SN, and names are checked.
const fs = require('fs'), path = require('path');
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
const P = require('./pdf-parser.js');
const dataPath = path.join(__dirname, '..', 'data.js');
const sandbox = {}; new Function('window', fs.readFileSync(dataPath, 'utf8'))(sandbox);
const data = sandbox.SKPOM_DATA;
data.monthNotes = data.monthNotes || {};
const MON = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };

(async () => {
  for (const file of process.argv.slice(2)) {
    const base = path.basename(file);
    const r = await P.parseReportPdf(pdfjs, new Uint8Array(fs.readFileSync(file)), base);
    const mm = base.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s*(\d{4})/i);
    if (!mm) throw new Error('Cannot read the month from the file name: ' + base);
    const key = mm[2] + '-' + String(MON[mm[1].toLowerCase()]).padStart(2, '0');
    if (!data.allMonths.includes(key)) throw new Error(key + ' is outside the 12-month year in data.js');
    // reset this month, keeping mill actions already recorded
    const kept = data.diagnoses.filter(d => d.month === key && (d.action || d.actionDate));
    data.equipment.forEach(e => delete e.levels[key]);
    data.diagnoses = data.diagnoses.filter(d => d.month !== key);
    const problems = [];
    for (const o of r.equipment) {
      const e = data.equipment.find(x => x.sn === o.sn);
      if (!e) { problems.push('SN ' + o.sn + ' (' + o.name + ') is not in the sheet'); continue; }
      if (P.keyName(e.name) !== P.keyName(o.name)) problems.push('SN ' + o.sn + ': sheet says "' + e.name + '", PDF says "' + o.name + '"');
      if (o.level) e.levels[key] = o.level;
    }
    let orphan = 0;
    for (const f of r.findings) {
      const e = data.equipment.find(x => P.keyName(x.name) === P.keyName(f.name));
      if (!e) { problems.push('Analysis "' + f.name + '" does not match any machine'); continue; }
      if (e.levels[key] !== f.level) orphan++;
      data.diagnoses.push({
        month: key, sn: e.sn, name: e.name, station: e.station, level: f.level,
        diagnosis: 'Primary: ' + f.primary + (f.secondary ? '\nSecondary:\n' + f.secondary : ''),
        suggestion: f.actions, action: '', actionDate: ''
      });
    }
    for (const k of kept) {
      const d = data.diagnoses.find(x => x.month === key && x.sn === k.sn);
      if (d) { d.action = k.action; d.actionDate = k.actionDate; }
      else { data.diagnoses.push(Object.assign({}, k, { diagnosis: '', suggestion: '' })); problems.push('SN ' + k.sn + ' has a mill action but no analysis in this PDF'); }
    }
    data.monthNotes[key] = 'Consultant report "' + base.replace(/\.pdf$/i, '') + '"' + (r.meta.report_date ? ', dated ' + r.meta.report_date : '') + (r.meta.preparer ? ', prepared by ' + r.meta.preparer : '') + '.';
    const lv = {}; data.equipment.forEach(e => { const l = e.levels[key]; lv[l] = (lv[l] || 0) + 1; });
    console.log(key, JSON.stringify(lv), 'analyses', r.findings.length, 'analysis level differs from overview level:', orphan, '| problems:', problems.length ? problems : 'none');
  }
  data.months = data.allMonths.filter(m => data.equipment.some(e => e.levels[m]));
  data.diagnoses.sort((a, b) => a.month.localeCompare(b.month) || (a.level === b.level ? a.sn - b.sn : (a.level === 'Level 4' ? -1 : 1)));
  fs.writeFileSync(dataPath, 'window.SKPOM_DATA = ' + JSON.stringify(data, null, 1) + ';\n');
  console.log('months with data:', data.months.join(', '), '| diagnoses:', data.diagnoses.length);
})();
