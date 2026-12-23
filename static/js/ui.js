// Small page-wide touches. Owner: frontend & charts.
//
// The (i) notes beside chart titles: their text lives in a title attribute,
// which the browser shows late and unstyled. Here it becomes a note that
// appears at once on hover or keyboard focus, and is read out as the
// element's label. Without this script the title still works.
(function () {
  let tip = null, owner = null;

  function show(el) {
    hide();
    owner = el;
    el.classList.add('on');
    tip = document.createElement('div');
    tip.className = 'tip';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = el.dataset.note;
    document.body.appendChild(tip);
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
    const left = Math.min(Math.max(8, r.left + r.width / 2 - 24), innerWidth - t.width - 8);
    const below = r.bottom + 8 + t.height < innerHeight;
    tip.style.left = left + 'px';
    tip.style.top = (below ? r.bottom + 8 : r.top - t.height - 8) + 'px';
  }
  function hide() {
    if (tip) tip.remove();
    if (owner) owner.classList.remove('on');
    tip = owner = null;
  }

  document.querySelectorAll('.info[title]').forEach(el => {
    el.dataset.note = el.getAttribute('title');
    el.setAttribute('aria-label', el.dataset.note);
    el.removeAttribute('title');
    el.addEventListener('pointerenter', () => show(el));
    el.addEventListener('pointerleave', hide);
    el.addEventListener('focus', () => show(el));
    el.addEventListener('blur', hide);
  });
  addEventListener('scroll', hide, { passive: true });
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
})();

// ---- Trade and Mode as menus ---------------------------------------------
// The filter bar's selects become single-choice menus that look and move
// like the pickers beside them. The <select> stays in the form, hidden, and
// is what submits: a pick only sets its value, so Apply works exactly as
// before, and without this script the plain select is still there.
(function () {
  // Each option wears the colour it has on the charts.
  const DOT = { SEA: '--sea', AIR: '--air', TRANSPORT: '--land',
                'SEA CLEARANCE': '--sea-2', 'AIR CLEARANCE': '--air-2',
                EXPORT: '--abroad', IMPORT: '--india' };
  const swatch = (v, keepPlace) => {
    if (!DOT[v] && !keepPlace) return null;
    const i = document.createElement('i');
    i.className = 'swatch' + (DOT[v] ? '' : ' blank');
    if (DOT[v]) i.style.background = 'var(' + DOT[v] + ')';
    return i;
  };

  document.querySelectorAll('form.filters > label > select').forEach(sel => {
    const label = sel.parentElement;
    const title = [...label.childNodes].filter(n => n.nodeType === 3)
                    .map(n => n.textContent).join('').trim();
    const field = document.createElement('div');
    field.className = 'field';
    const box = document.createElement('details');
    box.className = 'multi single';
    const summary = document.createElement('summary');
    const panel = document.createElement('div');
    panel.className = 'panel';
    const ul = document.createElement('ul');
    const group = 'menu-' + sel.name;

    // When some options have a dot, the rest keep its place, so the names
    // line up down the menu.
    const dotted = [...sel.options].some(o => DOT[o.value]);
    [...sel.options].forEach(opt => {
      const li = document.createElement('li');
      const lab = document.createElement('label');
      const r = document.createElement('input');
      r.type = 'radio';
      r.name = group;
      r.value = opt.value;
      r.setAttribute('form', 'menu-' + sel.name);   // a group, never submitted
      r.checked = opt.selected;
      const text = document.createElement('span');
      text.textContent = opt.textContent;
      lab.append(...[r, swatch(opt.value, dotted), text].filter(Boolean));
      li.append(lab);
      ul.append(li);
    });
    panel.append(ul);
    box.append(summary, panel);

    function show() {
      const opt = sel.options[sel.selectedIndex];
      const dot = swatch(sel.value);
      summary.replaceChildren(...[dot, opt ? opt.textContent : ''].filter(Boolean));
      summary.setAttribute('aria-label', title + ': ' + (opt ? opt.textContent : ''));
      box.classList.toggle('set', !!sel.value);
    }
    ul.addEventListener('change', e => {
      sel.value = e.target.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      show();
    });
    // A pointer pick is final: close. Keys move through the options and
    // Enter or Space closes.
    ul.addEventListener('click', e => {
      if (e.target.closest('label') && e.detail) setTimeout(() => window.Menus && Menus.close(box), 90);
    });
    ul.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (window.Menus) Menus.close(box);
        summary.focus();
      }
    });
    box.addEventListener('toggle', () => {
      if (box.open) {
        const on = ul.querySelector('input:checked') || ul.querySelector('input');
        if (on) setTimeout(() => on.focus({ preventScroll: true }), 0);
      }
    });

    sel.hidden = true;
    field.append(title, box, sel);
    label.replaceWith(field);
    show();
  });
})();

