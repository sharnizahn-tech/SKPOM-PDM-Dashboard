/*
 * SKPOM PDM consultant report parser.
 * Reads the text layer of the consultant's monthly "Equipment <Month> Report" PDF and returns:
 *   - meta        : preparer, report date, month label, consultant summary sentence
 *   - equipment[] : the "Equipment Overview List" (SN, name, station, consultant alarm status, components)
 *   - findings[]  : the Level 4 / Level 3 analysis sections (primary diagnosis, secondary factors, maintenance suggestion)
 * Nothing is invented: anything not found in the PDF stays null/empty. The result is only a DRAFT that
 * the user must review before it is saved (see app.js, Monthly PDM Monitoring).
 */
(function (root) {
  'use strict';

  // ---- 1. PDF -> positioned text items ------------------------------------------------------
  async function extractPages(pdfjsLib, data) {
    const doc = await pdfjsLib.getDocument({ data: data, useSystemFonts: true }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const items = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        items.push({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width });
      }
      pages.push(items);
    }
    return pages;
  }

  function pageLines(items) {
    const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const it of sorted) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - it.y) <= 2.5) last.items.push(it);
      else lines.push({ y: it.y, items: [it] });
    }
    return lines.map(function (l) {
      l.items.sort(function (a, b) { return a.x - b.x; });
      let t = '', prevEnd = null;
      for (const it of l.items) {
        if (prevEnd !== null && it.x - prevEnd > 1.2) t += ' ';
        t += it.s;
        prevEnd = it.x + it.w;
      }
      return t.replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
  }

  // ---- 2. Equipment overview table (column positions of the consultant's template) ----------
  const COL = { sn: [62, 90], name: [90, 184], station: [184, 268], status: [268, 304], comp: [304, 9999] };
  function inCol(x, c) { return x >= c[0] && x < c[1]; }
  const STATUS_RE = /^(Normal|Level\s*[1-5])$/i;

  function parseOverview(pages) {
    const rows = []; // {sn, y, page}
    const cells = [];
    let started = false, firstDone = false, lastSn = 0;
    for (let p = 0; p < pages.length; p++) {
      const items = pages[p];
      let top = Infinity;
      if (!started) {
        const hdr = items.find(function (i) { return i.s.trim() === 'SN.'; });
        const comp = items.find(function (i) { return i.s.trim() === 'Component'; });
        if (!hdr || !comp) continue;
        started = true; top = hdr.y - 10;
      }
      const sns = items.filter(function (i) {
        return /^\d{1,3}$/.test(i.s.trim()) && inCol(i.x, COL.sn) && i.y < top && i.y > 40;
      });
      if (!sns.length) { if (started && firstDone) break; else continue; }
      sns.sort(function (a, b) { return b.y - a.y; });
      const firstSn = parseInt(sns[0].s, 10);
      if (firstDone && !(firstSn >= lastSn && firstSn - lastSn <= 3)) break; // not a continuation of the table
      lastSn = parseInt(sns[sns.length - 1].s, 10);
      firstDone = true;
      const pageRows = sns.map(function (i) { return { sn: parseInt(i.s, 10), y: i.y, page: p, name: [], station: [], status: [], comp: [] }; })
        .sort(function (a, b) { return b.y - a.y; });
      for (const it of items) {
        if (it.y >= top || it.y <= 40) continue;
        let key = null;
        for (const k of ['name', 'station', 'status', 'comp']) if (inCol(it.x, COL[k])) key = k;
        if (!key) continue;
        let best = null, bd = 1e9;
        for (const r of pageRows) { const d = Math.abs(r.y - it.y); if (d < bd) { bd = d; best = r; } }
        if (best && bd < 22) best[key].push(it);
      }
      for (const r of pageRows) rows.push(r);
    }
    const join = function (arr) {
      return arr.slice().sort(function (a, b) { return b.y - a.y || a.x - b.x; }).map(function (i) { return i.s.trim(); }).join(' ').replace(/\s+/g, ' ').trim();
    };
    const bySn = new Map();
    for (const r of rows) {
      let e = bySn.get(r.sn);
      if (!e) { e = { sn: r.sn, name: '', station: '', statusVotes: {}, components: [] }; bySn.set(r.sn, e); }
      const nm = join(r.name), st = join(r.station), lv = join(r.status), cp = join(r.comp);
      if (!e.name && nm) e.name = nm;
      if (!e.station && st) e.station = st;
      if (STATUS_RE.test(lv)) e.statusVotes[lv] = (e.statusVotes[lv] || 0) + 1;
      if (cp && cp !== '--') e.components.push(cp);
    }
    const out = [];
    for (const e of Array.from(bySn.values()).sort(function (a, b) { return a.sn - b.sn; })) {
      const votes = Object.entries(e.statusVotes).sort(function (a, b) { return b[1] - a[1]; });
      const mm = e.components.map(function (c) { return c.match(/Motor[^,]*,?\s*(?:Motor upside down,)?\s*([\d.,]+)\s*kW,?\s*([\d.,]+)\s*r\s*p\s*m/i); }).find(Boolean);
      out.push({
        sn: e.sn, name: e.name, station: e.station,
        level: votes.length ? normLevel(votes[0][0]) : null,
        components: e.components,
        motor_kw: mm ? parseFloat(mm[1].replace(',', '.')) : null,
        motor_rpm: mm ? parseFloat(mm[2].replace(',', '')) : null
      });
    }
    return out;
  }

  function normLevel(s) {
    if (!s) return null;
    if (/normal/i.test(s)) return 'Normal';
    const m = s.match(/Level\s*(\d)/i);
    return m ? 'Level ' + m[1] : s;
  }

  // ---- 3. Analysis sections ---------------------------------------------------------------
  function parseFindings(pages, startPage) {
    const lines = [];
    for (let p = startPage; p < pages.length; p++) for (const l of pageLines(pages[p].filter(function (i) { return i.y >= 72; }))) lines.push(l);
    const findings = [];
    let level = null, sec = null, lastIdx = 0, cur = null, mode = null;
    const push = function () { if (cur) findings.push(cur); cur = null; mode = null; };
    for (let raw of lines) {
      const line = raw.replace(/^[•●▪·\s]+/, '').trim();
      let m = line.match(/^(\d+)[\s、.]*Level\s*(\d)\s*Equipment Analysis/i);
      if (m && !/\.{4}/.test(line)) { push(); level = 'Level ' + m[2]; sec = m[1]; lastIdx = 0; continue; }
      if (/\.{4}/.test(line)) continue; // table of contents
      m = line.match(/^(\d+)\.(\d+)[\s、]*([A-Za-z].{0,70})$/);
      if (m && level && m[1] === sec && parseInt(m[2], 10) === lastIdx + 1 && !/^\d+\.\d+\.\d+/.test(line)) { lastIdx++; push(); cur = { level: level, name: m[3].trim(), primary: '', secondary: '', actions: '' }; continue; }
      if (!cur) continue;
      if (/^\d+\.\d+\.\d+[\s、]*Diagnosis Conclusion/i.test(line)) { mode = 'diag'; continue; }
      if (/^\d+\.\d+\.\d+[\s、]*Maintenance Suggestion/i.test(line)) { mode = 'actions'; continue; }
      if (/^\d+\.\d+\.\d+[\s、]*Trend/i.test(line) || /^\d+\.\d+\.\d+[\s、]*Time domain/i.test(line)) { mode = null; continue; }
      if (/^Figure\s*\d/i.test(line)) continue;
      if (mode === 'diag') {
        if (/^Primary Diagnosis:?/i.test(line)) { mode = 'primary'; const r = line.replace(/^Primary Diagnosis:?/i, '').trim(); if (r) cur.primary += r + ' '; continue; }
      }
      if (mode === 'primary' || mode === 'secondary' || mode === 'diag') {
        if (/^Secondary Contributing Factors:?/i.test(line)) { mode = 'secondary'; continue; }
        if (mode === 'primary') cur.primary += line + ' ';
        else if (mode === 'secondary') cur.secondary += line + '\n';
        continue;
      }
      if (mode === 'actions') cur.actions += line + '\n';
    }
    push();
    return findings.map(function (f) {
      f.primary = f.primary.replace(/\s+/g, ' ').trim();
      f.secondary = tidyList(f.secondary);
      f.actions = tidyActions(f.actions);
      const z = (f.primary + ' ' + f.secondary).match(/ISO\s*20816-3\s*Zone\s*([A-D])/i);
      f.iso_zone = z ? z[1].toUpperCase() : null;
      return f;
    }).filter(function (f) { return f.primary || f.actions; });
  }

  // Keep numbered items on their own line, join wrapped lines.
  function tidyList(t) {
    const out = [];
    for (const l of t.split('\n')) {
      const s = l.trim(); if (!s) continue;
      if (/^\d+\.\s/.test(s) || !out.length) out.push(s); else out[out.length - 1] += ' ' + s;
    }
    return out.join('\n');
  }
  function tidyActions(t) {
    const out = [];
    for (const l of t.split('\n')) {
      const s = l.trim(); if (!s) continue;
      if (/^Immediate Action|^(\d+\.\s*)?Priority\s*\d/i.test(s) || !out.length) out.push(s); else out[out.length - 1] += ' ' + s;
    }
    return out.join('\n');
  }

  // ---- 4. Top level -----------------------------------------------------------------------
  async function parseReportPdf(pdfjsLib, data, fileName) {
    const pages = await extractPages(pdfjsLib, data);
    const firstLines = pageLines(pages[0]).join(' | ');
    const meta = { file_name: fileName || null, preparer: null, report_date: null, month: null, year: null, summary: null };
    let m = firstLines.match(/Report Preparer[\s|:：]*([A-Za-z][\w .'-]*?)\s*(?:\||Report time|$)/i);
    if (m) meta.preparer = m[1].trim();
    m = firstLines.match(/Report time[\s|:：]*(\d{4}-\d{2}-\d{2})/i);
    if (m) meta.report_date = m[1];
    m = (fileName || '').match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s*(\d{4})/i) ||
        firstLines.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s*Report/i);
    if (m) { meta.month = m[1]; if (m[2]) meta.year = parseInt(m[2], 10); }
    const eq = parseOverview(pages);
    // consultant summary paragraph under "Equipment Alarm Status Overview"
    const all = [];
    for (let p = 0; p < Math.min(pages.length, 8); p++) for (const l of pageLines(pages[p])) all.push(l);
    const si = all.findIndex(function (l) { return /^\d+\s*.?\s*Equipment Alarm Status Overview/i.test(l) && !/\.{4}/.test(l); });
    if (si >= 0) {
      const ei = all.findIndex(function (l, i) { return i > si && /Equipment Overview List/i.test(l); });
      meta.summary = all.slice(si + 1, ei > 0 ? ei : si + 8).join(' ').replace(/\s+/g, ' ').trim();
    }
    // analysis sections start after the overview pages
    let analysisStart = 0;
    for (let p = 0; p < pages.length; p++) {
      const t = pageLines(pages[p]).join(' ');
      if (/Level\s*[34]\s*Equipment Analysis/i.test(t) && /Diagnosis Conclusion/i.test(t)) { analysisStart = Math.max(0, p - 1); break; }
    }
    const findings = parseFindings(pages, analysisStart);
    return { meta: meta, equipment: eq, findings: findings, pageCount: pages.length };
  }

  // Normalise an equipment name for matching (case, spaces, punctuation).
  function keyName(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }

  const api = { extractPages: extractPages, pageLines: pageLines, parseOverview: parseOverview, parseFindings: parseFindings, parseReportPdf: parseReportPdf, keyName: keyName, normLevel: normLevel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PDMParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
