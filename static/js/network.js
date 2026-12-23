// Port network graph. Owner: frontend & charts.
// Data: /api/lanes (shape in CONTRACT.md).
// Library: static/vis-network.min.js - vis-network 10.3.1, the standalone UMD
// build (standalone/umd/vis-network.min.js in the npm package: it carries
// DataSet and its own CSS). 10.3.0 is the first release with the edge
// `labelPosition` option used in draw(); an older file ignores it and every
// TEU number goes back to mid-arrow.
//
//   node  = a port; size = TEU through it; colour = Indian / overseas
//   edge  = arrow POL -> POD, labelled with the lane's TEU at mid-arrow, or
//           a third of the way along when the lane is drawn both ways;
//           hover lists the top carriers on the lane
//
// What is drawn:
//   no source picked   the top 20 lanes by TEU
//   source picked      that port's own busiest 20 lanes, or just the ones
//                      going to the destinations ticked beside it
//   another source     ADDED to the graph, not swapped in: each source keeps
//                      its lanes in its own colour so two can be compared.
//                      Remove one from its chip, or Reset view for all.
//   click a port       highlight it and its neighbours, fade the rest
//                      (click empty space to clear)
//   double-click       add the port's next 10 lanes that are not drawn yet
//
// Source is the Indian end and destination the overseas one, which side that
// is depends on the trade: on an export the source is the loading port (POL)
// and the destination the discharge port (POD), on an import the other way
// round. /api/lanes says which in `anchor`; nothing here hardcodes it.

