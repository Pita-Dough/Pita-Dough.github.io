/* Course map for a course page: ECON 312 (engine first built for ECON 212, 2026-12-08).
 *
 * Draws the course as Peter's ECON 312 day-one picture (Ch. 0): a suspension bridge whose DECK IS PRICE,
 * standing on four open pier walls that make three bays: buyers (questions 1-2), price (4-5), sellers (3).
 * One picture; the zoom buttons fly into each bay, and clicking a question label flies into that question.
 * Chs. 24-28 are the bridge itself (role 'deck': they sit on the deck); the Texas two-step strip sits in the sellers' bay and appears when zoomed in.
 * Peter's revisions (2026-12-08): no Ch. 7 fire, no Ch. 9 gorge or strut, no two-way arrow; Ch. 6 in question 1, Ch. 7 in question 2.
 * Spec: Cave/ECON 312/Course Map/ECON312_Course_Map_Build_Spec.md
 *
 * Data:  econ312-map.json  (nodes, regions, exams, threads; positions on one 100x100 grid)
 *        schedule.yml       (emitted into the page as JSON by _templates/mapdata.ejs, when the course has one):
 *                           links, exam dates, practice exams and the "next class" marker.
 * Needs: d3 v7 (map/d3.v7.min.js).
 *
 * Text and node boxes keep a constant on-screen size (drawn in screen px inside a group scaled by 1/eff);
 * the drawing itself (bridge, piers, sub-map shapes) zooms with the camera.
 */
