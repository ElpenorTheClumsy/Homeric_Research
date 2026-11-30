/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — EPSG:4326 FANTASY MAP ENGINE
   (app/vendor/leaflet/atlas-map-engine.js)
   Self-contained, zero-dependency, offline-ready EPSG:4326 (Equirectangular)
   interactive SVG/HTML5 map engine with smooth inertial pan, wheel/pinch zoom
   (2.5..12, zoomSnap 0.25), animated flyToBounds, and 5 ordered custom panes:
   1. basemapPane (200)
   2. thresholdPane (350)
   3. routePane (450)
   4. markerPane (600)
   5. labelPane (650)
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  var SVG_NS = "http://www.w3.org/2000/svg";

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function AtlasMapEngine(containerEl, options) {
    this.container = containerEl;
    this.options = Object.assign({
      minZoom: 2.5,
      maxZoom: 20.0,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      center: [22.0, 18.0], // [lat, lon]
      zoom: 3.2,
      maxBounds: [[-14.0, -32.0], [48.0, 56.0]] // [[southLat, westLon], [northLat, eastLon]]
    }, options || {});

    this.centerLat = this.options.center[0];
    this.centerLon = this.options.center[1];
    this.zoom = this.options.zoom;

    this._listeners = {};
    this._animFrame = null;
    this._isDragging = false;
    this._dragMoved = false;

    this._initDom();
    this._bindEvents();
    this._updateViewTransform();
  }

  // At zoom = 3.0, 1 degree = 14px; doubles every +2 zoom levels for smooth 2.5..12 detail
  AtlasMapEngine.prototype.getPixelsPerDegree = function (z) {
    var zoomVal = (z !== undefined) ? z : this.zoom;
    return 14.0 * Math.pow(1.48, zoomVal - 3.0);
  };

  AtlasMapEngine.prototype.getSize = function () {
    return {
      width: this.container.clientWidth || 1200,
      height: this.container.clientHeight || 720
    };
  };

  // Convert [lat, lon] to screen pixel {x, y} relative to container
  AtlasMapEngine.prototype.latLngToContainerPoint = function (lat, lon) {
    var sz = this.getSize();
    var ppd = this.getPixelsPerDegree();
    var x = sz.width * 0.5 + (lon - this.centerLon) * ppd;
    var y = sz.height * 0.5 - (lat - this.centerLat) * ppd;
    return { x: x, y: y };
  };

  // Convert screen pixel {x, y} to {lat, lon}
  AtlasMapEngine.prototype.containerPointToLatLng = function (x, y) {
    var sz = this.getSize();
    var ppd = this.getPixelsPerDegree();
    var lon = this.centerLon + (x - sz.width * 0.5) / ppd;
    var lat = this.centerLat - (y - sz.height * 0.5) / ppd;
    return { lat: lat, lon: lon };
  };

  // Convert GeoJSON [lon, lat] into our internal world SVG space (lon * 10, -lat * 10)
  AtlasMapEngine.prototype.lonLatToSvg = function (lon, lat) {
    return { x: lon * 10.0, y: -lat * 10.0 };
  };

  AtlasMapEngine.prototype._initDom = function () {
    this.container.innerHTML = "";

    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "atlas-svg-root");
    svg.setAttribute("xmlns", SVG_NS);

    // SVG Defs for Gradients, Feathered Organic Real-World Mask, and Route Arrows
    var defs = document.createElementNS(SVG_NS, "defs");
    defs.innerHTML = [
      '<linearGradient id="oceanusStreamGrad" x1="0%" y1="0%" x2="100%" y2="0%">',
      '  <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.72" />',
      '  <stop offset="50%" stop-color="#7dd3fc" stop-opacity="0.85" />',
      '  <stop offset="100%" stop-color="#818cf8" stop-opacity="0.80" />',
      '</linearGradient>',
      '<filter id="maskFeatherBlur" x="-25%" y="-25%" width="150%" height="150%">',
      '  <feGaussianBlur stdDeviation="10.5" />',
      '</filter>',
      '<mask id="realWorldFadeMask" maskUnits="userSpaceOnUse" x="120" y="-490" width="460" height="310">',
      '  <rect x="120" y="-490" width="460" height="310" fill="#000" />',
      '  <path d="M 218,-465 L 555,-465 L 555,-265 C 460,-266 340,-266 220,-268 C 194,-274 192,-310 198,-355 C 202,-388 206,-420 218,-465 Z" fill="#fff" filter="url(#maskFeatherBlur)" />',
      '</mask>',
      '<radialGradient id="aeaeaHubGrad" cx="50%" cy="50%" r="50%">',
      '  <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.28" />',
      '  <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.0" />',
      '</radialGradient>',
      '<radialGradient id="scheriaHaloGrad" cx="50%" cy="50%" r="50%">',
      '  <stop offset="0%" stop-color="#2563eb" stop-opacity="0.24" />',
      '  <stop offset="65%" stop-color="#f59e0b" stop-opacity="0.14" />',
      '  <stop offset="100%" stop-color="#2563eb" stop-opacity="0.0" />',
      '</radialGradient>',
      '<marker id="arrow-odysseus" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">',
      '  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#b8332a" />',
      '</marker>',
      '<marker id="arrow-telemachus" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">',
      '  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#255c99" />',
      '</marker>',
      '<marker id="arrow-menelaus" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">',
      '  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#c47d1c" />',
      '</marker>',
      '<marker id="arrow-suitors" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">',
      '  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#7c3aed" />',
      '</marker>'
    ].join("\n");
    svg.appendChild(defs);

    // World Transform Group (holds pan/zoom transform for map geometry)
    this.worldGroup = document.createElementNS(SVG_NS, "g");
    this.worldGroup.setAttribute("class", "atlas-world-group");

    // 5 Ordered Panes
    this.panes = {
      basemapPane:   document.createElementNS(SVG_NS, "g"),
      thresholdPane: document.createElementNS(SVG_NS, "g"),
      routePane:     document.createElementNS(SVG_NS, "g"),
      markerPane:    document.createElementNS(SVG_NS, "g"),
      labelPane:     document.createElementNS(SVG_NS, "g")
    };
    this.panes.basemapPane.setAttribute("class", "pane-basemap");
    this.panes.thresholdPane.setAttribute("class", "pane-threshold");
    this.panes.routePane.setAttribute("class", "pane-route");
    this.panes.markerPane.setAttribute("class", "pane-marker");
    this.panes.labelPane.setAttribute("class", "pane-label");

    this.worldGroup.appendChild(this.panes.basemapPane);
    this.worldGroup.appendChild(this.panes.thresholdPane);
    this.worldGroup.appendChild(this.panes.routePane);

    // Screen-space overlay groups for crisp constant-pixel markers and labels
    this.screenOverlayGroup = document.createElementNS(SVG_NS, "g");
    this.screenOverlayGroup.setAttribute("class", "atlas-screen-overlay");
    this.screenOverlayGroup.appendChild(this.panes.markerPane);
    this.screenOverlayGroup.appendChild(this.panes.labelPane);

    svg.appendChild(this.worldGroup);
    svg.appendChild(this.screenOverlayGroup);
    this.container.appendChild(svg);
    this.svg = svg;
  };

  AtlasMapEngine.prototype._bindEvents = function () {
    var self = this;
    var startX = 0, startY = 0;
    var startLat = 0, startLon = 0;

    this.svg.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      self._cancelAnim();
      self._isDragging = true;
      self._dragMoved = false;
      startX = e.clientX;
      startY = e.clientY;
      startLat = self.centerLat;
      startLon = self.centerLon;
    });

    window.addEventListener("mousemove", function (e) {
      var rect = self.container.getBoundingClientRect();
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      if (mx >= 0 && my >= 0 && mx <= rect.width && my <= rect.height) {
        var ll = self.containerPointToLatLng(mx, my);
        self._emit("mousemove", { lat: ll.lat, lon: ll.lon, x: mx, y: my });
      }

      if (!self._isDragging) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) self._dragMoved = true;

      var ppd = self.getPixelsPerDegree();
      self.centerLon = startLon - dx / ppd;
      self.centerLat = startLat + dy / ppd;
      self._clampCenter();
      self._updateViewTransform();
      self._emit("move");
    });

    window.addEventListener("mouseup", function (e) {
      if (!self._isDragging) return;
      self._isDragging = false;
      var isInteractive = e.target && e.target.closest && e.target.closest(".atlas-marker-node, .route-segment");
      if (!self._dragMoved && !isInteractive && self.container.contains(e.target)) {
        self._emit("click-background");
      }
    });

    // Touch pan & two-finger pinch zoom support
    var touchStartDist = 0;
    var touchStartZoom = 3.2;
    this.svg.addEventListener("touchstart", function (e) {
      self._cancelAnim();
      if (e.touches.length === 1) {
        self._isDragging = true;
        self._dragMoved = false;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startLat = self.centerLat;
        startLon = self.centerLon;
      } else if (e.touches.length === 2) {
        self._isDragging = false;
        var dx = e.touches[0].clientX - e.touches[1].clientX;
        var dy = e.touches[0].clientY - e.touches[1].clientY;
        touchStartDist = Math.max(10, Math.hypot(dx, dy));
        touchStartZoom = self.zoom;
      }
    }, { passive: true });

    this.svg.addEventListener("touchmove", function (e) {
      if (e.touches.length === 1 && self._isDragging) {
        var dx = e.touches[0].clientX - startX;
        var dy = e.touches[0].clientY - startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) self._dragMoved = true;
        var ppd = self.getPixelsPerDegree();
        self.centerLon = startLon - dx / ppd;
        self.centerLat = startLat + dy / ppd;
        self._clampCenter();
        self._updateViewTransform();
        self._emit("move");
      } else if (e.touches.length === 2 && touchStartDist > 0) {
        e.preventDefault();
        var dx2 = e.touches[0].clientX - e.touches[1].clientX;
        var dy2 = e.touches[0].clientY - e.touches[1].clientY;
        var dist = Math.max(10, Math.hypot(dx2, dy2));
        var ratio = dist / touchStartDist;
        var zDelta = Math.log(ratio) / Math.log(1.48);
        var nextZ = clamp(
          Math.round((touchStartZoom + zDelta) / self.options.zoomSnap) * self.options.zoomSnap,
          self.options.minZoom,
          self.options.maxZoom
        );
        if (nextZ !== self.zoom) {
          self.zoom = nextZ;
          self._updateViewTransform();
          self._emit("zoom", { zoom: self.zoom });
        }
      }
    }, { passive: false });

    this.svg.addEventListener("touchend", function () {
      self._isDragging = false;
      touchStartDist = 0;
    });

    this.svg.addEventListener("wheel", function (e) {
      e.preventDefault();
      self._cancelAnim();
      var rect = self.container.getBoundingClientRect();
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      var beforeLL = self.containerPointToLatLng(mx, my);

      var delta = e.deltaY < 0 ? self.options.zoomDelta : -self.options.zoomDelta;
      var newZoom = clamp(
        Math.round((self.zoom + delta) / self.options.zoomSnap) * self.options.zoomSnap,
        self.options.minZoom,
        self.options.maxZoom
      );
      if (newZoom === self.zoom) return;
      self.zoom = newZoom;

      // Keep cursor lat/lon stationary while zooming
      var sz = self.getSize();
      var ppd = self.getPixelsPerDegree();
      self.centerLon = beforeLL.lon - (mx - sz.width * 0.5) / ppd;
      self.centerLat = beforeLL.lat + (my - sz.height * 0.5) / ppd;
      self._clampCenter();
      self._updateViewTransform();
      self._emit("zoom", { zoom: self.zoom });
    }, { passive: false });

    window.addEventListener("resize", function () {
      self._updateViewTransform();
      self._emit("resize");
    });
  };

  AtlasMapEngine.prototype._clampCenter = function () {
    var mb = this.options.maxBounds;
    this.centerLat = clamp(this.centerLat, mb[0][0], mb[1][0]);
    this.centerLon = clamp(this.centerLon, mb[0][1], mb[1][1]);
  };

  AtlasMapEngine.prototype._updateViewTransform = function () {
    var sz = this.getSize();
    var ppd = this.getPixelsPerDegree();
    var scale = ppd / 10.0; // Since SVG coords are lon*10, -lat*10
    var tx = sz.width * 0.5 - (this.centerLon * 10.0) * scale;
    var ty = sz.height * 0.5 - (-this.centerLat * 10.0) * scale;
    this.worldGroup.setAttribute(
      "transform",
      "translate(" + tx.toFixed(2) + "," + ty.toFixed(2) + ") scale(" + scale.toFixed(5) + ")"
    );
    this._emit("viewupdate");
  };

  AtlasMapEngine.prototype.setZoom = function (newZoom) {
    this._cancelAnim();
    this.zoom = clamp(newZoom, this.options.minZoom, this.options.maxZoom);
    this._updateViewTransform();
    this._emit("zoom", { zoom: this.zoom });
  };

  // Bounds in Leaflet [[southLat, westLon], [northLat, eastLon]] format
  AtlasMapEngine.prototype.flyToBounds = function (bounds, opts) {
    opts = opts || {};
    this._cancelAnim();
    var south = bounds[0][0], west = bounds[0][1];
    var north = bounds[1][0], east = bounds[1][1];
    var targetLat = (south + north) * 0.5;
    var targetLon = (west + east) * 0.5;

    var sz = this.getSize();
    var padX = opts.paddingX || 80;
    var padY = opts.paddingY || 60;
    var availW = Math.max(240, sz.width - padX * 2);
    var availH = Math.max(180, sz.height - padY * 2);

    var spanLon = Math.max(0.08, Math.abs(east - west));
    var spanLat = Math.max(0.08, Math.abs(north - south));
    var reqPpd = Math.min(availW / spanLon, availH / spanLat);

    // Solve 14 * (1.48 ^ (z - 3)) = reqPpd
    var rawZ = 3.0 + Math.log(Math.max(1, reqPpd) / 14.0) / Math.log(1.48);
    var targetZoom = opts.maxZoom ? Math.min(rawZ, opts.maxZoom) : rawZ;
    targetZoom = clamp(
      Math.round(targetZoom / this.options.zoomSnap) * this.options.zoomSnap,
      this.options.minZoom,
      this.options.maxZoom
    );

    if (opts.animate === false) {
      this.centerLat = targetLat;
      this.centerLon = targetLon;
      this.zoom = targetZoom;
      this._clampCenter();
      this._updateViewTransform();
      this._emit("zoom", { zoom: this.zoom });
      return;
    }

    var startLat = this.centerLat;
    var startLon = this.centerLon;
    var startZoom = this.zoom;
    var duration = (opts.duration || 0.75) * 1000;
    var t0 = performance.now();
    var self = this;

    function step(now) {
      var p = clamp((now - t0) / duration, 0, 1);
      // Cubic ease-out
      var ease = 1 - Math.pow(1 - p, 3);
      self.centerLat = startLat + (targetLat - startLat) * ease;
      self.centerLon = startLon + (targetLon - startLon) * ease;
      self.zoom = startZoom + (targetZoom - startZoom) * ease;
      self._clampCenter();
      self._updateViewTransform();
      if (p < 1) {
        self._animFrame = requestAnimationFrame(step);
      } else {
        self._animFrame = null;
        self._emit("zoom", { zoom: self.zoom });
      }
    }
    this._animFrame = requestAnimationFrame(step);
  };

  AtlasMapEngine.prototype._cancelAnim = function () {
    if (this._animFrame) {
      cancelAnimationFrame(this._animFrame);
      this._animFrame = null;
    }
  };

  AtlasMapEngine.prototype.on = function (event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
  };

  AtlasMapEngine.prototype._emit = function (event, payload) {
    var list = this._listeners[event];
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      list[i](payload);
    }
  };

  window.OdysseyAtlas.AtlasMapEngine = AtlasMapEngine;
})();
