// Fork-only: keep tablets awake in a room when the page is served over plain http.
//
// The Screen Wake Lock API exists only in secure contexts, so on
// http://<LAN-IP> the navigator.wakeLock code in room-client.js does nothing
// and tablets auto-lock during slow turns. Fallback (the NoSleep.js trick):
// a tiny, invisible inline video with a silent audio track, started from a
// user gesture and kept playing. Browsers keep the display on only while
// such a video plays:
//  - WebKit (HTMLMediaElement::shouldDisableSleep) needs video plus unmuted
//    audio and lets looping or ended media sleep, so the element is not muted
//    and, instead of `loop`, jumps back before the clip ends;
//  - Chrome (VideoWakeLock) needs audio with volume > 0, or a video covering
//    at least 20% of the viewport.
// The clips are black, silent and 2 s long (Chrome shows no media
// notification for audio shorter than 5 s). They were made with:
//   ffmpeg -f lavfi -i color=c=black:s=64x64:r=10:d=2 \
//     -f lavfi -i anullsrc=channel_layout=mono:sample_rate=44100 -t 2 \
//     -c:v libx264 -profile:v baseline -pix_fmt yuv420p -tune stillimage \
//     -c:a aac -b:a 24k -movflags +faststart keepawake.mp4
//   (keepawake.webm: the same with -c:v libvpx -c:a libopus at 48 kHz)
(function () {
  'use strict';
  if (window.__forkKeepAwake) return; // already running in this page
  window.__forkKeepAwake = true;
  if (window.navigator.wakeLock && window.isSecureContext) return; // room-client.js uses the real API

  var GESTURES = ['pointerdown', 'touchend', 'click'];
  var OPTS = { capture: true, passive: true };
  var video = null;
  var armed = false;

  // Gesture listeners stay until the video actually plays, so a rejected
  // play() is retried on the next tap.
  function arm() {
    if (armed) return;
    armed = true;
    for (var i = 0; i < GESTURES.length; i++) document.addEventListener(GESTURES[i], play, OPTS);
  }

  function disarm() {
    if (!armed) return;
    armed = false;
    for (var i = 0; i < GESTURES.length; i++) document.removeEventListener(GESTURES[i], play, OPTS);
  }

  function addSource(v, src, type) {
    var s = document.createElement('source');
    s.src = src;
    s.type = type;
    v.appendChild(s);
  }

  function createVideo() {
    var v = document.createElement('video');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.playsInline = true;
    v.setAttribute('aria-hidden', 'true');
    v.setAttribute('tabindex', '-1');
    v.setAttribute('title', 'GameNest');
    v.setAttribute('disablepictureinpicture', '');
    v.setAttribute('disableremoteplayback', '');
    v.setAttribute('x-webkit-airplay', 'deny');
    v.preload = 'auto';
    v.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0.01;pointer-events:none;';
    addSource(v, '/fork/keepawake.mp4', 'video/mp4');
    addSource(v, '/fork/keepawake.webm', 'video/webm');
    v.addEventListener('playing', disarm);
    v.addEventListener('pause', arm);
    v.addEventListener('ended', play);
    v.addEventListener('timeupdate', function () {
      if (v.currentTime > 1) v.currentTime = 0;
    });
    (document.body || document.documentElement).appendChild(v);
    return v;
  }

  function play() {
    try {
      if (!video) video = createVideo();
      var p = video.play();
      if (p && typeof p.then === 'function') p.then(null, function () {});
    } catch (e) {}
  }

  // The system pauses media while the tablet is locked or the tab is hidden.
  document.addEventListener('visibilitychange', function () {
    if (video && video.paused && document.visibilityState === 'visible') play();
  });

  arm();
})();
