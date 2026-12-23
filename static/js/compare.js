// Carrier comparison trend chart. Owner: frontend & charts.
// drawCompare() is called by charts.js once Chart.js has loaded,
// only when the payload has a `compare` block (2+ carriers selected).

function compact(v) {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return Math.round(v / 1e3).toLocaleString() + 'K';
  return Math.round(v).toLocaleString();
}

function drawCompare(C, css, grid, bare) {
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  // Air weight arrives in kg and reads as tonnes, as it does everywhere else
  // on the page. Which measures are on offer is decided in compare.html - two
  // airlines get Air weight where two shipping lines get TEU - so the
  // formatters are read off the buttons rather than listed again here.
  const count = v => Math.round(v).toLocaleString();
  // kg leads, tonnes in brackets - the same way every other weight on the
  // page is written. Axis ticks take the short form so the gridlines stay
  // readable; the tooltip gets the full one.
  const kgShort = kg => Math.round(kg).toLocaleString() + ' kg';
  const kgTon = kg => kgShort(kg) + ' (' +
    (kg / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' t)';
  const FMT = { count: count, kg: kgTon };
  const AXIS = { count: count, kg: kgShort };
  const fmtOf = { shipments: count }, axisOf = { shipments: count };
  document.querySelectorAll('.seg [data-measure]').forEach(b => {
    fmtOf[b.dataset.measure] = FMT[b.dataset.fmt] || count;
    axisOf[b.dataset.measure] = AXIS[b.dataset.fmt] || count;
  });
  const fmt = m => fmtOf[m] || count;
  const axisFmt = m => axisOf[m] || count;
  let measure = 'shipments';

  const chart = new Chart(document.getElementById('compareChart'), {
    type: 'line',
    data: {
      labels: C.months.map(m => MON[+m.slice(5) - 1] + ' ' + m.slice(2, 4)),
      datasets: C.carriers.map(c => {
        const col = css('--k' + c.slot);
        return { label: c.name, data: C.series[c.name][measure],
                 borderColor: col, backgroundColor: col, borderWidth: 2, cubicInterpolationMode: 'monotone',
                 pointRadius: 0, pointHoverRadius: 5, pointHitRadius: 12,
                 pointBorderColor: css('--surface'), pointBorderWidth: 2 };
      })
    },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: true, position: 'top', align: 'start',
                  labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true,
                            pointStyle: 'circle', padding: 16 } },
        tooltip: { itemSort: (a, b) => b.parsed.y - a.parsed.y,
                   callbacks: { label: ctx => ' ' + ctx.dataset.label + ': ' + fmt(measure)(ctx.parsed.y) } }
      },
      scales: { x: { ...bare, ticks: { maxRotation: 0, autoSkipPadding: 14 } },
                y: { ...grid, beginAtZero: true,
                     ticks: { ...(grid.ticks || {}), maxTicksLimit: 6,
                              callback: v => axisFmt(measure)(v) } } }
    }
  });

  document.querySelectorAll('.seg [data-measure]').forEach(btn => btn.addEventListener('click', () => {
    measure = btn.dataset.measure;
    document.querySelectorAll('.seg [data-measure]').forEach(b =>
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
    chart.data.datasets.forEach((ds, i) => ds.data = C.series[C.carriers[i].name][measure]);
    chart.update();
  }));
}