// ---- From and To as date menus -----------------------------------------------
// Each date field becomes a small calendar built like the menus beside it:
// a month of days, with the month and the year in the header as buttons that
// swap the days for a grid of months or years. Only years with jobs on record
// are offered, and days outside the record (the inputs' min and max) are
// greyed and cannot be picked; nor can a From after To, or a To before From.
// The date inputs stay in the form, hidden, and are what submit, so the
// backend sees from/to exactly as before; without this script the plain date
// fields are still there.
(function () {
  const form = document.querySelector('form.filters');
  const fromIn = form && form.querySelector('input[name=from]');
  const toIn = form && form.querySelector('input[name=to]');
  if (!fromIn || !toIn || !fromIn.parentElement.matches('label')) return;

  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const MONTH = ['January','February','March','April','May','June','July',
                 'August','September','October','November','December'];
  const WEEKDAY = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const day = (y, m, d) => new Date(y, m, d);       // local midnight; m and d may overflow
  const parse = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
                       return m ? day(+m[1], m[2] - 1, +m[3]) : null; };
  const iso = d => d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
                       '-' + String(d.getDate()).padStart(2, '0') : '';
  const same = (a, b) => !!a && !!b && a.getTime() === b.getTime();
  const long = d => d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear();
  const t = new Date(), today = day(t.getFullYear(), t.getMonth(), t.getDate());

  // The jobs on record. Either end may be missing (an empty database).
  const LO = parse(fromIn.min), HI = parse(fromIn.max);

  const h = (tag, cls, text) => { const e = document.createElement(tag);
    if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const svg = (path, size) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('width', size); s.setAttribute('height', size);
    s.setAttribute('aria-hidden', 'true'); s.innerHTML = path; return s; };
  const stroke = d => '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';
  const CAL = '<rect x="2.25" y="3.25" width="11.5" height="10.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/>' +
              '<path d="M2.5 6.75h11M5.5 1.75v3M10.5 1.75v3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>';
  const DOWN = stroke('M4.5 6.5L8 10l3.5-3.5'), LEFT = stroke('M10 3.5L5.5 8l4.5 4.5'),
        RIGHT = stroke('M6 3.5l4.5 4.5L6 12.5');

  const pickers = [];

  function picker(input, title) {
    const other = () => pickers.find(p => p.input !== input);
    // This field's bounds: the record, narrowed by the other end.
    const bounds = () => {
      const o = other() && parse(other().input.value);
      let lo = LO, hi = HI;
      if (o && input === fromIn && (!hi || o < hi)) hi = o;
      if (o && input === toIn && (!lo || o > lo)) lo = o;
      return { lo, hi };
    };
    const allowed = d => { const { lo, hi } = bounds(); return (!lo || d >= lo) && (!hi || d <= hi); };
    const monthOpen = (y, m) => { const { lo, hi } = bounds();
      return (!lo || day(y, m + 1, 0) >= lo) && (!hi || day(y, m, 1) <= hi); };

    let value = parse(input.value);
    let view;                 // first of the month on show
    let mode = 'days';        // 'days' | 'months' | 'years'
    let cursor;               // the day keys move from

    const field = h('div', 'field datefield');
    const box = h('details', 'multi datepick');   // no data-name: not a checklist
    const summary = h('summary');
    const text = h('span', 'txt');
    summary.append(svg(CAL, 15), text);
    const panel = h('div', 'panel');

    const head = h('div', 'cal-head');
    const prev = h('button', 'cal-step'), next = h('button', 'cal-step');
    prev.type = next.type = 'button';
    prev.setAttribute('aria-label', 'Previous month');
    next.setAttribute('aria-label', 'Next month');
    prev.append(svg(LEFT, 16)); next.append(svg(RIGHT, 16));
    const monthBtn = h('button', 'cal-pick'), yearBtn = h('button', 'cal-pick');
    monthBtn.type = yearBtn.type = 'button';
    const monthTxt = h('span'), yearTxt = h('span');
    monthBtn.append(monthTxt, svg(DOWN, 14));
    yearBtn.append(yearTxt, svg(DOWN, 14));
    const picks = h('div', 'cal-picks');
    picks.append(monthBtn, yearBtn);
    head.append(prev, picks, next);

    const body = h('div', 'cal-body');
    const foot = h('div', 'cal-foot');
    const clear = h('button', 'link', 'Clear');
    const todayBtn = h('button', 'link', 'Today');
    clear.type = todayBtn.type = 'button';
    foot.append(clear, todayBtn);
    panel.append(head, body, foot);
    box.append(summary, panel);

    const firstOf = d => day(d.getFullYear(), d.getMonth(), 1);
    // A month inside the record to start from: the value, else today, else
    // the nearer end of the record.
    function home() {
      const { lo, hi } = bounds();
      let d = value || today;
      if (lo && d < lo) d = lo;
      if (hi && d > hi) d = hi;
      return d;
    }

    function show() {
      text.textContent = value ? long(value) : 'Select date';
      text.classList.toggle('none', !value);
      summary.setAttribute('aria-label', title + ': ' + (value ? long(value) : 'any date'));
      box.classList.toggle('set', !!value);
      input.value = iso(value);
    }

    function render(focus) {
      const y = view.getFullYear(), m = view.getMonth();
      monthTxt.textContent = MON[m];
      yearTxt.textContent = y;
      monthBtn.setAttribute('aria-label', 'Month: ' + MONTH[m] + '. Choose another');
      yearBtn.setAttribute('aria-label', 'Year: ' + y + '. Choose another');
      monthBtn.setAttribute('aria-expanded', mode === 'months');
      yearBtn.setAttribute('aria-expanded', mode === 'years');
      monthBtn.classList.toggle('on', mode === 'months');
      yearBtn.classList.toggle('on', mode === 'years');
      head.classList.toggle('picking', mode !== 'days');
      const { lo, hi } = bounds();
      todayBtn.disabled = !allowed(today);
      prev.disabled = mode !== 'days' || (!!lo && view <= firstOf(lo));
      next.disabled = mode !== 'days' || (!!hi && view >= firstOf(hi));

      if (mode === 'days') {
        const week = h('div', 'cal-week');
        week.setAttribute('aria-hidden', 'true');
        ['Su','Mo','Tu','We','Th','Fr','Sa'].forEach(w => week.append(h('span', null, w)));
        const grid = h('div', 'cal-days');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', MONTH[m] + ' ' + y);
        // Six weeks always, so the menu keeps its height month to month.
        const lead = day(y, m, 1).getDay();
        if (!cursor || cursor.getMonth() !== m || cursor.getFullYear() !== y)
          cursor = value && value.getMonth() === m && value.getFullYear() === y ? value
                 : same(firstOf(today), view) ? today : day(y, m, 1);
        for (let i = 0; i < 42; i++) {
          const d = day(y, m, 1 - lead + i);
          const b = h('button', 'cal-day', String(d.getDate()));
          b.type = 'button';
          b.dataset.d = iso(d);
          b.setAttribute('aria-label', WEEKDAY[d.getDay()] + ' ' + long(d));
          if (d.getMonth() !== m) b.classList.add('out');
          if (same(d, today)) { b.classList.add('today'); b.setAttribute('aria-current', 'date'); }
          if (same(d, value)) { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); }
          b.disabled = !allowed(d);
          b.tabIndex = same(d, cursor) ? 0 : -1;
          grid.append(b);
        }
        if (!grid.querySelector('[tabindex="0"]:not(:disabled)')) {
          const first = grid.querySelector('.cal-day:not(.out):not(:disabled)');
          if (first) { grid.querySelectorAll('[tabindex="0"]').forEach(b => b.tabIndex = -1); first.tabIndex = 0; }
        }
        body.replaceChildren(week, grid);
      } else if (mode === 'months') {
        const grid = h('div', 'cal-tiles');
        MON.forEach((name, i) => {
          const b = h('button', 'cal-tile', name);
          b.type = 'button';
          b.dataset.m = i;
          b.setAttribute('aria-label', MONTH[i] + ' ' + y);
          b.disabled = !monthOpen(y, i);
          if (i === m) b.classList.add('on');
          if (value && value.getFullYear() === y && value.getMonth() === i) b.classList.add('has');
          grid.append(b);
        });
        body.replaceChildren(grid);
      } else {
        // Only years with jobs on record.
        const grid = h('div', 'cal-tiles');
        const y0 = (LO || today).getFullYear(), y1 = (HI || today).getFullYear();
        for (let yr = y0; yr <= y1; yr++) {
          const b = h('button', 'cal-tile', String(yr));
          b.type = 'button';
          b.dataset.y = yr;
          b.disabled = ![...Array(12).keys()].some(i => monthOpen(yr, i));
          if (yr === y) b.classList.add('on');
          if (value && value.getFullYear() === yr) b.classList.add('has');
          grid.append(b);
        }
        body.replaceChildren(grid);
      }
      if (focus) {
        const f = body.querySelector('.cal-day[tabindex="0"]') ||
                  body.querySelector('.cal-tile.on:not(:disabled)') ||
                  body.querySelector('button:not(:disabled)');
        if (f) f.focus({ preventScroll: true });
      }
    }

    // Keep the month on show inside the bounds.
    function go(d, focus) {
      const { lo, hi } = bounds();
      let v = firstOf(d);
      if (lo && v < firstOf(lo)) v = firstOf(lo);
      if (hi && v > firstOf(hi)) v = firstOf(hi);
      view = v;
      render(focus);
    }

    function choose(d) {
      value = d;
      show();
      other() && other().refresh();
      if (window.Menus) Menus.close(box); else box.open = false;
      summary.focus();
    }

    prev.addEventListener('click', () => go(day(view.getFullYear(), view.getMonth() - 1, 1)));
    next.addEventListener('click', () => go(day(view.getFullYear(), view.getMonth() + 1, 1)));
    monthBtn.addEventListener('click', () => { mode = mode === 'months' ? 'days' : 'months'; render(true); });
    yearBtn.addEventListener('click', () => { mode = mode === 'years' ? 'days' : 'years'; render(true); });
    clear.addEventListener('click', () => {
      value = null; show(); other() && other().refresh(); mode = 'days'; go(home(), true);
    });
    todayBtn.addEventListener('click', () => { if (allowed(today)) choose(today); });

    body.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.d) choose(parse(b.dataset.d));
      else if (b.dataset.m) { mode = 'days'; go(day(view.getFullYear(), +b.dataset.m, 1), true); }
      else if (b.dataset.y) {
        // Keep the month when the new year has it; otherwise the nearest one it does.
        const yr = +b.dataset.y, { lo, hi } = bounds();
        let d = day(yr, view.getMonth(), 1);
        if (lo && day(yr, view.getMonth() + 1, 0) < lo) d = firstOf(lo);
        if (hi && d > hi) d = firstOf(hi);
        mode = 'days'; go(d, true);
      }
    });

    // Arrows walk the days by day and week, Home/End to the week's ends,
    // Page Up/Down by month; the month on show follows.
    body.addEventListener('keydown', e => {
      const b = e.target.closest('.cal-day');
      if (!b) return;
      const d = parse(b.dataset.d);
      let n = null;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (step) n = day(d.getFullYear(), d.getMonth(), d.getDate() + step);
      else if (e.key === 'Home') n = day(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
      else if (e.key === 'End') n = day(d.getFullYear(), d.getMonth(), d.getDate() + 6 - d.getDay());
      else if (e.key === 'PageUp' || e.key === 'PageDown') {
        const k = e.key === 'PageUp' ? -1 : 1;
        const last = day(d.getFullYear(), d.getMonth() + k + 1, 0).getDate();
        n = day(d.getFullYear(), d.getMonth() + k, Math.min(d.getDate(), last));
      }
      if (!n) return;
      e.preventDefault();
      e.stopPropagation();
      if (!allowed(n)) return;
      cursor = n;
      go(n, true);
    });

    box.addEventListener('toggle', () => {
      if (!box.open) return;
      mode = 'days';
      cursor = null;
      view = null;
      go(home());
      setTimeout(() => { const f = body.querySelector('.cal-day[tabindex="0"]'); if (f) f.focus({ preventScroll: true }); }, 0);
    });

    const label = input.parentElement;
    input.hidden = true;
    field.append(title, box, input);
    label.replaceWith(field);
    show();
    return { input, refresh: () => { if (box.open) render(); } };
  }

  pickers.push(picker(fromIn, 'From'), picker(toIn, 'To'));
})();

