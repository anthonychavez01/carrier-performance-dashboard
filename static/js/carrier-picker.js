// Owner: frontend & charts.
// The <details> checklists in the filter bar: shipping lines, airlines, years.
// Without this script each one is still a working checklist that submits its
// own checkboxes; with it you get search, a cap, a live summary, and pick
// order preserved (pick order fixes each carrier's colour on the page).
//
// Pickers that submit the SAME parameter share one list of picks, one cap and
// one set of hidden inputs - the two carrier pickers are one filter wearing
// two coats, so picking 4 shipping lines must leave room for only 2 airlines
// rather than another 6. data-name says which parameter a picker feeds.
(function () {
  const all = [...document.querySelectorAll('.multi[data-name]')];
  if (!all.length) return;
  const form = all[0].closest('form');

  const groups = {};                       // parameter name -> its pickers
  all.forEach(box => (groups[box.dataset.name] ||= []).push(box));
  Object.entries(groups).forEach(([name, boxes]) => group(name, boxes));

  function group(name, pickers) {
    const MAX = Math.max(...pickers.map(p => +p.dataset.max || 0)) || Infinity;

    // Values that are applied but listed by no picker on this page - a
    // shipping line still filtering while the Air mode hides its picker.
    // They join the pick order so the cap and the hidden inputs account for
    // them, and their own inputs go, so nothing is submitted twice.
    const orphans = [...form.querySelectorAll(`input[data-orphan][name="${name}"]`)];
    let order = orphans.map(i => i.value);
    orphans.forEach(i => i.remove());

    const inputs = [];                     // every checkbox in this group
    pickers.forEach(p => p.querySelectorAll('li input').forEach(b => {
      if (b.checked && !order.includes(b.value)) order.push(b.value);
      // The holder below submits instead, so no list input may. A checkbox
      // just loses its name. A radio must keep it - radios are one group,
      // one choice at a time, only while they share a name - so it is
      // attached to a form that does not exist instead: still a group, never
      // submitted. (Dropping the name let several branches look ticked while
      // only the last one was applied.)
      if (b.type === 'radio') b.setAttribute('form', 'picker-' + name);
      else b.removeAttribute('name');
      inputs.push(b);
    }));

    const holder = document.createElement('span');
    holder.hidden = true;
    form.appendChild(holder);

    function sync() {
      holder.replaceChildren(...order.map(v =>
        Object.assign(document.createElement('input'),
                      { type: 'hidden', name, value: v })));
      const full = order.length >= MAX;
      inputs.forEach(b => {
        b.disabled = full && !b.checked;
        // A picked carrier shows the colour it will wear on every chart:
        // its place in the pick order, the same slot the page gives it.
        const li = b.closest('li'), at = order.indexOf(b.value);
        if (MAX !== Infinity && at >= 0 && b.checked) {
          li.classList.add('slot');
          li.style.setProperty('--slot', 'var(--k' + (at + 1) + ')');
        } else if (li.classList.contains('slot')) {
          li.classList.remove('slot');
          li.style.removeProperty('--slot');
        }
      });
      pickers.forEach(p => summarise(p, full));
    }

    function summarise(box, full) {
      // A picker counts only the values it actually lists, so the Airline
      // picker never claims a shipping line that is still applied.
      // What a picker lists is not always what it submits: a branch is
      // listed as North Hub and submitted as the whole company name, so the
      // summary takes the label the list shows when there is one.
      const mine = [...box.querySelectorAll('li input')];
      const values = mine.map(b => b.value);
      // The empty value is the "All" row: no filter, so it is never a pick.
      const picked = order.filter(v => v && values.includes(v));
      const shown = v => {
        const input = mine.find(b => b.value === v);
        return (input && input.dataset.label) || v;
      };
      const one = box.dataset.one || name;
      const many = box.dataset.many || one + 's';
      const summary = box.querySelector('summary');
      box.classList.toggle('set', picked.length > 0);
      if (summary) {
        summary.textContent = !picked.length ? 'All ' + many
                            : picked.length === 1 ? shown(picked[0])
                            : picked.length + ' ' + many;
      }
      const hint = box.querySelector('.hint');
      if (hint && MAX !== Infinity) {
        hint.dataset.rest ||= hint.textContent;
        hint.classList.toggle('full', full);
        hint.textContent = full
          ? MAX + ' selected, the most that can be compared. Untick one to swap.'
          : order.length ? order.length + ' selected. Pick up to ' + MAX + '.'
          : hint.dataset.rest;
      }
    }

    pickers.forEach(box => {
      box.addEventListener('change', e => {
        const b = e.target;
        if (!b.matches('li input')) return;
        if (b.type === 'radio') {
          // One at a time. The browser unticks the previous radio without
          // firing an event for it, so the whole pick order is replaced
          // rather than added to. The empty value is the "All" row.
          order = b.value ? [b.value] : [];
        } else if (b.checked) {
          if (!order.includes(b.value)) order.push(b.value);
        } else {
          order = order.filter(v => v !== b.value);
        }
        sync();
      });

      const search = box.querySelector('input[type=search]');
      const empty = box.querySelector('.empty');
      const items = [...box.querySelectorAll('li')];
      if (search) {
        search.addEventListener('input', () => {
          const q = search.value.trim().toLowerCase();
          let shown = 0;
          items.forEach(li => {
            const hit = !q || li.textContent.toLowerCase().includes(q);
            li.hidden = !hit;
            shown += hit;
            mark(li.querySelector('label > span'), hit && q);
          });
          if (empty) empty.hidden = shown > 0;
        });
        // Enter in the search box should not submit half-made picks.
        search.addEventListener('keydown', e => {
          if (e.key === 'Enter') e.preventDefault();
        });
        box.addEventListener('toggle', () => {
          if (box.open) setTimeout(() => search.focus(), 0);
        });
      }

      // The part of a name that matches the search, picked out in the row.
      function mark(span, q) {
        if (!span || span.children.length && !span.dataset.text) return;
        const text = span.dataset.text ||= span.textContent;
        const at = q ? text.toLowerCase().indexOf(q) : -1;
        if (at < 0) { span.textContent = text; return; }
        const m = document.createElement('mark');
        m.textContent = text.slice(at, at + q.length);
        span.replaceChildren(text.slice(0, at), m, text.slice(at + q.length));
      }

      const clear = box.querySelector('[data-clear]');
      if (clear) clear.addEventListener('click', () => {
        // Clears only what this picker lists, so clearing the airlines does
        // not quietly drop the shipping lines picked beside them.
        const mine = [...box.querySelectorAll('li input')];
        const values = mine.map(b => b.value);
        order = order.filter(v => !values.includes(v));
        mine.forEach(b => b.checked = false);
        // A radio group is never empty on screen: clearing it means picking
        // the "All" row back, or the summary would disagree with the list.
        const all = mine.find(b => b.type === 'radio' && !b.value);
        if (all) all.checked = true;
        sync();
        if (search) search.focus();
      });

      const shut = () => window.Menus ? Menus.close(box) : (box.open = false);
      document.addEventListener('click', e => {
        if (box.open && !box.contains(e.target)) shut();
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && box.open) {
          shut();
          const s = box.querySelector('summary');
          if (s) s.focus();
        }
      });
    });

    sync();
  }
})();
