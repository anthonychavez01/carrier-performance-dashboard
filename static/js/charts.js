// Main dashboard charts, and loading Chart.js itself. Owner: frontend & charts.
// Reads the figures from <script id="dashboard-data"> (shape: CONTRACT.md).
// Load order on the page: compare.js, carrier-picker.js, then this file.

const D = JSON.parse(document.getElementById('dashboard-data').textContent);
const LOCAL_CHARTJS = document.currentScript.dataset.chartjs;

function drawAll(){
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const SERIES = ['--c1','--c2','--c3','--c4','--c5','--c6'].map(css);

// Colour means something on every chart (dashboard.css): sea is chart blue,
// air is air-chart magenta, transport is buff. A ranked chart is one colour -
// the row label already names each bar - and only a compared carrier gets a
// colour of its own.
const SEA = css('--sea'), AIR = css('--air'), LAND = css('--land');
const MODE_COLOUR = { SEA, AIR, TRANSPORT: LAND };
const TRADE_COLOUR = { EXPORT: css('--export'), IMPORT: css('--import') };
const pick = (map, key, i) => map[String(key).toUpperCase()] || SERIES[i % SERIES.length];
// 'SEA' -> 'Sea', for legends; the data keeps its own spelling.
const nice = t => String(t).charAt(0) + String(t).slice(1).toLowerCase();

// n steps of one colour, lightest first - years in a grouped chart, oldest to
// newest, so time reads as depth of colour.
function ramp(hex, n) {
  const h = hex.replace('#', '');
  const rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  return Array.from({ length: n }, (_, i) => {
    const k = n === 1 ? 1 : 0.32 + 0.68 * i / (n - 1);     // share of the full colour
    return '#' + rgb.map(c => Math.round(255 - (255 - c) * k)
                            .toString(16).padStart(2, '0')).join('');
  });
}

const FONT = "'Archivo', system-ui, sans-serif";
Chart.defaults.font.family = FONT;
Chart.defaults.font.size = 12;
Chart.defaults.color = css('--ink3');
Chart.defaults.plugins.legend.display = false;
Chart.defaults.plugins.legend.labels.color = css('--ink2');
Chart.defaults.plugins.legend.labels.font = { size: 12.5, weight: 500 };
Chart.defaults.plugins.tooltip.backgroundColor = css('--ink');
Chart.defaults.plugins.tooltip.titleFont = { weight: 600, size: 12.5 };
Chart.defaults.plugins.tooltip.bodyFont = { size: 12.5 };
Chart.defaults.plugins.tooltip.padding = { x: 12, y: 9 };
Chart.defaults.plugins.tooltip.cornerRadius = 6;
Chart.defaults.plugins.tooltip.boxPadding = 5;
Chart.defaults.plugins.tooltip.usePointStyle = true;
// Charts grow in quickly and once; nothing moves for anyone who has asked
// their system for less motion.
Chart.defaults.animation.duration =
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420;

const grid = { grid:{ color: css('--rule-soft'), drawTicks: false },
               border:{ display:false }, ticks:{ padding: 8 } };
const bare = { grid:{ display:false }, border:{ display:false } };
const LEGEND = { display: true, position: 'top', align: 'end',
                 labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true,
                           pointStyle: 'circle', padding: 14 } };

