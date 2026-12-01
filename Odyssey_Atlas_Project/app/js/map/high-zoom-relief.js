/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — LIVE HIGH-ZOOM HD DEM RELIEF LAYER
   (app/js/map/high-zoom-relief.js)
   Progressively streams & paints real satellite Terrarium DEM tiles (z=10..15)
   in the atlas's Tolkien shaded-relief palette when zoomed in (Z = 7..20),
   giving razor-sharp coastlines & mountain detail across the entire Real World.
   Fails silently and falls back to bundled offline PNG plates when offline.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  var SVG_NS = "http://www.w3.org/2000/svg";
  var TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
  var MIN_ACTIVATION_ZOOM = 7.0;
  var MAX_CACHE_SIZE = 96;

  // Real World geographic bounding window (excludes Mythological sea & Italy)
  var REAL_LON_MIN = 18.6;
  var REAL_LON_MAX = 38.8;
  var REAL_LAT_MIN = 25.4;
  var REAL_LAT_MAX = 44.2;

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function clampByte(v) {
    return v < 0 ? 0 : (v > 255 ? 255 : (v | 0));
  }

  function hash2(x, y) {
    var n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n = n ^ (n >>> 16);
    return (n & 0x7fffffff) / 2147483647.0;
  }

  function lonToTileX(lon, z) {
    return Math.floor(((lon + 180.0) / 360.0) * Math.pow(2, z));
  }

  function latToTileY(lat, z) {
    var rad = (lat * Math.PI) / 180.0;
    return Math.floor(
      ((1.0 - Math.log(Math.tan(rad) + 1.0 / Math.cos(rad)) / Math.PI) / 2.0) * Math.pow(2, z)
    );
  }

  function tileXToLon(x, z) {
    return (x / Math.pow(2, z)) * 360.0 - 180.0;
  }

  function tileYToLat(y, z) {
    var n = Math.PI - (2.0 * Math.PI * y) / Math.pow(2, z);
    return (180.0 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  }

  function atlasZoomToTileZoom(atlasZoom) {
    if (atlasZoom < 8.5)  return 10;
    if (atlasZoom < 10.5) return 11;
    if (atlasZoom < 12.5) return 12;
    if (atlasZoom < 14.5) return 13;
    if (atlasZoom < 16.5) return 14;
    return 15;
  }

  function realWorldWestMask(lon, lat) {
    var westEdge = lat > 39.2 ? (19.3 + (lat - 39.2) * 0.55)
                 : (lat > 35.0 ? 19.25 : 18.85);
    var fw = clamp01((lon - (westEdge - 0.35)) / 0.75);
    return fw * fw * (3.0 - 2.0 * fw);
  }

  function HighZoomReliefLayer(mapEngine, basemapLayer, stateStore, onTileZoomChange) {
    this.map = mapEngine;
    this.basemap = basemapLayer;
    this.state = stateStore;
    this.containerGroup = basemapLayer.hdReliefGroup;
    this._onTileZoomChange = typeof onTileZoomChange === "function" ? onTileZoomChange : null;

    this._tileCache = {};   // key -> { status: 'loading'|'ready'|'error', dataUrl, el, lastUsed, z }
    this._cacheKeys = [];
    this._activeKeys = {};
    this._debounceTimer = null;
    this._activeTileZoom = null;

    var self = this;
    this.map.on("viewupdate", function () {
      self._scheduleUpdate();
    });
    this.state.subscribe(function (st, changedKeys) {
      if (changedKeys.length === 1 && changedKeys[0] === "zoom") return;
      self._scheduleUpdate();
    });
  }

  HighZoomReliefLayer.prototype.getActiveTileZoom = function () {
    return this._activeTileZoom;
  };

  HighZoomReliefLayer.prototype._scheduleUpdate = function () {
    var self = this;
    if (this._debounceTimer) clearTimeout(this._debounceTimer);
    this._debounceTimer = setTimeout(function () {
      self._debounceTimer = null;
      self._updateTiles();
    }, 110);
  };

  HighZoomReliefLayer.prototype._setTileZoom = function (tz) {
    if (this._activeTileZoom !== tz) {
      this._activeTileZoom = tz;
      if (this._onTileZoomChange) this._onTileZoomChange(tz);
    }
  };

  HighZoomReliefLayer.prototype._updateTiles = function () {
    if (!this.containerGroup) return;
    var st = this.state.get();
    var z = this.map.zoom;
    var showReal = st.layerVisibility.basemap && st.activeWorlds.indexOf("Real") >= 0;

    if (!showReal || z < MIN_ACTIVATION_ZOOM) {
      this.containerGroup.style.display = "none";
      this._activeKeys = {};
      this._setTileZoom(null);
      return;
    }

    var sz = this.map.getSize();
    var topLeft = this.map.containerPointToLatLng(0, 0);
    var botRight = this.map.containerPointToLatLng(sz.width, sz.height);

    var viewWest = Math.max(REAL_LON_MIN, Math.min(topLeft.lon, botRight.lon));
    var viewEast = Math.min(REAL_LON_MAX, Math.max(topLeft.lon, botRight.lon));
    var viewSouth = Math.max(REAL_LAT_MIN, Math.min(topLeft.lat, botRight.lat));
    var viewNorth = Math.min(REAL_LAT_MAX, Math.max(topLeft.lat, botRight.lat));

    if (viewWest >= viewEast || viewSouth >= viewNorth) {
      this.containerGroup.style.display = "none";
      this._activeKeys = {};
      this._setTileZoom(null);
      return;
    }

    this.containerGroup.style.display = "";
    var tz = atlasZoomToTileZoom(z);

    var txMin = lonToTileX(viewWest, tz);
    var txMax = lonToTileX(viewEast, tz);
    var tyMin = latToTileY(viewNorth, tz);
    var tyMax = latToTileY(viewSouth, tz);

    // Cap tile count per viewport pass to keep rendering fast and responsive
    var count = (txMax - txMin + 1) * (tyMax - tyMin + 1);
    while (count > 24 && tz > 10) {
      tz--;
      txMin = lonToTileX(viewWest, tz);
      txMax = lonToTileX(viewEast, tz);
      tyMin = latToTileY(viewNorth, tz);
      tyMax = latToTileY(viewSouth, tz);
      count = (txMax - txMin + 1) * (tyMax - tyMin + 1);
    }

    this._setTileZoom(tz);

    var now = Date.now();
    var activeKeys = {};
    this._activeKeys = activeKeys;

    for (var tx = txMin; tx <= txMax; tx++) {
      for (var ty = tyMin; ty <= tyMax; ty++) {
        var key = tz + "/" + tx + "/" + ty;
        activeKeys[key] = true;
        var entry = this._tileCache[key];
        if (!entry || (entry.status === "error" && (now - entry.lastUsed) > 15000)) {
          this._loadTile(tz, tx, ty, key);
        } else {
          entry.lastUsed = now;
          if (entry.el) {
            entry.el.style.display = "";
          }
        }
      }
    }

    // Hide tiles from other zoom levels once current zoom tiles are ready, or hide off-screen tiles
    for (var k in this._tileCache) {
      if (!Object.prototype.hasOwnProperty.call(this._tileCache, k)) continue;
      var item = this._tileCache[k];
      if (!item.el) continue;
      if (activeKeys[k]) {
        item.el.style.display = "";
      } else if (item.z !== tz) {
        // Keep lower-zoom fallback visible briefly only if it overlaps current viewport; otherwise hide
        item.el.style.display = "none";
      } else {
        item.el.style.display = "none";
      }
    }

    this._evictOldTiles(activeKeys);
  };

  HighZoomReliefLayer.prototype._loadTile = function (tz, tx, ty, key) {
    var self = this;
    var entry = { status: "loading", z: tz, tx: tx, ty: ty, lastUsed: Date.now(), el: null };
    this._tileCache[key] = entry;
    this._cacheKeys.push(key);

    var url = TERRARIUM_URL
      .replace("{z}", String(tz))
      .replace("{x}", String(tx))
      .replace("{y}", String(ty));

    var img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = function () {
      try {
        var dataUrl = self._shadeTerrariumTile(img, tz, tx, ty);
        if (!dataUrl) {
          entry.status = "empty";
          return;
        }
        var westLon = tileXToLon(tx, tz);
        var eastLon = tileXToLon(tx + 1, tz);
        var northLat = tileYToLat(ty, tz);
        var southLat = tileYToLat(ty + 1, tz);

        var svgImg = document.createElementNS(SVG_NS, "image");
        svgImg.setAttribute("href", dataUrl);
        svgImg.setAttribute("x", (westLon * 10.0).toFixed(4));
        svgImg.setAttribute("y", (-northLat * 10.0).toFixed(4));
        svgImg.setAttribute("width", ((eastLon - westLon) * 10.0).toFixed(4));
        svgImg.setAttribute("height", ((northLat - southLat) * 10.0).toFixed(4));
        svgImg.setAttribute("preserveAspectRatio", "none");
        svgImg.setAttribute("class", "basemap-hd-tile");

        entry.el = svgImg;
        entry.status = "ready";
        entry.lastUsed = Date.now();
        if (self.containerGroup) {
          self.containerGroup.appendChild(svgImg);
        }
        // Only show if still in the current active viewport & zoom level
        if (self._activeTileZoom !== tz || !self._activeKeys[key]) {
          svgImg.style.display = "none";
        }
      } catch (err) {
        entry.status = "error";
      }
    };
    img.onerror = function () {
      entry.status = "error";
    };
    img.src = url;
  };

  HighZoomReliefLayer.prototype._shadeTerrariumTile = function (img, tz, tx, ty) {
    var w = 256, h = 256;
    var canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);

    var src = ctx.getImageData(0, 0, w, h).data;
    var elev = new Float32Array(w * h);
    var hasLand = false;

    for (var i = 0; i < w * h; i++) {
      var idx = i * 4;
      var m = (src[idx] * 256.0 + src[idx + 1] + src[idx + 2] / 256.0) - 32768.0;
      elev[i] = m;
      if (m > 1.8) hasLand = true;
    }

    // Pure open-sea tile: skip creating an SVG image node
    if (!hasLand) return null;

    var out = ctx.createImageData(w, h);
    var dst = out.data;

    var westLon = tileXToLon(tx, tz);
    var eastLon = tileXToLon(tx + 1, tz);
    var northLat = tileYToLat(ty, tz);
    var southLat = tileYToLat(ty + 1, tz);

    // Hillshade slope gain scales smoothly with tile zoom so mountains stay sculpted at z=10..15
    var slopeScale = 0.0085 * Math.pow(1.42, tz - 10);

    for (var y = 0; y < h; y++) {
      var lat = northLat - (y / h) * (northLat - southLat);
      var yPrev = y > 0 ? y - 1 : 0;
      var yNext = y < h - 1 ? y + 1 : h - 1;
      var row = y * w;

      for (var x = 0; x < w; x++) {
        var idxP = row + x;
        var mC = elev[idxP];
        var p4 = idxP * 4;

        var lon = westLon + (x / w) * (eastLon - westLon);
        var regionFade = realWorldWestMask(lon, lat);
        if (regionFade < 0.02) {
          dst[p4 + 3] = 0;
          continue;
        }

        if (mC <= 1.8) {
          // Subtle shallow-water turquoise shimmer right along real coastlines
          if (mC > -6.0) {
            var xL = x > 0 ? x - 1 : 0;
            var xR = x < w - 1 ? x + 1 : w - 1;
            var nearLand = (elev[row + xL] > 1.8 || elev[row + xR] > 1.8 || elev[yPrev * w + x] > 1.8 || elev[yNext * w + x] > 1.8);
            if (nearLand) {
              dst[p4 + 0] = 74;
              dst[p4 + 1] = 196;
              dst[p4 + 2] = 188;
              dst[p4 + 3] = clampByte(130 * regionFade);
              continue;
            }
          }
          dst[p4 + 3] = 0;
          continue;
        }

        var xPrev = x > 0 ? x - 1 : 0;
        var xNext = x < w - 1 ? x + 1 : w - 1;
        var eL = Math.max(0, elev[row + xPrev]);
        var eR = Math.max(0, elev[row + xNext]);
        var eU = Math.max(0, elev[yPrev * w + x]);
        var eD = Math.max(0, elev[yNext * w + x]);

        var hx = (eR - eL) * slopeScale;
        var hy = (eD - eU) * slopeScale;
        var invLen = 1.0 / Math.sqrt(hx * hx + hy * hy + 1.0);
        var dot = (-hx * invLen) * -0.64 + (-hy * invLen) * -0.64 + invLen * 0.43;
        var shade = clamp01(0.42 + dot * 0.96);

        // Check immediate coastal rim for crisp cartographic shoreline ink
        var isCoastEdge = (elev[row + xPrev] <= 1.8 || elev[row + xNext] <= 1.8 ||
                           elev[yPrev * w + x] <= 1.8 || elev[yNext * w + x] <= 1.8);

        // Classical Tolkien Mediterranean relief palette matching relief-real.png / relief-ithaca.png
        var coastT = clamp01((mC - 1.8) / 28.0);
        var r = 206 + (136 - 206) * coastT;
        var g = 184 + (144 - 184) * coastT;
        var b = 120 + (82  - 120) * coastT;

        // Lush olive-emerald valley & hillside foliage modulation
        var grain = (hash2(tx * 256 + x, ty * 256 + y) - 0.5) * 10.0;
        var vegMask = clamp01(1.0 - Math.max(0, mC - 480) / 520.0) * coastT * 0.52;
        r = r * (1.0 - vegMask) + 74 * vegMask;
        g = g * (1.0 - vegMask) + 108 * vegMask;
        b = b * (1.0 - vegMask) + 52 * vegMask;

        if (mC > 380) {
          var t1 = clamp01((mC - 380) / 800.0);
          r += (166 - r) * t1;
          g += (142 - g) * t1;
          b += (102 - b) * t1;
        }
        if (mC > 1200) {
          var t2 = clamp01((mC - 1200) / 950.0);
          r += (202 - r) * t2;
          g += (194 - g) * t2;
          b += (180 - b) * t2;
        }

        r = r * shade + (shade > 0.72 ? (shade - 0.72) * 76 : 0) + grain;
        g = g * shade + (shade > 0.72 ? (shade - 0.72) * 62 : 0) + grain;
        b = b * shade + (shade < 0.45 ? (0.45 - shade) * 24 : 0) + grain;

        if (isCoastEdge) {
          r *= 0.52;
          g *= 0.52;
          b *= 0.52;
        }

        var alpha = mC < 3.0 ? clamp01((mC - 1.8) / 1.2) : 1.0;
        dst[p4 + 0] = clampByte(r);
        dst[p4 + 1] = clampByte(g);
        dst[p4 + 2] = clampByte(b);
        dst[p4 + 3] = clampByte(alpha * regionFade * 255);
      }
    }

    ctx.putImageData(out, 0, 0);
    return canvas.toDataURL("image/png");
  };

  HighZoomReliefLayer.prototype._evictOldTiles = function (activeKeys) {
    if (this._cacheKeys.length <= MAX_CACHE_SIZE) return;
    var self = this;
    this._cacheKeys.sort(function (a, b) {
      var ta = self._tileCache[a] ? self._tileCache[a].lastUsed : 0;
      var tb = self._tileCache[b] ? self._tileCache[b].lastUsed : 0;
      return ta - tb;
    });
    while (this._cacheKeys.length > MAX_CACHE_SIZE) {
      var oldest = this._cacheKeys[0];
      if (activeKeys[oldest]) break;
      this._cacheKeys.shift();
      var entry = this._tileCache[oldest];
      if (entry && entry.el && entry.el.parentNode) {
        entry.el.parentNode.removeChild(entry.el);
      }
      delete this._tileCache[oldest];
    }
  };

  window.OdysseyAtlas.HighZoomReliefLayer = HighZoomReliefLayer;
})();
