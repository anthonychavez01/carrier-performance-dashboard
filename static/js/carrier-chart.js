// Ranked carriers as horizontal bars with their logos on the y-axis.
// Owner: frontend & charts. Called from charts.js once Chart.js has loaded.
//
// Used twice: carriers by TEU (sea) and airlines by gross weight (air).
// Everything that differs between the two is an option, so the drawing,
// the logo axis and the value labels are written once.
//
// Data:   [{label, <valueKey>, shipments}], largest first
// Logos:  <script id="carrier-logos"> - {carrier name: URL}, built from the
//         files in static/img/carriers/ (naming rule in the README.txt there).
// A carrier with no logo file, or whose file fails to load, shows its name.
//
// Layout is decided once, from which carriers HAVE a logo URL, so the axis
// never changes width after the chart is drawn. (Re-laying it out while the
// opening animation runs left the bars starting away from zero.) A loaded
// logo only repaints; a logo that fails to load re-lays out once.

// A `series` option turns this into a grouped chart - one bar per series
// inside each carrier's row - for the year-by-year comparison. Each entry is
// {label, values}, where values[i] belongs to rows[i]. The logo axis, the
// empty state and the number formatting are shared with the single-bar
// version. What changes: a legend appears, because the bars are now told
// apart by colour, and the per-bar value labels go - ten carriers by three
// years is thirty numbers, so there they are written in the short form at a
// smaller size and any bar too thin to hold text is left to the tooltip.
function drawCarrierChart(rows, opts) {
  const {
    css, grid, bare, colors, series,
    canvasId  = 'carrierChart',
    valueKey  = 'teu',                 // which field on each row is the bar
    axisTitle = 'Total TEU',
    rowTitle  = 'Carrier',
    format    = n => Math.round(n).toLocaleString(),
    // Axis ticks and the crowded grouped bars use the short form; the full
    // one - "123,456 kg (123.5 t)" - is for tooltips and single-bar labels,
    // where there is room for it.
    axisFormat,
    emptyText = 'No TEU under these filters. TEU counts sea freight only, ' +
                'so an AIR or TRANSPORT mode filter leaves this chart empty.'
  } = opts;
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;                 // card not on the page under these filters

  if (!rows.length) {
    const d = document.createElement('div');
    d.className = 'nolib';
    d.textContent = emptyText;
    canvas.parentNode.appendChild(d);
    return;
  }

  let logos = {};
  try { logos = JSON.parse(document.getElementById('carrier-logos').textContent) || {}; }
  catch (e) { logos = {}; }

  const R_MAX = 23;                   // logo circle radius, px (shrinks if rows are tight)
  const TITLE_BAND = 24;              // room for the rotated row-axis title
  const LOGO_AXIS = TITLE_BAND + 2 * R_MAX + 12;   // y-axis width for logo rows
  const hasLogo = name => !!logos[name];           // decided up front - see above
  const images = {};                  // carrier name -> loaded <img>
  const fmt = format;
  const axisFmt = axisFormat || format;
  const short = s => s.length > 26 ? s.slice(0, 25) + '…' : s;
  const surface = css('--surface') || '#fff';
  const rule = css('--rule') || '#e7e6e6';

  // Draw each loaded logo inside a circle, centred on its bar's row.
  const logoAxis = {
    id: 'logoAxis',
    afterDraw(chart) {
      const y = chart.scales.y, ctx = chart.ctx;
      const rowH = (y.bottom - y.top) / rows.length;
      const R = Math.max(10, Math.min(R_MAX, rowH / 2 - 2));
      rows.forEach((r, i) => {
        if (!hasLogo(r.label)) return;
        const img = images[r.label];
        const cy = y.getPixelForTick(i);
        const cx = y.right - R_MAX - 6;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, 2 * Math.PI);
        ctx.fillStyle = surface;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = rule;
        ctx.stroke();
        if (!img) { ctx.restore(); return; }   // still loading: empty circle holds the place
        ctx.clip();
        ctx.imageSmoothingQuality = 'high';
        // Fit the logo inside the circle, keeping its proportions.
        const box = 2 * R * 0.8;      // corners of a square logo clip slightly
        const nw = img.naturalWidth || box, nh = img.naturalHeight || box;   // SVGs may report 0
        const k = Math.min(box / nw, box / nh);
        ctx.drawImage(img, cx - nw * k / 2, cy - nh * k / 2, nw * k, nh * k);
        ctx.restore();
      });
    }
  };

  // The value for each bar, printed at its end. Outside the bar normally;
  // inside in white when the bar runs too close to the right edge for the
  // number to fit. Chart.js has no built-in data labels and the datalabels
  // plugin is not vendored here, so this is the whole of it.
  // Every bar carries its figure. A single-bar chart has room for the full
  // form; a grouped one has three bars to the row, so it takes the short
  // form at a smaller size and skips any bar too thin to hold text.
  const valueLabels = {
    id: 'valueLabels',
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      const right = chart.chartArea.right;
      const g = chart.data.datasets.length > 1;
      ctx.save();
      ctx.font = (g ? '600 10px ' : '600 12px ') +
                 (Chart.defaults.font.family || 'sans-serif');
      ctx.textBaseline = 'middle';
      chart.data.datasets.forEach((ds, di) => {
        const meta = chart.getDatasetMeta(di);
        if (meta.hidden) return;
        meta.data.forEach((bar, i) => {
          const v = ds.data[i];
          if (v == null || (g && !v)) return;      // a year with nothing stays blank
          if (g && bar.height < 9) return;         // no room: the tooltip has it
          const text = (g ? axisFmt : fmt)(v);
          const w = ctx.measureText(text).width;
          const outside = bar.x + 8 + w <= right;
          ctx.fillStyle = outside ? css('--ink2') || '#4b5563' : surface;
          ctx.textAlign = outside ? 'left' : 'right';
          ctx.fillText(text, bar.x + (outside ? 8 : -8), bar.y);
        });
      });
      ctx.restore();
    }
  };

  const grouped = Array.isArray(series) && series.length > 0;
  const palette = Array.isArray(colors) ? colors : null;

  // The chart box is sized in CSS for a full ten rows. Comparing two
  // carriers there are two, and the bars end up marooned in white space, so
  // the box shrinks to what the rows actually need. It only ever shrinks -
  // the CSS height stays the ceiling. Set before the chart is built, so
  // Chart.js measures the final box rather than resizing into it.
  const box = canvas.parentNode;
  if (box && box.classList.contains('chartbox')) {
    const perRow = grouped ? Math.max(44, 16 + series.length * 20) : 48;
    const want = rows.length * perRow + 86;      // + axis, title and padding
    const have = box.getBoundingClientRect().height;
    if (have && want < have) box.style.height = want + 'px';
  }

  const datasets = grouped
    // categoryPercentage takes the air out from BETWEEN the carriers and
    // barPercentage out from between a carrier's own years, leaving just
    // enough of a gap to read the three as one group. The thickness cap goes
    // up to match, or the bars stay thin and the space reappears inside the
    // row instead of around it.
    ? series.map((s, i) => ({
        label: s.label,
        data: rows.map((r, j) => s.values[j] || 0),
        backgroundColor: palette ? palette[i % palette.length] : css('--c1'),
        borderRadius: 3, maxBarThickness: 26,
        categoryPercentage: 0.94, barPercentage: 0.94 }))
    : [{ data: rows.map(r => r[valueKey]), backgroundColor: colors || css('--c1'),
         borderRadius: 4, maxBarThickness: 28 }];

  const chart = new Chart(canvas, {
    type: 'bar',
    data: { labels: rows.map(r => r.label), datasets },
    options: {
      indexAxis: 'y',
      maintainAspectRatio: false,
      // Hovering anywhere along a row shows that carrier - the logo has no text.
      interaction: { mode: 'index', axis: 'y', intersect: false },
      scales: {
        x: { ...grid, beginAtZero: true, grace: grouped ? '14%' : '6%',
             title: { display: true, text: axisTitle, color: css('--ink3') },
             ticks: { callback: v => axisFmt(v) } },
        y: { ...bare,
             title: { display: true, text: rowTitle, color: css('--ink3') },
             ticks: { autoSkip: false,
                      callback: (v, i) => hasLogo(rows[i].label) ? '' : short(rows[i].label) },
             afterFit: s => { s.width = Math.max(s.width, LOGO_AXIS); } }
      },
      plugins: {
        // Grouped: the legend names the years, so the tooltip leads with the
        // carrier and lists a figure per year. Single: the figures are
        // already on the bars, so hovering only answers the one thing the
        // logo does not - which carrier is this.
        legend: grouped
          ? { display: true, position: 'top', align: 'end',
              labels: { boxWidth: 10, usePointStyle: true } }
          : { display: false },
        tooltip: grouped
          ? { callbacks: { title: items => rows[items[0].dataIndex].label,
                           label: item => item.dataset.label + '  ' +
                                          fmt(item.parsed.x || 0) } }
          : { displayColors: false,
              callbacks: { title: () => '',
                           label: item => rows[item.dataIndex].label } }
      }
    },
    plugins: [logoAxis, valueLabels]
  });

  // Load the logos. Arriving logos only repaint - the layout already has room.
  rows.forEach(r => {
    const url = logos[r.label];
    if (!url) return;
    const img = new Image();
    img.onload = () => { images[r.label] = img; chart.draw(); };
    img.onerror = () => {            // unreadable file: fall back to the name
      delete logos[r.label];
      chart.update();
    };
    img.src = url;
  });
}
