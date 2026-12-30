/* SKPOM PDM dashboard. All data comes from the Google Sheet (data.js or a loaded .xlsx).
 * Alarm levels and diagnosis text are the consultant's, shown exactly as entered. Nothing is calculated except counts. */
(function () {
  'use strict';

  var LV = { 'Level 4': { k: 'L4', n: '4', name: 'Critical' }, 'Level 3': { k: 'L3', n: '3', name: 'Warning' }, 'Level 2': { k: 'L2', n: '2', name: 'Acceptable' }, 'Normal': { k: 'N', n: 'N', name: 'Normal' } };
  var ORDER = ['Level 4', 'Level 3', 'Level 2', 'Normal'];
  var KEY_ACT = 'skpom_actions_v1', KEY_DATA = 'skpom_data_v1';
  var MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  var DATA, ACT, OVERRIDE = false, chartRef = null;
  var S = { month: null, station: '', level: '', q: '', sel: null, tab: 'diag', dfilter: '', sort: { hist: { k: 'sn', d: 1 }, diag: { k: 'lvl', d: 1 }, rep: { k: 't4', d: 1 } } };

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mName(k) { var p = k.split('-'); return MN[+p[1] - 1] + ' ' + p[0]; }
  function mShort(k) { var p = k.split('-'); return MN[+p[1] - 1].slice(0, 3); }
  function mDash(k) { var p = k.split('-'); return MN[+p[1] - 1].slice(0, 3) + '-' + p[0]; }
  function fmtDate(d) { if (!d) return ''; var p = d.split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : d; }
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { t.style.display = 'none'; }, 4200); }
  function lvOf(e, m) { return e.levels[m] || null; }
  function k(l) { return l && LV[l] ? LV[l].k : 'x'; }
  function chip(l) { return l && LV[l] ? '<span class="lvl ' + LV[l].k + '">' + esc(l) + ' ' + LV[l].name + '</span>' : '<span class="lvl" style="background:#F0F1F7;color:#6b7285">No reading</span>'; }

  function loadData() {
    var o = null; try { o = JSON.parse(localStorage.getItem(KEY_DATA)); } catch (e) { }
    OVERRIDE = !!(o && o.equipment && o.months);
    DATA = OVERRIDE ? o : window.SKPOM_DATA;
    try { ACT = JSON.parse(localStorage.getItem(KEY_ACT)) || {}; } catch (e) { ACT = {}; }
  }
  function saveAct() { try { localStorage.setItem(KEY_ACT, JSON.stringify(ACT)); } catch (e) { toast('This browser could not save the change (storage is blocked).'); } }
  function stations() { var s = []; DATA.equipment.forEach(function (e) { if (s.indexOf(e.station) < 0) s.push(e.station); }); return s; }
  function diagFor(m, sn) { return DATA.diagnoses.find(function (d) { return d.month === m && d.sn === sn; }) || null; }
  /* published with the dashboard (actions.js): action text and photos the whole team sees */
  function pubFor(m, sn) { return (window.SKPOM_ACTIONS || []).find(function (x) { return x.month === m && x.sn === sn; }) || null; }
  function actFor(m, sn) {
    var a = ACT[m + '|' + sn], d = diagFor(m, sn), p = pubFor(m, sn);
    var base = p && (p.action || p.date) ? { action: p.action, date: p.date } : { action: d ? d.action : '', date: d ? d.actionDate : '' };
    return { action: a ? a.action : base.action, date: a ? a.date : base.date, edited: !!a, photos: (p && p.photos) || [] };
  }
  function nPhotos(n) { return n + (n === 1 ? ' photo' : ' photos'); }
  function thumbs(m, sn, photos) {
    if (!photos.length) return '';
    return '<div class="phs">' + photos.map(function (p, i) {
      var label = (p.stage || 'Photo') + (p.caption ? ': ' + p.caption : '');
      return '<button class="ph" data-ph="' + m + '|' + sn + '|' + i + '" title="' + esc(label) + '"><img src="' + esc(p.src) + '" alt="' + esc(label) + '"><span>' + esc(p.stage || 'Photo') + '</span></button>';
    }).join('') + '</div>';
  }
  function viewer(m, sn, i) {
    var e = DATA.equipment.find(function (x) { return x.sn === sn; }), list = actFor(m, sn).photos, prev = document.activeElement;
    if (!e || !list[i]) return;
    var o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = '<div class="dlg view" role="dialog" aria-modal="true" aria-labelledby="vt"><h2 id="vt">' + esc(e.name) + ', ' + mName(m) + '</h2><p class="cap"></p><img alt=""><div class="acts">' +
      (list.length > 1 ? '<button class="btn" data-x="prev">Previous</button><button class="btn" data-x="next">Next</button>' : '') + '<button class="btn pri" data-x="close">Close</button></div></div>';
    document.body.appendChild(o);
    function show() {
      var p = list[i];
      $('img', o).src = p.src; $('img', o).alt = (p.stage || 'Photo') + ' of ' + e.name;
      $('.cap', o).textContent = (p.stage || 'Photo') + (p.caption ? ': ' + p.caption : '') + (list.length > 1 ? ' (' + (i + 1) + ' of ' + list.length + ')' : '');
    }
    function close() { o.remove(); if (prev && prev.focus) prev.focus(); }
    function step(d) { i = (i + d + list.length) % list.length; show(); }
    o.addEventListener('click', function (ev) {
      var x = ev.target.dataset && ev.target.dataset.x;
      if (x) ev.stopPropagation();
      if (ev.target === o || x === 'close') return close();
      if (x === 'prev') step(-1); if (x === 'next') step(1);
    });
    o.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); if (ev.key === 'ArrowLeft') step(-1); if (ev.key === 'ArrowRight') step(1); });
    show(); $('[data-x="close"]', o).focus();
  }
  function counts(m, list) { var c = { 'Level 4': 0, 'Level 3': 0, 'Level 2': 0, 'Normal': 0 }; (list || DATA.equipment).forEach(function (e) { var l = lvOf(e, m); if (l && c[l] !== undefined) c[l]++; }); return c; }
  function times(e, l) { return DATA.months.filter(function (m) { return e.levels[m] === l; }).length; }
  function prevMonth(m) { var i = DATA.months.indexOf(m); return i > 0 ? DATA.months[i - 1] : null; }
  function filtersOn() { return !!(S.level || S.q); }
  function matches(e) {
    if (S.level && lvOf(e, S.month) !== S.level) return false;
    if (S.q) { var q = S.q.toLowerCase(); if ((e.name + ' ' + e.station + ' SN' + e.sn + ' ' + e.sn).toLowerCase().indexOf(q) < 0) return false; }
    return true;
  }
  function visible(e) { return (!S.station || e.station === S.station) && matches(e); }

  /* ---------- skeleton (built once per data load) ---------- */
  function build() {
    var st = stations();
    $('#app').innerHTML =
      '<div class="strip" id="strip"></div>' +
      '<h2 class="headline" id="headline"></h2><p id="srcnote" style="margin:-6px 0 12px;color:var(--muted);font-size:13.5px"></p>' +
      '<div class="ledger" id="ledger"></div>' +
      '<div class="tools"><input type="search" id="q" placeholder="Find a machine or station" aria-label="Find a machine or station"><span class="info" id="info"></span><button class="link" id="clear" hidden>Clear filters</button></div>' +
      '<div class="main intro" id="main"><section class="map" id="map" aria-label="Process line, station by station">' +
      st.map(function (s, i) {
        return '<div class="station" style="--i:' + i + '" data-stwrap="' + esc(s) + '"><div class="node" aria-hidden="true">' + (i + 1) + '</div><div class="sthead"><button data-st="' + esc(s) + '">' + esc(s) + '</button><span class="stc"></span></div><div class="tiles">' +
          DATA.equipment.filter(function (e) { return e.station === s; }).map(function (e) { return '<button class="tile" data-sn="' + e.sn + '"><span class="nm">' + esc(e.name) + '</span><span class="lv"></span></button>'; }).join('') + '</div></div>';
      }).join('') + '</section><aside class="file" id="file" aria-label="Machine file"></aside></div>' +
      '<section class="lower"><div class="tabs" role="tablist"><button data-tab="diag">Diagnosis and action plan</button><button data-tab="rep">Repeat problems (' + repeats().length + ')</button><button data-tab="hist">Alarm history</button><button data-tab="cmp">Monthly comparison</button></div><div class="pane" id="pane"></div></section>' +
      '<footer id="foot"></footer>';
    setTimeout(function () { var m = $('#main'); if (m) m.classList.remove('intro'); }, 1600);
  }

  /* ---------- paint ---------- */
  function paint() {
    paintStrip(); paintHead(); paintMap(); paintFile(); paintPane(); paintFoot();
  }
  function paintStrip() {
    var html = '<div class="lead">Report month</div>';
    DATA.allMonths.forEach(function (m) {
      var has = DATA.months.indexOf(m) >= 0;
      html += '<button data-m="' + m + '" class="' + (m === S.month ? 'on' : '') + '"' + (has ? '' : ' disabled title="No data entered yet"') + ' aria-pressed="' + (m === S.month) + '">' + mShort(m) + '<small>' + m.slice(0, 4) + '</small></button>';
    });
    $('#strip').innerHTML = html;
  }
  function paintHead() {
    var c = counts(S.month), tot = DATA.equipment.length, pm = prevMonth(S.month), pc = pm ? counts(pm) : null;
    $('#headline').textContent = mName(S.month) + ': ' + c['Level 4'] + ' of ' + tot + ' machines are at Level 4 (critical) and ' + c['Level 3'] + ' at Level 3 (warning).';
    $('#srcnote').textContent = 'Source: ' + ((DATA.monthNotes && DATA.monthNotes[S.month]) || 'SKPOM_PDM Monthly Alarm Trend sheet.');
    $('#ledger').innerHTML = ORDER.map(function (l) {
      var d = pc ? (c[l] === pc[l] ? 'No change from ' + mShort(pm) : (c[l] > pc[l] ? 'Up ' : 'Down ') + Math.abs(c[l] - pc[l]) + ' from ' + mShort(pm)) : 'First month recorded';
      return '<button data-lv="' + l + '" aria-pressed="' + (S.level === l) + '" class="' + (S.level === l ? 'on' : '') + '"><span class="n">' + c[l] + '</span><span class="t"><span class="sw" style="background:var(--' + LV[l].k + ')"></span>' + (l === 'Normal' ? 'Normal' : l + ' ' + LV[l].name.toLowerCase()) + '</span><span class="d">' + d + '</span></button>';
    }).join('');
    var shown = DATA.equipment.filter(visible).length;
    $('#info').textContent = (filtersOn() || S.station) ? 'Showing ' + shown + ' of ' + tot + ' machines.' : 'Choose a level above to filter, a station name to focus it, or a machine for its file.';
    $('#clear').hidden = !(filtersOn() || S.station);
    var q = $('#q'); if (q.value !== S.q) q.value = S.q;
  }
  function paintMap() {
    var byTile = {}; document.querySelectorAll('.tile').forEach(function (t) { byTile[t.dataset.sn] = t; });
    DATA.equipment.forEach(function (e) {
      var t = byTile[e.sn]; if (!t) return; var l = lvOf(e, S.month);
      var cls = 'tile ' + (l && LV[l] ? LV[l].k : 'E');
      if (S.sel === e.sn) cls += ' sel';
      if (S.station && e.station !== S.station) cls += ' hide'; else if (filtersOn() && !matches(e)) cls += ' dim';
      t.className = cls; t.setAttribute('aria-pressed', S.sel === e.sn);
      t.querySelector('.lv').textContent = l && LV[l] ? LV[l].n : '';
      t.title = e.name + ' (SN ' + e.sn + '): ' + (l ? (l === 'Normal' ? 'Normal' : l + ', ' + LV[l].name.toLowerCase()) : 'no reading for ' + mName(S.month));
    });
    document.querySelectorAll('.station').forEach(function (w) {
      var s = w.dataset.stwrap, list = DATA.equipment.filter(function (e) { return e.station === s; }), c = counts(S.month, list);
      var parts = [list.length + (list.length === 1 ? ' machine' : ' machines')];
      if (c['Level 4']) parts.push(c['Level 4'] + ' at Level 4'); if (c['Level 3']) parts.push(c['Level 3'] + ' at Level 3');
      w.querySelector('.stc').textContent = parts.join(', ');
      w.classList.toggle('solo', S.station === s); w.hidden = !!(S.station && S.station !== s);
    });
  }

  function paintFile() {
    var el = $('#file'), e = S.sel ? DATA.equipment.find(function (x) { return x.sn === S.sel; }) : null;
    if (!e) {
      var lists = ['Level 4', 'Level 3'].map(function (l) {
        var items = DATA.equipment.filter(function (x) { return lvOf(x, S.month) === l && (!S.station || x.station === S.station); });
        return '<h3>' + l + ' ' + LV[l].name.toLowerCase() + ' (' + items.length + ')</h3>' + (items.length ? '<ul class="plain">' + items.map(function (x) {
          var a = actFor(S.month, x.sn), has = !!diagFor(S.month, x.sn);
          return '<li><button data-sn="' + x.sn + '"><span class="lvl ' + LV[l].k + '">' + LV[l].n + '</span><span class="nm">' + esc(x.name) + '<small>' + esc(x.station) + (has ? '' : ', not analysed in sheet') + (a.action ? ', mill action recorded' : '') + (a.photos.length ? ', ' + nPhotos(a.photos.length) : '') + '</small></span></button></li>';
        }).join('') + '</ul>' : '<p class="meta">None.</p>');
      }).join('');
      el.innerHTML = '<div class="pad"><h2>Needs attention</h2><div class="meta">' + mName(S.month) + (S.station ? ', ' + esc(S.station) : '') + '. Select a machine to open its file.</div>' + lists + '</div>';
      return;
    }
    var l = lvOf(e, S.month), d = diagFor(S.month, e.sn), a = actFor(S.month, e.sn), alarm = l === 'Level 3' || l === 'Level 4' || !!d || !!pubFor(S.month, e.sn);
    var hist = DATA.allMonths.map(function (m) {
      var x = lvOf(e, m); return '<div class="' + (x ? LV[x].k : 'x') + '" title="' + mName(m) + ': ' + (x || 'no data') + '" data-hm="' + (x ? m : '') + '" style="' + (x ? 'cursor:pointer;' : '') + (m === S.month ? 'outline:2px solid var(--indigo);' : '') + '"><span>' + (x ? LV[x].n : '') + '<small>' + mShort(m) + '</small></span></div>';
    }).join('');
    var body = '';
    if (d && d.level !== l) body += '<div class="note">The consultant analysed this machine under ' + esc(d.level) + ' in ' + mName(S.month) + ', while its overview alarm status is ' + esc(l || 'not entered') + '.</div>';
    if (alarm) body += '<h3>Mill\'s corrective action</h3>' + (a.action ? '<p>' + esc(a.action) + '</p><p class="meta">Date taken or completed: ' + (a.date ? fmtDate(a.date) : 'not entered') + (a.edited ? '. Edited in this browser.' : '') + '</p>' : '<p class="meta">No action recorded yet.</p>') + thumbs(S.month, e.sn, a.photos) +
      '<button class="btn pri" data-act="edit" data-sn="' + e.sn + '">' + (a.action ? 'Edit action' : 'Record action') + '</button>';
    var others = DATA.months.filter(function (m) { var x = actFor(m, e.sn); return m !== S.month && (x.action || x.photos.length); });
    if (others.length) body += '<h3>Actions in other months</h3><ul class="plain">' + others.map(function (m) {
      var x = actFor(m, e.sn);
      return '<li><button data-hm="' + m + '"><span class="nm">' + mName(m) + '<small>' + [x.date ? 'Done ' + fmtDate(x.date) : '', x.photos.length ? nPhotos(x.photos.length) : ''].filter(Boolean).join(', ') + '</small></span></button></li>';
    }).join('') + '</ul>';
    if (d) body += '<h3>Consultant diagnosis</h3><p>' + esc(d.diagnosis) + '</p><h3>Consultant recommended actions</h3><p>' + esc(d.suggestion) + '</p>';
    else if (alarm) body += '<div class="note">The consultant\'s diagnosis for this machine is not in the sheet for ' + mName(S.month) + '.</div>';
    else if (l) body += '<div class="note">Diagnosis is recorded for Level 3 and Level 4 alarms only.</div>';
    el.innerHTML = '<div class="pad"><button class="link" data-act="close">Back to attention list</button><h2 style="margin-top:6px">' + esc(e.name) + '</h2><div class="meta">SN ' + e.sn + ', ' + esc(e.station) + '</div><p style="margin-top:8px">' + chip(l) + ' <span class="meta">in ' + mName(S.month) + '</span></p>' +
      '<h3>Alarm history</h3><div class="hist">' + hist + '</div><div class="meta">At Level 4 in ' + times(e, 'Level 4') + ' and at Level 3 in ' + times(e, 'Level 3') + ' of ' + DATA.months.length + ' recorded ' + (DATA.months.length === 1 ? 'month' : 'months') + '.</div>' + body + '</div>';
  }

  /* ---------- lower pane ---------- */
  function sorter(list, key, getters) {
    var s = S.sort[key]; var g = getters[s.k];
    return list.slice().sort(function (a, b) { var x = g(a), y = g(b); if (typeof x === 'number' && typeof y === 'number') return (x - y) * s.d; return String(x).localeCompare(String(y), undefined, { numeric: true }) * s.d; });
  }
  function thb(tbl, key, label) { var s = S.sort[tbl]; return '<th scope="col"><button data-sort="' + tbl + '|' + key + '">' + label + (s.k === key ? (s.d > 0 ? ' ▲' : ' ▼') : '') + '</button></th>'; }

  function paintPane() {
    document.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === S.tab); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', b.dataset.tab === S.tab); });
    if (chartRef) { chartRef.destroy(); chartRef = null; }
    var p = $('#pane');
    if (S.tab === 'rep') p.innerHTML = repHtml(); else if (S.tab === 'hist') p.innerHTML = histHtml(); else if (S.tab === 'cmp') { p.innerHTML = cmpHtml(); drawChart(); } else p.innerHTML = diagHtml();
    var dsel = $('#dfilter'); if (dsel) dsel.value = S.dfilter;
  }

  function histHtml() {
    var rows = DATA.equipment.filter(visible).map(function (e) { return { e: e, sn: e.sn, name: e.name, station: e.station, t4: times(e, 'Level 4'), t3: times(e, 'Level 3') }; });
    rows = sorter(rows, 'hist', { sn: function (r) { return r.sn; }, name: function (r) { return r.name; }, station: function (r) { return r.station; }, t4: function (r) { return r.t4; }, t3: function (r) { return r.t3; } });
    if (!rows.length) return '<div class="empty">No machines match the current filters.</div>';
    return '<div class="note">Each cell is the consultant\'s alarm level for that month: 4 = Level 4, 3 = Level 3, 2 = Level 2, N = Normal. Hatched months have no data entered yet.</div><div class="tw"><table><thead><tr>' + thb('hist', 'sn', 'SN') + thb('hist', 'name', 'Machine') + thb('hist', 'station', 'Station') +
      DATA.allMonths.map(function (m) { return '<th scope="col" title="' + mName(m) + '" style="text-align:center">' + mShort(m) + ' ' + m.slice(2, 4) + '</th>'; }).join('') + thb('hist', 't4', 'Times Level 4') + thb('hist', 't3', 'Times Level 3') + '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr class="row' + (S.sel === r.sn ? ' sel' : '') + '" data-sn="' + r.sn + '"><td>' + r.sn + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.station) + '</td>' +
          DATA.allMonths.map(function (m) { var l = lvOf(r.e, m); return '<td class="c"><span class="cell ' + (l && LV[l] ? LV[l].k : 'x') + '">' + (l && LV[l] ? LV[l].n : '') + '</span></td>'; }).join('') + '<td>' + r.t4 + '</td><td>' + r.t3 + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* Repeat problems: Level 4 in REPEAT_MIN or more of the recorded months */
  var REPEAT_MIN = 3;
  function repeats() { return DATA.equipment.filter(function (e) { return times(e, 'Level 4') >= REPEAT_MIN; }); }
  function monthList(ms) { var n = ms.map(mName); return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0]; }
  /* what is recorded for a machine across all months, and the levels in the months after the latest action */
  function followUp(e) {
    var acted = DATA.months.filter(function (m) { var a = actFor(m, e.sn); return a.action || a.date || a.photos.length; });
    if (!acted.length) return null;
    var m = acted[acted.length - 1], a = actFor(m, e.sn), from = a.date ? a.date.slice(0, 7) : m;
    var later = DATA.months.filter(function (x) { return x > from && e.levels[x]; });
    var still = later.filter(function (x) { return e.levels[x] === 'Level 4'; });
    return { m: m, a: a, later: later, still: still };
  }
  function followHtml(e) {
    var f = followUp(e);
    if (!f) return '<span class="tag o">No action recorded</span>';
    var when = f.a.date ? 'Done ' + fmtDate(f.a.date) : 'Recorded for ' + mName(f.m);
    var result = !f.later.length ? '<span class="tag">No later report yet</span>' :
      f.still.length ? '<span class="tag o">Level 4 again in ' + monthList(f.still) + '</span>' :
      '<span class="tag g">No Level 4 in ' + monthList(f.later) + '</span>';
    return '<b>' + when + '</b>' + (f.a.action ? '<div class="clamp">' + esc(f.a.action) + '</div>' : '') + thumbs(f.m, e.sn, f.a.photos) + '<div style="margin-top:4px">' + result + '</div>';
  }
  function repHtml() {
    var all = repeats(), acted = all.filter(followUp).length;
    var rows = sorter(all.filter(visible), 'rep', { sn: function (r) { return r.sn; }, name: function (r) { return r.name; }, t4: function (r) { return -times(r, 'Level 4') * 1000 + r.sn; } });
    var head = '<div class="note">Machines at Level 4 (critical) in ' + REPEAT_MIN + ' or more of the ' + DATA.months.length + ' recorded months. ' + all.length + ' machines, ' + acted + ' with a mill action recorded. Select a machine to open its file.</div>';
    if (!rows.length) return head + '<div class="empty">' + (all.length ? 'No repeat-problem machines match the current filters.' : 'No machine has been at Level 4 in ' + REPEAT_MIN + ' or more months.') + '</div>';
    return head + '<div class="tw"><table><thead><tr>' + thb('rep', 'sn', 'SN') + thb('rep', 'name', 'Machine') +
      DATA.months.map(function (m) { return '<th scope="col" title="' + mName(m) + '" style="text-align:center">' + mShort(m) + ' ' + m.slice(2, 4) + '</th>'; }).join('') +
      thb('rep', 't4', 'Months at Level 4') + '<th scope="col">Mill action and result</th></tr></thead><tbody>' +
      rows.map(function (e) {
        return '<tr class="row' + (S.sel === e.sn ? ' sel' : '') + '" data-sn="' + e.sn + '"><td>' + e.sn + '</td><td><b>' + esc(e.name) + '</b><div style="font-size:12.5px;color:var(--muted)">' + esc(e.station) + '</div></td>' +
          DATA.months.map(function (m) { var l = lvOf(e, m); return '<td class="c"><span class="cell ' + (l && LV[l] ? LV[l].k : 'x') + '">' + (l && LV[l] ? LV[l].n : '') + '</span></td>'; }).join('') +
          '<td>' + times(e, 'Level 4') + ' of ' + DATA.months.length + '</td><td>' + followHtml(e) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function diagRows() {
    return DATA.equipment.filter(function (e) { var l = lvOf(e, S.month); return (l === 'Level 4' || l === 'Level 3' || diagFor(S.month, e.sn) || pubFor(S.month, e.sn)) && visible(e); }).map(function (e) {
      var d = diagFor(S.month, e.sn), a = actFor(S.month, e.sn), l = lvOf(e, S.month), eff = d ? d.level : l;
      return { e: e, sn: e.sn, name: e.name, lvl: eff === 'Level 4' ? 4 : eff === 'Level 3' ? 3 : eff === 'Level 2' ? 2 : 1, level: l, d: d, a: a };
    });
  }
  function diagHtml() {
    var all = diagRows(), an = all.filter(function (r) { return r.d; }).length, ac = all.filter(function (r) { return r.a.action; }).length;
    var rows = all.filter(function (r) {
      return S.dfilter === 'an' ? r.d : S.dfilter === 'na' ? !r.d : S.dfilter === 'done' ? r.a.action : S.dfilter === 'todo' ? !r.a.action : S.dfilter === 'photo' ? r.a.photos.length : true;
    });
    rows = sorter(rows, 'diag', { sn: function (r) { return r.sn; }, name: function (r) { return r.name; }, lvl: function (r) { return -r.lvl * 1000 + r.sn; } });
    var head = '<div class="row2"><b>' + mName(S.month) + ':</b> ' + all.length + ' machines at Level 3 or 4, analysed or acted on, ' + an + ' analysed by the consultant, ' + ac + ' with a mill action recorded.' +
      '<span style="flex:1"></span><label>Show <select id="dfilter" data-dfilter><option value="">All</option><option value="an">Analysed by consultant</option><option value="na">Not analysed</option><option value="done">Mill action recorded</option><option value="todo">No mill action yet</option><option value="photo">With photos</option></select></label></div>';
    if (!rows.length) return head + '<div class="empty">' + (all.length ? 'No machines match this filter.' : 'No Level 3 or Level 4 alarms for ' + mName(S.month) + '.') + '</div>';
    return head + '<div class="tw"><table><thead><tr>' + thb('diag', 'sn', 'SN') + thb('diag', 'name', 'Machine') + thb('diag', 'lvl', 'Level') + '<th scope="col">Diagnosis (consultant)</th><th scope="col">Recommended actions (consultant)</th><th scope="col">Mill\'s corrective action</th><th scope="col">Date done</th><th scope="col"><span class="noprint">Edit</span></th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr class="row' + (S.sel === r.sn ? ' sel' : '') + '" data-sn="' + r.sn + '"><td>' + r.sn + '</td><td><b>' + esc(r.name) + '</b><div class="meta" style="font-size:12.5px;color:var(--muted)">' + esc(r.e.station) + '</div></td><td>' + chip(r.level) + (r.d && r.d.level !== r.level ? '<div style="margin-top:3px"><span class="tag o">Analysed as ' + esc(r.d.level) + '</span></div>' : '') + '</td>' +
          '<td>' + (r.d ? '<div class="clamp">' + esc(r.d.diagnosis) + '</div>' : '<span class="tag o">Not analysed in sheet</span>') + '</td><td>' + (r.d ? '<div class="clamp">' + esc(r.d.suggestion) + '</div>' : '') + '</td>' +
          '<td>' + (r.a.action ? '<div class="clamp">' + esc(r.a.action) + '</div>' : '<span class="tag">No action yet</span>') + thumbs(S.month, r.sn, r.a.photos) + '</td><td>' + (r.a.date ? fmtDate(r.a.date) : '') + '</td>' +
          '<td class="noprint"><button class="btn" data-act="edit" data-sn="' + r.sn + '">' + (r.a.action ? 'Edit' : 'Record') + '</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function cmpHtml() {
    var t = '<table><thead><tr><th>Month</th>' + ORDER.map(function (l) { return '<th>' + l + '</th>'; }).join('') + '</tr></thead><tbody>' + DATA.months.map(function (m) { var c = counts(m); return '<tr class="row" data-m="' + m + '"><td>' + mName(m) + '</td>' + ORDER.map(function (l) { return '<td>' + c[l] + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
    return (DATA.months.length < 2 ? '<div class="note">Only ' + (DATA.months.length === 1 ? mName(DATA.months[0]) : 'no month') + ' is entered in the sheet so far. Comparison fills in as later months are added.</div>' : '') +
      '<div class="cbox"><canvas id="cmpChart" role="img" aria-label="Machines per alarm level for each month"></canvas></div><div class="tw" style="margin-top:12px;max-height:none">' + t + '</div>';
  }
  function drawChart() {
    var c = $('#cmpChart'); if (!c || typeof Chart === 'undefined') return;
    var colors = { 'Level 4': '#D93025', 'Level 3': '#F2C200', 'Level 2': '#A8D86B', 'Normal': '#3EB54F' };
    chartRef = new Chart(c, {
      type: 'bar',
      data: { labels: DATA.allMonths.map(mDash), datasets: ORDER.slice().reverse().map(function (l) { return { label: l, backgroundColor: colors[l], data: DATA.allMonths.map(function (m) { return DATA.months.indexOf(m) >= 0 ? counts(m)[l] : null; }) }; }) },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, title: { display: true, text: 'Machines' }, ticks: { precision: 0 } } },
        plugins: { legend: { position: 'bottom' }, tooltip: { mode: 'index' } },
        onClick: function (e, els) { if (els.length) { var m = DATA.allMonths[els[0].index]; if (DATA.months.indexOf(m) >= 0) { S.month = m; paint(); } } }
      }
    });
  }

  function paintFoot() {
    $('#foot').innerHTML = '<span>Source: ' + esc(DATA.source) + (OVERRIDE ? ' (Excel file loaded in this browser).' : ' (published' + (DATA.generated ? ' ' + fmtDate(DATA.generated) : '') + ').') + '</span><span>' + DATA.equipment.length + ' machines. Alarm levels and diagnoses are the consultant\'s, shown as entered.</span>' +
      (OVERRIDE ? '<button class="link" data-act="resetdata">Go back to the published data</button>' : '');
  }

  /* ---------- action dialog ---------- */
  function editDialog(sn) {
    var e = DATA.equipment.find(function (x) { return x.sn === sn; }); if (!e) return;
    var a = actFor(S.month, sn), prev = document.activeElement;
    var o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dt"><h2 id="dt">Mill\'s corrective action</h2><div class="meta" style="color:var(--muted)">' + esc(e.name) + ', ' + mName(S.month) + '</div>' +
      '<label for="aa">Action taken or planned</label><textarea id="aa">' + esc(a.action) + '</textarea><label for="ad">Date taken or completed</label><input type="date" id="ad" value="' + esc(a.date) + '">' +
      '<p class="meta" style="color:var(--muted);font-size:13px">Saved in this browser only. Use Export Excel to keep a copy for the Google Sheet. Actions and photos for the whole team are added when the dashboard is updated.</p><div class="acts"><button class="btn" data-x="cancel">Cancel</button>' + (a.edited ? '<button class="btn" data-x="reset">Undo my edit</button>' : '') + '<button class="btn pri" data-x="save">Save action</button></div></div>';
    document.body.appendChild(o); $('#aa', o).focus();
    function close() { o.remove(); if (prev && prev.focus) prev.focus(); }
    o.addEventListener('click', function (ev) {
      var x = ev.target.dataset && ev.target.dataset.x;
      if (ev.target === o || x === 'cancel') return close();
      if (x === 'save') {
        var txt = $('#aa', o).value.trim(), dt = $('#ad', o).value; var d = diagFor(S.month, sn);
        if (!txt && !dt && !(d && d.action)) delete ACT[S.month + '|' + sn]; else ACT[S.month + '|' + sn] = { action: txt, date: dt };
        saveAct(); close(); paint(); toast('Action saved for ' + e.name + '.');
      }
      if (x === 'reset') { delete ACT[S.month + '|' + sn]; saveAct(); close(); paint(); toast('Your edit was removed.'); }
    });
    o.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); });
  }

  /* ---------- Excel in and out ---------- */
  function exportXlsx() {
    var wb = XLSX.utils.book_new();
    var t = [['SKPOM Predictive Maintenance - Monthly Alarm Level Trend (all ' + DATA.equipment.length + ' monitored equipment)'], [], ['Legend: Normal / Level 2 = green | Level 3 = yellow | Level 4 = red'], [],
      ['SN', 'Equipment Name', 'Station Name'].concat(DATA.allMonths.map(mDash), ['Times Level 4', 'Times Level 3'])];
    DATA.equipment.forEach(function (e) { t.push([e.sn, e.name, e.station].concat(DATA.allMonths.map(function (m) { return e.levels[m] || ''; }), [times(e, 'Level 4'), times(e, 'Level 3')])); });
    var ws1 = XLSX.utils.aoa_to_sheet(t); ws1['!cols'] = [{ wch: 5 }, { wch: 34 }, { wch: 22 }].concat(DATA.allMonths.map(function () { return { wch: 10 }; }), [{ wch: 13 }, { wch: 13 }]);
    var d = [['SKPOM Predictive Maintenance - Diagnosis & Action Plan (Level 3 & Level 4 Alarms)'], [], ['Legend: Level 4 = red | Level 3 = yellow'], [], ['No.', 'Report Month', 'SN', 'Equipment Name', 'Station Name', 'Alarm Level', 'Diagnosis (Agytek PDM Findings)', 'Maintenance Suggestion (Agytek Recommended Actions)', "Action Plan (Mill's Corrective Action)", 'Date Action Taken/Completed']];
    var n = 0;
    DATA.months.forEach(function (m) {
      DATA.equipment.filter(function (e) { var l = lvOf(e, m); return l === 'Level 4' || l === 'Level 3' || diagFor(m, e.sn); }).sort(function (a, b) { return (lvOf(a, m) === 'Level 4' ? 0 : 1) - (lvOf(b, m) === 'Level 4' ? 0 : 1) || a.sn - b.sn; }).forEach(function (e) {
        var x = diagFor(m, e.sn), a = actFor(m, e.sn); if (!x && !a.action) return;
        d.push([++n, mDash(m), e.sn, e.name, e.station, x ? x.level : lvOf(e, m), x ? x.diagnosis : '', x ? x.suggestion : '', a.action, a.date]);
      });
    });
    var ws3 = XLSX.utils.aoa_to_sheet(d); ws3['!cols'] = [{ wch: 5 }, { wch: 11 }, { wch: 5 }, { wch: 28 }, { wch: 20 }, { wch: 10 }, { wch: 60 }, { wch: 60 }, { wch: 45 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'Monthly Alarm Trend'); XLSX.utils.book_append_sheet(wb, ws3, 'Diagnosis & Action Plan');
    XLSX.writeFile(wb, 'SKPOM_PDM_Monthly_Alarm_Trend_' + new Date().toISOString().slice(0, 10) + '.xlsx');
  }
  function importFile(file) {
    if (!file) return;
    file.arrayBuffer().then(function (buf) {
      var wb = XLSX.read(buf, { type: 'array', cellDates: true }), data = SheetParser.parse(XLSX, wb);
      if (!data.equipment.length || !data.months.length) throw new Error('No machines or months with alarm levels were found.');
      if (Object.keys(ACT).length && !confirm('You have action edits saved in this browser. Loading this file replaces them with the file\'s own content. Continue?')) return;
      ACT = {}; saveAct(); data.generated = null;
      try { localStorage.setItem(KEY_DATA, JSON.stringify(data)); } catch (e) { toast('Loaded for this visit only: the browser would not store it.'); }
      DATA = data; OVERRIDE = true; resetState(); build(); paint();
      toast('Loaded ' + data.equipment.length + ' machines and ' + data.months.length + (data.months.length === 1 ? ' month' : ' months') + ' from ' + file.name + '.');
    }).catch(function (err) { toast('Could not use that file: ' + err.message + ' Use the Excel file exported from the SKPOM sheet.'); });
  }
  function resetState() { S.month = DATA.months[DATA.months.length - 1]; S.station = ''; S.level = ''; S.q = ''; S.sel = null; S.dfilter = ''; }

  /* ---------- events ---------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-ph],[data-m],[data-lv],[data-st],[data-sn],[data-tab],[data-sort],[data-act],[data-hm],#clear'); if (!t) return;
    var d = t.dataset;
    if (d.ph) { var v = d.ph.split('|'); viewer(v[0], +v[1], +v[2]); return; }
    if (t.id === 'clear') { S.level = ''; S.q = ''; S.station = ''; paint(); return; }
    if (d.act === 'edit') { editDialog(+d.sn); return; }
    if (d.act === 'close') { S.sel = null; paint(); return; }
    if (d.act === 'resetdata') { if (confirm('Go back to the published data? Your action edits stay saved only if they match the published rows.')) { localStorage.removeItem(KEY_DATA); loadData(); resetState(); build(); paint(); } return; }
    if (d.sort) { var p = d.sort.split('|'), s = S.sort[p[0]]; S.sort[p[0]] = s.k === p[1] ? { k: p[1], d: -s.d } : { k: p[1], d: 1 }; paintPane(); return; }
    if (d.tab) { S.tab = d.tab; paintPane(); return; }
    if (d.hm) { S.month = d.hm; paint(); return; }
    if (d.m && !t.closest('.tabs')) { if (DATA.months.indexOf(d.m) >= 0) { S.month = d.m; paint(); } return; }
    if (d.lv) { S.level = S.level === d.lv ? '' : d.lv; paint(); return; }
    if (d.st) { S.station = S.station === d.st ? '' : d.st; paint(); return; }
    if (d.sn && !d.act) {
      var fromRep = S.tab === 'rep' && !!t.closest('#pane'); /* checked before paint() replaces the row */
      S.sel = S.sel === +d.sn && t.classList.contains('tile') ? null : +d.sn; paint();
      if (S.sel && (window.innerWidth <= 1100 || fromRep)) $('#file').scrollIntoView({ block: 'start' });
    }
  });
  document.addEventListener('input', function (ev) { if (ev.target.id === 'q') { S.q = ev.target.value.trim(); paintHead(); paintMap(); paintFile(); paintPane(); } });
  document.addEventListener('change', function (ev) { if (ev.target.dataset && ev.target.dataset.dfilter !== undefined) { S.dfilter = ev.target.value; paintPane(); } });
  $('#btnLoad').onclick = function () { $('#fileIn').click(); };
  $('#fileIn').onchange = function (e) { importFile(e.target.files[0]); e.target.value = ''; };
  $('#btnExport').onclick = exportXlsx;
  ['dragover', 'dragenter'].forEach(function (n) { window.addEventListener(n, function (e) { e.preventDefault(); document.body.classList.add('dropzone'); }); });
  ['dragleave', 'drop'].forEach(function (n) { window.addEventListener(n, function (e) { e.preventDefault(); document.body.classList.remove('dropzone'); if (n === 'drop') importFile(e.dataTransfer.files[0]); }); });

  /* ---------- start ---------- */
  loadData(); resetState(); build(); paint();
  window.__skpom = { S: S, get DATA() { return DATA; }, counts: counts };
})();
