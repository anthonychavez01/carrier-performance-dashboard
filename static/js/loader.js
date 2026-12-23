// The loader: a shipping lane drawing itself between two ports, on a frosted
// sheet that blurs the page behind it. Owner: frontend & charts.
//
// Up while a page loads, and again the moment the page is being left - a
// filter applied, a chip removed, a link followed, a refresh, signing in or
// out - so a click never looks as if it went nowhere while the server works.
// Anything else can call Loader.show(message) and Loader.hide().
window.Loader = (function () {
  const el = document.getElementById('loader');
  if (!el) return { show() {}, hide() {} };
  const text = el.querySelector('.loader-text');
  el.classList.remove('boot');           // the script has it now (see the CSS)

  // The message carries over to the page being loaded, so "Applying
  // filters" does not turn into "Loading" halfway through.
  const KEY = 'loader-message';
  const store = (fn) => { try { return fn(sessionStorage); } catch (e) { return null; } };
  const carried = store(s => { const m = s.getItem(KEY); s.removeItem(KEY); return m; });
  if (carried) text.textContent = carried;

  function show(message, leaving) {
    text.textContent = message || 'Loading';
    el.classList.add('on');
    document.documentElement.setAttribute('aria-busy', 'true');
    if (leaving) store(s => s.setItem(KEY, text.textContent));
  }
  function hide() {
    store(s => s.removeItem(KEY));
    el.classList.remove('on');
    document.documentElement.removeAttribute('aria-busy');
  }

  // First load: down once the page and its charts have drawn - "load" waits
  // for every script and logo; two frames more lets the charts paint.
  const ready = () => requestAnimationFrame(() => requestAnimationFrame(hide));
  if (document.readyState === 'complete') ready();
  else addEventListener('load', ready);
  // Back and forward restore a page as it was left - loader up. Take it down.
  addEventListener('pageshow', e => { if (e.persisted) hide(); });

  // Leaving by form. Heard on the document, so after the form's own
  // handlers: a form a script handles itself (sign-in, the admin dialogs)
  // has cancelled the submit by now and is left alone.
  document.addEventListener('submit', e => {
    if (e.defaultPrevented) return;
    show(e.target.matches('form.filters') ? 'Applying filters' : 'Loading', true);
  });

  // Leaving by link: same-site, same tab, plain click, somewhere else.
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 ||
        e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
    show(a.closest('.chips') || a.matches('.filters a.clear') ? 'Applying filters' : 'Loading', true);
  });

  // Anything else that unloads the page: refresh, a script's redirect.
  addEventListener('beforeunload', () => {
    if (!el.classList.contains('on')) show('Loading', true);
    else store(s => s.setItem(KEY, text.textContent));
  });

  return { show, hide };
})();
