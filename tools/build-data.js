// Usage:  node tools/build-data.js path/to/SKPOM_PDM_Monthly_Alarm_Trend.xlsx
// Reads the exported Google Sheet and writes data.js (the data the published dashboard opens with).
const fs = require('fs');
const path = require('path');
const XLSX = require('../lib/xlsx.full.min.js');
const SheetParser = require('../sheet-parser.js');

const file = process.argv[2];
if (!file) { console.error('Give the .xlsx path'); process.exit(1); }
const wb = XLSX.read(fs.readFileSync(file), { type: 'buffer', cellDates: true });
const data = SheetParser.parse(XLSX, wb);
data.generated = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(__dirname, '..', 'data.js'), 'window.SKPOM_DATA = ' + JSON.stringify(data, null, 1) + ';\n');
const lv = {};
data.equipment.forEach(e => { const l = e.levels[data.months[data.months.length - 1]]; lv[l] = (lv[l] || 0) + 1; });
console.log('equipment', data.equipment.length, '| months with data', data.months.join(','), '| diagnoses', data.diagnoses.length, '| latest month counts', JSON.stringify(lv));
