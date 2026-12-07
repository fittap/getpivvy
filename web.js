// Public Pivvy pages (getpivvy.com/@username): videos play like the app. A video starts by itself,
// muted, when most of it is on screen, and pauses when it scrolls away; only one plays at a time.
// The speaker button turns sound on or off for every video on the page. Photo carousels show which
// photo you're on. Safari plays Mux videos by itself; other browsers load the video player library
// (js/hls-1.5.17.min.js, kept on this site) the first time a video needs it.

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

  // Carousels: "2 / 3" under the photos.
  document.querySelectorAll('.carousel').forEach(function (c) {
    var count = c.nextElementSibling && c.nextElementSibling.querySelector('span');
    if (!count) return;
    c.addEventListener('scroll', function () {
      count.textContent = String(Math.round(c.scrollLeft / c.clientWidth) + 1);
    }, { passive: true });
  });
})();