(function () {
  'use strict';

  // World: 2400 x 1500 units; the grid is 100 x 100 at 24 x 15 units per step.
  var VBW = 2400, ASPECT = 1.7, UX = 24, UY = 15;
  var CIRC = '①②③④⑤⑥⑦⑧⑨';
  var KINDS = ['lecture-notes', 'handouts', 'class-notes'];
  var KIND_NAME = { 'lecture-notes': 'Lecture notes', 'handouts': 'Handouts', 'class-notes': 'Class notes', 'practice-exams': 'Practice exams' };
  var JSON_KIND = { lecture: 'lecture-notes', handouts: 'handouts' };
  var VIEWS = {
    overview: { r: [0, 1, 100, 99.5],     label: 'Whole bridge' },
    buyers:   { r: [4, 27, 34, 98],     label: 'Buyers’ bay' },
    price:    { r: [30, 15, 68, 93],    label: 'Price bay' },
    sellers:  { r: [60, 27, 97, 82],    label: 'Sellers’ bay', },
    q1: { r: [5, 31.5, 32.5, 60], bay: 'buyers' },
    q2: { r: [5, 59.5, 32.5, 97.5], bay: 'buyers' },
    q3: { r: [62, 31.5, 96, 81], bay: 'sellers' },
    q4: { r: [31, 17, 66, 53], bay: 'price' },
    q5: { r: [31, 53, 66, 91], bay: 'price' }
  };
  var BAR = ['overview', 'buyers', 'price', 'sellers'];
  var SUB_SHAPES = 0.7, SUB_TEXT = 1.2, OUTLINE_E = 1.0;
  // world rectangle of the two-step strip in the sellers' bay, so outlines keep clear of it
  var SUBRECTS = [[1610, 1098, 2218, 1192]];

  function wx(x) { return x * UX; }
  function wy(y) { return y * UY; }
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
    rows.forEach(function (r) { (r.materials || []).forEach(function (m) { if (m.href) posted[base(m.href)] = m; }); });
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
    data.exams.forEach(function (x) {
      x.rows = rows.filter(function (r) { return r.type === 'exam' && new RegExp(x.match, 'i').test(r.topic || ''); });
      x.practice = [];
      x.rows.forEach(function (r) { (r.materials || []).forEach(function (m) { if (m.kind === 'practice-exams') x.practice.push(m); }); });
    });
    var t = todayISO();
    var next = rows.filter(function (r) { return r.type === 'class' && r.iso >= t && r.chapters.length; })[0];
    data.next = next ? { ids: next.chapters, text: next.iso === t ? 'Today' : 'Next class: ' + next.day } : null;
    data.byId = byId;
  }

  /* ---------- HTML for popovers and the mobile list ---------- */
  function linksHTML(n, outboundById) {
    var h = '', any = false;
    KINDS.forEach(function (k) {
      var list = n.mat[k];
      if (!list || !list.length) return;
      any = true;
      h += '<div class="cm-lg"><div class="cm-lg-h">' + KIND_NAME[k] + '</div><ul>' + list.map(function (m) {
        return '<li><a href="' + esc(m.href) + '">' + esc(m.label) + '</a></li>';
      }).join('') + '</ul></div>';
    });
    if (!any) h += '<p class="cm-empty">Nothing posted yet.</p>';
    var ob = (n.outbound || []).map(function (id) { return outboundById[id]; }).filter(Boolean);
    if (ob.length) h += '<div class="cm-out">' + ob.map(function (o) {
      return o.href ? '<a class="cm-pill" href="' + esc(o.href) + '">' + esc(o.label) + ' ↗</a> <span class="cm-why">' + esc(o.why) + '</span>'
                    : '<span class="cm-why"><i>' + esc(o.why) + ': ' + esc(o.label) + '</i></span>';
    }).join('<br>') + '</div>';
    return h;
  }
  function chapterHTML(data, n, opts) {
    var reg = n.region ? data.byId[n.region] : null;
    var h = '';
    if (!opts || !opts.noHead) {
      h += '<div class="cm-pop-h"><span class="cm-pop-ch">' + esc(n.label) + '</span> ' + esc(n.title) + '</div>';
      if (reg) h += '<div class="cm-pop-reg cm-t-' + reg.id + '">' + CIRC[reg.n - 1] + ' ' + esc(reg.label) + ' · ' + esc(n.examNote || reg.exam) + '</div>';
    }
    if (data.next && data.next.ids.indexOf(n.id) >= 0) h += '<div class="cm-next-note">' + esc(data.next.text) + '</div>';
    if (n.role === 'legend') return h + legendHTML(data) + linksHTML(n, data.outById);
    if (n.fits) h += '<p class="cm-fits">' + esc(n.fits) + '</p>';
    if (n.outline && n.outline.length) h += '<ol class="cm-ol">' + n.outline.map(function (o, i) { return '<li><span class="cm-cn">' + CIRC[i] + '</span> ' + esc(o) + '</li>'; }).join('') + '</ol>';
    return h + linksHTML(n, data.outById);
  }
  function legendHTML(data) {
    var L = data.legend, h = '';
    h += '<p class="cm-hookq"><span class="cm-qtab">?</span> ' + esc(L.hook) + '</p>';
    h += '<p class="cm-fits">' + esc(L.hookClose) + '</p>';
    h += '<p class="cm-lead">' + esc(L.intro) + '</p><ol class="cm-ol cm-legend-ol">';
    data.regions.forEach(function (r) {
      h += '<li class="cm-t-' + r.id + '"><span class="cm-cn">' + CIRC[r.n - 1] + '</span> <b>' + esc(r.label) + '</b> <span class="cm-why">' + esc(r.exam) + '</span></li>';
    });
    h += '</ol><p class="cm-lead">' + esc(L.succeedHead) + '</p><ol class="cm-ol cm-succeed">' +
      L.succeed.map(function (s, i) { return '<li><span class="cm-cn">' + 'ABC'[i] + '</span> ' + esc(s) + '</li>'; }).join('') +
      '</ol><p class="cm-brace">} ' + esc(L.succeedBrace) + '</p>';
    return h;
  }
  function examHTML(x) {
    var h = '<div class="cm-pop-h">' + esc(x.rows.length ? x.rows[0].topic.replace(/\s*\(Sec\..*$/, '') : x.title) + '</div>';
    h += '<p class="cm-fits">Covers ' + esc(x.covers) + '.</p>';
    if (x.rows.length) h += '<p class="cm-when">' + x.rows.map(function (r) { return esc(r.day) + (/\(Sec\./.test(r.topic) ? ' ' + esc(r.topic.match(/\(Sec\.[^)]*\)/)[0]) : ''); }).join('<br>') + '</p>';
    if (x.practice.length) h += '<div class="cm-lg"><div class="cm-lg-h">Practice exams</div><ul>' + x.practice.map(function (m) { return '<li><a href="' + esc(m.href) + '">' + esc(m.label) + '</a></li>'; }).join('') + '</ul></div>';
    return h;
  }

  /* ---------- the drawing (world units) ---------- */
  // Peter's Ch. 0 TikZ (deck 0..14.4 cm, towers at 4.3 and 9.6 cm, 2.8 cm high) mapped onto the grid:
  // pier walls at x = 6, 32, 65, 94; deck at y = 30; tower tops at y = 12; walls down to y = 92, open at the bottom.
  function TX(X) { return X <= 4.3 ? 6 + X * 26 / 4.3 : X <= 9.6 ? 32 + (X - 4.3) * 33 / 5.3 : 65 + (X - 9.6) * 29 / 4.8; }
  function TY(Y) { return 30 - Y * 18 / 2.8; }
  function TP(X, Y) { return wx(TX(X)).toFixed(1) + ',' + wy(TY(Y)).toFixed(1); }

  function drawBridge(g) {
    var deckY = wy(30), bot = wy(92);
    // pier walls (open at the bottom) and towers
    g.append('path').attr('class', 'cm-wall').attr('d', [6, 32, 65, 94].map(function (x) { return 'M' + wx(x) + ',' + deckY + ' L' + wx(x) + ',' + bot; }).join(' '));
    g.append('path').attr('class', 'cm-tower').attr('d', [32, 65].map(function (x) { return 'M' + wx(x) + ',' + wy(12) + ' L' + wx(x) + ',' + (deckY + 6); }).join(' '));
    // back-stays and the main-span cable
    g.append('path').attr('class', 'cm-cable').attr('d',
      'M' + TP(4.3, 2.8) + ' C' + TP(2.9, 1.3) + ' ' + TP(2.0, 0.35) + ' ' + TP(0.35, 0.05) +
      ' M' + TP(9.6, 2.8) + ' C' + TP(11.0, 1.3) + ' ' + TP(12.4, 0.35) + ' ' + TP(14.05, 0.05) +
      ' M' + TP(4.3, 2.8) + ' C' + TP(5.75, 0.95) + ' ' + TP(8.15, 0.95) + ' ' + TP(9.6, 2.8));
    // hangers, dropped from the cable's parabola to the deck
    var hd = '';
    [4.9, 5.55, 6.2, 6.95, 7.7, 8.35, 9.0].forEach(function (X) {
      var Y = 1.13 + 1.67 * Math.pow((X - 6.95) / 2.65, 2);
      hd += 'M' + TP(X, Y) + ' L' + TP(X, 0) + ' ';
    });
    g.append('path').attr('class', 'cm-hanger').attr('d', hd);
    // the deck: price
    g.append('path').attr('class', 'cm-deck').attr('d', 'M' + wx(6) + ',' + deckY + ' L' + wx(94) + ',' + deckY);
  }

  /* Sub-maps: shapes in world units (they zoom); their words are screen-size labels (see SUBLABELS). */
  function drawSubmaps(g) {
    var s = g.append('g').attr('class', 'cm-sub');
    // --- the Texas two-step (Ch. 23's strip), drawn in the sellers' bay: technological -> economic -> market constraints ---
    [1696, 1914, 2132].forEach(function (x, i) {
      s.append('rect').attr('class', 'cm-sub-box' + (i === 2 ? ' cm-sub-box-mkt' : '')).attr('x', x - 80).attr('y', 1124).attr('width', 160).attr('height', 32).attr('rx', 6);
      if (i < 2) s.append('path').attr('class', 'cm-sub-ray').attr('d', 'M' + (x + 84) + ',1140 L' + (x + 134) + ',1140').attr('marker-end', 'url(#cm-arrow)');
    });
  }
  var SUBLABELS = [
    { x: 1618, y: 1110, t: 'The Texas two-step', c: 'cm-sl-cap', a: 'start', min: SUB_TEXT },
    { x: 1696, y: 1140, t: 'f, w₁, w₂', c: 'cm-sl-box', min: SUB_SHAPES },
    { x: 1914, y: 1140, t: 'c(y)', c: 'cm-sl-box', min: SUB_SHAPES },
    { x: 2132, y: 1140, t: 'price & quantity', c: 'cm-sl-box cm-sl-red', min: SUB_SHAPES },
    { x: 1696, y: 1170, t: 'Technological', c: 'cm-sl-gray', min: SUB_TEXT },
    { x: 1914, y: 1170, t: 'Economic', c: 'cm-sl-gray', min: SUB_TEXT },
    { x: 2132, y: 1170, t: 'Market constraints', c: 'cm-sl-gray', min: SUB_TEXT },
    { x: 1696, y: 1183, t: 'Chs. 19–21', c: 'cm-sl-gray', min: 1.5 },
    { x: 1914, y: 1183, t: 'Ch. 22', c: 'cm-sl-gray', min: 1.5 },
    { x: 2132, y: 1183, t: 'Chs. 23–28', c: 'cm-sl-gray', min: 1.5 }
  ];

  /* ---------- the component ---------- */
  function CourseMap(root) {
    this.root = root;
    this.view = 'overview';
    this.threadsOn = false;
    this.selected = null;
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
    var bar = document.createElement('div'); bar.className = 'cm-bar';
    bar.innerHTML =
      '<div class="cm-views" role="group" aria-label="Zoom the bridge">' +
        BAR.map(function (v) { return '<button type="button" data-view="' + v + '">' + VIEWS[v].label + '</button>'; }).join('') + '</div>' +
      '<div class="cm-tools"><label class="cm-toggle"><input type="checkbox" class="cm-thr"> Show connections</label>' +
        '<button type="button" class="cm-full" aria-pressed="false">Full screen</button></div>';
    root.appendChild(bar);
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.view) { self.closePop(); self.go(b.dataset.view); }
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
      '<marker id="cm-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="cm-arrowhead"/></marker>' +
      '<marker id="cm-arrow2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M1,1 L9,5 L1,9" class="cm-arrowopen"/></marker>');
    var bg = svg.append('rect').attr('class', 'cm-bg').attr('x', -4000).attr('y', -4000).attr('width', 12000).attr('height', 12000);
    var cam = this.cam = svg.append('g').attr('class', 'cm-cam');
    this.gBands = cam.append('g');
    this.gTerrain = cam.append('g');
    drawBridge(this.gTerrain.append('g'));
    drawSubmaps(this.gTerrain.append('g'));
    this.gSpine = cam.append('g').attr('class', 'cm-spine');
    this.gThreads = cam.append('g').attr('class', 'cm-threads');
    this.gGlyphs = cam.append('g');
    this.gLabels = cam.append('g');
    this.gSubLab = cam.append('g').attr('class', 'cm-sublabs');
    this.gNodes = cam.append('g');
    this.drawBands();

    this.zoom = d3.zoom().scaleExtent([0.85, 8]).clickDistance(5)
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
    var r = VIEWS[v].r;
    var x0 = wx(r[0]), x1 = wx(r[2]), y0 = wy(r[1]), y1 = wy(r[3]);
    var k = Math.min(VBW / (x1 - x0), this.vbh / (y1 - y0));
    return d3.zoomIdentity.translate(VBW / 2 - k * (x0 + x1) / 2, this.vbh / 2 - k * (y0 + y1) / 2).scale(k);
  };
  CourseMap.prototype.go = function (v, instant) {
    if (!VIEWS[v] || !this.vbh) return;
    this.view = v;
    var on = VIEWS[v].bay || v;
    this.root.querySelectorAll('.cm-bar [data-view]').forEach(function (b) { b.classList.toggle('is-on', b.dataset.view === on); });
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

  // Tinted, clickable areas of the five questions (click: fly into that question).
  CourseMap.prototype.drawBands = function () {
    var self = this;
    var bands = [
      { id: 'R1', v: 'q1', r: [6.7, 31.2, 31.3, 59.7] }, { id: 'R2', v: 'q2', r: [6.7, 60.3, 31.3, 91.6] },
      { id: 'R4', v: 'q4', r: [32.7, 31.2, 64.3, 52.6] }, { id: 'R5', v: 'q5', r: [32.7, 53.2, 64.3, 91.6] },
      { id: 'R3', v: 'q3', r: [65.7, 31.2, 93.3, 91.6] }
    ];
    this.gBands.selectAll('rect').data(bands).join('rect')
      .attr('class', function (d) { return 'cm-band cm-f-' + d.id; })
      .attr('x', function (d) { return wx(d.r[0]); }).attr('y', function (d) { return wy(d.r[1]); })
      .attr('width', function (d) { return wx(d.r[2] - d.r[0]); }).attr('height', function (d) { return wy(d.r[3] - d.r[1]); })
      .attr('rx', 18)
      .on('click', function (ev, d) { self.closePop(); self.go(d.v); });
  };

  /* Each label or node is a <g> at its world anchor, scaled by 1/eff so its inside is in screen px. */
  CourseMap.prototype.layout = function () {
    if (!this.data || !this.t || this.root.classList.contains('cm-is-list')) return;
    var self = this, data = this.data, e = this.eff(), k = this.t.k;
    var outline = e >= OUTLINE_E;
    this.root.classList.toggle('cm-zoomed', outline);
    this.root.classList.toggle('cm-sub-on', e >= SUB_SHAPES);
    var S = 'translate(%x,%y) scale(' + (1 / e) + ')';
    function at(x, y) { return S.replace('%x', x).replace('%y', y); }

    data.nodes.forEach(function (n) { n.wx = wx(n.x); n.wy = wy(n.y); });

    var sel = this.gNodes.selectAll('g.cm-node').data(data.nodes, function (d) { return d.id; }).join(function (en) {
      return en.append('g')
        .attr('class', function (d) { return 'cm-node cm-t-' + (d.region || 'R0') + (d.role ? ' cm-role-' + d.role : ''); })
        .attr('tabindex', 0).attr('role', 'button')
        .attr('aria-label', function (d) { return d.label + ': ' + d.title; })
        .on('click', function (ev, d) { ev.stopPropagation(); self.openNode(d, this); })
        .on('keydown', function (ev, d) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); self.openNode(d, this); } })
        .on('mouseenter', function (ev, d) { if (d.fits && self.selected !== d.id) self.showTip(this, esc(d.fits)); })
        .on('mouseleave', function () { self.hideTip(); });
    });
    // An outline opens under (or beside) its chapter only where it fits: no overlap with other chapters,
    // question labels, exam badges or the sub-maps. Otherwise it stays in the popover.
    var base0 = {};
    data.nodes.forEach(function (n) {
      base0[n.id] = self.nodeBox(n, e, false);
      if (n.role === 'deck') n.wy = wy(30) - (base0[n.id].h / 2 + 5) / e;  // Chs. 24-28 are the bridge: they sit on the deck
    });
    var obst = [];
    data.nodes.forEach(function (m) { var b = base0[m.id]; obst.push({ id: m.id, x0: m.wx - b.w / 2 / e, x1: m.wx + b.w / 2 / e, y0: m.wy - b.h / 2 / e, y1: m.wy + b.h / 2 / e }); });
    data.regions.forEach(function (r) { var hw = Math.min(r.room * UX / 2, 190 / e); obst.push({ x0: wx(r.x) - hw, x1: wx(r.x) + hw, y0: wy(r.y) - 22 / e, y1: wy(r.y) + 22 / e }); });
    data.exams.forEach(function (x) { var x0 = x.anchor === 'start' ? wx(x.x) : x.anchor === 'end' ? wx(x.x) - 80 / e : wx(x.x) - 40 / e; obst.push({ x0: x0, x1: x0 + 80 / e, y0: wy(x.y) - 11 / e, y1: wy(x.y) + 11 / e }); });
    if (e >= SUB_SHAPES) SUBRECTS.forEach(function (r) { obst.push({ x0: r[0], y0: r[1], x1: r[2], y1: r[3] }); });
    function fits(n, b) {
      var lines = 0; b.ol.forEach(function (o) { lines += o.length; });
      var oh = (lines * 13.5 + b.ol.length * 3 + 8) / e, R;
      if (n.olSide === 'left') R = { x0: n.wx - (b.w / 2 + 8 + b.ow) / e, x1: n.wx - b.w / 2 / e, y0: n.wy - b.h / 2 / e, y1: n.wy - b.h / 2 / e + oh };
      else if (n.olSide === 'right') R = { x0: n.wx + b.w / 2 / e, x1: n.wx + (b.w / 2 + 8 + b.ow) / e, y0: n.wy - b.h / 2 / e, y1: n.wy - b.h / 2 / e + oh };
      else R = { x0: n.wx - b.ow / 2 / e, x1: n.wx + b.ow / 2 / e, y0: n.wy + (b.h / 2 + 6) / e, y1: n.wy + (b.h / 2 + 6) / e + oh };
      var pad = 4 / e;
      return !obst.some(function (o) { return o.id !== n.id && R.x0 < o.x1 + pad && R.x1 > o.x0 - pad && R.y0 < o.y1 + pad && R.y1 > o.y0 - pad; }) && R.y1 < wy(91.6);
    }
    sel.each(function (n) {
      var g = d3.select(this);
      var box = base0[n.id];
      if (outline && n.outline && n.outline.length && n.role !== 'deck') { var bo = self.nodeBox(n, e, true); if (fits(n, bo)) box = bo; }
      n.box = box;
      var sig = box.sig + '|' + (data.next && data.next.ids.indexOf(n.id) >= 0);
      if (this.__sig !== sig) { this.__sig = sig; self.drawNode(g, n, box); }
      var ax = n.anchor === 'start' ? n.wx + box.w / 2 / e : n.wx;
      n.cx = ax;
      g.attr('transform', at(ax, n.wy));
      g.classed('is-sel', self.selected === n.id);
      g.attr('aria-expanded', self.selected === n.id ? 'true' : 'false');
    });

    this.drawLabels(e, at);
    this.drawSubLabels(e, at);
    this.drawSpine(e);
    this.drawThreads(e);
  };

  CourseMap.prototype.nodeBox = function (n, e, outline) {
    var data = this.data;
    if (n.slot == null && n.slotW) n.slot = n.slotW;
    if (n.slot == null) {
      var best = Infinity;
      data.nodes.forEach(function (m) {
        if (m === n) return;
        best = Math.min(best, Math.max(Math.abs(wx(m.x) - wx(n.x)), 2.2 * Math.abs(wy(m.y) - wy(n.y))));
      });
      n.slot = isFinite(best) ? best : 300;
    }
    var w = Math.max(62, Math.min(176, Math.round((n.slot * e - 14) / 4) * 4));
    if (n.role === 'legend') w = Math.max(150, Math.min(210, Math.round(e * 300)));
    if (n.role === 'keystone') w = Math.max(w, 128);
    var full = w >= 132;
    if (!full && n.role !== 'legend') w = Math.max(w, 92);
    var rows = [];
    var big = n.role === 'keystone' ? 1.12 : 1;
    var fsT = (full ? 13 : 11) * big, pad = full ? 8 : 5;
    var inner = w - 2 * pad;
    if (n.role === 'legend') rows.push({ t: 'START HERE', c: 'cm-n-kicker', fs: 10, wt: 700 });
    rows.push({ t: n.label, c: 'cm-n-ch', fs: (full ? 11.5 : 10.5) * big, wt: 700 });
    wrap(full ? n.title : n.short, fsT, inner, 500).forEach(function (l) { rows.push({ t: l, c: 'cm-n-title', fs: fsT, wt: 500 }); });
    if (n.tag && full) wrap(n.tag, 11, inner - 4, 400).forEach(function (l) { rows.push({ t: l, c: 'cm-n-tag', fs: 11, wt: 400 }); });
    if (n.exam) rows.push({ t: 'on ' + n.exam, c: 'cm-n-exam', fs: 10, wt: 600 });
    var mw = 0; rows.forEach(function (r) { mw = Math.max(mw, tw(r.t, r.fs, r.wt)); });
    w = Math.max(w, Math.ceil(mw + 2 * pad));
    var h = pad * 2 - 2;
    rows.forEach(function (r) { h += r.fs * 1.25; });
    var ol = [], ow = Math.max(w, 150);
    if (outline && n.outline && n.outline.length) n.outline.forEach(function (o, i) { ol.push(wrap(CIRC[i] + ' ' + o, 10.5, ow - 26, 400)); });
    return { w: w, h: h, rows: rows, pad: pad, full: full, ol: ol, ow: ow,
             sig: w + ':' + h + ':' + rows.length + ':' + ol.length + ':' + full };
  };

  CourseMap.prototype.drawNode = function (g, n, b) {
    var self = this, data = this.data, isNext = data.next && data.next.ids.indexOf(n.id) >= 0;
    g.selectAll('*').remove();
    var top = -b.h / 2, x0 = -b.w / 2;
    g.append('rect').attr('class', 'cm-box').attr('x', x0).attr('y', top).attr('width', b.w).attr('height', b.h).attr('rx', 7);
    var y = top + b.pad - 1;
    b.rows.forEach(function (r) {
      y += r.fs * 1.25;
      g.append('text').attr('class', r.c).attr('x', 0).attr('y', y - r.fs * 0.28).attr('text-anchor', 'middle')
        .attr('font-size', r.fs).attr('font-weight', r.wt).text(r.t);
    });
    if (n.role === 'legend' && data.legend) {  // the hook: a question-mark tab on the title card
      var L = data.legend;
      var q = g.append('g').attr('class', 'cm-qtab-g').attr('transform', 'translate(' + (b.w / 2 - 12) + ',' + (top - 1) + ')')
        .attr('tabindex', 0).attr('role', 'button').attr('aria-label', 'The opening question: ' + L.hook);
      q.append('rect').attr('x', -10).attr('y', -10).attr('width', 20).attr('height', 18).attr('rx', 4);
      q.append('text').attr('x', 0).attr('y', 4).attr('text-anchor', 'middle').attr('font-size', 13).attr('font-weight', 700).text('?');
      var tipH = esc(L.hook) + '<br><i>' + esc(L.hookClose) + '</i>';
      q.on('mouseenter', function () { self.showTip(this, tipH); }).on('mouseleave', function () { self.hideTip(); })
       .on('focus', function () { self.showTip(this, tipH); }).on('blur', function () { self.hideTip(); })
       .on('click', function (ev) { ev.stopPropagation(); self.showTip(this, tipH, true); });
    }
    if (isNext) {
      g.append('rect').attr('class', 'cm-next').attr('x', x0 - 4).attr('y', top - 4).attr('width', b.w + 8).attr('height', b.h + 8).attr('rx', 10);
      g.append('text').attr('class', 'cm-next-t').attr('x', x0 - 2).attr('y', top - 8).attr('font-size', 10.5).text(data.next.text);
    }
    if (b.ol.length) {
      var oy = top + b.h + 6, ox = -b.ow / 2;
      if (n.olSide === 'left') { ox = -b.w / 2 - 8 - b.ow; oy = top; }
      if (n.olSide === 'right') { ox = b.w / 2 + 8; oy = top; }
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
    data.regions.forEach(function (r) { items.push({ key: r.id, kind: 'region', r: r, x: wx(r.x), y: wy(r.y) }); });
    items.push({ key: 'deck', kind: 'deck', x: wx(48.5), y: wy(31.7) });
    if (data.buyersNote) items.push({ key: 'note', kind: 'note', text: data.buyersNote, x: wx(6.4), y: wy(94.2), anchor: 'start' });
    if (e >= 0.5) data.exams.forEach(function (x) { items.push({ key: x.id, kind: 'exam', x0: x, x: wx(x.x), y: wy(x.y), anchor: x.anchor }); });

    var bucket = Math.round(e * 20);
    var sel = this.gLabels.selectAll('g.cm-lab').data(items, function (d) { return d.key; }).join(function (en) {
      return en.append('g').attr('class', function (d) { return 'cm-lab cm-lab-' + d.kind; });
    });
    sel.each(function (d) {
      if (d.kind === 'region' && this.__b !== bucket) { this.__b = null; d3.select(this).selectAll('*').remove(); }
      if (this.__b == null) { this.__b = bucket; self.drawLabel(d3.select(this), d, e); }
    });
    sel.attr('transform', function (d) { return at(d.x, d.y); });
  };

  CourseMap.prototype.drawLabel = function (g, d, e) {
    var self = this;
    function box(w, h, cls, x0, rx) { return g.append('rect').attr('class', cls).attr('x', x0).attr('y', -h / 2).attr('width', w).attr('height', h).attr('rx', rx == null ? 6 : rx); }
    function x0for(w) { return d.anchor === 'start' ? 0 : d.anchor === 'end' ? -w : -w / 2; }
    function clickable(fn, label) {
      g.attr('tabindex', 0).attr('role', 'button').attr('aria-label', label).style('cursor', 'pointer')
        .on('click', function (ev) { ev.stopPropagation(); fn.call(this, ev); })
        .on('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fn.call(this, ev); } });
    }
    if (d.kind === 'region') {
      var r = d.r, room = r.room * UX * e - 20;
      var small = e < 0.75 && r.short;
      var lines = wrap(CIRC[r.n - 1] + ' ' + (small ? r.short : r.label), 14, Math.max(small ? 60 : 150, room), 600);
      var w1 = 0; lines.forEach(function (l) { w1 = Math.max(w1, tw(l, 14, 600)); });
      var t2 = r.exam, w2 = small ? 0 : tw(t2, 11, 400), w = Math.max(w1, w2) + 16;
      var hgt = (w2 ? 22 : 8) + lines.length * 17, y0 = -hgt / 2;
      g.classed('cm-t-' + r.id, true);
      box(w, hgt, 'cm-reg-bg', -w / 2, Math.min(14, hgt / 2));
      lines.forEach(function (l, i) { g.append('text').attr('class', 'cm-reg-t').attr('x', -w / 2 + 8).attr('y', y0 + 16 + i * 17).attr('font-size', 14).attr('font-weight', 600).text(l); });
      if (w2) g.append('text').attr('class', 'cm-reg-x').attr('x', 0).attr('y', y0 + hgt - 7).attr('text-anchor', 'middle').attr('font-size', 11).text(t2);
      g.selectAll('text').style('pointer-events', 'none');
      clickable(function () { self.closePop(); self.go(r.view); }, 'Zoom into question ' + r.n + ': ' + r.label);
    } else if (d.kind === 'deck') {
      g.append('text').attr('class', 'cm-deck-t').attr('x', 0).attr('y', 5).attr('text-anchor', 'middle').attr('font-size', 15).attr('font-weight', 600).text('price');
      g.append('path').attr('class', 'cm-deck-u').attr('d', 'M-20,9 H20');
    } else if (d.kind === 'note') {
      g.append('text').attr('class', 'cm-note-t').attr('x', 0).attr('y', 4).attr('font-size', 11).text(d.text);
    } else if (d.kind === 'exam') {
      var x = d.x0, ds = x.rows.map(function (r) { return r.day.replace(/^\w+\s/, ''); });
      var date = ds.length ? ds[0] : '';
      for (var di = 1; di < ds.length; di++) { var a = ds[di].split(' '), b0 = ds[0].split(' '); if (ds.indexOf(ds[di]) === di) date += ' & ' + (a[0] === b0[0] ? a[1] : ds[di]); }
      var et = x.label + (date ? ' · ' + date : ''), ew = tw(et, 11, 700) + 26;
      var ex0 = x0for(ew);
      box(ew, 22, 'cm-exam', ex0, 11);
      g.append('path').attr('class', 'cm-exam-flag').attr('d', 'M' + (ex0 + 9) + ',-6 v12 M' + (ex0 + 9) + ',-6 l7,3 l-7,3');
      g.append('text').attr('class', 'cm-exam-t').attr('x', ex0 + 19).attr('y', 4).attr('font-size', 11).attr('font-weight', 700).text(et);
      clickable(function () { self.openHTML(this, examHTML(x), 'exam:' + x.id); }, x.title + ', covers ' + x.covers);
    }
  };

  CourseMap.prototype.drawSubLabels = function (e, at) {
    var items = SUBLABELS.filter(function (l) { return e >= l.min; });
    var sel = this.gSubLab.selectAll('g.cm-sl').data(items, function (l) { return l.t + l.x; }).join(function (en) {
      var g = en.append('g').attr('class', 'cm-sl');
      g.append('text');
      return g;
    });
    sel.attr('transform', function (l) { return at(l.x, l.y); });
    sel.select('text').attr('class', function (l) { return l.c; })
      .attr('text-anchor', function (l) { return l.a || 'middle'; })
      .attr('dominant-baseline', function (l) { return l.dy != null ? (l.dy > 0.5 ? 'hanging' : l.dy < -0.5 ? 'auto' : 'central') : 'central'; })
      .attr('font-size', function (l) { return /cap/.test(l.c) ? 10 : /box/.test(l.c) ? 11.5 : 10.5; })
      .text(function (l) { return l.t; });
  };

  /* ---------- spine and threads (world paths, hairline strokes) ---------- */
  CourseMap.prototype.drawSpine = function (e) {
    var data = this.data, B = data.byId, via = data.spineVia || {}, d = '';
    var line = d3.line().curve(d3.curveCatmullRom.alpha(0.5));
    for (var i = 0; i < data.spine.length - 1; i++) {
      var a = B[data.spine[i]], b = B[data.spine[i + 1]];
      var pts = [[a.cx, a.wy]].concat((via[a.id + '>' + b.id] || []).map(function (p) { return [wx(p[0]), wy(p[1])]; })).concat([[b.cx, b.wy]]);
      d += line(pts) + ' ';
    }
    this.gSpine.selectAll('path').data([d]).join('path').attr('class', 'cm-spine-p').attr('d', function (x) { return x; })
      .attr('stroke-dasharray', (1 / e) + ' ' + (7 / e)).attr('stroke-width', 2.4 / e);
  };

  function P(x, y) { return x.toFixed(1) + ',' + y.toFixed(1); }
  CourseMap.prototype.drawThreads = function (e) {
    var self = this, data = this.data, B = data.byId;
    if (!this.threadsOn) { this.gThreads.selectAll('*').remove(); return; }
    function curve(a, b, bow) {
      var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = dy / L, ny = -dx / L; if (ny > 0) { nx = -nx; ny = -ny; }
      return 'M' + P(a[0], a[1]) + ' Q' + P(mx + nx * L * bow, my + ny * L * bow) + ' ' + P(b[0], b[1]);
    }
    var paths = data.threads.map(function (th, i) {
      var bow = 0.12 + 0.05 * (i % 4), pairs = th.pairs ? th.pairs.slice() : [];
      if (!th.pairs) for (var j = 0; j < th.path.length - 1; j++) pairs.push([th.path[j], th.path[j + 1]]);
      return { th: th, d: pairs.map(function (p) { var A = B[p[0]], Z = B[p[1]]; return curve([A.cx, A.wy], [Z.cx, Z.wy], bow); }).join(' ') };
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
  function threadIds(th) {
    var ids = [];
    (th.pairs || [th.path]).forEach(function (p) { p.forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); });
    return ids;
  }
  function chainText(B, th) {
    return th.pairs ? th.pairs.map(function (p) { return B[p[0]].label + ' → ' + B[p[1]].label.replace('Ch. ', ''); }).join('; ')
                    : th.path.map(function (id) { return B[id].label; }).join(' → ');
  }

  CourseMap.prototype.focusThread = function (id) {
    var th = id && this.data.threads.filter(function (t) { return t.id === id; })[0];
    this.root.classList.toggle('cm-focus', !!th);
    var on = th ? threadIds(th) : [];
    this.gNodes.selectAll('g.cm-node').classed('is-lit', function (n) { return on.indexOf(n.id) >= 0; });
    this.gThreads.selectAll('g.cm-thread').classed('is-lit', function (p) { return th && p.th.id === id; });
    this.legendEl.querySelectorAll('[data-thread]').forEach(function (li) { li.classList.toggle('is-lit', li.dataset.thread === id); });
  };

  CourseMap.prototype.renderLegend = function () {
    var self = this, data = this.data;
    if (!this.threadsOn) { this.legendEl.innerHTML = ''; return; }
    this.legendEl.innerHTML = '<ul>' + data.threads.map(function (th) {
      return '<li tabindex="0" data-thread="' + th.id + '"><svg width="34" height="10" aria-hidden="true"><path d="M1,5 H33" stroke="' + th.color + '" stroke-width="2.6" stroke-dasharray="' + th.dash + '"/></svg>' +
        '<span>' + esc(th.label) + '</span> <span class="cm-chain-t">' + esc(chainText(data.byId, th)) + '</span></li>';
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

  /* ---------- narrow screens: a list in teaching order, grouped by question ---------- */
  CourseMap.prototype.buildList = function () {
    this.listBuilt = true;
    var data = this.data, B = data.byId, h = '';
    h += '<svg class="cm-mini" viewBox="96 150 2208 1270" aria-hidden="true"></svg>';
    h += '<details class="cm-li cm-li-start"><summary><span class="cm-li-ch">Start here</span> Ch. 0: Introduction</summary><div class="cm-li-b">' + chapterHTML(data, B.ch0, { noHead: true }) + '</div></details>';
    data.regions.slice().sort(function (a, b) { return a.n - b.n; }).forEach(function (r) {
      h += '<section class="cm-li-reg cm-t-' + r.id + '"><h4>' + CIRC[r.n - 1] + ' ' + esc(r.label) + '</h4><p class="cm-li-exam">' + esc(r.exam) + '</p>';
      data.spine.forEach(function (id) {
        var n = B[id]; if (n.region !== r.id) return;
        var nx = data.next && data.next.ids.indexOf(id) >= 0;
        h += '<details class="cm-li' + (nx ? ' cm-li-next' : '') + '"><summary><span class="cm-li-ch">' + esc(n.label) + '</span> ' + esc(n.title) +
          (n.exam ? ' <span class="cm-li-tag">on ' + esc(n.exam) + '</span>' : '') +
          (nx ? ' <span class="cm-li-tag cm-li-nexttag">' + esc(data.next.text) + '</span>' : '') + '</summary><div class="cm-li-b">' + chapterHTML(data, n, { noHead: true }) + '</div></details>';
      });
      data.exams.forEach(function (x) { if (x.region === r.id) h += '<div class="cm-li-examrow">' + examHTML(x) + '</div>'; });
      h += '</section>';
    });
    if (data.buyersNote) h += '<p class="cm-li-note">' + esc(data.buyersNote) + '</p>';
    h += '<details class="cm-li"><summary>Connections between chapters</summary><div class="cm-li-b"><ul class="cm-li-threads">' + data.threads.map(function (th) {
      return '<li><b>' + esc(th.label) + '</b><br>' + esc(chainText(B, th)) + '</li>';
    }).join('') + '</ul></div></details>';
    this.listEl.innerHTML = h;
    var mini = d3.select(this.listEl).select('svg.cm-mini');
    drawBridge(mini.append('g'), true);
    mini.append('text').attr('class', 'cm-mini-p').attr('x', wx(48.5)).attr('y', wy(35)).attr('text-anchor', 'middle').attr('font-size', 70).text('price');
    [['R1', 19, 50], ['R2', 19, 76], ['R4', 48.5, 54], ['R5', 48.5, 78], ['R3', 79.5, 62]].forEach(function (a) {
      mini.append('text').attr('class', 'cm-mini-n cm-t-' + a[0]).attr('x', wx(a[1])).attr('y', wy(a[2])).attr('text-anchor', 'middle').attr('font-size', 150).text(CIRC[+a[0].slice(1) - 1]);
    });
    [['Buyers', 19], ['Sellers', 79.5]].forEach(function (a) {
      mini.append('text').attr('class', 'cm-mini-l').attr('x', wx(a[1])).attr('y', wy(88)).attr('text-anchor', 'middle').attr('font-size', 80).text(a[0]);
    });
  };

  function init() {
    if (!window.d3) return;
    document.querySelectorAll('[data-cmap]').forEach(function (el) { if (!el.__cmap) el.__cmap = new CourseMap(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
