/* Course map for the ECON 395 course page (Spring 2027).
 *
 * Draws the course as Peter's own drawing at the end of Ch. 2, "Structure of Rest of Class":
 * three stacked boxes (1: sequential -> simultaneous games, the baseline game; 2: building markets with
 * less information; 3: understanding group interactions), with Chs. 0 and 2 and the six "dials" of Ch. 2
 * on a left rail. Chapters stay in the box their content belongs to and carry their 2027 exam as a badge.
 * Spec: Cave/ECON 395/Course Map/ECON395_Course_Map_Build_Spec.md
 *
 * Data:  econ395-map.json  (nodes, boxes, exams, threads, dials; positions on one 100 x 100 grid)
 *        schedule.yml       (emitted into the page as JSON by _templates/mapdata.ejs):
 *                           links, exam dates, practice exams and the "next class" marker.
 * Needs: d3 v7 (map/d3.v7.min.js). Engine shared with the ECON 212 map (econ212/map/course-map.js).
 *
 * Text and node boxes keep a constant on-screen size (drawn in screen px inside a group scaled by 1/eff);
 * the drawing itself (frames, moves line, arrows) zooms with the camera.
 */
(function () {
  'use strict';

  // One picture, 1600 x 1300 world units: 16 per grid unit across, 13 down (tall boxes leave room for the
  // outlines in the zoomed views). The stage is at most 82% of the window high; the camera fits the picture in it.
  var VBW = 1600, YS = 13, ASPECT = 1.25;
  var CIRC = '①②③④⑤⑥⑦⑧⑨';
  var CIRC_AZ = { A: 'Ⓐ', B: 'Ⓑ', C: 'Ⓒ', D: 'Ⓓ' };
  var KINDS = ['lecture-notes', 'handouts', 'class-notes'];
  var KIND_NAME = { 'lecture-notes': 'Lecture notes', 'handouts': 'Handouts', 'class-notes': 'Class notes', 'practice-exams': 'Practice exams' };
  var JSON_KIND = { lecture: 'lecture-notes', handouts: 'handouts' };
  var EXAM_REGION = { E1: 'B1', E2: 'B2', E3: 'B3', F: 'F' };
  var VIEWS = {
    overview: { r: [0, 0, 100, 101], label: 'Whole course' },
    B1:       { r: [20, 1, 98, 40],  label: '① Sequential → simultaneous' },
    B2:       { r: [20, 38, 98, 71], label: '② Less information' },
    B3:       { r: [20, 69.5, 98, 100.5], label: '③ Group interactions' }
  };

  function wx(x) { return x * 16; }
  function wy(y) { return y * YS; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function base(h) { return decodeURIComponent(String(h).split('/').pop()); }
  function mark(n, i) { return n.olMarks ? CIRC_AZ[n.olMarks[i]] : CIRC[i]; }
  // his red pen: "(and why they fail)"
  function redPen(s) { return esc(s).replace('(and why they fail)', '<span class="cm-redpen">(and why they fail)</span>'); }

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
      r.chapters = r.type === 'class' ? chaptersOf(r.topic) : [];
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
    data.examById = {};
    data.exams.forEach(function (x) {
      data.examById[x.id] = x;
      x.rows = rows.filter(function (r) { return r.type === 'exam' && new RegExp(x.match, 'i').test(r.topic || ''); });
      x.practice = [];
      x.rows.forEach(function (r) { (r.materials || []).forEach(function (m) { if (m.kind === 'practice-exams') x.practice.push(m); }); });
      x.title = x.rows.length ? x.rows[0].topic.replace(/\s+—\s+/, ': ') : x.label;
    });
    var t = todayISO();
    var next = rows.filter(function (r) { return r.type === 'class' && r.iso >= t && r.chapters.length; })[0];
    data.next = next ? { ids: next.chapters, text: next.iso === t ? 'Today' : 'Next class: ' + next.day } : null;
    data.byId = byId;
  }

  /* ---------- HTML for popovers and the mobile list ---------- */
  function linksHTML(n) {
    var h = '', any = false;
    KINDS.forEach(function (k) {
      var list = n.mat[k];
      if (!list || !list.length) return;
      any = true;
      h += '<div class="cm-lg"><div class="cm-lg-h">' + KIND_NAME[k] + '</div><ul>' + list.map(function (m) {
        return '<li><a href="' + esc(m.href) + '">' + esc(m.label) + '</a></li>';
      }).join('') + '</ul></div>';
    });
    if (!any && n.role !== 'dashed') h += '<p class="cm-empty">Nothing posted yet.</p>';
    if (n.note) h += '<p class="cm-note">' + esc(n.note) + '</p>';
    return h;
  }
  function chapterHTML(data, n, opts) {
    var reg = n.region ? data.byId[n.region] : null, x = n.exam ? data.examById[n.exam] : null, h = '';
    if (!opts || !opts.noHead) {
      h += '<div class="cm-pop-h"><span class="cm-pop-ch">' + esc(n.label) + '</span>' + (n.title ? ' ' + esc(n.title) : '') +
           (n.subtitle ? ' <span class="cm-sub">(' + redPen(n.subtitle) + ')</span>' : '') + '</div>';
      var bits = [];
      if (reg) bits.push('<span class="cm-t-' + reg.id + ' cm-pop-reg">' + CIRC[reg.n - 1] + ' ' + esc(reg.label) + '</span>');
      if (x) bits.push('<span class="cm-pop-exam cm-x-' + x.id + '">' + esc(x.title) + '</span>');
      if (n.tag) bits.push('<span class="cm-pop-tag">' + esc(n.tag) + '</span>');
      if (bits.length) h += '<div class="cm-pop-meta">' + bits.join(' · ') + '</div>';
    }
    if (data.next && data.next.ids.indexOf(n.id) >= 0) h += '<div class="cm-next-note">' + esc(data.next.text) + '</div>';
    if (n.fits) h += '<p class="cm-fits">' + esc(n.fits) + '</p>';
    if (n.outline && n.outline.length) h += '<ol class="cm-ol">' + n.outline.map(function (o, i) { return '<li><span class="cm-cn">' + mark(n, i) + '</span> ' + esc(o) + '</li>'; }).join('') + '</ol>';
    if (n.id === 'ch2' && !(opts && opts.noHead)) h += '<p><button type="button" class="cm-btn" data-go="overview">See the structure of the rest of class</button></p>';
    return h + linksHTML(n);
  }
  function examHTML(x) {
    var h = '<div class="cm-pop-h">' + esc(x.title) + '</div>';
    h += '<p class="cm-fits">Covers ' + esc(x.covers) + '.</p>';
    if (x.rows.length) h += '<p class="cm-when">' + x.rows.map(function (r) { return esc(r.day); }).join('<br>') + '</p>';
    if (x.practice.length) h += '<div class="cm-lg"><div class="cm-lg-h">Practice exams</div><ul>' + x.practice.map(function (m) { return '<li><a href="' + esc(m.href) + '">' + esc(m.label) + '</a></li>'; }).join('') + '</ul></div>';
    return h;
  }
  function dialHTML(data, d) {
    var B = data.byId;
    var h = '<b>' + esc(d.label) + '</b><br><span class="cm-dial-ends">' + d.ends.map(esc).join(' · ') + '</span>';
    h += '<br>Box ①: ' + esc(d.baseline);
    if (d.turnedBy.length) h += '<br>Turned by ' + d.turnedBy.map(function (id) { return esc(B[id].label); }).join(', ');
    return h;
  }

  /* ---------- the drawing (world units) ---------- */
  // a hand-drawn-looking rounded frame: corners slightly uneven, like the frames in his notes
  function framePath(f, seed) {
    var x0 = wx(f[0]), y0 = wy(f[1]), x1 = wx(f[2]), y1 = wy(f[3]), r = 34, j = function (i) { return 5 * Math.sin(seed * 3.1 + i * 1.9); };
    return 'M' + (x0 + r) + ',' + (y0 + j(1)) + ' L' + (x1 - r) + ',' + (y0 + j(2)) + ' Q' + (x1 + j(3)) + ',' + (y0 + j(4)) + ' ' + (x1 + j(5)) + ',' + (y0 + r) +
      ' L' + (x1 + j(6)) + ',' + (y1 - r) + ' Q' + (x1 + j(7)) + ',' + (y1 + j(8)) + ' ' + (x1 - r) + ',' + (y1 + j(9)) +
      ' L' + (x0 + r) + ',' + (y1 + j(10)) + ' Q' + (x0 + j(11)) + ',' + (y1 + j(12)) + ' ' + (x0 + j(13)) + ',' + (y1 - r) +
      ' L' + (x0 + j(14)) + ',' + (y0 + r) + ' Q' + (x0 + j(15)) + ',' + (y0 + j(16)) + ' ' + (x0 + r) + ',' + (y0 + j(1)) + ' Z';
  }
  function drawFrames(g, data, onClick) {
    data.regions.forEach(function (r, i) {
      var p = g.append('path').attr('class', 'cm-frame cm-t-' + r.id).attr('d', framePath(r.frame, i + 1));
      if (onClick) p.style('cursor', 'zoom-in').on('click', function () { onClick(r.id); });
    });
  }
  function drawBox1(g) {
    // the moves line from Ch. 2: solid dots at the ends, dotted in the middle
    var y = wy(13.5);
    g.append('path').attr('class', 'cm-moves').attr('d', 'M' + wx(26) + ',' + y + ' L' + wx(92) + ',' + y);
    [26, 92].forEach(function (x) { g.append('circle').attr('class', 'cm-moves-dot').attr('cx', wx(x)).attr('cy', y).attr('r', 7); });
    // his arrow: Sequential games -> Simultaneous games, arched over the row
    g.append('path').attr('class', 'cm-arc').attr('marker-end', 'url(#cm-arrow)')
      .attr('d', 'M' + wx(36.5) + ',' + wy(9.3) + ' Q' + wx(59) + ',' + wy(4.6) + ' ' + wx(81) + ',' + wy(9.1));
    // the brace down to the baseline
    var bx0 = wx(44), bx1 = wx(74), by = wy(20.2), mid = wx(59);
    g.append('path').attr('class', 'cm-brace').attr('d',
      'M' + bx0 + ',' + by + ' q0,10 12,10 L' + (mid - 12) + ',' + (by + 10) + ' q12,0 12,10 q0,-10 12,-10 L' + (bx1 - 12) + ',' + (by + 10) + ' q12,0 12,-10');
    // Ch. 7 hangs below the simultaneous end on a short stem
    g.append('path').attr('class', 'cm-stem').attr('d', 'M' + wx(88) + ',' + wy(19.6) + ' L' + wx(88) + ',' + wy(31.5));
  }
  function drawSideArrows(g, data) {
    data.regions.forEach(function (r) {
      if (!r.arrowTo) return;
      var x0 = wx(r.lab.x - 3.5), y0 = wy(r.lab.y + 1.2), x1 = wx(r.arrowTo[0]), y1 = wy(r.arrowTo[1]);
      g.append('path').attr('class', 'cm-sidearrow cm-t-' + r.id).attr('marker-end', 'url(#cm-arrow)')
        .attr('d', 'M' + x0 + ',' + y0 + ' Q' + ((x0 + x1) / 2 + 8) + ',' + ((y0 + y1) / 2 - 4) + ' ' + x1 + ',' + y1);
    });
  }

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
        prepare(data, readSchedule(root.getAttribute('data-cmap-schedule') || 'cmap-schedule'));
        self.build();
      })
      .catch(function (e) { root.innerHTML = '<p class="cm-empty">The course map could not load.</p>'; if (window.console) console.error(e); });
  }

  CourseMap.prototype.build = function () {
    var self = this, root = this.root, data = this.data;
    root.innerHTML = '';
    root.classList.add('cmap-ready');
    var bar = document.createElement('div'); bar.className = 'cm-bar';
    bar.innerHTML =
      '<div class="cm-views" role="group" aria-label="Zoom the map">' +
        Object.keys(VIEWS).map(function (v) { return '<button type="button" data-view="' + v + '"' + (v !== 'overview' ? ' class="cm-t-' + v + '"' : '') + '>' + VIEWS[v].label + '</button>'; }).join('') + '</div>' +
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
    this.pop.addEventListener('click', function (e) {
      var b = e.target.closest('[data-go]'); if (!b) return;
      self.closePop(); self.go(b.dataset.go);
    });

    var svg = this.svg = d3.select(this.stage).append('svg').attr('class', 'cm-svg')
      .attr('role', 'img').attr('aria-label', 'Course map: ' + data.course.title);
    svg.append('defs').html(
      '<marker id="cm-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="cm-arrowhead"/></marker>');
    var bg = svg.append('rect').attr('class', 'cm-bg').attr('x', -4000).attr('y', -4000).attr('width', 12000).attr('height', 12000);
    var cam = this.cam = svg.append('g').attr('class', 'cm-cam');
    this.gTerrain = cam.append('g');
    drawFrames(this.gTerrain.append('g'), data, function (id) { self.closePop(); self.go(id); });
    drawBox1(this.gTerrain.append('g'));
    drawSideArrows(this.gTerrain.append('g'), data);
    this.gSpine = cam.append('g').attr('class', 'cm-spine');
    this.gThreads = cam.append('g').attr('class', 'cm-threads');
    this.gLabels = cam.append('g');
    this.gNodes = cam.append('g');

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
    var sh = this.full ? Math.max(300, this.stage.clientHeight) : Math.max(300, Math.round(Math.min(sw / ASPECT, 0.82 * window.innerHeight)));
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
    this.root.querySelectorAll('.cm-bar [data-view]').forEach(function (b) { b.classList.toggle('is-on', b.dataset.view === v); });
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

  /* Each label or node is a <g> at its world anchor, scaled by 1/eff so its inside is in screen px. */
  CourseMap.prototype.layout = function () {
    if (!this.data || !this.t || this.root.classList.contains('cm-is-list')) return;
    var self = this, data = this.data, e = this.eff(), k = this.t.k;
    var outline = e >= 0.85 && (this.view !== 'overview' || k >= (this.viewK || 1) * 1.3);
    this.outline = outline;
    this.root.classList.toggle('cm-zoomed', outline);
    this.root.classList.toggle('cm-small', e < 0.56);
    function at(x, y) { return 'translate(' + x + ',' + y + ') scale(' + (1 / e) + ')'; }

    data.nodes.forEach(function (n) { n.wx = wx(n.x); n.wy = wy(n.y); n.cx = n.wx; });

    var sel = this.gNodes.selectAll('g.cm-node').data(data.nodes, function (d) { return d.id; }).join(function (en) {
      return en.append('g')
        .attr('class', function (d) { return 'cm-node cm-t-' + (d.region || 'R0') + (d.role ? ' cm-role-' + d.role : ''); })
        .attr('tabindex', 0).attr('role', 'button')
        .attr('aria-label', function (d) { return d.label + (d.title ? ': ' + d.title : ''); })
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
      g.attr('transform', at(n.wx, n.wy));
      g.classed('is-sel', self.selected === n.id);
      g.attr('aria-expanded', self.selected === n.id ? 'true' : 'false');
    });

    this.drawLabels(e, at);
    this.drawSpine(e);
    this.drawThreads(e);
  };

  CourseMap.prototype.nodeBox = function (n, e, outline) {
    var data = this.data;
    if (n.slot == null) {
      var best = Infinity;
      data.nodes.forEach(function (m) {
        if (m === n) return;
        var dx = Math.abs(wx(m.x) - wx(n.x)), dy = Math.abs(wy(m.y) - wy(n.y));
        best = Math.min(best, Math.max(dx, 2.2 * dy));
      });
      n.slot = isFinite(best) ? best : 300;
    }
    var w = Math.max(62, Math.min(176, Math.round((n.slot * e - 14) / 4) * 4));
    if (n.role === 'start' || n.role === 'start2') w = Math.max(120, Math.min(172, Math.round(wx(18) * e / 4) * 4));
    var full = w >= 120;
    var rows = [];
    var fsT = full ? 13 : 11, pad = full ? 8 : 5;
    var inner = w - 2 * pad - (n.exam ? 10 : 0);
    if (n.role === 'start') rows.push({ t: 'START HERE', c: 'cm-n-kicker', fs: 10, wt: 700 });
    rows.push({ t: n.label, c: 'cm-n-ch', fs: full ? 11.5 : 10.5, wt: 700 });
    var title = full ? n.title : n.short;
    if (title) wrap(title, fsT, inner, 500).forEach(function (l) { rows.push({ t: l, c: 'cm-n-title', fs: fsT, wt: 500 }); });
    if (n.tag) rows.push({ t: n.tag, c: 'cm-n-tag', fs: 10, wt: 400 });
    if (full && n.subtitle && (outline || n.id === 'special')) wrap(n.subtitle, 10.5, inner, 400).forEach(function (l) { rows.push({ t: l, c: 'cm-n-sub', fs: 10.5, wt: 400 }); });
    if (full && n.note && outline) wrap(n.note, 10, inner + 10, 400).forEach(function (l) { rows.push({ t: l, c: 'cm-n-note', fs: 10, wt: 400 }); });
    var mw = 0; rows.forEach(function (r) { mw = Math.max(mw, tw(r.t, r.fs, r.wt)); });
    w = Math.max(w, Math.ceil(mw + 2 * pad));
    var h = pad * 2 - 2;
    rows.forEach(function (r) { h += r.fs * 1.25; });
    var ol = [], ow = Math.max(w, 170);
    if (outline && n.region && !n.noInlineOutline && n.outline && n.outline.length) {
      n.outline.forEach(function (o, i) { ol.push(wrap(mark(n, i) + ' ' + o, 10.5, ow - 12, 400)); });
    }
    return { w: w, h: h, rows: rows, pad: pad, full: full, ol: ol, ow: ow,
             sig: w + ':' + h + ':' + rows.length + ':' + ol.length + ':' + full };
  };

  CourseMap.prototype.drawNode = function (g, n, b) {
    g.selectAll('*').remove();
    var data = this.data, isNext = data.next && data.next.ids.indexOf(n.id) >= 0;
    var top = -b.h / 2, x0 = -b.w / 2;
    g.append('rect').attr('class', 'cm-box').attr('x', x0).attr('y', top).attr('width', b.w).attr('height', b.h).attr('rx', 7);
    var y = top + b.pad - 1, red = false;
    b.rows.forEach(function (r) {
      y += r.fs * 1.25;
      var t = g.append('text').attr('class', r.c).attr('x', 0).attr('y', y - r.fs * 0.28).attr('text-anchor', 'middle')
        .attr('font-size', r.fs).attr('font-weight', r.wt);
      var i = r.t.indexOf('(and why');
      if (r.c === 'cm-n-sub' && i >= 0) { t.append('tspan').text(r.t.slice(0, i)); t.append('tspan').attr('class', 'cm-redpen').text(r.t.slice(i)); red = r.t.indexOf(')', i) < 0; }
      else if (r.c === 'cm-n-sub' && red) { t.append('tspan').attr('class', 'cm-redpen').text(r.t); red = r.t.indexOf(')') < 0; }
      else t.text(r.t);
    });
    if (isNext) {
      g.append('rect').attr('class', 'cm-next').attr('x', x0 - 4).attr('y', top - 4).attr('width', b.w + 8).attr('height', b.h + 8).attr('rx', 10);
      g.append('text').attr('class', 'cm-next-t').attr('x', x0 - 2).attr('y', top - 8).attr('font-size', 10.5).text(data.next.text);
    }
    if (n.exam) {  // 2027 exam badge, top-right corner
      var bx = g.append('g').attr('class', 'cm-badge cm-x-' + n.exam).attr('transform', 'translate(' + (b.w / 2 - 2) + ',' + (top + 2) + ')');
      bx.append('circle').attr('r', 10.5);
      bx.append('text').attr('text-anchor', 'middle').attr('y', 3.6).attr('font-size', 9.5).attr('font-weight', 700).text(n.exam);
    }
    if (b.ol.length) {
      var lines = 0; b.ol.forEach(function (o) { lines += o.length; });
      var oh = lines * 13.5 + b.ol.length * 3 + 8;
      var ox = -b.ow / 2, oy = top + b.h + 6;
      if (n.olSide === 'right') { ox = b.w / 2 + 8; oy = top; }
      if (n.olSide === 'left') { ox = -b.w / 2 - 8 - b.ow; oy = top; }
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
    data.regions.forEach(function (r) { items.push({ key: r.id, kind: 'region', r: r, x: wx(r.lab.x), y: wy(r.lab.y), anchor: r.lab.anchor }); });
    var B1 = data.regions[0];
    items.push({ key: 'base', kind: 'caption', text: B1.caption, x: wx(59), y: wy(23.6) });
    [['seq', 'sequential', 30], ['both', 'some of both', 59], ['sim', 'simultaneous', 88]].forEach(function (c) {
      items.push({ key: c[0], kind: 'end', text: c[1], x: wx(c[2]), y: wy(18.2) });
    });
    items.push({ key: 'twoseven', kind: 'tag', text: '2 → 7', x: wx(23.8), y: wy(36.3), anchor: 'start' });
    data.exams.forEach(function (x) { items.push({ key: x.id, kind: 'exam', x0: x, x: wx(x.x), y: wy(x.y), anchor: x.anchor }); });
    items.push({ key: 'dials', kind: 'dials', x: wx(1.5), y: wy(35), anchor: 'start' });

    var bucket = Math.round(e * 20);
    var sel = this.gLabels.selectAll('g.cm-lab').data(items, function (d) { return d.key; }).join(function (en) {
      return en.append('g').attr('class', function (d) { return 'cm-lab cm-lab-' + d.kind; });
    });
    sel.each(function (d) {
      var key = bucket + ':' + self.outline;
      if (this.__b !== key) { this.__b = key; d3.select(this).selectAll('*').remove(); self.drawLabel(d3.select(this), d, e); }
    });
    sel.attr('transform', function (d) { return at(d.x, d.y); });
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
      var r = d.r, fs = e < 0.56 ? 12.5 : 14;
      var t = CIRC[r.n - 1] + ' ' + (e < 0.5 ? r.short : r.label), w = tw(t, fs, 600) + 18, x0 = x0for(w);
      g.classed('cm-t-' + r.id, true);
      box(w, fs + 12, 'cm-reg-bg', x0, (fs + 12) / 2);
      g.append('text').attr('class', 'cm-reg-t').attr('x', x0 + 9).attr('y', fs * 0.36).attr('font-size', fs).attr('font-weight', 600).text(t);
      clickable(function () { self.closePop(); self.go(r.id); }, 'Zoom to box ' + r.n + ': ' + r.label);
    } else if (d.kind === 'caption') {
      var lines = wrap(d.text, 11, Math.max(260, wx(44) * e), 400);
      lines.forEach(function (l, i) { g.append('text').attr('class', 'cm-cap-t').attr('x', 0).attr('y', 4 + i * 14).attr('text-anchor', 'middle').attr('font-size', 11).text(l); });
    } else if (d.kind === 'end') {
      g.append('text').attr('class', 'cm-end-t').attr('x', 0).attr('y', 4).attr('text-anchor', 'middle').attr('font-size', 10.5).text(d.text);
    } else if (d.kind === 'tag') {
      g.append('text').attr('class', 'cm-tag-t').attr('x', 0).attr('y', 4).attr('font-size', 12).attr('font-weight', 600).text(d.text)
        .append('title').text('Box 1 covers Chapters 2 through 7');
    } else if (d.kind === 'exam') {
      var x = d.x0, ds = x.rows.map(function (r) { return r.day.replace(/^\w+\s/, ''); });
      var et = x.label + (ds.length ? ' · ' + ds[0] : ''), ew = tw(et, 11, 700) + 26, ex0 = x0for(ew);
      g.classed('cm-x-' + x.id, true);
      box(ew, 22, 'cm-exam', ex0, 11);
      g.append('path').attr('class', 'cm-exam-flag').attr('d', 'M' + (ex0 + 9) + ',-6 v12 M' + (ex0 + 9) + ',-6 l7,3 l-7,3');
      g.append('text').attr('class', 'cm-exam-t').attr('x', ex0 + 19).attr('y', 4).attr('font-size', 11).attr('font-weight', 700).text(et);
      clickable(function () { self.openHTML(this, examHTML(x), 'exam:' + x.id); }, x.title + ', covers ' + x.covers);
    } else if (d.kind === 'dials') {
      this.drawDials(g, e);
    }
  };

  /* the six ways to classify a game (Ch. 2), on the left rail; hover lights the chapters that turn each dial */
  CourseMap.prototype.drawDials = function (g, e) {
    var self = this, data = this.data, maxW = Math.max(120, wx(19.5) * e);
    var fs = maxW < 150 ? 10 : 11;
    var y = 0;
    g.append('text').attr('class', 'cm-dials-h').attr('x', 0).attr('y', y).attr('font-size', fs + 0.5).attr('font-weight', 700).text(maxW < 150 ? 'Six ways to classify' : 'Six ways to classify a game');
    y += 8;
    data.dials.forEach(function (dl, i) {
      var row = g.append('g').attr('class', 'cm-dial').attr('tabindex', 0).attr('role', 'button')
        .attr('aria-label', dl.label + ': ' + dl.ends.join(', '));
      var lines = wrap((i + 1) + '. ' + dl.label, fs, maxW, 500);
      var y0 = y;
      row.append('rect').attr('class', 'cm-dial-hit').attr('x', -3).attr('y', y0 + 1).attr('width', maxW + 6).attr('height', lines.length * (fs + 3) + 16).attr('rx', 4);
      lines.forEach(function (l) { y += fs + 3; row.append('text').attr('class', 'cm-dial-t').attr('x', 0).attr('y', y).attr('font-size', fs).attr('font-weight', 500).text(l); });
      // slider glyph: the spectrum, with box 1's baseline setting marked
      var sy = y + 8, sw = Math.min(64, maxW - 10);
      row.append('path').attr('class', 'cm-dial-track').attr('d', 'M10,' + sy + ' h' + sw + ' M10,' + (sy - 3) + ' v6 M' + (10 + sw) + ',' + (sy - 3) + ' v6');
      if (dl.range) row.append('path').attr('class', 'cm-dial-range').attr('d', 'M' + (10 + sw * dl.range[0]) + ',' + sy + ' H' + (10 + sw * dl.range[1]));
      else row.append('circle').attr('class', 'cm-dial-knob').attr('cx', 10 + sw * dl.pos).attr('cy', sy).attr('r', 3.6);
      y = sy + 9;
      var html = dialHTML(data, dl);
      row.on('mouseenter focus', function () { self.focusSet(dl.turnedBy); self.showTip(this, html); })
         .on('mouseleave blur', function () { self.focusSet(null); self.hideTip(); })
         .on('click', function (ev) { ev.stopPropagation(); self.focusSet(dl.turnedBy); self.showTip(this, html, true); });
    });
  };

  /* ---------- spine and threads (world paths, hairline strokes) ---------- */
  function P(x, y) { return x.toFixed(1) + ',' + y.toFixed(1); }
  CourseMap.prototype.drawSpine = function (e) {
    var B = this.data.byId, c = function (id) { return [B[id].cx, B[id].wy]; };
    var segs = [];
    var p0 = c('ch0'), p2 = c('ch2'), p3 = c('ch3'), p7 = c('ch7'), p9 = c('ch9'), p14 = c('ch14'), p15 = c('ch15'), p10 = c('ch10'), p11 = c('ch11'), ps = c('special');
    segs.push('M' + P(p0[0], p0[1]) + ' L' + P(p2[0], p2[1]));
    segs.push('M' + P(p2[0], p2[1]) + ' C' + P(p2[0] + 120, p2[1]) + ' ' + P(p3[0] - 170, p3[1]) + ' ' + P(p3[0], p3[1]));
    // Box 1 is read along the moves line and the arrow; the spine leaves it from Ch. 7, down to Box 2
    var g1 = wy(40.6);
    segs.push('M' + P(p7[0], p7[1]) + ' C' + P(wx(74), p7[1]) + ' ' + P(wx(72), g1) + ' ' + P(wx(62), g1) +
              ' L' + P(wx(38), g1) + ' C' + P(p9[0], g1) + ' ' + P(p9[0], p9[1] - 30) + ' ' + P(p9[0], p9[1]));
    segs.push('M' + P(p9[0], p9[1]) + ' L' + P(p14[0], p14[1]) + ' L' + P(p15[0], p15[1]));
    var g2 = wy(71.6);
    segs.push('M' + P(p15[0], p15[1]) + ' C' + P(wx(76), wy(66)) + ' ' + P(wx(68), g2) + ' ' + P(wx(60), g2) +
              ' L' + P(wx(36), g2) + ' C' + P(p10[0], g2) + ' ' + P(p10[0], p10[1] - 30) + ' ' + P(p10[0], p10[1]));
    segs.push('M' + P(p10[0], p10[1]) + ' L' + P(p11[0], p11[1]));
    segs.push('M' + P(p11[0], p11[1]) + ' C' + P(wx(60), wy(95.5)) + ' ' + P(wx(44), ps[1] + 10) + ' ' + P(ps[0], ps[1]));
    this.gSpine.selectAll('path').data([segs.join(' ')]).join('path').attr('class', 'cm-spine-p').attr('d', function (d) { return d; })
      .attr('stroke-dasharray', (1 / e) + ' ' + (7 / e)).attr('stroke-width', 2.4 / e);
  };

  CourseMap.prototype.drawThreads = function (e) {
    var self = this, data = this.data, B = data.byId;
    if (!this.threadsOn) { this.gThreads.selectAll('*').remove(); return; }
    function curve(a, b, bow) {
      var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = dy / L, ny = -dx / L; if (ny > 0) { nx = -nx; ny = -ny; }
      return 'M' + P(a[0], a[1]) + ' Q' + P(mx + nx * L * bow, my + ny * L * bow) + ' ' + P(b[0], b[1]);
    }
    var paths = data.threads.map(function (th, i) {
      var bow = 0.12 + 0.06 * (i % 4), d = [];
      for (var j = 0; j < th.path.length - 1; j++) {
        var A = B[th.path[j]], Z = B[th.path[j + 1]];
        d.push(curve([A.cx, A.wy], [Z.cx, Z.wy], bow));
      }
      return { th: th, d: d.join(' ') };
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

  CourseMap.prototype.focusSet = function (ids) {
    this.root.classList.toggle('cm-focus', !!ids);
    this.gNodes.selectAll('g.cm-node').classed('is-lit', function (n) { return !!ids && ids.indexOf(n.id) >= 0; });
    if (!ids) this.gThreads.selectAll('g.cm-thread').classed('is-lit', false);
  };
  CourseMap.prototype.focusThread = function (id) {
    var th = id && this.data.threads.filter(function (t) { return t.id === id; })[0];
    this.focusSet(th ? th.path : null);
    this.gThreads.selectAll('g.cm-thread').classed('is-lit', function (p) { return th && p.th.id === id; });
    this.legendEl.querySelectorAll('[data-thread]').forEach(function (li) { li.classList.toggle('is-lit', li.dataset.thread === id); });
  };

  CourseMap.prototype.renderLegend = function () {
    var self = this, data = this.data, B = data.byId;
    if (!this.threadsOn) { this.legendEl.innerHTML = ''; return; }
    this.legendEl.innerHTML = '<ul>' + data.threads.map(function (th) {
      return '<li tabindex="0" data-thread="' + th.id + '"><svg width="34" height="10" aria-hidden="true"><path d="M1,5 H33" stroke="' + th.color + '" stroke-width="2.6" stroke-dasharray="' + th.dash + '"/></svg>' +
        '<span>' + esc(th.label) + '</span> <span class="cm-chain-t">' + esc(th.path.map(function (id) { return B[id].label; }).join(' → ')) + '</span></li>';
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
    this.tipSticky = false; this.tip.classList.remove('is-on');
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
    this.focusSet(null);
    if (!this.selected) return;
    this.selected = null; this.pop.classList.remove('is-on');
    if (refocus && this.popReturn && this.popReturn.focus) this.popReturn.focus();
    this.layout();
  };

  /* ---------- narrow screens: a list in teaching order, grouped by box ---------- */
  CourseMap.prototype.buildList = function () {
    this.listBuilt = true;
    var data = this.data, B = data.byId, h = '';
    h += '<svg class="cm-mini" viewBox="330 20 1260 1290" aria-hidden="true"></svg>';
    function item(n, start) {
      var nx = data.next && data.next.ids.indexOf(n.id) >= 0, x = n.exam ? data.examById[n.exam] : null;
      return '<details class="cm-li' + (start ? ' cm-li-start' : '') + (nx ? ' cm-li-next' : '') + (n.role === 'dashed' ? ' cm-li-dashed' : '') + '"><summary>' +
        (start === 1 ? '<span class="cm-li-kick">Start here</span> ' : '') +
        '<span class="cm-li-ch">' + esc(n.label) + '</span>' + (n.title ? ' ' + esc(n.title) : '') +
        (n.subtitle ? ' <span class="cm-sub">(' + redPen(n.subtitle) + ')</span>' : '') +
        (x ? ' <span class="cm-li-tag cm-x-' + x.id + '">' + esc(x.label) + '</span>' : '') +
        (n.tag ? ' <span class="cm-li-tag cm-li-dtag">' + esc(n.tag) + '</span>' : '') +
        (nx ? ' <span class="cm-li-tag cm-li-nexttag">' + esc(data.next.text) + '</span>' : '') +
        '</summary><div class="cm-li-b">' + chapterHTML(data, n, { noHead: true }) + '</div></details>';
    }
    h += item(B.ch0, 1) + item(B.ch2, 2);
    data.regions.forEach(function (r) {
      h += '<section class="cm-li-reg cm-t-' + r.id + '"><h4>' + CIRC[r.n - 1] + ' ' + esc(r.label) + '</h4>' +
        (r.caption ? '<p class="cm-li-cap">' + esc(r.caption) + '</p>' : '');
      var ids = data.spine.filter(function (id) { return B[id].region === r.id; })
        .concat(data.nodes.filter(function (n) { return n.region === r.id && data.spine.indexOf(n.id) < 0; }).map(function (n) { return n.id; }));
      ids.forEach(function (id) {
        h += item(B[id]);
        data.exams.forEach(function (x) { if (x.after === id) h += '<div class="cm-li-examrow">' + examHTML(x) + '</div>'; });
      });
      h += '</section>';
    });
    h += '<details class="cm-li"><summary>Six ways to classify a game</summary><div class="cm-li-b"><ol class="cm-li-threads">' + data.dials.map(function (dl) {
      return '<li>' + dialHTML(data, dl) + '</li>';
    }).join('') + '</ol></div></details>';
    h += '<details class="cm-li"><summary>Connections between chapters</summary><div class="cm-li-b"><ul class="cm-li-threads">' + data.threads.map(function (th) {
      return '<li><b>' + esc(th.label) + '</b><br>' + esc(th.path.map(function (id) { return B[id].label; }).join(' → ')) + '</li>';
    }).join('') + '</ul></div></details>';
    this.listEl.innerHTML = h;
    var mini = d3.select(this.listEl).select('svg.cm-mini');
    drawFrames(mini.append('g'), data);
    drawBox1(mini.append('g'));
    data.regions.forEach(function (r) {
      var f = r.frame;
      mini.append('text').attr('class', 'cm-mini-n cm-t-' + r.id).attr('x', wx((f[0] + f[2]) / 2)).attr('y', wy((f[1] + f[3]) / 2) + 45)
        .attr('text-anchor', 'middle').attr('font-size', 120).text(CIRC[r.n - 1]);
    });
  };

  function init() {
    if (!window.d3) return;
    document.querySelectorAll('[data-cmap]').forEach(function (el) { if (!el.__cmap) el.__cmap = new CourseMap(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
