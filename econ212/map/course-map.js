/* Course map for a course page (first use: ECON 212, Spring 2027).
 *
 * Draws the course as Peter's day-one picture: a suspension bridge between Buyers and Sellers
 * (Region 1 on the deck, Region 2 in the gorge), and a second panel for the sellers' side
 * (the Ch. 14 market-structure strip on its wavy "Costs" foundation, then factor markets).
 * Spec: Cave/ECON 212/Course Map/ECON212_Course_Map_Build_Spec.md
 *
 * Data:  econ212-map.json  (nodes, regions, threads, positions on a 100x100 grid per panel)
 *        schedule.yml       (emitted into the page as JSON by _templates/mapdata.ejs):
 *                           links, exam dates, practice exams and the "next class" marker.
 * Needs: d3 v7 (map/d3.v7.min.js).
 *
 * Text and node boxes keep a constant on-screen size (they are drawn in screen px inside a group
 * scaled by 1/eff); the drawing itself (bridge, glyphs, wave) zooms with the camera.
 */
(function () {
  'use strict';

  // One picture, 2400 x 1000 world units: the bridge on the left (its own 100x100 grid at 16 x 10 per unit)
  // and the sellers' side drawn small on the right bank (its own 100x100 grid inside SELL, 10.8 x 5.6 per unit).
  var VBW = 2400, ASPECT = 2.2;
  var SELL = { x: 1290, y: 430, sx: 10.8, sy: 5.6 };
  var GLYPH = 62, CAR_WR = 7;   // world size of the strip's glyphs
  var CIRC = '①②③④⑤⑥⑦⑧⑨';
  var KINDS = ['lecture-notes', 'handouts', 'class-notes'];
  var KIND_NAME = { 'lecture-notes': 'Lecture notes', 'handouts': 'Handouts', 'class-notes': 'Class notes', 'practice-exams': 'Practice exams' };
  var JSON_KIND = { lecture: 'lecture-notes', handouts: 'handouts' };
  var VIEWS = {
    overview:   { panel: 'bridge',  r: [0, 0, 150, 100], label: 'Whole bridge' },
    deck:       { panel: 'bridge',  r: [17, 4, 83, 50],  label: 'The deck' },
    gorge:      { panel: 'bridge',  r: [17, 56, 83, 99], label: 'The gorge' },
    sellers:    { panel: 'sellers', r: [-2, -3, 102, 102], label: 'Overview' },
    structures: { panel: 'sellers', r: [0, 3, 100, 52],  label: 'Market structures' },
    factors:    { panel: 'sellers', r: [4, 44, 96, 98],  label: 'Costs & factors' }
  };
  var REGION_VIEW = { R1: 'deck', R2: 'gorge', R3: 'structures', R4: 'structures' };

  function wx(panel, x) { return panel === 'sellers' ? SELL.x + x * SELL.sx : x * 16; }
  function wy(y, panel) { return panel === 'sellers' ? SELL.y + y * SELL.sy : y * 10; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function base(h) { return decodeURIComponent(String(h).split('/').pop()); }

  /* ---------- text measurement ---------- */
  var mctx = document.createElement('canvas').getContext('2d'), FONT = 'sans-serif';
  function tw(s, fs, weight) { mctx.font = (weight || 400) + ' ' + fs + 'px ' + FONT; return mctx.measureText(s).width; }
  function wrap(s, fs, maxW, weight) {
    var words = String(s).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) {
      var t = cur ? cur + ' ' + w : w;
      if (cur && tw(t, fs, weight) > maxW) { lines.push(cur); cur = w; } else cur = t;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  /* ---------- schedule ---------- */
  function readSchedule(id) {
    var el = document.getElementById(id);
    if (!el) return [];
    try { return JSON.parse(decodeURIComponent(el.getAttribute('data-rows') || '[]')) || []; } catch (e) { return []; }
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function prepare(data, rows) {
    var byId = {};
    data.nodes.forEach(function (n) { byId[n.id] = n; n.mat = {}; n.days = []; });
    data.regions.forEach(function (r) { byId[r.id] = r; });
    function chaptersOf(topic) {
      var ids = [], m, re = /Ch\.\s*(\d+)/g;
      while ((m = re.exec(topic || ''))) if (byId['ch' + m[1]]) ids.push('ch' + m[1]);
      data.nodes.forEach(function (n) { if (n.match && new RegExp(n.match, 'i').test(topic || '') && ids.indexOf(n.id) < 0) ids.push(n.id); });
      return ids;
    }
    var posted = {};
    rows.forEach(function (r) {
      (r.materials || []).forEach(function (m) { if (m.href) posted[base(m.href)] = m; });
    });
    function add(n, kind, m) {
      if (KINDS.indexOf(kind) < 0) return;
      var list = n.mat[kind] = n.mat[kind] || [];
      if (!list.some(function (x) { return x.href === m.href; })) list.push(m);
    }
    rows.forEach(function (r) {
      r.chapters = chaptersOf(r.topic);
      r.chapters.forEach(function (id) {
        byId[id].days.push(r);
        (r.materials || []).forEach(function (m) { add(byId[id], m.kind, m); });
      });
    });
    // Files the spec lists for a chapter: shown there too, once posted anywhere on the schedule.
    data.nodes.forEach(function (n) {
      Object.keys(n.links || {}).forEach(function (k) {
        (n.links[k] || []).forEach(function (f) { if (posted[f.file]) add(n, JSON_KIND[k], posted[f.file]); });
      });
    });
    // Exams
    data.exams.forEach(function (x) {
      x.rows = rows.filter(function (r) { return r.type === 'exam' && new RegExp(x.match, 'i').test(r.topic || ''); });
      x.practice = [];
      x.rows.forEach(function (r) { (r.materials || []).forEach(function (m) { if (m.kind === 'practice-exams') x.practice.push(m); }); });
    });
    // Next class
    var t = todayISO();
    var next = rows.filter(function (r) { return r.type === 'class' && r.iso >= t && r.chapters.length; })[0];
    data.next = next ? { ids: next.chapters, text: next.iso === t ? 'Today' : 'Next class: ' + next.day } : null;
    data.byId = byId;
  }

  /* ---------- HTML for popovers and the mobile list ---------- */
  function linksHTML(n, outboundById) {
    var h = '';
    var any = false;
    KINDS.forEach(function (k) {
      var list = n.mat[k];
      if (!list || !list.length) return;
      any = true;
      h += '<div class="cm-lg"><div class="cm-lg-h">' + KIND_NAME[k] + '</div><ul>' + list.map(function (m) {
        return '<li><a href="' + esc(m.href) + '">' + esc(m.label) + '</a></li>';
      }).join('') + '</ul></div>';
    });
    if (!any && n.role !== 'legend') h += '<p class="cm-empty">Nothing posted yet.</p>';
    var ob = (n.outbound || []).map(function (id) { return outboundById[id]; }).filter(Boolean);
    if (ob.length) h += '<div class="cm-out">' + ob.map(function (o) {
      return o.href ? '<a class="cm-pill" href="' + esc(o.href) + '">' + esc(o.label) + ' ↗</a> <span class="cm-why">' + esc(o.why) + '</span>'
                    : '<span class="cm-pill cm-stub">' + esc(o.label) + '</span> <span class="cm-why">' + esc(o.why) + '</span>';
    }).join('<br>') + '</div>';
    return h;
  }
  function chapterHTML(data, n, opts) {
    var reg = n.region ? data.byId[n.region] : null;
    var h = '';
    if (!opts || !opts.noHead) {
      h += '<div class="cm-pop-h"><span class="cm-pop-ch">' + esc(n.label) + '</span> ' + esc(n.title) +
           (n.subtitle ? ' <span class="cm-sub">(' + esc(n.subtitle) + ')</span>' : '') + '</div>';
      if (reg) h += '<div class="cm-pop-reg cm-t-' + reg.id + '">' + CIRC[reg.n - 1] + ' ' + esc(reg.label) + ' · ' + esc(n.exam ? n.exam + ' (a car crossing the bridge)' : reg.exam) + '</div>';
    }
    if (data.next && data.next.ids.indexOf(n.id) >= 0) h += '<div class="cm-next-note">' + esc(data.next.text) + '</div>';
    if (n.role === 'legend') return h + legendHTML(data) + linksHTML(n, data.outById);
    if (n.fits) h += '<p class="cm-fits">' + esc(n.fits) + '</p>';
    if (n.outline && n.outline.length) h += '<ol class="cm-ol">' + n.outline.map(function (o, i) { return '<li><span class="cm-cn">' + CIRC[i] + '</span> ' + esc(o) + '</li>'; }).join('') + '</ol>';
    if (n.hook && data.byId[n.hook] && data.byId[n.hook].hook) h += '<p class="cm-hookline">' + TICKET_SVG + ' ' + esc(data.byId[n.hook].hook) + '</p>';
    return h + linksHTML(n, data.outById);
  }
  function legendHTML(data) {
    var L = data.legend, h = '';
    h += '<p class="cm-fits">' + esc(L.anomalies) + '</p>';
    h += '<p class="cm-lead">' + esc(L.intro) + '</p><ol class="cm-ol cm-legend-ol">';
    data.regions.forEach(function (r) {
      h += '<li class="cm-t-' + r.id + '"><span class="cm-cn">' + CIRC[r.n - 1] + '</span> <b>' + esc(r.label) + '.</b> ' + esc(r.outline) +
           (r.hook ? '<br><span class="cm-hookline">' + TICKET_SVG + ' ' + esc(r.hook) + '</span>' : '') + '</li>';
    });
    return h + '</ol>';
  }
  function examHTML(x) {
    var h = '<div class="cm-pop-h">' + esc(x.rows.length ? x.rows[0].topic.replace(/\s*\(Sec\..*$/, '') : x.label) + '</div>';
    h += '<p class="cm-fits">Covers ' + esc(x.covers) + '.</p>';
    if (x.rows.length) h += '<p class="cm-when">' + x.rows.map(function (r) { return esc(r.day) + (/\(Sec\./.test(r.topic) ? ' ' + esc(r.topic.match(/\(Sec\.[^)]*\)/)[0]) : ''); }).join('<br>') + '</p>';
    if (x.practice.length) h += '<div class="cm-lg"><div class="cm-lg-h">Practice exams</div><ul>' + x.practice.map(function (m) { return '<li><a href="' + esc(m.href) + '">' + esc(m.label) + '</a></li>'; }).join('') + '</ul></div>';
    return h;
  }
  function compareHTML(data) {
    return '<table class="cm-cmp"><tr><th></th><th>Firms</th><th>Goods</th></tr>' + data.structures.map(function (s) {
      return '<tr><td>' + esc(s.name) + '</td><td class="cm-red">' + esc(s.firms) + '</td><td class="cm-blue">' + esc(s.goods) + '</td></tr>';
    }).join('') + '</table>';
  }
  var TICKET_SVG = '<svg class="cm-ticket" viewBox="0 0 24 16" aria-hidden="true"><path d="M2 2h20v4a2 2 0 0 0 0 4v4H2v-4a2 2 0 0 0 0-4z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M15 3v10" stroke="currentColor" stroke-width="1.2" stroke-dasharray="1.5 1.5"/></svg>';

  /* ---------- the drawing (world units) ---------- */
  function cableY(x) { // x in world px of the bridge panel; quadratic from (400,120) via (800,420) to (1200,120)
    var t = (x - 400) / 800; return (1 - t) * (1 - t) * 120 + 2 * t * (1 - t) * 420 + t * t * 120;
  }
  function deckY() { return 340; } // the deck is level; Chs. 8 and 9 are cars driving across it
  function wallPath(x0, y0, y1, amp, seed) {
    var d = '', n = 14;
    for (var i = 0; i <= n; i++) {
      var y = y0 + (y1 - y0) * i / n, x = x0 + amp * Math.sin(i * 1.7 + seed) * (i % 2 ? 1 : 0.6);
      d += (i ? ' L' : '') + x.toFixed(1) + ',' + y.toFixed(1);
    }
    return d;
  }
  function drawBridge(g) {
    var ground = 'M-1400,3000 L-1400,360 L368,360 L' + wallPath(368, 360, 880, 7, 0).replace(/^/, '') +
      ' Q800,950 1232,880 L' + wallPath(1232, 880, 360, 7, 2) + ' L3000,360 L3000,3000 Z';
    g.append('path').attr('class', 'cm-ground').attr('d', ground);
    // grass ticks on the rims
    var ticks = '';
    [[40, 330], [1260, 2380]].forEach(function (s) { for (var x = s[0]; x < s[1]; x += 34) ticks += 'M' + x + ',360 l6,-9 l5,9 '; });
    g.append('path').attr('class', 'cm-tick').attr('d', ticks);
    // towers
    [400, 1200].forEach(function (x) {
      g.append('path').attr('class', 'cm-tower').attr('d', 'M' + (x - 9) + ',360 L' + (x - 6) + ',118 M' + (x + 9) + ',360 L' + (x + 6) + ',118 M' + (x - 9) + ',250 L' + (x + 9) + ',250');
    });
    // main cable and backstays
    g.append('path').attr('class', 'cm-cable').attr('d', 'M150,360 L400,120 Q800,420 1200,120 L1450,360');
    // hangers
    var hd = '';
    for (var x = 440; x <= 1160; x += 48) hd += 'M' + x + ',' + cableY(x).toFixed(1) + ' L' + x + ',' + (deckY(x) - 7).toFixed(1) + ' ';
    g.append('path').attr('class', 'cm-hanger').attr('d', hd);
    // deck: two rails (the roadway Chs. 5-7 built)
    function rail(off) { var d = ''; for (var x = 368; x <= 1232; x += 8) d += (x === 368 ? 'M' : ' L') + x + ',' + (deckY(x) + off).toFixed(1); return d; }
    g.append('path').attr('class', 'cm-deck').attr('d', rail(-7) + ' ' + rail(7));
    // wreckage on the gorge floor
    g.append('path').attr('class', 'cm-wreck').attr('d',
      'M430,905 L560,850 M470,915 l40,-60 M640,925 L760,875 M700,900 l-30,-30 M880,920 L1010,860 M930,930 l60,-40 M1060,910 L1160,880 M1100,925 l-20,-45');
  }
  function drawSellers(g) {
    // the wavy "Costs" foundation (Ch. 14)
    var d = '';
    for (var x = 8; x <= 92; x += 0.5) d += (x === 8 ? 'M' : ' L') + wx('sellers', x).toFixed(1) + ',' + (wy(55, 'sellers') + 7 * Math.sin((x - 8) * 0.55)).toFixed(1);
    g.append('path').attr('class', 'cm-wave').attr('d', d);
    // Exam 3 divider between Ch. 16 and Ch. 17
    g.append('path').attr('class', 'cm-divider').attr('d', 'M' + wx('sellers', 49) + ',' + wy(19, 'sellers') + ' L' + wx('sellers', 49) + ',' + wy(48, 'sellers'));
  }

  /* ---------- the component ---------- */
  function CourseMap(root) {
    this.root = root;
    this.view = 'overview';
    this.threadsOn = false;
    this.selected = null;
    this.mode = null;
    var self = this;
    FONT = getComputedStyle(root).fontFamily || FONT;
    fetch(root.getAttribute('data-cmap'))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        self.data = data;
        data.outById = {};
        (data.outbound || []).forEach(function (o) { data.outById[o.id] = o; });
        prepare(data, readSchedule(root.getAttribute('data-cmap-schedule') || 'cmap-schedule'));
        self.build();
      })
      .catch(function (e) { root.innerHTML = '<p class="cm-empty">The course map could not load.</p>'; if (window.console) console.error(e); });
  }

  CourseMap.prototype.build = function () {
    var self = this, root = this.root;
    root.innerHTML = '';
    root.classList.add('cmap-ready');
    // toolbar
    var bar = document.createElement('div'); bar.className = 'cm-bar';
    bar.innerHTML =
      '<div class="cm-views cm-views-bridge" role="group" aria-label="Zoom the bridge">' +
        ['overview', 'deck', 'gorge'].map(function (v) { return '<button type="button" data-view="' + v + '">' + VIEWS[v].label + '</button>'; }).join('') +
        '<button type="button" class="cm-go" data-view="sellers">Sellers’ side ▸</button></div>' +
      '<div class="cm-views cm-views-sellers" role="group" aria-label="Zoom the sellers’ side">' +
        '<button type="button" class="cm-go" data-view="overview">◂ The bridge</button>' +
        ['sellers', 'structures', 'factors'].map(function (v) { return '<button type="button" data-view="' + v + '">' + VIEWS[v].label + '</button>'; }).join('') + '</div>' +
      '<div class="cm-tools"><label class="cm-toggle"><input type="checkbox" class="cm-thr"> Show connections</label>' +
        '<button type="button" class="cm-full" aria-pressed="false">Full screen</button></div>';
    root.appendChild(bar);
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.view) self.go(b.dataset.view);
      if (b.classList.contains('cm-full')) self.toggleFull();
    });
    bar.querySelector('.cm-thr').addEventListener('change', function (e) { self.threadsOn = e.target.checked; self.layout(); self.renderLegend(); });

    this.stage = document.createElement('div'); this.stage.className = 'cm-stage';
    root.appendChild(this.stage);
    this.legendEl = document.createElement('div'); this.legendEl.className = 'cm-legend';
    root.appendChild(this.legendEl);
    this.listEl = document.createElement('div'); this.listEl.className = 'cm-list';
    root.appendChild(this.listEl);
    this.tip = document.createElement('div'); this.tip.className = 'cm-tip'; this.tip.setAttribute('role', 'tooltip');
    this.pop = document.createElement('div'); this.pop.className = 'cm-pop'; this.pop.setAttribute('role', 'dialog');
    this.stage.appendChild(this.tip); this.stage.appendChild(this.pop);

    var svg = this.svg = d3.select(this.stage).append('svg').attr('class', 'cm-svg')
      .attr('role', 'img').attr('aria-label', 'Course map: ' + this.data.course.title);
    svg.append('defs').html(
      '<marker id="cm-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="cm-arrowhead"/></marker>');
    var bg = svg.append('rect').attr('class', 'cm-bg').attr('x', -4000).attr('y', -4000).attr('width', 12000).attr('height', 12000);
    var cam = this.cam = svg.append('g').attr('class', 'cm-cam');
    this.gTerrain = cam.append('g');
    drawBridge(this.gTerrain.append('g'));
    drawSellers(this.gTerrain.append('g'));
    this.gBands = cam.append('g');
    this.gSpine = cam.append('g').attr('class', 'cm-spine');
    this.gThreads = cam.append('g').attr('class', 'cm-threads');
    this.gGlyphs = cam.append('g');
    this.gLabels = cam.append('g');
    this.gNodes = cam.append('g');
    this.drawBands();

    this.zoom = d3.zoom().scaleExtent([0.85, 6]).clickDistance(5)
      .filter(function (ev) {
        if (ev.type === 'wheel') return ev.ctrlKey || self.full;
        if (ev.type.indexOf('touch') === 0) return ev.touches && ev.touches.length > 1;
        return !ev.button;
      })
      .on('zoom', function (ev) {
        cam.attr('transform', ev.transform);
        self.t = ev.transform;
        if (!self.raf) self.raf = requestAnimationFrame(function () { self.raf = null; self.layout(); self.placePop(); });
      });
    svg.call(this.zoom).on('dblclick.zoom', null);
    svg.style('touch-action', 'pan-y');
    bg.on('click', function () { self.closePop(); });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (self.selected) self.closePop(true); else if (self.full) self.toggleFull();
    });
    new ResizeObserver(function () { self.resize(); }).observe(root);
    this.resize();
  };

  CourseMap.prototype.resize = function () {
    var w = this.root.clientWidth;
    var list = w < 600 && !this.full;
    this.root.classList.toggle('cm-is-list', list);
    if (list) { if (!this.listBuilt) this.buildList(); return; }
    var sw = this.stage.clientWidth;
    var sh = this.full ? Math.max(300, this.stage.clientHeight) : Math.max(300, Math.round(sw / ASPECT));
    if (!this.full) this.stage.style.height = sh + 'px';
    if (!sw) return;
    this.vbh = VBW * sh / sw;
    this.svg.attr('viewBox', '0 0 ' + VBW + ' ' + this.vbh);
    this.go(this.view, true);
  };

  CourseMap.prototype.fit = function (v) {
    var V = VIEWS[v], r = V.r;
    var x0 = wx(V.panel, r[0]), x1 = wx(V.panel, r[2]), y0 = wy(r[1], V.panel), y1 = wy(r[3], V.panel);
    var k = Math.min(VBW / (x1 - x0), this.vbh / (y1 - y0));
    return d3.zoomIdentity.translate(VBW / 2 - k * (x0 + x1) / 2, this.vbh / 2 - k * (y0 + y1) / 2).scale(k);
  };
  CourseMap.prototype.go = function (v, instant) {
    if (!VIEWS[v] || !this.vbh) return;
    this.view = v;
    this.root.classList.toggle('cm-on-sellers', VIEWS[v].panel === 'sellers');
    this.root.querySelectorAll('.cm-bar [data-view]').forEach(function (b) { b.classList.toggle('is-on', b.dataset.view === v && !b.classList.contains('cm-go')); });
    var t = this.fit(v);
    this.viewK = t.k;
    if (instant) this.svg.call(this.zoom.transform, t);
    else this.svg.transition().duration(750).ease(d3.easeCubicInOut).call(this.zoom.transform, t);
  };
  CourseMap.prototype.toggleFull = function () {
    this.full = !this.full;
    this.root.classList.toggle('cm-is-full', this.full);
    document.documentElement.classList.toggle('cm-noscroll', this.full);
    var b = this.root.querySelector('.cm-full');
    b.textContent = this.full ? 'Exit full screen' : 'Full screen';
    b.setAttribute('aria-pressed', String(this.full));
    if (!this.full) this.stage.style.height = '';
    this.closePop();
    this.resize();
  };

  CourseMap.prototype.eff = function () { return (this.stage.clientWidth / VBW) * (this.t ? this.t.k : 1); };

  CourseMap.prototype.drawBands = function () {
    var self = this;
    var bands = [
      { id: 'R1', x: wx('bridge', 22), y: 230, w: 16 * 56, h: 180 },
      { id: 'R2', x: wx('bridge', 24), y: 640, w: 16 * 52, h: 300 },
      sband('R3', 2, 18, 48.5, 49), sband('R4', 51, 18, 98, 49), sband('R4', 30, 64, 74, 94)
    ];
    function sband(id, x0, y0, x1, y1) { return { id: id, x: wx('sellers', x0), y: wy(y0, 'sellers'), w: wx('sellers', x1) - wx('sellers', x0), h: wy(y1, 'sellers') - wy(y0, 'sellers') }; }
    this.gBands.selectAll('rect').data(bands).join('rect')
      .attr('class', function (d) { return 'cm-band cm-f-' + d.id; })
      .attr('x', function (d) { return d.x; }).attr('y', function (d) { return d.y; })
      .attr('width', function (d) { return d.w; }).attr('height', function (d) { return d.h; })
      .attr('rx', function (d) { return d.id === 'R1' || d.id === 'R2' ? 60 : 34; })
      .on('click', function (ev, d) { self.closePop(); self.go(REGION_VIEW[d.id]); });
  };

  /* Each label or node is a <g> at its world anchor, scaled by 1/eff so its inside is in screen px. */
  CourseMap.prototype.layout = function () {
    if (!this.data || !this.t || this.root.classList.contains('cm-is-list')) return;
    var self = this, data = this.data, e = this.eff(), k = this.t.k;
    var outline = e >= 0.85 && (['deck', 'gorge', 'structures', 'factors'].indexOf(this.view) >= 0 || k >= (this.viewK || 1) * 1.3);
    // the sellers' corner is drawn small: when it is, show only chapter numbers and short titles there
    var far = e * SELL.sx < 8.5;
    this.far = far;
    this.veryFar = e * SELL.sx < 6.2;
    this.root.classList.toggle('cm-sellers-far', far);
    this.root.classList.toggle('cm-zoomed', outline);
    var S = 'translate(%x,%y) scale(' + (1 / e) + ')';
    function at(x, y) { return S.replace('%x', x).replace('%y', y); }

    // world anchors of nodes (centers)
    data.nodes.forEach(function (n) {
      n.wx = wx(n.panel, n.x);
      n.wy = wy(n.y, n.panel);
    });

    /* ---- glyphs of the market-structure strip (world-sized: they zoom with the drawing) ---- */
    var glyphNodes = data.nodes.filter(function (n) { return n.glyph; });
    var gg = this.gGlyphs.selectAll('g.cm-glyph').data(glyphNodes, function (d) { return d.id; }).join(function (en) {
      var g = en.append('g').attr('class', function (d) { return 'cm-glyph cm-t-' + d.region; });
      g.append('text').attr('class', 'cm-g1').attr('text-anchor', 'middle').attr('dominant-baseline', 'central');
      g.append('text').attr('class', 'cm-g2').attr('text-anchor', 'middle').attr('dominant-baseline', 'central');
      return g;
    });
    gg.attr('transform', function (d) { return 'translate(' + d.wx + ',' + d.wy + ')'; });
    gg.select('.cm-g1').text(function (d) { return d.glyph === '∞1' ? '∞' : d.glyph; }).attr('font-size', GLYPH);
    gg.select('.cm-g2').text(function (d) { return d.glyph === '∞1' ? '1' : ''; }).attr('font-size', GLYPH * 1.32);
    // arrows between glyphs
    var arr = [];
    for (var i = 0; i < glyphNodes.length - 1; i++) arr.push([glyphNodes[i], glyphNodes[i + 1]]);
    this.gGlyphs.selectAll('path.cm-strip-arrow').data(arr).join('path').attr('class', 'cm-strip-arrow')
      .attr('d', function (p) { return 'M' + (p[0].wx + GLYPH * 0.8) + ',' + p[0].wy + ' L' + (p[1].wx - GLYPH * 0.8) + ',' + p[1].wy; })
      .attr('marker-end', 'url(#cm-arrow)');

    /* ---- nodes ---- */
    var sel = this.gNodes.selectAll('g.cm-node').data(data.nodes, function (d) { return d.id; }).join(function (en) {
      return en.append('g')
        .attr('class', function (d) { return 'cm-node cm-t-' + (d.region || 'R0') + (d.role ? ' cm-role-' + d.role : '') + (d.glyph ? ' cm-has-glyph' : ''); })
        .attr('tabindex', 0).attr('role', 'button')
        .attr('aria-label', function (d) { return d.label + ': ' + d.title; })
        .on('click', function (ev, d) { ev.stopPropagation(); self.openNode(d, this); })
        .on('keydown', function (ev, d) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); self.openNode(d, this); } })
        .on('mouseenter', function (ev, d) { if (d.fits && self.selected !== d.id) self.showTip(this, esc(d.fits)); })
        .on('mouseleave', function () { self.hideTip(); });
    });
    sel.each(function (n) {
      var g = d3.select(this);
      var box = self.nodeBox(n, e, outline);
      n.box = box;
      var sig = box.sig + '|' + (data.next && data.next.ids.indexOf(n.id) >= 0);
      if (this.__sig !== sig) { this.__sig = sig; self.drawNode(g, n, box); }
      var ax = n.anchor === 'start' ? n.wx + box.w / 2 / e : n.wx;
      n.cx = ax;
      if (n.role === 'car') n.wy = deckY(n.wx) - 7 - (box.h / 2 + CAR_WR * 2 - 1) / e;  // Chs. 8-9 drive across the deck: wheels touch the roadway
      g.attr('transform', at(ax, n.wy));
      g.classed('is-sel', self.selected === n.id);
      g.attr('aria-expanded', self.selected === n.id ? 'true' : 'false');
    });

    /* ---- labels: regions, banks, foundations, exams, sellers' panel notes ---- */
    this.drawLabels(e, at);
    this.drawSpine(e);
    this.drawThreads(e);
  };

  CourseMap.prototype.nodeBox = function (n, e, outline) {
    var data = this.data;
    if (n.slot == null) {
      var best = Infinity;
      data.nodes.forEach(function (m) {
        if (m === n || m.panel !== n.panel) return;
        var dx = Math.abs(wx(m.panel, m.x) - wx(n.panel, n.x)), dy = Math.abs(wy(m.y, m.panel) - wy(n.y, n.panel));
        best = Math.min(best, Math.max(dx, 2.2 * dy));
      });
      n.slot = isFinite(best) ? best : 300;
    }
    var w = Math.max(62, Math.min(176, Math.round((n.slot * e - 14) / 4) * 4));
    if (n.role === 'legend') w = Math.max(110, Math.min(150, w));
    var full = w >= 120;
    var tiny = this.far && n.panel === 'sellers';
    if (tiny) full = false;
    var rows = [];
    var fsT = full ? 13 : 11, pad = full ? 8 : 5;
    var inner = w - 2 * pad;
    if (n.role === 'legend') rows.push({ t: 'START HERE', c: 'cm-n-kicker', fs: 10, wt: 700 });
    if (n.tag && full) rows.push({ t: n.tag, c: 'cm-n-tag', fs: 10.5, wt: 400 });
    rows.push({ t: n.label, c: 'cm-n-ch', fs: full ? 11.5 : 10.5, wt: 700 });
    if (!(tiny && (n.glyph || this.veryFar))) wrap(full ? n.title : n.short, fsT, inner, 500).forEach(function (l) { rows.push({ t: l, c: 'cm-n-title', fs: fsT, wt: 500 }); });
    if (n.exam) rows.push({ t: 'on ' + n.exam, c: 'cm-n-exam', fs: 10, wt: 600 });
    if (full && n.subtitle && outline) rows.push({ t: n.subtitle, c: 'cm-n-sub', fs: 10.5, wt: 400 });
    var mw = 0; rows.forEach(function (r) { mw = Math.max(mw, tw(r.t, r.fs, r.wt)); });
    w = Math.max(w, Math.ceil(mw + 2 * pad));
    var h = pad * 2 - 2;
    rows.forEach(function (r) { h += r.fs * 1.25; });
    var ol = [];
    if (outline && !tiny && n.outline && n.outline.length) {
      n.outline.forEach(function (o, i) { ol.push(wrap(CIRC[i] + ' ' + o, 10.5, Math.max(w, 140) - 12, 400)); });
    }
    return { w: w, h: h, rows: rows, pad: pad, full: full, ol: ol, ow: Math.max(w, 140),
             sig: w + ':' + h + ':' + rows.length + ':' + ol.length + ':' + full + ':' + tiny + ':' + this.veryFar };
  };

  CourseMap.prototype.drawNode = function (g, n, b) {
    g.selectAll('*').remove();
    var data = this.data, isNext = data.next && data.next.ids.indexOf(n.id) >= 0;
    var top = -b.h / 2;
    if (n.glyph) top = -(GLYPH * 0.96 * this.eff()) / 2 - b.h - 12; // name sits above the world-sized glyph
    var x0 = -b.w / 2;
    if (n.glyph) {
      g.append('rect').attr('class', 'cm-hit').attr('x', -Math.max(b.w, GLYPH * this.eff()) / 2).attr('y', top)
        .attr('width', Math.max(b.w, GLYPH * this.eff())).attr('height', -top + GLYPH * 0.5 * this.eff());
      g.append('path').attr('class', 'cm-down').attr('d', 'M0,' + (top + b.h + 2) + ' l0,8 m-4,-4 l4,4 l4,-4');
    }
    g.append('rect').attr('class', 'cm-box').attr('x', x0).attr('y', top).attr('width', b.w).attr('height', b.h).attr('rx', 7);
    var y = top + b.pad - 1;
    b.rows.forEach(function (r) {
      y += r.fs * 1.25;
      g.append('text').attr('class', r.c).attr('x', 0).attr('y', y - r.fs * 0.28).attr('text-anchor', 'middle')
        .attr('font-size', r.fs).attr('font-weight', r.wt).text(r.t);
    });
    if (n.hook) {
      var tk = g.append('g').attr('class', 'cm-hook').attr('transform', 'translate(' + (b.w / 2 - 9) + ',' + (top - 5) + ')');
      tk.append('rect').attr('x', -10).attr('y', -6).attr('width', 20).attr('height', 13).attr('rx', 2);
      tk.append('path').attr('d', 'M3,-5 v11').attr('class', 'cm-hook-perf');
    }
    if (n.role === 'car') {  // a car driving right, across the deck Chs. 5-7 built: wheels, headlight, speed lines
      var wy0 = top + b.h + CAR_WR - 1, wxs = [-b.w * 0.27, b.w * 0.27];
      wxs.forEach(function (wxx) {
        g.append('circle').attr('class', 'cm-wheel').attr('cx', wxx).attr('cy', wy0).attr('r', CAR_WR);
        g.append('circle').attr('class', 'cm-hub').attr('cx', wxx).attr('cy', wy0).attr('r', CAR_WR * 0.35);
      });
      g.append('circle').attr('class', 'cm-lamp').attr('cx', b.w / 2).attr('cy', top + b.h - 9).attr('r', 2.6);
      var sx = -b.w / 2 - 3;
      g.append('path').attr('class', 'cm-speed').attr('d',
        'M' + sx + ',' + (top + 8) + ' h-8 M' + sx + ',' + (top + b.h / 2) + ' h-12 M' + sx + ',' + (top + b.h - 8) + ' h-8');
    }
    if (isNext) {
      g.append('rect').attr('class', 'cm-next').attr('x', x0 - 4).attr('y', top - 4).attr('width', b.w + 8).attr('height', b.h + 8).attr('rx', 10);
      var nt = data.next.text;
      g.append('text').attr('class', 'cm-next-t').attr('x', x0 - 2).attr('y', top - 8).attr('font-size', 10.5).text(nt);
    }
    if (b.ol.length) {
      var oy = (n.role === 'car' ? top - 6 - (b.ol.reduce(function (a, o) { return a + o.length * 13.5 + 3; }, 0) + 8) : (n.glyph ? GLYPH * 0.5 * this.eff() + 6 : top + b.h + 6));
      var ox = -b.ow / 2;  // under the node, unless the spec's layout needs the outline beside it
      if (n.olSide === 'right') { ox = b.w / 2 + 8; oy = top; }
      if (n.olSide === 'left') { ox = -b.w / 2 - 8 - b.ow; oy = top; }
      var lines = 0; b.ol.forEach(function (o) { lines += o.length; });
      var oh = lines * 13.5 + b.ol.length * 3 + 8;
      g.append('rect').attr('class', 'cm-olbox').attr('x', ox).attr('y', oy).attr('width', b.ow).attr('height', oh).attr('rx', 6);
      var yy = oy + 4;
      b.ol.forEach(function (o) {
        o.forEach(function (l, j) {
          yy += 13.5;
          g.append('text').attr('class', 'cm-ol-t').attr('x', ox + 6 + (j ? 13 : 0)).attr('y', yy - 3).attr('font-size', 10.5).text(l);
        });
        yy += 3;
      });
    }
  };

  CourseMap.prototype.drawLabels = function (e, at) {
    var self = this, data = this.data, items = [];
    data.regions.forEach(function (r) {
      items.push({ key: r.id, kind: 'region', r: r, x: wx(r.panel, r.x), y: wy(r.y, r.panel) });
    });
    items.push({ key: 'buyers', kind: 'bank', text: 'Buyers', x: wx('bridge', 2), y: wy(41), anchor: 'start' });
    items.push({ key: 'sellers', kind: 'bank', text: 'Sellers ▸', x: wx('bridge', 147.5), y: wy(39.5), anchor: 'end', go: 'sellers' });
    items.push({ key: 'consumers', kind: 'note', text: data.buyersNote || '', x: wx('bridge', 2), y: wy(47.5), anchor: 'start' });
    data.exams.forEach(function (x) { items.push({ key: x.id, kind: 'exam', x0: x, x: wx(x.panel, x.x), y: wy(x.y, x.panel), anchor: x.anchor }); });
    items.push({ key: 'back', kind: 'back', x: wx('sellers', 2), y: wy(97, 'sellers'), anchor: 'start' });
    items.push({ key: 'cmp', kind: 'cmp', x: wx('sellers', 98), y: wy(97, 'sellers'), anchor: 'end' });
    items.push({ key: 'costs', kind: 'costs', x: wx('sellers', 8), y: wy(61, 'sellers'), anchor: 'start' });

    var bucket = Math.round(e * 20);
    var sel = this.gLabels.selectAll('g.cm-lab').data(items, function (d) { return d.key; }).join(function (en) {
      return en.append('g').attr('class', function (d) {
        var det = (d.kind === 'exam' && d.x0.panel === 'sellers') || d.kind === 'back' || d.kind === 'cmp' || d.kind === 'costs';
        return 'cm-lab cm-lab-' + d.kind + (det ? ' cm-sell-detail' : '');
      });
    });
    sel.each(function (d) {
      if (d.kind === 'region' && this.__b !== bucket) { this.__b = null; d3.select(this).selectAll('*').remove(); }
      if (this.__b == null) { this.__b = bucket; self.drawLabel(d3.select(this), d, e); }
    });
    sel.attr('transform', function (d) { return at(d.x, d.y); });
    if (this.threadsOn) this.gLabels.classed('cm-threads-on', true); else this.gLabels.classed('cm-threads-on', false);
  };

  CourseMap.prototype.drawLabel = function (g, d, e) {
    var self = this, data = this.data;
    function box(w, h, cls, x0, rx) { return g.append('rect').attr('class', cls).attr('x', x0).attr('y', -h / 2).attr('width', w).attr('height', h).attr('rx', rx == null ? 6 : rx); }
    function x0for(w) { return d.anchor === 'start' ? 0 : d.anchor === 'end' ? -w : -w / 2; }
    function clickable(fn, label) {
      g.attr('tabindex', 0).attr('role', 'button').attr('aria-label', label).style('cursor', 'pointer')
        .on('click', function (ev) { ev.stopPropagation(); fn.call(this, ev); })
        .on('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fn.call(this, ev); } });
    }
    if (d.kind === 'region') {
      var r = d.r, t2 = r.exam, room = (r.room || 60) * (r.panel === 'sellers' ? SELL.sx : 16) * e - 30;
      var small = r.panel === 'sellers' && e * SELL.sx < 6.2 && r.short;
      var lines = wrap(CIRC[r.n - 1] + ' ' + (small ? r.short : r.label), 14, Math.max(small ? 60 : 150, room), 600);
      var w1 = 0; lines.forEach(function (l) { w1 = Math.max(w1, tw(l, 14, 600)); });
      var lastW = tw(lines[lines.length - 1], 14, 600);
      var w2 = small || (r.panel === 'sellers' && e * SELL.sx < 8.5) ? 0 : tw(t2, 11, 400), w = Math.max(w1, lastW + (r.hook ? 26 : 0), w2) + 16;
      var hgt = (w2 ? 22 : 8) + lines.length * 17, y0 = -hgt / 2;
      g.classed('cm-t-' + r.id, true);
      box(w, hgt, 'cm-reg-bg', -w / 2, Math.min(20, hgt / 2));
      lines.forEach(function (l, i) { g.append('text').attr('class', 'cm-reg-t').attr('x', -w / 2 + 8).attr('y', y0 + 16 + i * 17).attr('font-size', 14).attr('font-weight', 600).text(l); });
      if (w2) g.append('text').attr('class', 'cm-reg-x').attr('x', 0).attr('y', y0 + hgt - 7).attr('text-anchor', 'middle').attr('font-size', 11).text(t2);
      if (r.hook) {
        var h = g.append('g').attr('class', 'cm-hook cm-hook-btn').attr('transform', 'translate(' + (-w / 2 + 8 + lastW + 14) + ',' + (y0 + 11 + (lines.length - 1) * 17) + ')')
          .attr('tabindex', 0).attr('role', 'button').attr('aria-label', 'Concert-ticket question: ' + r.hook);
        h.append('rect').attr('x', -10).attr('y', -6).attr('width', 20).attr('height', 13).attr('rx', 2);
        h.append('path').attr('d', 'M3,-5 v11').attr('class', 'cm-hook-perf');
        h.on('mouseenter', function () { self.showTip(this, TICKET_SVG + ' ' + esc(r.hook)); })
         .on('mouseleave', function () { self.hideTip(); })
         .on('click', function (ev) { ev.stopPropagation(); self.showTip(this, TICKET_SVG + ' ' + esc(r.hook), true); })
         .on('focus', function () { self.showTip(this, TICKET_SVG + ' ' + esc(r.hook)); })
         .on('blur', function () { self.hideTip(); });
      }
      g.select('.cm-reg-bg').style('cursor', 'pointer').on('click', function (ev) { ev.stopPropagation(); self.closePop(); self.go(REGION_VIEW[r.id]); });
      g.select('.cm-reg-t').style('pointer-events', 'none');
      g.select('.cm-reg-x').style('pointer-events', 'none');
    } else if (d.kind === 'bank') {
      var bw = tw(d.text, 15, 600) + 18, sw = d.sub ? tw(d.sub, 10.5, 400) : 0;
      box(bw, 28, 'cm-bank', x0for(bw), 3);
      g.append('text').attr('class', 'cm-bank-t').attr('x', x0for(bw) + bw / 2).attr('y', 5).attr('text-anchor', 'middle').attr('font-size', 15).attr('font-weight', 600).text(d.text);
      if (d.sub) g.append('text').attr('class', 'cm-bank-s').attr('x', d.anchor === 'end' ? 0 : x0for(sw)).attr('text-anchor', d.anchor === 'end' ? 'end' : 'start').attr('y', 29).attr('font-size', 10.5).text(d.sub);
      if (d.go) clickable(function () { self.closePop(); self.go(d.go); }, 'Go to the sellers’ side');
    } else if (d.kind === 'note') {
      g.append('text').attr('class', 'cm-note-t').attr('x', 0).attr('y', 4).attr('font-size', 11).text(d.text);
    } else if (d.kind === 'out') {
      var o = d.o, t = o.why + ' → ' + o.label + ' ↗', ow = tw(t, 10.5, 500) + 16;
      var a = g.append('a').attr('href', o.href);
      a.append('rect').attr('class', 'cm-outpill').attr('x', 0).attr('y', -9).attr('width', ow).attr('height', 18).attr('rx', 9);
      a.append('text').attr('class', 'cm-outpill-t').attr('x', 8).attr('y', 4).attr('font-size', 10.5).text(t);
    } else if (d.kind === 'found') {
      var f = d.f, fw = Math.max(tw(f.label, 11.5, 600), tw(f.sub, 10, 400)) + 16;
      box(fw, 34, 'cm-found', 0, 6);
      g.append('text').attr('class', 'cm-found-t').attr('x', fw / 2).attr('y', -2).attr('text-anchor', 'middle').attr('font-size', 11.5).attr('font-weight', 600).text(f.label);
      g.append('text').attr('class', 'cm-found-s').attr('x', fw / 2).attr('y', 11).attr('text-anchor', 'middle').attr('font-size', 10).text(f.sub);
    } else if (d.kind === 'exam') {
      var x = d.x0, ds = x.rows.map(function (r) { return r.day.replace(/^\w+\s/, ''); });
      var date = ds.length ? ds[0] : '';
      for (var di = 1; di < ds.length; di++) { var a = ds[di].split(' '), b0 = ds[0].split(' '); if (ds.indexOf(ds[di]) === di) date += ' & ' + (a[0] === b0[0] ? a[1] : ds[di]); }
      var et = x.label + (date ? ' · ' + date : ''), ew = tw(et, 11, 700) + 26;
      var ex0 = x0for(ew);
      
      box(ew, 22, 'cm-exam', ex0, 11);
      g.append('path').attr('class', 'cm-exam-flag').attr('d', 'M' + (ex0 + 9) + ',-6 v12 M' + (ex0 + 9) + ',-6 l7,3 l-7,3');
      g.append('text').attr('class', 'cm-exam-t').attr('x', ex0 + 19).attr('y', 4).attr('font-size', 11).attr('font-weight', 700).text(et);
      clickable(function () { self.openHTML(this, examHTML(x), 'exam:' + x.id); }, x.label + ', covers ' + x.covers);
    } else if (d.kind === 'back') {
      var bt = '◂ Whole bridge', bbw = tw(bt, 12, 600) + 18;
      box(bbw, 26, 'cm-backbtn', 0, 13);
      g.append('text').attr('class', 'cm-backbtn-t').attr('x', 9).attr('y', 4).attr('font-size', 12).attr('font-weight', 600).text(bt);
      clickable(function () { self.closePop(); self.go('overview'); }, 'Back to the whole bridge');
    } else if (d.kind === 'cmp') {
      var ct = 'Compare the four structures', cw = tw(ct, 11.5, 600) + 18;
      box(cw, 24, 'cm-cmpbtn', x0for(cw), 12);
      g.append('text').attr('class', 'cm-cmpbtn-t').attr('x', x0for(cw) + 9).attr('y', 4).attr('font-size', 11.5).attr('font-weight', 600).text(ct);
      g.attr('tabindex', 0).attr('role', 'button').attr('aria-label', ct)
        .on('mouseenter focus', function () { self.showTip(this, compareHTML(data)); })
        .on('mouseleave blur', function () { self.hideTip(); })
        .on('click', function (ev) { ev.stopPropagation(); self.showTip(this, compareHTML(data), true); });
    } else if (d.kind === 'costs') {
      g.append('text').attr('class', 'cm-costs-t').attr('x', 0).attr('y', 0).attr('font-size', 13).attr('font-weight', 700).text('COSTS');
    } else if (d.kind === 'exit') {
      var xt = d.key === 'exit' ? 'to the sellers’ side →' : '→ from the bridge';
      g.append('text').attr('class', 'cm-exit-t').attr('x', 0).attr('y', 0).attr('text-anchor', d.anchor).attr('font-size', 10.5).text(xt);
      if (d.key === 'exit') clickable(function () { self.closePop(); self.go('sellers'); }, 'Go to the sellers’ side');
      else clickable(function () { self.closePop(); self.go('overview'); }, 'Back to the bridge');
    }
  };

  /* ---------- spine and threads (world paths, hairline strokes) ---------- */
  function P(x, y) { return x.toFixed(1) + ',' + y.toFixed(1); }
  CourseMap.prototype.drawSpine = function (e) {
    var B = this.data.byId, c = function (id) { return [B[id].cx, B[id].wy]; };
    var segs = [];
    function line(a, b) { segs.push('M' + P(a[0], a[1]) + ' L' + P(b[0], b[1])); }
    line(c('ch0'), c('ch5'));
    ['ch5', 'ch6', 'ch7', 'ch8', 'ch9'].reduce(function (a, b) { line(c(a), c(b)); return b; });
    var p9 = c('ch9'), p10 = c('ch10');
    segs.push('M' + P(p9[0], p9[1]) + ' C' + P(p9[0] + 40, 560) + ' ' + P(p10[0] - 60, 560) + ' ' + P(p10[0], p10[1]));
    line(c('ch10'), c('ch11')); line(c('ch11'), c('ch12'));
    var p12 = c('ch12');
    var p14 = c('ch14'), p15 = c('ch15'), p18 = c('ch18'), p19 = c('ch19'), p20 = c('ch20');
    // out of the gorge, up the sellers' wall, onto the Costs foundation
    segs.push('M' + P(p12[0], p12[1]) + ' C' + P(1220, 860) + ' ' + P(1240, p14[1]) + ' ' + P(p14[0], p14[1]));
    segs.push('M' + P(p14[0], p14[1]) + ' C' + P(p14[0] - 190, p14[1] - 10) + ' ' + P(p15[0], p15[1] + 85) + ' ' + P(p15[0], p15[1]));
    segs.push('M' + P(p18[0], p18[1]) + ' C' + P(p18[0] + 125, p18[1] + 85) + ' ' + P(p19[0] + 250, p19[1]) + ' ' + P(p19[0], p19[1]));
    segs.push('M' + P(p19[0], p19[1]) + ' L' + P(p19[0], p20[1]) + ' L' + P(p20[0], p20[1]));
    this.gSpine.selectAll('path').data([segs.join(' ')]).join('path').attr('class', 'cm-spine-p').attr('d', function (d) { return d; })
      .attr('stroke-dasharray', (1 / e) + ' ' + (7 / e)).attr('stroke-width', 2.4 / e);
  };

  CourseMap.prototype.drawThreads = function (e) {
    var self = this, data = this.data, B = data.byId;
    if (!this.threadsOn) { this.gThreads.selectAll('*').remove(); return; }
    function curve(a, b, bow) {
      var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = dy / L, ny = -dx / L; if (ny > 0) { nx = -nx; ny = -ny; } // bow upward
      return 'M' + P(a[0], a[1]) + ' Q' + P(mx + nx * L * bow, my + ny * L * bow) + ' ' + P(b[0], b[1]);
    }
    var paths = [];
    data.threads.forEach(function (th, i) {
      var bow = 0.16 + 0.07 * (i % 4), d = [], pairs = [];
      if (th.fan) th.path.forEach(function (id) { pairs.push([th.fan, id]); });
      else for (var j = 0; j < th.path.length - 1; j++) pairs.push([th.path[j], th.path[j + 1]]);
      pairs.forEach(function (p) {
        var A = B[p[0]], Z = B[p[1]], a = [A.cx, A.wy], z = [Z.cx, Z.wy];
        d.push(curve(a, z, bow));
      });
      paths.push({ th: th, d: d.join(' ') });
    });
    var g = this.gThreads.selectAll('g.cm-thread').data(paths, function (p) { return p.th.id; }).join(function (en) {
      var g = en.append('g').attr('class', 'cm-thread');
      g.append('path').attr('class', 'cm-thread-p');
      g.append('path').attr('class', 'cm-thread-hit')
        .on('mouseenter', function (ev, p) { self.focusThread(p.th.id); self.showTip(this, esc(p.th.label), false, ev); })
        .on('mouseleave', function () { self.focusThread(null); self.hideTip(); });
      return g;
    });
    g.attr('data-thread', function (p) { return p.th.id; });
    g.select('.cm-thread-p').attr('d', function (p) { return p.d; }).attr('stroke', function (p) { return p.th.color; })
      .attr('stroke-width', 2.6 / e).attr('stroke-dasharray', function (p) { return p.th.dash.split(' ').map(function (v) { return v / e; }).join(' '); });
    g.select('.cm-thread-hit').attr('d', function (p) { return p.d; }).attr('stroke-width', 14 / e);
  };

  CourseMap.prototype.focusThread = function (id) {
    var th = id && this.data.threads.filter(function (t) { return t.id === id; })[0];
    this.root.classList.toggle('cm-focus', !!th);
    var on = th ? (th.fan ? [th.fan] : []).concat(th.path) : [];
    this.gNodes.selectAll('g.cm-node').classed('is-lit', function (n) { return on.indexOf(n.id) >= 0; });
    this.gGlyphs.selectAll('g.cm-glyph').classed('is-lit', function (n) { return on.indexOf(n.id) >= 0; });
    this.gThreads.selectAll('g.cm-thread').classed('is-lit', function (p) { return th && p.th.id === id; });
    this.legendEl.querySelectorAll('[data-thread]').forEach(function (li) { li.classList.toggle('is-lit', li.dataset.thread === id); });
  };

  CourseMap.prototype.renderLegend = function () {
    var self = this, data = this.data;
    if (!this.threadsOn) { this.legendEl.innerHTML = ''; return; }
    var B = data.byId;
    this.legendEl.innerHTML = '<ul>' + data.threads.map(function (th) {
      var chain = th.fan ? B[th.fan].label + ' → ' + th.path.map(function (id) { return B[id].label.replace('Ch. ', ''); }).join(', ')
                         : th.path.map(function (id) { return B[id].label; }).join(' → ');
      return '<li tabindex="0" data-thread="' + th.id + '"><svg width="34" height="10" aria-hidden="true"><path d="M1,5 H33" stroke="' + th.color + '" stroke-width="2.6" stroke-dasharray="' + th.dash + '"/></svg>' +
        '<span>' + esc(th.label) + '</span> <span class="cm-chain-t">' + esc(chain) + '</span></li>';
    }).join('') + '</ul>';
    this.legendEl.querySelectorAll('li').forEach(function (li) {
      li.addEventListener('mouseenter', function () { self.focusThread(li.dataset.thread); });
      li.addEventListener('mouseleave', function () { self.focusThread(null); });
      li.addEventListener('focus', function () { self.focusThread(li.dataset.thread); });
      li.addEventListener('blur', function () { self.focusThread(null); });
    });
  };

  /* ---------- tooltip and popover ---------- */
  CourseMap.prototype.rel = function (el) {
    var a = el.getBoundingClientRect(), s = this.stage.getBoundingClientRect();
    return { l: a.left - s.left, t: a.top - s.top, r: a.right - s.left, b: a.bottom - s.top, w: s.width, h: s.height };
  };
  CourseMap.prototype.showTip = function (el, html, sticky, ev) {
    this.tip.innerHTML = html;
    this.tip.classList.add('is-on');
    var r = this.rel(el), tw_ = this.tip.offsetWidth, th = this.tip.offsetHeight;
    var cx = ev ? ev.clientX - this.stage.getBoundingClientRect().left : (r.l + r.r) / 2;
    var x = Math.max(4, Math.min(r.w - tw_ - 4, cx - tw_ / 2));
    var y = r.t - th - 8; if (y < 4) y = r.b + 8;
    this.tip.style.left = x + 'px'; this.tip.style.top = y + 'px';
    this.tipSticky = !!sticky;
  };
  CourseMap.prototype.hideTip = function () { if (!this.tipSticky) this.tip.classList.remove('is-on'); };

  CourseMap.prototype.openNode = function (n, el) {
    this.hideTip(); this.tipSticky = false; this.tip.classList.remove('is-on');
    if (this.selected === n.id) { this.closePop(); return; }
    this.openHTML(el, chapterHTML(this.data, n), n.id);
  };
  CourseMap.prototype.openHTML = function (el, html, id) {
    var self = this;
    this.tip.classList.remove('is-on'); this.tipSticky = false;
    if (this.selected === id) { this.closePop(); return; }
    this.selected = id; this.popAnchor = el; this.popReturn = el;
    this.pop.innerHTML = '<button type="button" class="cm-x" aria-label="Close">×</button>' + html;
    this.pop.querySelector('.cm-x').addEventListener('click', function () { self.closePop(true); });
    this.pop.classList.add('is-on');
    this.layout();
    this.placePop();
  };
  CourseMap.prototype.placePop = function () {
    if (!this.selected || !this.popAnchor) return;
    var r = this.rel(this.popAnchor), p = this.pop;
    var pw = Math.min(340, r.w - 16); p.style.width = pw + 'px';
    var ph = p.offsetHeight;
    var x = Math.max(8, Math.min(r.w - pw - 8, (r.l + r.r) / 2 - pw / 2));
    var y = r.b + 8;
    if (y + ph > r.h - 4 && r.t - ph - 8 > 4) y = r.t - ph - 8;
    if (y + ph > r.h - 4) y = Math.max(4, r.h - ph - 4);
    p.style.left = x + 'px'; p.style.top = y + 'px';
  };
  CourseMap.prototype.closePop = function (refocus) {
    this.tipSticky = false; this.tip.classList.remove('is-on');
    if (!this.selected) return;
    this.selected = null; this.pop.classList.remove('is-on');
    if (refocus && this.popReturn && this.popReturn.focus) this.popReturn.focus();
    this.layout();
  };

  /* ---------- narrow screens: a list in teaching order, grouped by region ---------- */
  CourseMap.prototype.buildList = function () {
    this.listBuilt = true;
    var data = this.data, B = data.byId, h = '';
    h += '<svg class="cm-mini" viewBox="0 60 2400 940" aria-hidden="true"></svg>';
    var c0 = B.ch0;
    h += '<details class="cm-li cm-li-start"><summary><span class="cm-li-ch">Start here</span> Ch. 0: Introduction</summary><div class="cm-li-b">' + chapterHTML(data, c0, { noHead: true }) + '</div></details>';
    data.regions.forEach(function (r) {
      h += '<section class="cm-li-reg cm-t-' + r.id + '"><h4>' + CIRC[r.n - 1] + ' ' + esc(r.label) + '</h4><p class="cm-li-exam">' + esc(r.exam) +
        (r.hook ? '<br><span class="cm-hookline">' + TICKET_SVG + ' ' + esc(r.hook) + '</span>' : '') + '</p>';
      data.spine.forEach(function (id) {
        var n = B[id]; if (n.region !== r.id) return;
        var nx = data.next && data.next.ids.indexOf(id) >= 0;
        h += '<details class="cm-li' + (nx ? ' cm-li-next' : '') + '"><summary><span class="cm-li-ch">' + esc(n.label) + '</span> ' + esc(n.title) +
          (n.glyph ? ' <span class="cm-li-glyph">' + (n.glyph === '∞1' ? '∞/1' : n.glyph) + '</span>' : '') +
          (n.exam ? ' <span class="cm-li-tag">on ' + esc(n.exam) + '</span>' : '') +
          (nx ? ' <span class="cm-li-tag cm-li-nexttag">' + esc(data.next.text) + '</span>' : '') + '</summary><div class="cm-li-b">' + chapterHTML(data, n, { noHead: true }) + '</div></details>';
      });
      data.exams.forEach(function (x) { if (x.id === { R1: 'exam1', R2: 'exam2', R3: 'exam3', R4: 'final' }[r.id]) h += '<div class="cm-li-examrow">' + examHTML(x) + '</div>'; });
      h += '</section>';
    });
    h += '<details class="cm-li"><summary>Compare the four market structures</summary><div class="cm-li-b">' + compareHTML(data) + '</div></details>';
    h += '<details class="cm-li"><summary>Connections between chapters</summary><div class="cm-li-b"><ul class="cm-li-threads">' + data.threads.map(function (th) {
      var chain = th.fan ? B[th.fan].label + ' → ' + th.path.map(function (id) { return B[id].label; }).join(', ') : th.path.map(function (id) { return B[id].label; }).join(' → ');
      return '<li><b>' + esc(th.label) + '</b><br>' + esc(chain) + '</li>';
    }).join('') + '</ul></div></details>';
    this.listEl.innerHTML = h;
    var mini = d3.select(this.listEl).select('svg.cm-mini');
    drawBridge(mini.append('g'));
    data.regions.forEach(function (r) {
      if (r.panel !== 'bridge') return;
      mini.append('text').attr('class', 'cm-mini-n cm-t-' + r.id).attr('x', wx('bridge', r.x)).attr('y', wy(r.id === 'R1' ? 20 : 78, 'bridge')).attr('text-anchor', 'middle').attr('font-size', 90).text(CIRC[r.n - 1]);
    });
    mini.append('text').attr('class', 'cm-mini-l').attr('x', 30).attr('y', 450).attr('font-size', 62).text('Buyers');
    mini.append('text').attr('class', 'cm-mini-l').attr('x', 2370).attr('y', 450).attr('text-anchor', 'end').attr('font-size', 62).text('Sellers');
    mini.append('text').attr('class', 'cm-mini-n cm-t-R3').attr('x', 1830).attr('y', 700).attr('text-anchor', 'middle').attr('font-size', 110).text(CIRC[2] + ' ' + CIRC[3]);
  };

  function init() {
    if (!window.d3) return;
    document.querySelectorAll('[data-cmap]').forEach(function (el) { if (!el.__cmap) el.__cmap = new CourseMap(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
