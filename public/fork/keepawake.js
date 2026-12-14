// Fork-only: keep tablets awake in a room when the page is served over plain http.
//
// The browser's Screen Wake Lock API (the standard way for a page to keep the
// screen on) exists only in secure contexts, so on http://<LAN-IP> (the Mac's
// address in the local network) the navigator.wakeLock code in room-client.js
// does nothing and tablets auto-lock during slow turns. Fallback (the NoSleep.js trick):
// a tiny, invisible inline video with a silent audio track, started from a
// user gesture and kept playing. Browsers keep the display on only while
// such a video plays:
//  - WebKit (HTMLMediaElement::shouldDisableSleep) needs video plus unmuted
//    audio and lets looping or ended media sleep, so the element is not muted
//    and, instead of `loop`, jumps back before the clip ends;
//  - Chrome (VideoWakeLock) needs audio with volume > 0, or a video covering
//    at least 20% of the viewport.
// Side effect: while the unmuted clip plays, the page holds the audio focus,
// so iOS stops music playing in other apps and Android may lower its volume.
// The clips are black, silent and 2 s long (Chrome shows no media
// notification for audio shorter than 5 s). With ffmpeg 9.0.1 these
// commands rebuild them byte for byte:
//   ffmpeg -f lavfi -i color=c=black:s=64x64:r=10:d=2 \
//     -f lavfi -i anullsrc=channel_layout=mono:sample_rate=44100 -t 2 \
//     -c:v libx264 -profile:v baseline -level 3.0 -pix_fmt yuv420p -tune stillimage \
//     -bsf:v filter_units=remove_types=6 -c:a aac -b:a 24k \
//     -fflags +bitexact -flags:v +bitexact -flags:a +bitexact \
//     -movflags +faststart keepawake.mp4
//   ffmpeg -f lavfi -i color=c=black:s=64x64:r=10:d=2 \
//     -f lavfi -i anullsrc=channel_layout=mono:sample_rate=48000 -t 2 \
//     -c:v libvpx -b:v 50k -g 20 -c:a libopus -b:a 6k \
//     -fflags +bitexact -flags:v +bitexact -flags:a +bitexact keepawake.webm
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