// ---- Filter menus -------------------------------------------------------
// A menu grows out of the button that opened it and shrinks back into it.
// The motion can be interrupted: clicking again while a menu is opening or
// closing turns it round from wherever it is on screen, never from either
// end, so nothing jumps. One menu at a time. Pickers' own scripts close a
// menu through Menus.close, so every way out (button, Escape, a click
// elsewhere) moves the same way. Without this script <details> still opens
// and closes, instantly.
window.Menus = (function () {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const state = new WeakMap();           // box -> { anim, dir: 'in' | 'out' }
  const panel = box => box.querySelector('.panel');

  function animation(box) {
    const p = panel(box);
    const frames = still.matches
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [{ opacity: 0, transform: 'translateY(-6px) scale(.965)' },
         { opacity: 1, transform: 'none' }];
    // Critically damped feel: fast out of the gate, settles with no overshoot.
    const anim = p.animate(frames, { duration: still.matches ? 120 : 230,
                                     easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'both' });
    anim.onfinish = () => {
      const s = state.get(box);
      if (!s || s.anim !== anim) return;
      if (s.dir === 'out') box.open = false;
      anim.cancel();
      state.delete(box);
    };
    return anim;
  }

  function open(box) {
    document.querySelectorAll('details.multi[open]').forEach(o => { if (o !== box) close(o); });
    const s = state.get(box);
    if (s && s.dir === 'out') {          // closing: turn round from here
      s.dir = 'in';
      s.anim.updatePlaybackRate(1);
      return;
    }
    if (box.open || !panel(box)) { box.open = true; return; }
    box.open = true;
    state.set(box, { anim: animation(box), dir: 'in' });
  }

  function close(box) {
    if (!box.open) return;
    if (!panel(box) || !panel(box).animate) { box.open = false; return; }
    const s = state.get(box);
    if (s && s.dir === 'out') return;
    if (s) {                             // opening: turn round from here
      s.dir = 'out';
      s.anim.updatePlaybackRate(-1.5);
      return;
    }
    const anim = animation(box);         // fully open: play it backwards
    anim.pause();
    anim.currentTime = anim.effect.getTiming().duration;
    anim.playbackRate = -1.5;            // leaving is quicker than arriving
    state.set(box, { anim, dir: 'out' });
    anim.play();
  }

  document.querySelectorAll('details.multi').forEach(box => {
    const summary = box.querySelector('summary');
    if (!summary || !panel(box)) return;
    summary.addEventListener('click', e => {
      if (box.classList.contains('off')) return;
      e.preventDefault();
      const s = state.get(box);
      const opening = !box.open || (s && s.dir === 'out');
      opening ? open(box) : close(box);
    });

    // Arrow keys walk the list, from the search field down and back up.
    // Radios move themselves, so they are left to the browser.
    panel(box).addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const t = e.target;
      if (t.type === 'radio') return;
      const rows = [...box.querySelectorAll('li:not([hidden]) input:not(:disabled)')];
      const search = box.querySelector('input[type=search]');
      if (!rows.length) return;
      if (t === search) {
        if (e.key === 'ArrowDown') { e.preventDefault(); rows[0].focus(); }
        return;
      }
      const i = rows.indexOf(t);
      if (i < 0) return;
      e.preventDefault();
      const next = i + (e.key === 'ArrowDown' ? 1 : -1);
      if (next < 0) (search || rows[0]).focus();
      else rows[Math.min(next, rows.length - 1)].focus();
    });
  });

  // Every menu closes on Escape or a click elsewhere, the same way.
  // The click's path, not its target: a menu that redraws itself under the
  // pointer (a month turning over) has already let go of the target.
  document.addEventListener('click', e => {
    const path = e.composedPath();
    document.querySelectorAll('details.multi[open]').forEach(box => {
      if (!path.includes(box)) close(box);
    });
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('details.multi[open]').forEach(box => {
      close(box);
      const s = box.querySelector('summary');
      if (s) s.focus();
    });
  });

  return { open, close };
})();

// A select or date that is narrowing the page looks it, like the menus.
document.querySelectorAll('form.filters select, form.filters input[type=date]').forEach(el => {
  const mark = () => el.classList.toggle('set', !!el.value);
  mark();
  el.addEventListener('change', mark);
});
