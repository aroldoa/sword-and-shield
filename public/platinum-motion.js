/* Platinum page motion. Loaded after support.js; waits for the runtime to
   render #dc-root, then layers animation on top without touching the markup.
   Only stable (non-conditional) nodes get classes, so the runtime's
   re-renders (location picker, checkout steps) are unaffected. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { root.classList.remove('pm-boot'); return; }

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  // The runtime re-serialises inline styles ("a: b" with spaces, rgb() colours),
  // so compare with all whitespace removed.
  var squash = function (str) { return String(str).replace(/\s+/g, ''); };
  var styleHas = function (el, s) { return squash(el.getAttribute('style') || '').indexOf(squash(s)) !== -1; };
  var isAbs = function (el) { return styleHas(el, 'position:absolute'); };
  var replay = function (el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
  };

  var started = false;
  function whenReady(fn) {
    var tryStart = function () {
      if (started) return true;
      var host = document.getElementById('dc-root');
      if (host && $('#top h1', host) && $('#inquire', host)) { started = true; fn(host); return true; }
      return false;
    };
    if (tryStart()) return;
    var mo = new MutationObserver(function () { if (tryStart()) mo.disconnect(); });
    mo.observe(document.body, { childList: true, subtree: true });
    // Fail-safe: never leave the hero hidden.
    setTimeout(function () { root.classList.remove('pm-boot'); }, 3000);
  }

  whenReady(function (host) {
    heroFrame(host);
    heroIntro(host);
    heroVideo(host);
    scrollReveal(host);
    marquee(host);
    countUps(host);
    parallax(host);
    progressBar();
    locationSwap(host);
    hoverTargets(host);
    videoTiles(host);
    coinTurn(host);
  });

  /* ---------- The coin: one full turn, scrubbed by scroll ----------
     #coin is pinned for a few screens. Scroll progress picks one of 72 frames
     (public/coin/000–071.webp, cut from the coin video at even time steps).
     The frame eases toward its target, so a flick of the wheel still turns smoothly.
     Frames load coarse-to-fine as the section approaches, and the nearest loaded
     frame is drawn meanwhile. Heads text shows while the front faces you,
     tails text while the back does, then the close and call to action. */
  function coinTurn(host) {
    var sec = $('#coin', host);
    var stage = sec && $('[data-coin-stage]', sec);
    var poster = sec && $('[data-coin-poster]', sec);
    if (!stage || !poster) return;

    var N = 72;
    // How wide the coin looks in each frame (1 = face-on), measured from the frames.
    // Front faces you around 8-11 and 59-62, the back around 33-36, edge-on at 23 and 47.
    var FACE = [0.55,0.6,0.72,0.81,0.85,0.92,0.97,0.98,1,1,1,1,0.98,0.96,0.92,0.85,0.82,0.72,0.62,0.56,0.43,0.3,0.23,0.17,0.33,0.44,0.54,0.66,0.74,0.82,0.9,0.94,0.97,1,1,1,1,0.98,0.96,0.91,0.85,0.79,0.69,0.6,0.51,0.37,0.27,0.16,0.23,0.33,0.47,0.56,0.65,0.75,0.82,0.87,0.93,0.96,0.98,1,1,1,1,0.99,0.98,0.94,0.91,0.87,0.8,0.75,0.68,0.59];
    var frames = new Array(N), requested = new Array(N);
    var canvas = document.createElement('canvas');
    canvas.className = 'pm-coin-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    poster.parentNode.insertBefore(canvas, poster.nextSibling);
    var ctx = canvas.getContext('2d');
    var copies = { a: $('[data-coin-copy="a"]', sec), b: $('[data-coin-copy="b"]', sec), c: $('[data-coin-copy="c"]', sec) };
    var words = $('[data-coin-words]', sec), hint = $('[data-coin-hint]', sec);
    sec.classList.add('pm-coin-live');

    var src = function (i) { return '/coin/' + ('00' + i).slice(-3) + '.webp'; };
    function load() {
      // Every 12th frame first (a rough turn is ready fast), then fill in.
      [12, 6, 3, 1].forEach(function (step) {
        for (var i = 0; i < N; i += step) {
          if (requested[i]) continue;
          requested[i] = true;
          (function (k) {
            var im = new Image();
            im.decoding = 'async';
            im.onload = function () { frames[k] = im; drawn = -1; kick(); };
            im.src = src(k);
          })(i);
        }
      });
    }
    function nearest(f) {
      for (var d = 0; d < N; d++) {
        var a = frames[(f + d) % N], b = frames[(f - d + N) % N];
        if (a) return a;
        if (b) return b;
      }
      return null;
    }

    var dpr = 1;
    function size() {
      var w = canvas.getBoundingClientRect().width;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      var px = Math.max(1, Math.min(720, Math.round(w * dpr)));
      if (canvas.width !== px) { canvas.width = canvas.height = px; drawn = -1; }
    }

    // Opacity window: 0 → 1 between a0..a1, 1 → 0 between b0..b1.
    function win(p, a0, a1, b0, b1) {
      if (p <= a0 || p >= b1) return 0;
      if (p < a1) return (p - a0) / (a1 - a0);
      if (p > b0) return (b1 - p) / (b1 - b0);
      return 1;
    }
    function show(el, o, dir) {
      if (!el) return;
      el.style.opacity = o.toFixed(3);
      el.style.translate = dir ? (dir * (1 - o) * 24).toFixed(1) + 'px 0' : '0 ' + ((1 - o) * 16).toFixed(1) + 'px';
      el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
    }

    var target = 0, current = 0, drawn = -1, raf = 0, inView = false;
    function progress() {
      var r = sec.getBoundingClientRect();
      var span = sec.offsetHeight - window.innerHeight;
      return span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
    }
    function tick() {
      raf = 0;
      var p = progress();
      target = p * (N - 1);
      current += (target - current) * 0.2;
      if (Math.abs(target - current) < 0.02) current = target;

      var f = Math.round(current) % N;
      if (f !== drawn) {
        var im = nearest(f);
        if (im) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(im, 0, 0, canvas.width, canvas.height);
          drawn = frames[f] ? f : -1; // redraw once the exact frame arrives
        }
      }
      var i0 = Math.floor(current) % N, t = current - Math.floor(current);
      var face = FACE[i0] + (FACE[(i0 + 1) % N] - FACE[i0]) * t;
      sec.style.setProperty('--coin-face', face.toFixed(3));

      // Text follows the scroll position (not the eased frame), so it never lags behind.
      var narrow = window.innerWidth < 900;
      show(copies.a, p < 0.02 ? 1 : win(p, -1, 0, 0.22, 0.3), narrow ? 0 : -1);
      show(copies.b, win(p, 0.36, 0.44, 0.6, 0.68), narrow ? 0 : 1);
      show(copies.c, win(p, 0.78, 0.86, 2, 3), 0);
      if (hint) hint.style.opacity = Math.max(0, 1 - p / 0.06).toFixed(3);
      if (words) words.style.transform = 'translateX(' + (8 - p * 46).toFixed(2) + '%)';

      if (inView && current !== target) raf = requestAnimationFrame(tick);
    }
    function kick() { if (!raf) raf = requestAnimationFrame(tick); }

    // Start loading a screen and a half before the section arrives.
    var near = new IntersectionObserver(function (e) {
      if (e[0].isIntersecting) { load(); near.disconnect(); }
    }, { rootMargin: '150% 0px' });
    near.observe(sec);
    new IntersectionObserver(function (e) {
      inView = e[0].isIntersecting;
      if (inView) { size(); kick(); }
    }).observe(sec);

    window.addEventListener('scroll', function () { if (inView) kick(); }, { passive: true });
    window.addEventListener('resize', function () { size(); kick(); });
    size();
    tick();
  }

  /* ---------- Partner With Purpose: click a thumbnail to play its video ----------
     Set data-video on each tile in platinum.html to a YouTube / Vimeo link or a
     direct .mp4/.webm URL. Tiles with an empty data-video stay plain images. */
  function embedUrl(src) {
    var yt = src.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
    if (yt) return 'https://www.youtube.com/embed/' + yt[1] + '?autoplay=1&rel=0&playsinline=1';
    var vm = src.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vm) return 'https://player.vimeo.com/video/' + vm[1] + '?autoplay=1';
    return null;
  }

  function videoTiles(host) {
    var tiles = $$('[data-video]', host).filter(function (t) {
      return (t.getAttribute('data-video') || '').trim() !== '';
    });
    if (!tiles.length) return;

    function stop(tile) {
      var m = tile.querySelector(':scope > .pm-media');
      if (m) m.remove(); // removing a <video>/<iframe> stops playback
      tile.classList.remove('pm-playing');
    }

    tiles.forEach(function (tile) {
      var src = tile.getAttribute('data-video').trim();
      var h3 = tile.querySelector('h3');
      var label = 'Play video' + (h3 ? ': ' + h3.textContent : '');
      tile.classList.add('pm-video');
      tile.setAttribute('role', 'button');
      tile.setAttribute('tabindex', '0');
      tile.setAttribute('aria-label', label);

      var badge = document.createElement('span');
      badge.className = 'pm-play';
      badge.setAttribute('aria-hidden', 'true');
      badge.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M6 3.5v13l11-6.5z" fill="currentColor"/></svg>';
      tile.appendChild(badge);

      function play() {
        if (tile.classList.contains('pm-playing')) return;
        tiles.forEach(stop); // one video at a time
        var el, url = embedUrl(src);
        if (url) {
          el = document.createElement('iframe');
          el.src = url;
          el.allow = 'autoplay; fullscreen; picture-in-picture';
          el.allowFullscreen = true;
          el.title = label;
        } else {
          el = document.createElement('video');
          el.src = src;
          el.controls = true;
          el.autoplay = true;
          el.playsInline = true;
          var img = tile.querySelector(':scope > img');
          if (img) el.poster = img.currentSrc || img.src;
          el.setAttribute('aria-label', label);
        }
        el.className = 'pm-media';
        tile.appendChild(el);
        tile.classList.add('pm-playing');
        tile.removeAttribute('role');
        tile.removeAttribute('tabindex');
      }

      tile.addEventListener('click', play);
      tile.addEventListener('keydown', function (e) {
        if (e.target !== tile) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(); }
      });
    });
  }

  /* ---------- Hero frame: full-bleed -> framed card, scrubbed by scroll ----------
     The hero is a full-bleed, one-viewport-tall panel, PINNED (position: sticky
     inside a taller container) for a short scroll distance (PIN x viewport). Over
     exactly that distance it shrinks in direct step with the scroll (progress
     --pm-p, 0..1) to the normal framed card (page gutter, 24px radius, original
     height), then releases and scrolls away. Every pixel of the pin does
     something (no dead zone), and the content below lands exactly where it did
     in the plain layout. The text stays at the bottom of the visible frame and
     the video eases from a slight zoom to 1. The clip, text offset and zoom are
     CSS calc()s on --pm-p (platinum-motion.css); this only measures and sets it. */
  function stripAfterHero(host) {
    var t = $('#top', host);
    if (!t) return null;
    var n = t.nextElementSibling;
    if (!n && t.parentElement && t.parentElement.classList.contains('pm-hero-pin')) n = t.parentElement.nextElementSibling;
    return n;
  }

  function heroFrame(host) {
    var hero = $('#top', host);
    var wrap = hero && hero.parentElement;
    if (!hero || !wrap) return;

    var GUTTER = 12;
    var PIN = 0.45;                        // pinned (and shrinking) for this fraction of a viewport of scroll
    var dist = window.innerHeight * PIN;

    // Pin container: the hero is sticky inside it for DISTANCE px of scroll.
    var pin = document.createElement('div');
    pin.className = 'pm-hero-pin';
    wrap.insertBefore(pin, hero);
    pin.appendChild(hero);

    hero.classList.add('pm-frame');
    var body = hero.lastElementChild;
    if (body) body.classList.add('pm-hero-body');

    function measure() {
      var vw = document.documentElement.clientWidth;
      var vh = window.innerHeight;
      var cs = getComputedStyle(wrap);
      var padL = parseFloat(cs.paddingLeft) || 0;
      var padR = parseFloat(cs.paddingRight) || 0;
      var wr = wrap.getBoundingClientRect();
      // Full-bleed: stretch to the viewport edges, starting at the very top.
      pin.style.marginLeft = -(wr.left + padL) + 'px';
      pin.style.width = vw + 'px';
      pin.style.marginTop = -(parseFloat(cs.paddingTop) || 0) + 'px';
      hero.style.minHeight = vh + 'px';
      var hb = hero.offsetHeight;
      var finalH = Math.min(vh * 0.94, 900, hb - GUTTER);
      var below = Math.max(0, hb - GUTTER - finalH);
      // Room to pin for PIN*vh px, minus the leftover below the final card, so
      // following content lands where it did originally once the pin releases.
      dist = vh * PIN;
      pin.style.height = (hb + dist) + 'px';
      pin.style.marginBottom = -below + 'px';
      var hr = hero.getBoundingClientRect();
      // The framed clip, exposed to CSS (the transition itself lives there).
      hero.style.setProperty('--pm-bottom-gap', below + 'px');
      hero.style.setProperty('--pm-t', GUTTER + 'px');
      hero.style.setProperty('--pm-b', below + 'px');
      hero.style.setProperty('--pm-l', Math.max(0, wr.left + padL - hr.left) + 'px');
      hero.style.setProperty('--pm-r', Math.max(0, hr.right - (wr.right - padR)) + 'px');
    }

    var ticking = false, last = -1;
    function update() {
      ticking = false;
      var p = Math.min(1, Math.max(0, window.scrollY / dist));
      if (p === last) return;
      last = p;
      hero.style.setProperty('--pm-p', p.toFixed(4));
    }
    function schedule() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }

    measure();
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', function () { measure(); schedule(); });
    // Fonts/images can change the hero height after first paint.
    window.addEventListener('load', function () { measure(); schedule(); });
  }

  /* ---------- Hero ---------- */
  function heroIntro(host) {
    var hero = $('#top', host);
    if (!hero) return;
    var items = [];
    var add = function (el, kind, delay) {
      if (!el) return;
      el.classList.add(kind || 'pm-h');
      el.style.setProperty('--pm-d', delay + 'ms');
      items.push(el);
    };
    add($('header', hero), 'pm-h-fade', 150);

    var headline = $('h1', hero);
    var row = headline && headline.parentElement && headline.parentElement.parentElement;
    if (row) {
      // three columns: Visibility. / Platinum / Impact. (each is a flex column)
      Array.prototype.slice.call(row.children).forEach(function (col, i) {
        add(col, 'pm-h', 300 + i * 140);
      });
      var bottom = row.parentElement && row.parentElement.lastElementChild;
      if (bottom && bottom !== row) {
        Array.prototype.slice.call(bottom.children).forEach(function (c, i) {
          add(c, 'pm-h', 850 + i * 140);
        });
      }
    }
    // Start on the next frame so the initial state is committed first.
    requestAnimationFrame(function () {
      root.classList.remove('pm-boot');
      hero.classList.add('pm-hero-in');
    });
  }

  /* ---------- Hero background video (YouTube, muted loop) ----------
     Set data-bg-video on #top. The photo stays underneath as the poster and
     fallback; the video fades in only once YouTube reports it is playing. */
  function heroVideo(host) {
    var hero = $('#top', host);
    var src = hero && (hero.getAttribute('data-bg-video') || '').trim();
    if (!src) return;
    var m = src.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
    if (!m) return;
    if (navigator.connection && navigator.connection.saveData) return;
    var id = m[1];

    var wrap = document.createElement('div');
    wrap.className = 'pm-hero-bg';
    wrap.setAttribute('aria-hidden', 'true');
    var frame = document.createElement('iframe');
    frame.src = 'https://www.youtube.com/embed/' + id +
      '?autoplay=1&mute=1&controls=0&loop=1&playlist=' + id +
      '&playsinline=1&modestbranding=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&cc_load_policy=0&enablejsapi=1' +
      '&origin=' + encodeURIComponent(location.origin);
    frame.allow = 'autoplay; encrypted-media';
    frame.tabIndex = -1;
    frame.title = 'Background video';
    frame.setAttribute('loading', 'eager');
    wrap.appendChild(frame);
    var img = $(':scope > img', hero);
    if (img) img.insertAdjacentElement('afterend', wrap); else hero.insertBefore(wrap, hero.firstChild);

    var liveTimer = 0;
    var cmd = function (func) {
      if (frame.contentWindow) frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func: func, args: [] }), '*');
    };
    frame.addEventListener('load', function () {
      // Subscribe to player state events.
      frame.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
    });
    window.addEventListener('message', function (e) {
      if (e.source !== frame.contentWindow) return;
      var d = e.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { return; } }
      if (!d) return;
      var state = d.event === 'onStateChange' ? d.info : (d.info && d.info.playerState);
      // YouTube draws its own UI (pause/prev/next buttons, title) for the first
      // few seconds after playback starts. Keep the video hidden behind the photo
      // until that has faded, and hide it again whenever it pauses.
      if (state === 1) {
        if (!wrap.classList.contains('pm-live') && !liveTimer) {
          liveTimer = setTimeout(function () { liveTimer = 0; wrap.classList.add('pm-live'); }, 4200);
        }
      } else if (state === 2 || state === 5 || state === -1) {
        clearTimeout(liveTimer); liveTimer = 0;
        wrap.classList.remove('pm-live');
      }
    });

    // Don't burn CPU/battery while the hero is off screen.
    new IntersectionObserver(function (entries) {
      cmd(entries[0].isIntersecting ? 'playVideo' : 'pauseVideo');
    }, { threshold: 0.05 }).observe(hero);
  }

  /* ---------- Scroll reveal ---------- */
  function collect(section) {
    var out = [];
    var label = section.getAttribute('data-screen-label') || '';
    var push = function (el, i, step) {
      if (isAbs(el)) return;
      out.push({ el: el, delay: Math.min(i || 0, 6) * (step || 70) });
    };
    var kids = Array.prototype.slice.call(section.children).filter(function (c) { return !isAbs(c) && c.tagName !== 'IMG'; });

    kids.forEach(function (k) {
      // Wrapper that only holds content over a background image: descend one level.
      var wrapper = styleHas(k, 'position:relative') && styleHas(k, 'padding') && styleHas(k, 'flex-direction:column');
      var group = wrapper ? Array.prototype.slice.call(k.children) : [k];
      group.forEach(function (g) {
        var isGrid = styleHas(g, 'display:grid') && g.children.length > 1 && !styleHas(g, '1fr auto 1fr');
        if (isGrid) {
          Array.prototype.slice.call(g.children).forEach(function (c, ci) {
            if (c.tagName === 'SC-IF' || c.tagName === 'SC-FOR') return;
            push(c, ci);
            // Nested checklist inside a revealed column
            var ul = c.querySelector && c.querySelector('ul');
            if (ul && label.indexOf('06') === 0) {
              Array.prototype.slice.call(ul.children).forEach(function (li, li_i) {
                out.push({ el: li, delay: 250 + Math.min(li_i, 9) * 45 });
              });
            }
          });
        } else {
          push(g, 0);
        }
      });
    });
    return out;
  }

  function scrollReveal(host) {
    var sections = $$('section[data-screen-label]', host).filter(function (s) { return s.id !== 'top'; });
    var targets = [];
    sections.forEach(function (s) { targets = targets.concat(collect(s)); });

    // Marquee strip + footer
    var strip = stripAfterHero(host);
    if (strip && strip.tagName === 'DIV') targets.push({ el: strip, delay: 0 });
    var foot = $('footer', host);
    if (foot) targets.push({ el: foot, delay: 0 });

    // Impact tiles are revealed inside the grid, but the sc-if'd stat cards
    // render as plain grid children, so they are picked up above already.

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        io.unobserve(el);
        el.classList.add('pm-in');
        // Drop the animation scaffolding once settled so hover transitions stay snappy.
        setTimeout(function () {
          el.style.removeProperty('--pm-d');
        }, 1800);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

    targets.forEach(function (t) {
      t.el.classList.add('pm-reveal');
      t.el.style.setProperty('--pm-d', t.delay + 'ms');
      io.observe(t.el);
    });
  }

  /* ---------- Marquee ---------- */
  function marquee(host) {
    var strip = stripAfterHero(host);
    if (!strip) return;
    var track = strip.firstElementChild;
    if (!track || strip.classList.contains('pm-marquee')) return;
    var clone = track.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    strip.appendChild(clone);
    strip.classList.add('pm-marquee');
  }

  /* ---------- Count-up numbers ---------- */
  function countUps(host) {
    var nums = $$('#impact span, #investment span', host).filter(function (s) {
      return s.children.length === 0 && /^\s*\$?[\d,]{2,}\+?\s*$/.test(s.textContent) &&
        /\d{2,}/.test(s.textContent) && styleHas(s, 'font:500');
    });
    if (!nums.length) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        run(e.target);
      });
    }, { threshold: 0.6 });
    nums.forEach(function (n) { io.observe(n); });

    function run(el) {
      var node = el.firstChild;
      if (!node || node.nodeType !== 3) return;
      var raw = node.nodeValue;
      var m = raw.match(/^(\s*\$?)([\d,]+)(\+?\s*)$/);
      if (!m) return;
      var end = parseInt(m[2].replace(/,/g, ''), 10);
      var dur = 1500, t0 = performance.now();
      var ease = function (t) { return 1 - Math.pow(1 - t, 4); };
      (function frame(now) {
        var p = Math.min(1, (now - t0) / dur);
        node.nodeValue = m[1] + Math.round(end * ease(p)).toLocaleString('en-US') + m[3];
        if (p < 1) requestAnimationFrame(frame); else node.nodeValue = raw;
      })(t0);
    }
  }

  /* ---------- Parallax on background photos ---------- */
  function parallax(host) {
    var items = [
      { img: $('#top > img', host), speed: 0.1 },
      { img: $('[data-screen-label^="02"] > img', host), speed: 0.08 },
      { img: $('#investment > img', host), speed: 0.08 }
    ].filter(function (i) { return i.img; });
    if (!items.length) return;
    var ticking = false;
    function update() {
      ticking = false;
      var vh = window.innerHeight;
      items.forEach(function (it) {
        var r = it.img.parentElement.getBoundingClientRect();
        if (r.bottom < -100 || r.top > vh + 100) return;
        var offset = (r.top + r.height / 2 - vh / 2) * -it.speed;
        it.img.style.translate = '0 ' + offset.toFixed(1) + 'px';
      });
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  /* ---------- Scroll progress bar ---------- */
  function progressBar() {
    var bar = document.createElement('div');
    bar.className = 'pm-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    var ticking = false;
    function update() {
      ticking = false;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ')';
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  /* ---------- Visibility: animate when the location changes ---------- */
  function locationSwap(host) {
    var sec = $('#visibility', host);
    if (!sec) return;
    var bar = $('div[style*="1fr auto 1fr"]', sec);
    var last = bar && bar.children[1] ? bar.children[1].textContent : '';
    var pending = false;
    var mo = new MutationObserver(function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        var name = bar && bar.children[1];
        if (!name || name.textContent === last) return;
        last = name.textContent;
        replay(name, 'pm-swap');
        replay(bar.children[2], 'pm-swap');
        replay($('p', sec), 'pm-swap');
        var bg = $('img', sec) || $('div[style*="repeating-linear-gradient"]', sec);
        replay(bg, 'pm-swap-img');
      });
    });
    mo.observe(sec, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['src'] });
  }

  /* ---------- Hover targets ---------- */
  function hoverTargets(host) {
    var checkout = $('#checkout', host);
    $$('div', host).forEach(function (d) {
      if (d === checkout || (checkout && checkout.contains(d))) return;
      var st = d.style;
      // Dark info cards: #1a1a1a fill with a 1px border.
      if (st.backgroundColor === 'rgb(26, 26, 26)' && st.borderTopWidth === '1px') d.classList.add('pm-card');
    });
    $$('#impact div, [data-screen-label^="02"] div', host).forEach(function (t) {
      if (t.style.overflow === 'hidden' && t.querySelector(':scope > img')) t.classList.add('pm-tile');
    });
  }
})();