(function () {
  const box = document.getElementById('portNetwork');
  if (!box) return;
  const API = document.currentScript.dataset.api;
  const status = document.getElementById('netStatus');
  const srcBox = document.getElementById('netSrcBox');
  const destBox = document.getElementById('netDestBox');
  const srcLabel = document.getElementById('netSrcLabel');
  const destLabel = document.getElementById('netDestLabel');
  const srcSummary = document.getElementById('netSrcSummary');
  const destSummary = document.getElementById('netDestSummary');
  const chipBar = document.getElementById('netSources');
  const tradeButtons = document.querySelectorAll('#networkCard [data-trade]');

  if (!window.vis || !vis.Network) {
    box.innerHTML = '<div class="nolib">Network library not loaded.<br>Put ' +
      '<code>vis-network.min.js</code> in <code>static/</code> &mdash; see the README.</div>';
    return;
  }

  const TOP = 20;      // lanes in the default view, and per picked port
  const STEP = 10;     // lanes added per double-click
  // Where a lane's TEU number sits, as a share of the arrow from its tail
  // (vis-network's labelPosition: 0 = POL, 1 = POD). Mid-arrow by default.
  // A lane drawn both ways - A -> B and B -> A, e.g. a feeder between two
  // Indian ports - is two arrows on one line, and at mid-arrow both numbers
  // land on the same spot and one hides the other. Those two move to a
  // third of the way from each tail, so each number sits nearer its own
  // loading port. Moving every number off the middle was tried and crowded
  // them round the Indian hubs, under the hub's own name.
  const LABEL_MID = 0.5;
  const LABEL_TWO_WAY = 1 / 3;
  // One colour per source, from the comparison palette. Six is where that
  // palette runs out (slot 6 sits close to slot 1 - see CONTRACT.md), and a
  // graph of six overlaid subgraphs is past reading anyway.
  const MAX_SOURCES = 6;

  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const C = {
    india: css('--net-india') || '#237a73',
    abroad: css('--net-abroad') || '#d08a2a',
    edge: css('--lane') || '#8494a1',
    edgeHi: css('--ink') || '#13212c',
    label: css('--ink') || '#13212c',
    soft: css('--ink2') || '#3f4e5a',
    surface: css('--surface') || '#ffffff',
  };
  const FACE = "Archivo, system-ui, sans-serif";
  // Drawn like a chart: an Indian port is a solid teal dot, an overseas port
  // an open amber ring, so the two read apart by shape as well as colour.
  const RING = 2.5;
  const fmt = n => Math.round(n).toLocaleString();
  const laneId = l => l.pol + '→' + l.pod;
  // Lane colours, one per source, from the comparison palette. Teal and
  // vermilion sit close to the port colours (teal India, amber overseas), so
  // they are kept for last, where a fifth and sixth source would be.
  const SLOTS = ['--k3', '--k6', '--k5', '--k4', '--k2', '--k1'];
  const slotColour = i => css(SLOTS[i % SLOTS.length]) || C.edge;

  const state = {
    trade: 'EXPORT',
    data: null,          // last /api/lanes response
    byPort: new Map(),   // port name -> its lanes, largest first
    sources: [],         // picked source ports, in pick order - one subgraph each
    current: '',         // the source the destination list is editing
    dest: new Map(),     // source -> Set of destinations; empty means its top lanes
    focus: null,         // clicked node
    shown: new Set(),    // lane ids currently drawn
  };

  // Which end of a lane is the source depends on the trade; the API says so.
  const srcSide = () => (state.data ? state.data.anchor : 'pol');
  const destSide = () => (srcSide() === 'pol' ? 'pod' : 'pol');
  const sourceOf = l => l[srcSide()];
  const destOf = l => l[destSide()];
  // A port's lanes where it is the SOURCE. byPort holds both ends, so a
  // transhipment hub that is also someone's destination would otherwise drag
  // in lanes pointing the wrong way.
  const lanesFrom = name => (state.byPort.get(name) || []).filter(l => sourceOf(l) === name);
  const laneById = new Map();
  const colourOf = l => {
    const i = state.sources.indexOf(sourceOf(l));
    return i < 0 ? C.edge : slotColour(i);
  };

  // Two physics settings. SETTLE is fast and is only used while a new layout
  // is worked out off-screen (network.stabilize draws nothing until it is
  // done). CALM is what runs while you look at the graph: heavy damping and a
  // low speed cap, so a drag or an expand nudges things gently instead of
  // setting the whole graph swinging or spinning.
  const FORCES = { gravitationalConstant: -70, springLength: 130,
                   springConstant: 0.06, avoidOverlap: 0.6 };
  const PHYSICS_SETTLE = {
    solver: 'forceAtlas2Based',
    forceAtlas2Based: { ...FORCES, damping: 0.4 },
    stabilization: { iterations: 400, fit: true },
    maxVelocity: 150, minVelocity: 0.75, timestep: 0.5,
  };
  const PHYSICS_CALM = {
    forceAtlas2Based: { ...FORCES, damping: 0.92 },
    maxVelocity: 40, minVelocity: 0.9, timestep: 0.25,
  };
  function settleHidden(iterations, then) {
    network.setOptions({ physics: PHYSICS_SETTLE });
    network.once('stabilizationIterationsDone', () => {
      network.setOptions({ physics: PHYSICS_CALM });
      then();
    });
    network.stabilize(iterations);
  }

  const nodes = new vis.DataSet();
  const edges = new vis.DataSet();
  const network = new vis.Network(box, { nodes, edges }, {
    autoResize: true,
    nodes: {
      shape: 'dot',
      scaling: { min: 8, max: 44, label: { enabled: false } },
      font: { face: FACE, size: 12, color: C.label,
              strokeWidth: 4, strokeColor: C.surface },
      borderWidth: 1.5,
    },
    edges: {
      arrows: { to: { enabled: true, scaleFactor: 0.55 } },
      width: 1.4,
      color: { color: C.edge, highlight: C.edgeHi, hover: C.edgeHi, inherit: false },
      // Lane figures in italic, the way soundings are set on a sea chart.
      font: { face: FACE, size: 11.5, color: C.soft, multi: 'html',
              ital: { face: FACE, size: 11.5, color: C.soft, mod: 'italic' },
              strokeWidth: 4, strokeColor: C.surface, align: 'horizontal' },
      smooth: { enabled: false, type: 'continuous', roundness: 0.2 },
      selectionWidth: 0,
      hoverWidth: 0.6,
    },
    physics: PHYSICS_SETTLE,
    // zoomView off: vis-network would zoom on every plain scroll, trapping the
    // page. Zoom is handled below - Ctrl + wheel, or touchpad pinch.
    interaction: { hover: true, tooltipDelay: 120, dragNodes: true, dragView: true,
                   zoomView: false, multiselect: false, selectConnectedEdges: false },
  });

  // ---- zoom: Ctrl + mouse wheel, or touchpad pinch
  // A touchpad pinch reaches the browser as a wheel event with ctrlKey set,
  // so one handler covers both. A plain scroll scrolls the page and shows a
  // hint, like an embedded map.
  const ZOOM_MIN = 0.05, ZOOM_MAX = 4;
  const hint = document.createElement('div');
  hint.className = 'nethint';
  hint.textContent = 'Use Ctrl + scroll (or pinch) to zoom the graph';
  box.parentNode.appendChild(hint);
  let hintTimer;
  box.addEventListener('wheel', e => {
    if (!e.ctrlKey) {
      hint.classList.add('show');
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => hint.classList.remove('show'), 1200);
      return;                          // let the page scroll
    }
    e.preventDefault();                // stop the browser zooming the whole page
    hint.classList.remove('show');
    const step = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;   // lines -> pixels
    const scale0 = network.getScale();
    const scale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scale0 * Math.exp(-step * 0.002)));
    if (scale === scale0) return;
    // Keep the point under the pointer still while zooming.
    const r = box.getBoundingClientRect();
    const at = { x: e.clientX - r.left, y: e.clientY - r.top };
    const before = network.DOMtoCanvas(at);
    network.moveTo({ scale });
    const after = network.DOMtoCanvas(at);
    const view = network.getViewPosition();
    network.moveTo({ scale, position: { x: view.x + before.x - after.x, y: view.y + before.y - after.y } });
  }, { passive: false });

  // ---- tooltips (built as elements: vis-network shows strings as plain text)
  function tip(lines) {
    const d = document.createElement('div');
    d.className = 'nettip';
    lines.forEach(([text, cls]) => {
      const p = document.createElement('div');
      if (cls) p.className = cls;
      p.textContent = text;
      d.appendChild(p);
    });
    return d;
  }
  function portTip(p) {
    return tip([[p.name, 'h'],
                [(p.indian ? 'Indian port' : 'Overseas port') + ' · ' + fmt(p.teu) + ' TEU'],
                [p.lanes + (p.lanes === 1 ? ' lane' : ' lanes') + ' in ' + state.trade.toLowerCase(), 'm']]);
  }
  function laneTip(l) {
    const lines = [[l.pol + ' → ' + l.pod, 'h'],
                   [fmt(l.teu) + ' TEU · ' + fmt(l.shipments) +
                    (l.shipments === 1 ? ' subjob' : ' subjobs')]];
    if (l.carriers.length) {
      lines.push(['Top carriers', 'm']);
      l.carriers.forEach(c => lines.push([c.name + ' — ' + fmt(c.teu) + ' TEU', 'c']));
      if (l.n_carriers > l.carriers.length)
        lines.push(['+ ' + (l.n_carriers - l.carriers.length) + ' more', 'm']);
    }
    return tip(lines);
  }

  // ---- data
  function query() {
    // Follow the page's date, year, location and carrier filters; trade is
    // the graph's own.
    const page = new URLSearchParams(location.search);
    const q = new URLSearchParams({ trade: state.trade });
    ['from', 'to'].forEach(k => page.get(k) && q.set(k, page.get(k)));
    page.getAll('year').forEach(v => v && q.append('year', v));
    page.getAll('location').forEach(v => v && q.append('location', v));
    page.getAll('carrier').forEach(v => v && q.append('carrier', v));
    return API + '?' + q.toString();
  }

  async function load() {
    status.textContent = 'Loading lanes…';
    // Through auth.api, not fetch: /api/lanes needs a login now (AUTH_API.md
    // section 3), and the helper is what renews an expired access token and
    // sends the user to /login when the session is really over. It returns
    // the lane graph with a `status` alongside it, not a Response.
    const data = await window.auth.api(query());
    if (data.ok === false || !data.lanes) {
      status.textContent = (data.error && data.error.message) ||
                           'Could not load lanes (' + data.status + ').';
      return;
    }
    state.data = data;
    state.ports = new Map(data.ports.map(p => [p.name, p]));
    state.byPort = new Map();
    laneById.clear();
    data.lanes.forEach(l => {
      laneById.set(laneId(l), l);
      [l.pol, l.pod].forEach(n => {
        if (!state.byPort.has(n)) state.byPort.set(n, []);
        state.byPort.get(n).push(l);       // lanes arrive largest first
      });
    });
    // The trade switch changes which column is the source, so the picks made
    // against the other trade no longer mean anything.
    state.sources = [];
    state.dest.clear();
    state.current = '';
    fillSources();
    // New data (trade switch, first load): start from a clean slate rather
    // than keeping positions from the other trade's layout.
    nodes.clear();
    edges.clear();
    showDefault();
  }

  // ---- the two pickers
  const list = picker => picker.querySelector('ul');
  function item(type, value, text, checked, note) {
    const li = document.createElement('li');
    const label = document.createElement('label');
    const input = document.createElement('input');
    const span = document.createElement('span');
    input.type = type;
    input.value = value;
    input.checked = !!checked;
    if (type === 'radio') input.name = 'netsource';
    span.textContent = text;
    if (note) {
      const em = document.createElement('em');
      em.className = 'part';
      em.textContent = note;
      span.appendChild(em);
    }
    label.append(input, span);
    li.appendChild(label);
    return li;
  }

  // Rebuilt only when the data changes: re-rendering on every pick would
  // throw away whatever had been typed in the search box.
  function fillSources() {
    const side = srcSide();
    srcLabel.textContent = side === 'pol' ? 'loading port (POL)' : 'discharge port (POD)';
    destLabel.textContent = side === 'pol' ? 'discharge port (POD)' : 'loading port (POL)';
    list(srcBox).replaceChildren(...state.data.ports
      .filter(p => p['as_' + side])
      .map(p => item('radio', p.name, p.name + ' — ' + fmt(p.teu) + ' TEU',
                     p.name === state.current)));
  }

  // The destination list belongs to one source, so it is rebuilt whenever
  // that source changes - and only then.
  let destFor = null;
  function fillDest() {
    const s = state.current;
    if (destFor !== s) {
      destFor = s;
      const picked = state.dest.get(s) || new Set();
      list(destBox).replaceChildren(...lanesFrom(s).map(l =>
        item('checkbox', destOf(l), destOf(l) + ' — ' + fmt(l.teu) + ' TEU',
             picked.has(destOf(l)))));
      const search = destBox.querySelector('input[type=search]');
      if (search) search.value = '';
      destBox.querySelectorAll('li').forEach(li => { li.hidden = false; });
      const empty = destBox.querySelector('.empty');
      if (empty) empty.hidden = true;
    }
    const picked = state.dest.get(s) || new Set();
    destSummary.textContent = !s ? 'Pick a source first'
      : !picked.size ? 'Top ' + TOP + ' lanes'
      : picked.size === 1 ? [...picked][0]
      : picked.size + ' ports';
    destBox.classList.toggle('off', !s);
    if (!s) destBox.open = false;
  }

  function fillChips() {
    chipBar.hidden = !state.sources.length;
    if (!state.sources.length) return chipBar.replaceChildren();
    const lead = document.createElement('span');
    lead.className = 'lead';
    lead.textContent = state.sources.length > 1 ? 'Comparing' : 'Source';
    chipBar.replaceChildren(lead, ...state.sources.map((name, i) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip' + (name === state.current ? ' on' : '');
      chip.dataset.src = name;
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = slotColour(i);
      const text = document.createElement('span');
      const picked = state.dest.get(name) || new Set();
      text.textContent = name + (picked.size ? ' · ' + picked.size + ' of ' +
                                 lanesFrom(name).length : '');
      const x = document.createElement('b');
      x.dataset.remove = name;
      x.setAttribute('aria-hidden', 'true');
      chip.append(dot, text, x);
      chip.title = 'Click to edit its destinations · the cross removes it';
      return chip;
    }));
  }

  // ---- what is drawn
  function defaultLanes() {
    return state.data.lanes.slice(0, TOP).map(laneId);
  }

  // With no source picked this is the overview; with sources picked it is
  // only their lanes. Leaving the default twenty underneath would bury the
  // thing being compared in lanes nobody asked for.
  function laneSet() {
    if (!state.sources.length) return new Set(defaultLanes());
    const ids = new Set();
    state.sources.forEach(s => {
      const own = lanesFrom(s);
      const picked = state.dest.get(s);
      const use = picked && picked.size
        ? own.filter(l => picked.has(destOf(l)))
        : own.slice(0, TOP);
      use.forEach(l => ids.add(laneId(l)));
    });
    return ids;
  }

  function showDefault() {
    state.sources = [];
    state.dest.clear();
    state.current = '';
    state.focus = null;
    destFor = null;
    srcBox.querySelectorAll('li input').forEach(b => { b.checked = false; });
    refresh(true);
  }

  // Fading everything but one port makes sense while there is one subgraph.
  // With two it would hide half of what is being compared, so focus is
  // dropped the moment a second source joins.
  function refresh(refit) {
    srcSummary.textContent = !state.sources.length ? 'Top ' + TOP + ' lanes'
      : state.sources.length === 1 ? state.sources[0]
      : state.sources.length + ' sources';
    if (state.sources.length > 1) state.focus = null;
    fillDest();
    fillChips();
    state.shown = laneSet();
    draw(refit !== false);
  }

  function pickSource(name) {
    if (!state.sources.includes(name)) {
      if (state.sources.length >= MAX_SOURCES) {
        flash('Six sources is as many as can be told apart by colour. Remove one first.');
        fillSources();
        return;
      }
      state.sources.push(name);
      if (state.sources.length === 1) state.focus = name;
    }
    state.current = name;
    refresh(true);
  }

  function dropSource(name) {
    state.sources = state.sources.filter(s => s !== name);
    state.dest.delete(name);
    if (state.current === name) state.current = state.sources[state.sources.length - 1] || '';
    if (state.focus === name) state.focus = null;
    srcBox.querySelectorAll('li input').forEach(b => {
      b.checked = b.value === state.current;
    });
    refresh(true);
  }

  function expand(name) {
    const more = (state.byPort.get(name) || []).filter(l => !state.shown.has(laneId(l)));
    if (!more.length) {
      flash('All ' + (state.byPort.get(name) || []).length + ' lanes of ' + name + ' are already shown.');
      return;
    }
    more.slice(0, STEP).forEach(l => state.shown.add(laneId(l)));
    state.focus = name;
    // Hold the ports already on screen still, so the part of the graph you
    // were reading does not move; only the new ports find their place.
    const held = nodes.getIds();
    nodes.update(held.map(id => ({ id, fixed: true })));
    draw(false);
    settleHidden(200, () => {
      nodes.update(held.filter(id => nodes.get(id)).map(id => ({ id, fixed: false })));
      network.fit({ animation: { duration: 900, easingFunction: 'easeInOutQuad' } });
    });
    const left = more.length - Math.min(STEP, more.length);
    flash('Added ' + Math.min(STEP, more.length) + ' lanes of ' + name +
          (left ? ' · ' + left + ' more on double-click' : ' · all shown'));
  }

  // Sync the DataSets with state.shown. Existing nodes keep their position,
  // so expanding does not throw the layout around.
  function draw(refit) {
    // A tooltip left open from the previous view would describe a lane that
    // may no longer be drawn.
    box.querySelectorAll('.vis-tooltip').forEach(t => { t.style.visibility = 'hidden'; });
    const before = new Set(nodes.getIds());      // ports on screen before this draw
    const lanes = state.data.lanes.filter(l => state.shown.has(laneId(l)));
    const names = new Set();
    lanes.forEach(l => { names.add(l.pol); names.add(l.pod); });

    nodes.remove(nodes.getIds().filter(id => !names.has(id)));
    edges.remove(edges.getIds().filter(id => !state.shown.has(id)));
    // A port joining an existing graph starts next to the port it connects
    // to, rather than at a random spot it would then fly in from.
    const placed = network.getPositions(nodes.getIds());
    const startAt = n => {
      if (placed[n] || !nodes.length) return {};
      const l = lanes.find(l => (l.pol === n && placed[l.pod]) || (l.pod === n && placed[l.pol]));
      if (!l) return {};
      const o = placed[l.pol === n ? l.pod : l.pol], a = Math.random() * 2 * Math.PI;
      return { x: o.x + 90 * Math.cos(a), y: o.y + 90 * Math.sin(a) };
    };
    nodes.update([...names].map(n => {
      const p = state.ports.get(n);
      const slot = state.sources.indexOf(n);
      const fill = p.indian ? C.india : C.surface;
      const edge = p.indian ? C.india : C.abroad;
      // A source keeps its own ring in the colour its lanes are drawn in, so
      // the two subgraphs can be told apart at the hub as well as on the arrows.
      return { id: n, ...startAt(n), label: n, value: p.teu, title: portTip(p),
               color: { background: fill, border: slot >= 0 ? slotColour(slot) : edge,
                        highlight: { background: fill, border: C.edgeHi },
                        hover: { background: fill, border: C.edgeHi } } };
    }));
    // Set on every edge, every draw: a lane's twin can join (double-click)
    // or leave (a source removed) without the lane itself changing. Always
    // a number, never null - vis-network 10.3.1 pins an edge reset with
    // null to whatever the global value was at that moment.
    const drawn = new Set(lanes.map(laneId));
    edges.update(lanes.map(l => ({ id: laneId(l), from: l.pol, to: l.pod,
                                   label: '<i>' + fmt(l.teu) + '</i>', title: laneTip(l),
                                   labelPosition: drawn.has(l.pod + '→' + l.pol)
                                     ? LABEL_TWO_WAY : LABEL_MID })));
    applyFocus();
    if (refit) {
      // Ports that were already on screen (e.g. the top 20 when a port is
      // picked) keep their place; only newcomers are laid out around them.
      const held = [...names].filter(n => before.has(n));
      if (held.length) {
        nodes.update(held.map(id => ({ id, fixed: true })));
        settleHidden(300, () => {
          nodes.update(held.map(id => ({ id, fixed: false })));
          network.fit({ animation: { duration: 900, easingFunction: 'easeInOutQuad' } });
        });
      } else {
        settleHidden(400, () => network.fit({ animation: false }));
      }
    }
    if (!lanes.length) status.textContent = 'No sea lanes with TEU under the current filters.';
    else describe(lanes);
  }

  // Fade everything that does not touch the focused port.
  function applyFocus() {
    const f = state.focus;
    const near = new Set();
    if (f) {
      near.add(f);
      edges.get().forEach(e => { if (e.from === f) near.add(e.to); if (e.to === f) near.add(e.from); });
    }
    nodes.update(nodes.getIds().map(id => {
      const dim = f && !near.has(id);
      const ring = id === f || state.sources.includes(id);
      const open = !(state.ports.get(id) || {}).indian;
      return { id, opacity: dim ? 0.15 : 1, borderWidth: ring ? 4 : (open ? RING : 1.5),
               font: { color: dim ? 'rgba(0,0,0,0)' : C.label,
                       size: ring ? 14 : 12, bold: ring } };
    }));
    edges.update(edges.get().map(e => {
      // Each lane's own colour says which source it belongs to; focus only
      // decides whether it is drawn bright or faded out of the way.
      const lane = laneById.get(e.id);
      const base = lane ? colourOf(lane) : C.edge;
      const on = !f || e.from === f || e.to === f;
      return { id: e.id,
               width: state.sources.length ? 2.2 : (f && on ? 2.4 : 1.4),
               color: { color: on ? base : 'rgba(94,108,119,0.12)',
                        highlight: C.edgeHi, hover: C.edgeHi, inherit: false },
               font: { color: on ? C.soft : 'rgba(0,0,0,0)',
                       ital: { color: on ? C.soft : 'rgba(0,0,0,0)' },
                       strokeColor: on ? C.surface : 'rgba(0,0,0,0)' } };
    }));
  }

  function describe(lanes) {
    const teu = lanes.reduce((s, l) => s + l.teu, 0);
    const per = state.sources.length > 1
      ? ' · ' + state.sources.map(s => {
          const mine = lanes.filter(l => sourceOf(l) === s);
          return s + ' ' + fmt(mine.reduce((t, l) => t + l.teu, 0)) + ' TEU';
        }).join(' vs ')
      : (state.focus ? ' · focus: ' + state.focus : '');
    status.textContent = 'Showing ' + lanes.length + ' of ' + state.data.lanes.length +
      ' lanes · ' + fmt(teu) + ' of ' + fmt(state.data.total_teu) + ' TEU' + per;
  }

  let flashTimer;
  function flash(msg) {
    clearTimeout(flashTimer);
    status.textContent = msg;
    flashTimer = setTimeout(() => describe(state.data.lanes.filter(l => state.shown.has(laneId(l)))), 3500);
  }

  // ---- interaction
  network.on('click', params => {
    // With two subgraphs on screen, fading everything but one port would hide
    // half the comparison, so a click only picks a focus while there is one.
    if (state.sources.length > 1) return;
    if (params.nodes.length) state.focus = params.nodes[0];
    else if (!params.edges.length) state.focus = state.sources[0] || null;   // empty space
    applyFocus();
    describe(state.data.lanes.filter(l => state.shown.has(laneId(l))));
  });
  network.on('doubleClick', params => { if (params.nodes.length) expand(params.nodes[0]); });

  // Source: a radio each, and picking one ADDS its subgraph rather than
  // replacing what is already drawn.
  list(srcBox).addEventListener('change', e => {
    if (e.target.matches('input')) pickSource(e.target.value);
  });
  // Destination: checkboxes against whichever source was picked last.
  list(destBox).addEventListener('change', e => {
    const b = e.target;
    if (!b.matches('input') || !state.current) return;
    const picked = state.dest.get(state.current) || new Set();
    if (b.checked) picked.add(b.value); else picked.delete(b.value);
    state.dest.set(state.current, picked);
    refresh(false);
  });

  chipBar.addEventListener('click', e => {
    const x = e.target.closest('[data-remove]');
    if (x) return dropSource(x.dataset.remove);
    const chip = e.target.closest('[data-src]');
    if (!chip) return;
    state.current = chip.dataset.src;
    srcBox.querySelectorAll('li input').forEach(b => {
      b.checked = b.value === state.current;
    });
    refresh(false);
  });

  // Search and Clear on both panels, and close on outside click / Escape -
  // the same manners the filter bar's pickers have.
  [srcBox, destBox].forEach(picker => {
    const search = picker.querySelector('input[type=search]');
    const empty = picker.querySelector('.empty');
    if (search) {
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        let shown = 0;
        picker.querySelectorAll('li').forEach(li => {
          const hit = !q || li.textContent.toLowerCase().includes(q);
          li.hidden = !hit;
          shown += hit;
        });
        if (empty) empty.hidden = shown > 0;
      });
      picker.addEventListener('toggle', () => {
        if (picker.open) setTimeout(() => search.focus(), 0);
      });
    }
    picker.querySelector('[data-clear]').addEventListener('click', () => {
      if (picker === srcBox) return showDefault();
      if (!state.current) return;
      state.dest.delete(state.current);
      picker.querySelectorAll('li input').forEach(b => { b.checked = false; });
      refresh(false);
    });
    const shut = () => window.Menus ? Menus.close(picker) : (picker.open = false);
    document.addEventListener('click', e => {
      if (picker.open && !picker.contains(e.target)) shut();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && picker.open) {
        shut();
        picker.querySelector('summary').focus();
      }
    });
  });

  document.getElementById('netReset').addEventListener('click', showDefault);
  tradeButtons.forEach(b => b.addEventListener('click', () => {
    if (b.dataset.trade === state.trade) return;
    state.trade = b.dataset.trade;
    tradeButtons.forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    load();
  }));

  // Handy from the browser console when checking the graph.
  window.portNetwork = { network, nodes, edges, state };

  load();
})();
