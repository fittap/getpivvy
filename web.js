// Public Pivvy pages (getpivvy.com/@username): videos play like the app. A video starts by itself,
// muted, when most of it is on screen, and pauses when it scrolls away; only one plays at a time.
// The speaker button turns sound on or off for every video on the page. Photo carousels show which
// photo you're on. Safari plays Mux videos by itself; other browsers load the video player library
// (js/hls-1.5.17.min.js, kept on this site) the first time a video needs it. The shopping bag opens
// Shop this post.

(function () {
  var videos = Array.prototype.slice.call(document.querySelectorAll('video[data-src]'));
  var soundOn = false;
  var current = null;
  var hlsLoading = null;
  var nativeHls = document.createElement('video').canPlayType('application/vnd.apple.mpegurl') !== '';

  function loadHls() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (!hlsLoading) {
      hlsLoading = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = '/js/hls-1.5.17.min.js';
        s.onload = function () { resolve(window.Hls); };
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    return hlsLoading;
  }

  function attach(video) {
    if (video.dataset.ready) return Promise.resolve();
    video.dataset.ready = '1';
    var src = video.dataset.src;
    if (nativeHls) {
      video.src = src;
      return Promise.resolve();
    }
    return loadHls().then(function (Hls) {
      if (Hls && Hls.isSupported()) {
        var hls = new Hls({ capLevelToPlayerSize: true });
        hls.loadSource(src);
        hls.attachMedia(video);
      }
    });
  }

  function play(video) {
    if (current && current !== video) current.pause();
    current = video;
    video.muted = !soundOn;
    attach(video).then(function () {
      if (current === video) {
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
      }
    });
  }

  if (videos.length && 'IntersectionObserver' in window) {
    var seen = new Map();
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { seen.set(e.target, e.intersectionRatio); });
      // The video most on screen, if 60% or more of it shows.
      var best = null;
      var bestRatio = 0.6;
      seen.forEach(function (ratio, video) {
        if (ratio >= bestRatio) { best = video; bestRatio = ratio; }
      });
      if (best) {
        if (best !== current || best.paused) play(best);
      } else if (current) {
        current.pause();
        current = null;
      }
    }, { threshold: [0, 0.25, 0.6, 0.8, 1] });
    videos.forEach(function (v) { observer.observe(v); });
  }

  // Sound: one choice for every video on the page.
  document.querySelectorAll('.sound').forEach(function (button) {
    button.addEventListener('click', function () {
      soundOn = !soundOn;
      document.querySelectorAll('.sound').forEach(function (b) {
        b.setAttribute('aria-pressed', String(soundOn));
        b.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
      });
      videos.forEach(function (v) { v.muted = !soundOn; });
      var video = button.parentElement.querySelector('video');
      if (video && video !== current) play(video);
    });
  });

  // Tapping a video pauses or plays it.
  videos.forEach(function (v) {
    v.addEventListener('click', function () {
      if (v.paused) play(v); else v.pause();
    });
  });

  // When the page goes to the background, the video pauses.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && current) current.pause();
  });

  // Shop this post, like the app: the bag slides its sheet up over the dimmed page. It slides back
  // down with the X, a tap on the dimmed page, Escape, or a swipe down (on the list only once it's
  // scrolled to the top, so the list still scrolls).
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('.bag[data-sheet]').forEach(function (bag) {
    var sheet = document.getElementById(bag.getAttribute('data-sheet'));
    if (!sheet || typeof sheet.showModal !== 'function') return;
    var panel = sheet.querySelector('.sheet-inner');
    var list = sheet.querySelector('.shop-list');
    var closing = null;

    function open() {
      if (closing) { clearTimeout(closing); closing = null; }
      if (!sheet.open) sheet.showModal();
      panel.style.transform = '';
      void panel.offsetHeight; // start from below the screen
      sheet.classList.add('showing');
    }
    function close() {
      if (!sheet.open || closing) return;
      sheet.classList.remove('showing');
      panel.classList.remove('dragging');
      panel.style.transform = '';
      closing = setTimeout(function () { closing = null; sheet.close(); }, reduceMotion ? 0 : 340);
    }

    bag.addEventListener('click', open);
    sheet.querySelector('.sheet-close').addEventListener('click', close);
    sheet.querySelector('.sheet-dim').addEventListener('click', close);
    sheet.addEventListener('cancel', function (e) { e.preventDefault(); close(); });

    // Swiping down.
    var startY = 0, lastY = 0, lastT = 0, speed = 0, dragging = false, canDrag = false;
    panel.addEventListener('touchstart', function (e) {
      startY = lastY = e.touches[0].clientY;
      lastT = Date.now();
      speed = 0;
      dragging = false;
      canDrag = !list.contains(e.target) || list.scrollTop <= 0;
    }, { passive: true });
    panel.addEventListener('touchmove', function (e) {
      var y = e.touches[0].clientY;
      var dy = y - startY;
      var now = Date.now();
      speed = (y - lastY) / Math.max(1, now - lastT);
      lastY = y;
      lastT = now;
      if (!dragging) {
        if (!canDrag || dy <= 4) { canDrag = canDrag && dy >= 0; return; }
        dragging = true;
        panel.classList.add('dragging');
      }
      e.preventDefault();
      panel.style.transform = 'translateY(' + Math.max(0, dy) + 'px)';
    }, { passive: false });
    panel.addEventListener('touchcancel', function () {
      dragging = false;
      panel.classList.remove('dragging');
      panel.style.transform = '';
    });
    panel.addEventListener('touchend', function () {
      if (!dragging) return;
      dragging = false;
      panel.classList.remove('dragging');
      var dy = lastY - startY;
      if (dy > Math.min(120, panel.offsetHeight * 0.25) || speed > 0.5) close();
      else panel.style.transform = '';
    });
  });

  // Item pictures: if one doesn't load (like a store photo that moved), try the next; if none
  // loads, a plain white box with the brand's name.
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.closest('.shop-thumb')) return;
    var next = (img.getAttribute('data-next') || '').split(' ').filter(Boolean);
    if (next.length) {
      img.setAttribute('data-next', next.slice(1).join(' '));
      img.src = next[0];
      return;
    }
    var box = img.closest('.shop-thumb');
    if (box) {
      box.classList.add('empty');
      box.textContent = img.getAttribute('data-brand') || '';
    } else {
      img.remove();
    }
  }, true);

  // The measurements card: like the app's adjustsFontSizeToFit, the labels, numbers, and notes each
  // shrink together (all labels the same size, all numbers the same size) until none is cut off.
  // Runs when the page and its font are ready, and again when the screen turns or resizes.
  function fitMeasures() {
    document.querySelectorAll('.measures').forEach(function (card) {
      ['.m-title', '.m-label', '.m-value', '.m-note'].forEach(function (kind) {
        var els = Array.prototype.slice.call(card.querySelectorAll(kind));
        els.forEach(function (el) { el.style.fontSize = ''; });
        for (var round = 0; round < 6; round++) {
          var ratio = 1;
          els.forEach(function (el) {
            if (el.scrollWidth > el.clientWidth + 0.5) ratio = Math.min(ratio, el.clientWidth / el.scrollWidth);
          });
          if (ratio >= 1) break;
          els.forEach(function (el) {
            var size = parseFloat(getComputedStyle(el).fontSize);
            el.style.fontSize = Math.max(6, Math.floor(size * ratio * 2) / 2 - (round ? 0.5 : 0)) + 'px';
          });
        }
      });
    });
  }
  if (document.querySelector('.measures')) {
    fitMeasures();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitMeasures);
    window.addEventListener('load', fitMeasures);
    var fitTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(fitTimer);
      fitTimer = setTimeout(fitMeasures, 100);
    });
  }

  // Counting the visit: one small signal when the page opens (not for Older posts, and not while a
  // browser only prepares the page in the background). Only the username is sent; the website keeps
  // daily totals with no personal information (web-visit.ts).
  var visit = document.querySelector('[data-visit]');
  if (visit && !/[?&]before=/.test(location.search)) {
    var sendVisit = function () {
      var handle = visit.getAttribute('data-visit');
      try {
        if (navigator.sendBeacon) navigator.sendBeacon('/visit', handle);
        else fetch('/visit', { method: 'POST', body: handle, keepalive: true });
      } catch (e) {}
    };
    if (document.visibilityState === 'prerender') {
      document.addEventListener('visibilitychange', function once() {
        if (document.visibilityState === 'prerender') return;
        document.removeEventListener('visibilitychange', once);
        sendVisit();
      });
    } else {
      sendVisit();
    }
  }

  // Carousels: "2 / 3" under the photos.
  document.querySelectorAll('.carousel').forEach(function (c) {
    var count = c.nextElementSibling && c.nextElementSibling.querySelector('span');
    if (!count) return;
    c.addEventListener('scroll', function () {
      count.textContent = String(Math.round(c.scrollLeft / c.clientWidth) + 1);
    }, { passive: true });
  });
})();
