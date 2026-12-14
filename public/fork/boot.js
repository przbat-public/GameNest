// Fork-only client loader. Pages of the original GameNest project (upstream) get
// a single extra line that loads this file,
//   <script src="/fork/boot.js" defer></script>
// and every fork client feature is loaded from here, so the original project's
// markup stays untouched apart from that line.
(function () {
  'use strict';
  var features = [
    // Keeps tablets awake in a room when the browser's Screen Wake Lock API, which
    // keeps the screen on, is unavailable (plain http).
    { src: '/fork/keepawake.js', page: /\/game\.html$/ }
  ];
  var path = (window.location && window.location.pathname) || '/';
  for (var i = 0; i < features.length; i++) {
    if (features[i].page && !features[i].page.test(path)) continue;
    try {
      var s = document.createElement('script');
      s.src = features[i].src;
      s.async = false; // run features in list order
      (document.head || document.documentElement).appendChild(s);
    } catch (e) {}
  }
})();