// ---- how figures are written ---------------------------------------------
// Air volume is GROSS WEIGHT in kilograms (load_data.py: air_kg is taken from
// GROSS WEIGHT on air freight rows). Kilograms are what the export records
// and what anyone reconciling against it will search for, so kg leads; the
// tonnage follows in brackets because a quarter of a million kilograms means
// nothing at a glance. Axis ticks stay bare kg - repeating the conversion on
// every gridline is noise.
const count  = v => Math.round(v).toLocaleString();
const kgOnly = kg => Math.round(kg).toLocaleString() + ' kg';
const kgTon  = kg => kgOnly(kg) + ' (' +
  (kg / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' t)';

// ---- numbers on every chart ----------------------------------------------
// One plugin, used by every bar chart on the page, so a figure is written the
// same way wherever it appears. Vertical bars take the number above the bar,
// horizontal bars past its end; either way it moves inside the bar in white
// when there is no room outside. A label is skipped when its slot is too
// narrow to hold it, which is the only thing that stops thirty labels on a
// month chart turning into a grey smear.
function valueLabels(fmt, opts) {
  const { skipZero = true, minSlot = 14 } = opts || {};
  return {
    id: 'valueLabels',
    afterDatasetsDraw(chart) {
      const ctx = chart.ctx;
      const area = chart.chartArea;
      const horizontal = chart.options.indexAxis === 'y';
      ctx.save();
      ctx.font = '600 11.5px ' + FONT;
      chart.data.datasets.forEach((ds, di) => {
        const meta = chart.getDatasetMeta(di);
        if (meta.hidden) return;
        meta.data.forEach((bar, i) => {
          const v = ds.data[i];
          if (v == null || (skipZero && !v)) return;
          const text = fmt(v);
          const w = ctx.measureText(text).width;
          const slot = horizontal ? bar.height : bar.width;
          if (slot && slot + 4 < (horizontal ? 11 : w) && slot < minSlot) return;
          // Inside a bar the figure takes whichever of white or ink reads on
          // that bar's colour - amber needs ink, blue and teal take white.
          const bg = Array.isArray(ds.backgroundColor) ? ds.backgroundColor[i] : ds.backgroundColor;
          if (horizontal) {
            const outside = bar.x + 6 + w <= area.right;
            ctx.textAlign = outside ? 'left' : 'right';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = outside ? css('--ink2') || '#4b5563' : inkOn(bg);
            ctx.fillText(text, bar.x + (outside ? 6 : -6), bar.y);
          } else {
            const outside = bar.y - 6 - 11 >= area.top;
            ctx.textAlign = 'center';
            ctx.textBaseline = outside ? 'bottom' : 'top';
            ctx.fillStyle = outside ? css('--ink2') || '#4b5563' : inkOn(bg);
            ctx.fillText(text, bar.x, bar.y + (outside ? -5 : 5));
          }
        });
      });
      ctx.restore();
    }
  };
}

// valueTitle (optional) names the value axis, e.g. 'Total TEU'; empty rows
// show a short note instead of a blank chart.
function bar(id, rows, key, horizontal, colors, valueTitle, fmt) {
  const canvas = document.getElementById(id);
  if (!canvas) return;        // card left out of the page under these filters
  if (!rows.length) {
    const d = document.createElement('div');
    d.className = 'nolib';
    d.textContent = valueTitle ? 'No ' + valueTitle.replace('Total ', '') +
                    ' under these filters (TEU counts sea freight only).' : 'No data under these filters.';
    canvas.parentNode.appendChild(d);
    return;
  }
  const write = fmt || count;
  // The panel title names the measure, so the axis carries figures only.
  const value = { ...grid, beginAtZero: true, grace: '8%',
                  ticks: { ...grid.ticks, maxTicksLimit: 6, callback: v => write(v) } };
  new Chart(canvas, {
    type: 'bar',
    data: { labels: rows.map(r => r.label),
            datasets: [{ data: rows.map(r => r[key]),
                         backgroundColor: colors || SEA, borderRadius: 2,
                         maxBarThickness: 22 }] },
    options: { indexAxis: horizontal ? 'y' : 'x', maintainAspectRatio:false, devicePixelRatio:5,
               plugins: { tooltip: { callbacks: { label: it =>
                 ' ' + write(horizontal ? it.parsed.x : it.parsed.y) } } },
               scales: horizontal
                 ? { x: value, y: { ...bare, ticks: { color: css('--ink'), font: { size: 12.5 } } } }
                 : { x: bare, y: value } },
    plugins: [valueLabels(write)]
  });
}

// ---- numbers on the donuts ------------------------------------------------
// A donut answers "what share of the whole", so the slice carries the
// PERCENTAGE and the legend carries the COUNT - two complementary numbers
// rather than the same one twice. The total sits in the hole: it is dead
// space otherwise, and it is what every percentage is a percentage OF.
//
// A percentage is only drawn where it actually fits inside its slice. A thin
// slice is left bare and its figure read off the legend, which is why the
// legend carries counts for every slice whether it is labelled or not.

const FAM = () => Chart.defaults.font.family || 'sans-serif';

// WCAG relative luminance -> contrast ratio. The six series colours run from
// a deep green to a bright yellow, so neither white nor ink is readable on
// all of them; the label colour is measured per slice, so it stays right if
// the palette is ever re-stepped.
function luminance(hex) {
  const h = hex.replace('#', '');
  const v = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
                     .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
function inkOn(fill) {
  const dark = css('--ink') || '#111827';
  try { return contrast('#ffffff', fill) >= contrast(dark, fill) ? '#ffffff' : dark; }
  catch (e) { return '#ffffff'; }
}

const slicePercents = {
  id: 'slicePercents',
  afterDatasetsDraw(chart) {
    const ctx = chart.ctx;
    const values = chart.data.datasets[0].data;
    const total = values.reduce((a, b) => a + (b || 0), 0);
    if (!total) return;
    ctx.save();
    ctx.font = '600 12px ' + FAM();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    chart.getDatasetMeta(0).data.forEach((arc, i) => {
      if (!values[i]) return;
      const text = Math.round(values[i] / total * 100) + '%';
      const band = arc.outerRadius - arc.innerRadius;
      const mid = (arc.outerRadius + arc.innerRadius) / 2;
      const along = (arc.endAngle - arc.startAngle) * mid;   // arc length mid-band
      // No room: leave it bare rather than let it spill over a neighbour.
      if (band < 20 || along < ctx.measureText(text).width + 10) return;
      const p = arc.getCenterPoint();
      ctx.fillStyle = inkOn(chart.data.datasets[0].backgroundColor[i]);
      ctx.fillText(text, p.x, p.y);
    });
    ctx.restore();
  }
};

const donutTotal = unit => ({
  id: 'donutTotal',
  afterDatasetsDraw(chart) {
    const arc = chart.getDatasetMeta(0).data[0];
    if (!arc || arc.innerRadius < 30) return;
    const total = chart.data.datasets[0].data.reduce((a, b) => a + (b || 0), 0);
    const text = total.toLocaleString();
    const ctx = chart.ctx;
    const room = 2 * arc.innerRadius * 0.82;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 24;                                  // shrink to fit the hole
    do { ctx.font = '600 ' + size-- + 'px ' + FAM(); }
    while (size > 10 && ctx.measureText(text).width > room);
    ctx.fillStyle = css('--ink');
    ctx.fillText(text, arc.x, arc.y - 8);
    ctx.font = '500 12px ' + FAM();
    ctx.fillStyle = css('--ink3');
    ctx.fillText(unit, arc.x, arc.y + 13);
    ctx.restore();
  }
});

// `colours` maps each label to its colour - the mode or trade it stands for.
function donut(id, rows, key, unit, colours) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  if (!rows.length) {
    const d = document.createElement('div');
    d.className = 'nolib';
    d.textContent = 'No subjobs under these filters.';
    canvas.parentNode.appendChild(d);
    return;
  }
  const field = key || 'shipments';
  const total = rows.reduce((a, r) => a + (r[field] || 0), 0);
  new Chart(canvas, {
    type: 'doughnut',
    data: { labels: rows.map(r => nice(r.label)),
            datasets: [{ data: rows.map(r => r[field]),
                         backgroundColor: rows.map((r, i) => pick(colours || {}, r.label, i)),
                         borderWidth: 2, borderColor: css('--surface'),
                         hoverBorderColor: css('--surface'), hoverOffset: 4 }] },
    options: { maintainAspectRatio:false, cutout:'68%',
               layout: { padding: 8 },
               plugins:{ legend:{ display:true, position:'right',
                                  labels:{ boxWidth:8, boxHeight:8, usePointStyle:true,
                                    pointStyle:'circle', padding:12,
                                    font:{ size:13, weight:500 }, color: css('--ink'),
                                    // The count rides with the swatch, so every
                                    // slice has a figure even when it is too
                                    // thin to carry one.
                                    generateLabels(chart) {
                                      // A doughnut legend has one entry per SLICE,
                                      // and that generator lives on the doughnut
                                      // override - the one on Chart.defaults is the
                                      // per-dataset version and returns a single
                                      // "undefined" row here.
                                      const gen = (Chart.overrides.doughnut || {})
                                        .plugins.legend.labels.generateLabels;
                                      const items = gen(chart);
                                      const d = chart.data.datasets[0].data;
                                      items.forEach(it => {
                                        const v = d[it.index];
                                        it.text = it.text + '  ' +
                                          Number(v || 0).toLocaleString();
                                      });
                                      return items;
                                    } } },
                         tooltip:{ displayColors:false,
                                   callbacks:{ label: it => {
                                     const v = it.parsed || 0;
                                     const pct = total ? (v / total * 100).toFixed(1) : '0.0';
                                     return v.toLocaleString() + ' ' + (unit || 'subjobs') +
                                            '  (' + pct + '%)';
                                   } } } },
             },
    plugins: [slicePercents, donutTotal(unit || 'subjobs')]
  });
}

// Top carriers by TEU, logos on the axis (carrier-chart.js). When comparing,
// each compared carrier's bar wears the same colour as its line and table dot.
const slotOf = {};
(D.compare ? D.compare.carriers : []).forEach(c => slotOf[c.name] = c.slot);
// While comparing, a carrier keeps the colour of its line and table dot, so
// the compare slots win over the per-bar palette.
drawCarrierChart(D.carrier_teu, { css, grid, bare,
  colors: D.compare ? D.carrier_teu.map(r => css('--k' + (slotOf[r.label] || 1))) : SEA });

// The air counterpart, measured in kilograms of gross weight. Bars carry
// "123,456 kg (123.5 t)"; the axis carries bare kg.
const AIR_ROWS = D.carrier_air || [];
const AIR_COLOUR = AIR;
const AIR_EMPTY = 'No air gross weight under these filters. Weight is counted ' +
                  'on air freight only, so a SEA or TRANSPORT mode filter ' +
                  'leaves this chart empty.';
drawCarrierChart(AIR_ROWS, { css, grid, bare,
  canvasId: 'airChart', valueKey: 'kg',
  axisTitle: 'Gross weight (kg)', rowTitle: 'Airline',
  format: kgTon, axisFormat: kgOnly,
  emptyText: AIR_EMPTY,
  colors: D.compare ? AIR_ROWS.map(r => css('--k' + (slotOf[r.label] || 1))) : AIR_COLOUR });
// ---- the same carriers, year by year ------------------------------------
// Grouped bars: a carrier per row, a bar per year. One colour per YEAR here,
// not per carrier - the comparison being made is between years, and the
// carrier is already named by its row. The years are whichever the year
// filter picked, or every year with data.
const BY_YEAR = D.by_year || {};
const YEARS = BY_YEAR.years || [];
const yearColours = base => ramp(base, YEARS.length);

// The newest year normally stops at the last job date, so its bars are short
// for a reason that has nothing to do with the carrier. Say so in the legend.
const monthDay = iso => {
  const d = new Date(iso + 'T00:00:00');
  return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

function yearChart(canvasId, side, base, opts) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;                       // card not on the page
  const rows = (side && side.carriers) || [];
  const asof = canvas.dataset.asof || '';
  const partYear = asof.slice(0, 4), when = monthDay(asof);
  drawCarrierChart(rows, {
    css, grid, bare, canvasId, colors: yearColours(base),
    series: YEARS.map((y, i) => ({
      label: y === partYear && when ? y + ' (to ' + when + ')' : y,
      values: rows.map(r => (r.values || [])[i] || 0) })),
    ...opts
  });
}

yearChart('seaYearChart', BY_YEAR.sea, SEA, {
  axisTitle: 'TEU', rowTitle: 'Carrier',
  emptyText: 'No TEU under these filters. TEU counts sea freight only, so an ' +
             'AIR or TRANSPORT mode filter leaves this chart empty.' });
yearChart('airYearChart', BY_YEAR.air, AIR, {
  axisTitle: 'Gross weight (kg)', rowTitle: 'Airline',
  format: kgTon, axisFormat: kgOnly, emptyText: AIR_EMPTY });

// Loading ports in the India-side teal, discharge ports in the overseas
// amber - the same two colours as the ends of a lane in the port network.
bar('polChart', D.by_pol, 'teu', true, css('--india'), 'Total TEU');
bar('podChart', D.by_pod, 'teu', true, css('--abroad'), 'Total TEU');
donut('modeChart',  D.by_mode, null, null, MODE_COLOUR);
donut('tradeChart', D.by_trade, null, null, TRADE_COLOUR);

// ---- clearance, import against export, year by year ----------------------
// Grouped bars: a group per year, one bar per clearance code. Air codes take
// the air colour and sea codes the sea colour; import is the light step of
// each and export the full one, so the four read as two pairs.
const CY = D.clearance_years || { years: [], series: [] };
const CODE_COLOUR = { AC: css('--air-2'), AEC: AIR, IC: css('--sea-2'), SEC: SEA };
const clearanceCanvas = document.getElementById('clearanceChart');
if (clearanceCanvas) {
  if (!CY.years.length || !CY.series.length) {
    const d = document.createElement('div');
    d.className = 'nolib';
    d.textContent = 'No clearance jobs under these filters.';
    clearanceCanvas.parentNode.appendChild(d);
  } else {
    new Chart(clearanceCanvas, {
      type: 'bar',
      data: { labels: CY.years,
              datasets: CY.series.map((s, i) => ({
                label: s.label, data: s.values,
                backgroundColor: CODE_COLOUR[s.code] || SERIES[i % SERIES.length],
                borderRadius: 2, maxBarThickness: 56,
                categoryPercentage: 0.72, barPercentage: 0.92 })) },
      options: {
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: { x: { ...bare, ticks: { color: css('--ink'), font: { size: 12.5, weight: 500 } } },
                  y: { ...grid, beginAtZero: true, grace: '12%',
                       ticks: { ...grid.ticks, maxTicksLimit: 6, callback: v => count(v) } } },
        plugins: {
          legend: LEGEND,
          tooltip: { callbacks: { label: it => ' ' + it.dataset.label + ': ' +
                                              count(it.parsed.y) } }
        }
      },
      plugins: [valueLabels(count)]
    });
  }
}

// ---- a year's volume as one stacked bar ---------------------------------
// Import and export stack into the year's total, which is written above the
// bar - the total used to stand beside its own parts as a third bar. When
// the total holds more than import and export (a code that is neither), the
// rest stacks on top as "Other", so the bar is always exactly the total.
// Segments carry their own figure when there is room; the tooltip has all.
const stackTotals = fmt => ({
  id: 'stackTotals',
  afterDatasetsDraw(chart) {
    const ctx = chart.ctx, totals = chart.$totals || [];
    const metas = chart.data.datasets.map((_, i) => chart.getDatasetMeta(i))
                                     .filter(m => !m.hidden);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    totals.forEach((t, i) => {
      if (!t) return;
      const top = Math.min(...metas.map(m => m.data[i] ? m.data[i].y : Infinity));
      const x = metas[0] && metas[0].data[i] ? metas[0].data[i].x : null;
      if (x == null || !isFinite(top)) return;
      ctx.font = '600 13px ' + FONT;
      ctx.fillStyle = css('--ink');
      ctx.fillText(fmt(t), x, top - 7);
    });
    // Figures inside the segments, in the colour that reads on each.
    ctx.font = '500 11.5px ' + FONT;
    ctx.textBaseline = 'middle';
    metas.forEach((m, di) => {
      const fill = chart.data.datasets[m.index].backgroundColor;
      m.data.forEach((b, i) => {
        const v = chart.data.datasets[m.index].data[i];
        if (!v) return;
        const text = fmt(v), h = Math.abs(b.base - b.y);
        if (h < 20 || ctx.measureText(text).width > b.width - 8) return;
        ctx.fillStyle = inkOn(fill);
        ctx.fillText(text, b.x, (b.y + b.base) / 2);
      });
    });
    ctx.restore();
  }
});

function stackedByYear(canvasId, years, parts, totals, opts) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const { format = count, label = format, axis = format,
          emptyText = 'Nothing to show under these filters.' } = opts || {};
  const sum = i => parts.reduce((a, p) => a + (Number(p.values[i]) || 0), 0);
  const tot = years.map((_, i) => Math.max(Number(totals[i]) || 0, sum(i)));
  const rest = years.map((_, i) => tot[i] - sum(i));
  const series = parts.concat(rest.some(v => v > 0.5)
    ? [{ label: 'Other', values: rest, color: css('--rule') }] : []);
  const live = series.filter(s => (s.values || []).some(v => v));
  if (!years.length || !live.length) {
    const d = document.createElement('div');
    d.className = 'nolib';
    d.textContent = emptyText;
    canvas.parentNode.appendChild(d);
    return;
  }
  const chart = new Chart(canvas, {
    type: 'bar',
    data: { labels: years,
            datasets: live.map(s => ({
              label: s.label, data: s.values, backgroundColor: s.color,
              borderRadius: 0, borderSkipped: false, maxBarThickness: 120,
              categoryPercentage: 0.62, barPercentage: 1,
              borderColor: css('--surface'), borderWidth: { top: 1 } })) },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 6 } },
      scales: { x: { ...bare, stacked: true,
                     ticks: { color: css('--ink'), font: { size: 12.5, weight: 500 } } },
                y: { ...grid, stacked: true, beginAtZero: true, grace: '12%',
                     ticks: { ...grid.ticks, maxTicksLimit: 6, callback: v => axis(v) } } },
      plugins: {
        legend: LEGEND,
        tooltip: { callbacks: {
          label: it => ' ' + it.dataset.label + ': ' + label(it.parsed.y),
          footer: items => items.length ? 'Total: ' + label(tot[items[0].dataIndex]) : '' },
          footerFont: { weight: 600, size: 12.5 } }
      }
    },
    plugins: [stackTotals(format)]
  });
  chart.$totals = tot;
  chart.draw();
}

