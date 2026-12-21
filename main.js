(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Launch config ----------
     No App Store listing yet. When the app is live, paste the real link here and set LIVE = true:
     the QR code and every "App Store" button then point at it and the "coming soon" notes disappear. */
  var LIVE = false;
  var APP_STORE_URL = 'https://apps.apple.com/app/zvault-hidden-files/id0000000000'; // placeholder

  if (LIVE) {
    document.body.classList.add('live');
    document.querySelectorAll('[data-store-link]').forEach(function (a) { a.href = APP_STORE_URL; a.rel = 'noopener'; });
    document.querySelectorAll('[data-store-small]').forEach(function (s) { s.textContent = 'Download on the'; });
  }
  document.querySelectorAll('[data-qr]').forEach(function (el) {
    try { el.innerHTML = window.QR.toSVG(APP_STORE_URL, '#07090d'); } catch (e) { el.hidden = true; }
  });

  /* ---------- Theme ---------- */
  var themeBtn = document.getElementById('theme');
  function applyTheme(t, persist) {
    doc.setAttribute('data-theme', t);
    themeBtn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#07090d' : '#f6f8fb');
    if (persist) { try { localStorage.setItem('zvault-theme', t); } catch (e) {} }
  }
  applyTheme(doc.getAttribute('data-theme'), false);
  themeBtn.addEventListener('click', function () {
    applyTheme(doc.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
  });
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', function (e) {
    var saved = null; try { saved = localStorage.getItem('zvault-theme'); } catch (err) {}
    if (!saved) applyTheme(e.matches ? 'light' : 'dark', false);
  });

  /* ---------- Pattern grid (5x5, drawn like the app) ---------- */
  var NS = 'http://www.w3.org/2000/svg';
  var PATTERNS = {
    hero: [0, 1, 2, 3, 8, 13, 12, 11, 16, 21, 22, 23],
    step: [20, 15, 10, 11, 12, 13, 14, 9, 4],
    final: [4, 8, 12, 16, 20, 21, 22, 18, 14]
  };
  function pt(i) { return [10 + (i % 5) * 20, 10 + Math.floor(i / 5) * 20]; }
  function ease(t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  function buildPattern(el) {
    var path = PATTERNS[el.getAttribute('data-pattern')];
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('aria-hidden', 'true');
    var line = document.createElementNS(NS, 'path');
    line.setAttribute('class', 'ln');
    line.setAttribute('pathLength', '1');
    line.setAttribute('stroke-dasharray', '1 1');
    line.setAttribute('d', path.map(function (p, k) { var c = pt(p); return (k ? 'L' : 'M') + c[0] + ' ' + c[1]; }).join(''));
    svg.appendChild(line);
    var dots = [];
    for (var i = 0; i < 25; i++) {
      var c = document.createElementNS(NS, 'circle');
      c.setAttribute('class', 'd'); c.setAttribute('cx', pt(i)[0]); c.setAttribute('cy', pt(i)[1]); c.setAttribute('r', 2.6);
      svg.appendChild(c); dots.push(c);
    }
    el.appendChild(svg);

    // Cumulative length along the path so dots light up exactly when the line reaches them.
    var cum = [0], total = 0;
    for (var k = 1; k < path.length; k++) {
      var a = pt(path[k - 1]), b = pt(path[k]);
      total += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(total);
    }
    var fr = cum.map(function (v) { return v / total; });
    return {
      el: el,
      set: function (p) {
        line.setAttribute('stroke-dashoffset', String(1 - p));
        line.style.opacity = p > 0 ? 1 : 0;
        path.forEach(function (idx, n) { dots[idx].classList.toggle('on', p >= fr[n] - .001 && p > 0); });
      }
    };
  }

  var anims = [];
  document.querySelectorAll('[data-pattern]').forEach(function (el) {
    var pat = buildPattern(el), hero = el.getAttribute('data-pattern') === 'hero';
    var entry = { pat: pat, hero: hero, visible: false, start: 0 };
    anims.push(entry);
    if (reduce) { pat.set(1); return; }
    new IntersectionObserver(function (es) {
      entry.visible = es[0].isIntersecting;
      if (entry.visible) entry.start = performance.now();
    }).observe(el);
  });

  var phone = document.getElementById('heroPhone');
  function frame(now) {
    anims.forEach(function (a) {
      if (!a.visible) return;
      var t = now - a.start;
      if (a.hero) {
        var T = 10000; t %= T;
        var draw = ease(Math.min(Math.max((t - 700) / 3000, 0), 1));
        a.pat.set(t < 8600 ? draw : 0);
        var phase = t < 4300 ? 'lock' : t < 5100 ? 'unlock' : t < 8800 ? 'vault' : 'lock';
        if (phone.getAttribute('data-phase') !== phase) phone.setAttribute('data-phase', phase);
      } else {
        var D = 5600; t %= D;
        a.pat.set(ease(Math.min(Math.max((t - 300) / 3000, 0), 1)) * (t < 4700 ? 1 : 0));
      }
    });
    requestAnimationFrame(frame);
  }
  if (!reduce) requestAnimationFrame(frame);
  else phone.setAttribute('data-phase', 'vault');

  /* ---------- Scroll reveal ---------- */
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  document.querySelectorAll('.reveal').forEach(function (el, i) {
    var sibling = el.parentElement.querySelectorAll(':scope > .reveal');
    el.style.setProperty('--d', (Array.prototype.indexOf.call(sibling, el) % 3) * 90 + 'ms');
    io.observe(el);
  });
  document.querySelectorAll('.words i').forEach(function (w, i) { w.style.setProperty('--i', i); });
  var codeEl = document.getElementById('code');
  new IntersectionObserver(function (es, ob) { if (es[0].isIntersecting) { codeEl.classList.add('in'); ob.disconnect(); } }, { threshold: .3 }).observe(codeEl);

  /* ---------- Card spotlight ---------- */
  document.querySelectorAll('.card').forEach(function (card) {
    card.addEventListener('pointermove', function (e) {
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', e.clientX - r.left + 'px');
      card.style.setProperty('--my', e.clientY - r.top + 'px');
    });
  });

  /* ---------- Pricing toggle ---------- */
  // Launch prices (USD). Keep in sync with App Store Connect.
  var PLANS = {
    monthly: { price: '$8.99', per: '/ month', note: 'Renews every month' },
    yearly: { price: '$19.99', per: '/ year', note: 'Renews every year' },
    lifetime: { price: '$39.99', per: 'one time', note: 'Pay once, keep forever' }
  };
  var seg = document.querySelector('.seg'), thumb = seg.querySelector('.seg-thumb');
  var priceEl = document.querySelector('[data-price]'), perEl = document.querySelector('[data-per]'), noteEl = document.querySelector('[data-note]');
  var order = ['monthly', 'yearly', 'lifetime'];
  seg.querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () {
      var key = b.getAttribute('data-plan'), p = PLANS[key];
      seg.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      thumb.style.transform = 'translateX(' + order.indexOf(key) * 100 + '%)';
      priceEl.textContent = p.price; perEl.textContent = p.per; noteEl.textContent = p.note;
      priceEl.classList.remove('swap'); void priceEl.offsetWidth; priceEl.classList.add('swap');
    });
  });

  /* ---------- Cipher flicker (step 3) ---------- */
  var cipher = document.querySelector('[data-cipher]');
  if (cipher && !reduce) {
    var hex = '0123456789abcdef';
    setInterval(function () {
      var out = [];
      for (var g = 0; g < 4; g++) { var s = ''; for (var i = 0; i < 4; i++) s += hex[Math.floor(Math.random() * 16)]; out.push(s); }
      cipher.textContent = out.join('·');
    }, 140);
  }
})();
