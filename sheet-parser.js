/* Reads the "SKPOM_PDM Monthly Alarm Trend" workbook (3 sheets) into plain data.
 * Used by the browser (when you drop an updated .xlsx onto the dashboard) and by tools/build-data.js.
 * Nothing is calculated or invented here: levels and text are copied exactly as typed in the sheet. */
(function (root) {
  'use strict';
  var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  function monthKey(v) { // "Aug-2026" | Date  ->  "2026-08"
    if (v instanceof Date) return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0');
    var m = String(v || '').trim().match(/^([A-Za-z]{3})[a-z]*[\s\-\/]+(\d{4})$/);
    return m && MON[m[1].toLowerCase()] ? m[2] + '-' + String(MON[m[1].toLowerCase()]).padStart(2, '0') : null;
  }
  function level(v) {
    var s = String(v || '').trim(); if (!s) return null;
    if (/^normal$/i.test(s)) return 'Normal';
    var m = s.match(/^level\s*(\d)$/i); return m ? 'Level ' + m[1] : s;
  }
  function dateStr(v) {
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0') + '-' + String(v.getDate()).padStart(2, '0');
    var s = String(v || '').trim(); if (!s) return '';
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
    m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : s;
  }
  function text(v) { return v === null || v === undefined ? '' : String(v).trim(); }

  function parse(XLSX, wb) {
    var trend = wb.Sheets['Monthly Alarm Trend'], diag = wb.Sheets['Diagnosis & Action Plan'];
    if (!trend) throw new Error('Sheet "Monthly Alarm Trend" not found');
    var rows = XLSX.utils.sheet_to_json(trend, { header: 1, defval: '', raw: true });
    var h = rows.findIndex(function (r) { return text(r[0]) === 'SN'; });
    if (h < 0) throw new Error('Header row (SN / Equipment Name / Station Name / months) not found in "Monthly Alarm Trend"');
    var head = rows[h], cols = [];
    head.forEach(function (c, i) { var k = monthKey(c); if (k) cols.push({ i: i, key: k, label: text(c) instanceof Date ? '' : (c instanceof Date ? null : text(c)) }); });
    var months = cols.map(function (c) { return c.key; });
    var equipment = [];
    for (var r = h + 1; r < rows.length; r++) {
      var row = rows[r]; var sn = parseInt(row[0], 10); var name = text(row[1]);
      if (!name || isNaN(sn)) continue;
      var lv = {};
      cols.forEach(function (c) { var l = level(row[c.i]); if (l) lv[c.key] = l; });
      equipment.push({ sn: sn, name: name, station: text(row[2]), levels: lv });
    }
    var diagnoses = [];
    if (diag) {
      var d = XLSX.utils.sheet_to_json(diag, { header: 1, defval: '', raw: true });
      var dh = d.findIndex(function (r) { return text(r[0]) === 'No.'; });
      for (var i = dh + 1; dh >= 0 && i < d.length; i++) {
        var x = d[i]; var mk = monthKey(x[1]); var sn2 = parseInt(x[2], 10);
        if (!mk || isNaN(sn2)) continue;
        diagnoses.push({ month: mk, sn: sn2, name: text(x[3]), station: text(x[4]), level: level(x[5]), diagnosis: text(x[6]), suggestion: text(x[7]), action: text(x[8]), actionDate: dateStr(x[9]) });
      }
    }
    // keep only months that actually contain data, in calendar order
    var used = months.filter(function (m) { return equipment.some(function (e) { return e.levels[m]; }); });
    return { source: 'SKPOM_PDM Monthly Alarm Trend', allMonths: months, months: used, equipment: equipment, diagnoses: diagnoses };
  }

  var api = { parse: parse, monthKey: monthKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SheetParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