// ---- clearance: average jobs per month, by year --------------------------
// A year's total says how much came through; per month says how hard the
// desk was working, and it is the only honest way to read a part year next
// to full ones - 2026 stops in October, so its total is short while its
// monthly rate is not.
const CT = (CY.table || { rows: [], total: {} });
const CMONTHS = CY.months || [];
const per = (n, i) => (CMONTHS[i] ? n / CMONTHS[i] : 0);
const oneDp = v => Number(v).toLocaleString(undefined,
  { minimumFractionDigits: 1, maximumFractionDigits: 1 });

stackedByYear('clearanceAvgChart', (CT.rows || []).map(r => r.year), [
  { label: 'Import', values: (CT.rows || []).map((r, i) => per(r['import'], i)), color: css('--import') },
  { label: 'Export', values: (CT.rows || []).map((r, i) => per(r['export'], i)), color: css('--export') }
], (CT.rows || []).map((r, i) => per(r['total'], i)),
   { format: oneDp, axis: count, emptyText: 'No clearance jobs under these filters.' });

// ---- whole-year volume, import against export ---------------------------
// by_year.directions is the full year over every carrier, cut by segment
// code. Cross trade moves between two foreign ports, so by segment code it is
// neither direction; it is counted with export, which is what the export's
// own TRADE CODE calls most of it. The total is the year's whole volume -
// every segment code, blank carrier included - the same figure as the tiles.
function directionChart(canvasId, side, base, light, opts) {
  const dirs = (side || {}).directions || {};
  const at = (a, i) => Number((a || [])[i]) || 0;
  stackedByYear(canvasId, YEARS, [
    { label: 'Import', values: YEARS.map((_, i) => at(dirs.import, i)), color: light },
    { label: 'Export (incl. cross trade)',
      values: YEARS.map((_, i) => at(dirs.export, i) + at(dirs.cross_trade, i)), color: base }
  ], YEARS.map((_, i) => at((side || {}).year_totals, i)), opts);
}

directionChart('seaDirChart', BY_YEAR.sea, SEA, css('--sea-2'), {
  format: count, emptyText: 'No TEU under these filters.' });
directionChart('airDirChart', BY_YEAR.air, AIR, css('--air-2'), {
  format: kgOnly, label: kgTon, emptyText: 'No air gross weight under these filters.' });

if (D.compare) drawCompare(D.compare, css, grid, bare);
}

// Chart.js: prefer the copy committed to static/, fall back to the CDN,
// and say so plainly if neither is reachable rather than showing blank boxes.
(function () {
  function add(src, ok, bad) {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = bad;
    document.head.appendChild(s);
  }
  function fail() {
    document.querySelectorAll('.chartbox').forEach(b => {
      const d = document.createElement('div');
      d.className = 'nolib';
      d.innerHTML = 'Chart library not loaded.<br>Put <code>chart.umd.min.js</code> in ' +
                    '<code>static/</code> — see the README.';
      b.appendChild(d);
    });
  }
  add(LOCAL_CHARTJS,
      () => window.Chart ? drawAll() : fail(),
      () => add('https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.3/chart.umd.min.js',
                () => window.Chart ? drawAll() : fail(), fail));
})();
