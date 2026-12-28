// Watches the start of the app. It runs before the modules and depends on none of them, so it still works when they
// cannot load: a file missing, a connection lost, or a browser holding on to an old copy of one file after an update.
// It never opens, reads or changes the household. It only asks for the app's own files again.
(function () {
  var TRIED = 'appaday-234-refreshed', waiting = function () { return document.getElementById('opening'); }, busy = false;
  var tried = function (v) { try { if (v === undefined) return sessionStorage.getItem(TRIED); if (v) sessionStorage.setItem(TRIED, v); else sessionStorage.removeItem(TRIED); } catch (e) { return 'yes'; } };
  function files() {
    var map = document.querySelector('script[type=importmap]'), list = map ? JSON.parse(map.textContent).imports : {}, stamped = window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('importmap');
    return Object.keys(list).map(function (k) { return stamped ? list[k] : k; }).concat([].map.call(document.querySelectorAll('script[src^="js/"], link[href^="css/"]'), function (e) { return e.getAttribute('src') || e.getAttribute('href'); }), location.pathname + location.search);
  }
  // Fresh copies from the server replace the browser's own, then the page starts over.
  function again() {
    if (busy) return; busy = true;
    say('Getting a fresh copy of Storehouse...');
    Promise.all(files().map(function (f) { return fetch(f, { cache: 'reload' }).then(function (r) { if (!r.ok) throw new Error(f.split('?')[0] + ' answered ' + r.status); }); }))
      .then(function () { location.reload(); }, function (e) { busy = false; trouble(navigator.onLine === false ? 'This device is offline.' : String(e && e.message || e)); });
  }
  function make(tag, text) { var e = document.createElement(tag); e.textContent = text; return e; }
  function say(text) { var o = waiting(); if (o) o.replaceChildren(make('p', text)); }
  function trouble(why) {
    var o = waiting(); if (!o || busy) return;
    var go = make('button', 'Try again'); go.type = 'button'; go.className = 'btn main'; go.onclick = again;
    var bar = make('div', ''); bar.className = 'btns'; bar.append(go);
    o.setAttribute('role', 'alert');
    o.replaceChildren(make('h1', 'Storehouse has not opened yet'), make('p', 'Anything you saved on this device is still there, and nothing in it was changed. Check your connection, then try again.'), bar,
      make('p', 'Do not clear this site\'s data or your browsing data to fix this. That would erase the household from this device.'), why ? make('p', 'What went wrong: ' + why) : '');
  }
  function failed(why) { if (!waiting() || busy) return; if (tried()) trouble(why); else { tried('yes'); again(); } }
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window) { if (t.type === 'module') failed('a file could not be loaded.'); return; }
    if (!e.filename || e.filename.indexOf(location.origin + location.pathname.replace(/[^/]*$/, '')) === 0) failed(e.message);
  }, true);
  window.addEventListener('unhandledrejection', function (e) { trouble(String(e.reason && e.reason.message || e.reason)); });
  // A slow connection may still get there, so this only offers a way forward and leaves the start running.
  setTimeout(function () { trouble(''); }, 15000);
  var watch = setInterval(function () { if (!waiting()) { clearInterval(watch); tried(''); } }, 500);
})();
