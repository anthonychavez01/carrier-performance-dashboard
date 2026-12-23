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
// Each carrier also gets a band of its own: its name above its bars, its
// logo centred beside them, and a rule between one carrier and the next.

// The grouped chart's row axis. A category axis centres each carrier's bars
// in its row; this one moves them down to sit under the carrier's name.
// band.head is the room left above the bars, band.group the bars' height.
// Registered on first use: this file loads before Chart.js does.
function registerBandScale() {
  if (Chart.registry.scales.get('carrierBand')) return;
  class CarrierBandScale extends Chart.CategoryScale {
    getPixelForValue(value, index) {
      const px = super.getPixelForValue(value, index);
      const band = this.options.band, n = this.getLabels().length;
      if (!band || !n) return px;
      const rowH = (this.bottom - this.top) / n;
      return px - rowH / 2 + band.head + band.group / 2;
    }
  }
  CarrierBandScale.id = 'carrierBand';
  CarrierBandScale.defaults = Chart.CategoryScale.defaults;
  Chart.register(CarrierBandScale);
}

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
  const TITLE_BAND = 0;               // no rotated row-axis title: the panel names the rows
  const LOGO_AXIS = TITLE_BAND + 2 * R_MAX + 12;   // y-axis width for logo rows
  const hasLogo = name => !!logos[name];           // decided up front - see above
  const images = {};                  // carrier name -> loaded <img>
  const fmt = format;
  const axisFmt = axisFormat || format;
  const short = s => s.length > 26 ? s.slice(0, 25) + '…' : s;
  const surface = css('--surface') || '#fff';
  const rule = css('--rule') || '#e7e6e6';
  const grouped = Array.isArray(series) && series.length > 0;

  // Band geometry for the grouped chart, in px: the carrier's name, then one
  // bar per year (BAR thick, on a SLOT pitch, so a hairline of white
  // separates the years), then a little air before the next carrier's rule.
  const BAR = 12, SLOT = 14, HEAD = 26, FOOT = 10;
  const groupH = grouped ? series.length * SLOT : 0;
  if (grouped) registerBandScale();

  // Draw each loaded logo inside a circle, centred on its bar's row.
  const logoAxis = {
    id: 'logoAxis',
    afterDraw(chart) {
      const y = chart.scales.y, ctx = chart.ctx;
      const rowH = (y.bottom - y.top) / rows.length;
      const R = Math.max(10, Math.min(R_MAX, rowH / 2 - 2));
      rows.forEach((r, i) => {
        // Grouped bands centre the logo in the whole band (name and bars);
        // the single-bar chart centres it on the bar.
        const cy = grouped ? y.top + (i + 0.5) * rowH : y.getPixelForTick(i);
        const cx = y.right - R_MAX - 6;
        if (!hasLogo(r.label)) {
          if (!grouped) return;      // the axis tick already names it
          // No logo: a circle with the carrier's initials holds its place.
          const initials = r.label.split(/[\s-]+/).filter(Boolean)
                                  .slice(0, 2).map(w => w[0]).join('').toUpperCase();
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, R, 0, 2 * Math.PI);
          ctx.fillStyle = surface; ctx.fill();
          ctx.lineWidth = 1; ctx.strokeStyle = rule; ctx.stroke();
          ctx.fillStyle = css('--ink3') || '#6b7a86';
          ctx.font = '600 12px ' + (Chart.defaults.font.family || 'sans-serif');
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(initials, cx, cy + 0.5);
          ctx.restore();
          return;
        }
        const img = images[r.label];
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
      ctx.font = (g ? '500 11px ' : '500 12.5px ') +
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
          ctx.fillStyle = outside ? css('--ink2') || '#3f4e5a' : surface;
          ctx.textAlign = outside ? 'left' : 'right';
          ctx.fillText(text, bar.x + (outside ? 8 : -8), bar.y);
        });
      });
      ctx.restore();
    }
  };

  // The grouped chart's bands: a rule across the full width above each
  // carrier, and the carrier's name over its bars. Drawn under the bars.
  const bands = {
    id: 'carrierBands',
    beforeDatasetsDraw(chart) {
      if (!grouped) return;
      const y = chart.scales.y, ctx = chart.ctx, area = chart.chartArea;
      const rowH = (y.bottom - y.top) / rows.length;
      ctx.save();
      ctx.strokeStyle = rule;
      ctx.lineWidth = 1;
      ctx.fillStyle = css('--ink') || '#111827';
      ctx.font = '600 13px ' + (Chart.defaults.font.family || 'sans-serif');
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      rows.forEach((r, i) => {
        const top = Math.round(y.top + i * rowH) + 0.5;     // crisp 1px rule
        ctx.beginPath();
        ctx.moveTo(y.left, top);
        ctx.lineTo(area.right, top);
        ctx.stroke();
        // A name wider than the chart is cut short; the tooltip has it whole.
        let name = r.label;
        const room = area.right - area.left;
        while (name.length > 4 && ctx.measureText(name).width > room) name = name.slice(0, -2);
        if (name !== r.label) name = name.slice(0, -1).trimEnd() + '…';
        ctx.fillText(name, area.left, top + HEAD - 9);
      });
      ctx.restore();
    }
  };

  const palette = Array.isArray(colors) ? colors : null;

  // The chart box is sized in CSS for a full ten rows. Comparing two
  // carriers there are two, and the bars end up marooned in white space, so
  // the box shrinks to what the rows actually need. It only ever shrinks -
  // the CSS height stays the ceiling. Set before the chart is built, so
  // Chart.js measures the final box rather than resizing into it.
  const box = canvas.parentNode;
  if (box && box.classList.contains('chartbox')) {
    // A grouped chart is sized to its bands exactly, growing or shrinking,
    // so every band has room for its name, its bars and the air below.
    const perRow = grouped ? HEAD + groupH + FOOT : 48;
    const want = rows.length * perRow + (grouped ? 72 : 86);   // + legend/axis
    const have = box.getBoundingClientRect().height;
    if (grouped || (have && want < have)) box.style.height = want + 'px';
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
        backgroundColor: palette ? palette[i % palette.length] : css('--sea'),
        borderRadius: 1, barThickness: SLOT, maxBarThickness: BAR }))
    : [{ data: rows.map(r => r[valueKey]), backgroundColor: colors || css('--sea'),
         borderRadius: 2, maxBarThickness: 22 }];

  const chart = new Chart(canvas, {
    type: 'bar',
    data: { labels: rows.map(r => r.label), datasets },
    options: {
      indexAxis: 'y',
      maintainAspectRatio: false,
      // Hovering anywhere along a row shows that carrier - the logo has no text.
      interaction: { mode: 'index', axis: 'y', intersect: false },
      scales: {
        // The panel title names the measure and the rows; the axes carry
        // figures and names only.
        x: { ...grid, beginAtZero: true, grace: grouped ? '14%' : '10%',
             title: { display: false, text: axisTitle },
             ticks: { ...(grid.ticks || {}), maxTicksLimit: 6, maxRotation: 0,
                      callback: v => axisFmt(v) } },
        y: { ...bare,
             ...(grouped ? { type: 'carrierBand', band: { head: HEAD, group: groupH } } : {}),
             title: { display: false, text: rowTitle },
             ticks: { autoSkip: false, color: css('--ink'), font: { size: 12.5 },
                      // Grouped: the band writes the name above the bars.
                      callback: (v, i) => grouped || hasLogo(rows[i].label) ? '' : short(rows[i].label) },
             afterFit: s => { s.width = Math.max(s.width, LOGO_AXIS); } }
      },
      plugins: {
        // Grouped: the legend names the years, so the tooltip leads with the
        // carrier and lists a figure per year. Single: the figures are
        // already on the bars, so hovering only answers the one thing the
        // logo does not - which carrier is this.
        legend: grouped
          ? { display: true, position: 'top', align: 'end',
              labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true,
                        pointStyle: 'circle', padding: 14 } }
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
    plugins: [bands, logoAxis, valueLabels]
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
