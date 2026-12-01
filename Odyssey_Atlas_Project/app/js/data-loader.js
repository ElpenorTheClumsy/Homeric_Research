/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — DATA LOADER & INDEXER (data-loader.js)
   Loads GeoJSON/JSON via window.__ATLAS_DATA__ (zero-CORS file:// bundle) or
   fetch() over HTTP, and constructs O(1) lookup tables for runtime views.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  // Canonical Cosmic Inset Box projection (maps original Cosmic space Lon -28..53, Lat -9..22
  // into a generous framed inset box in the bottom-right corner beneath Egypt/Ethiopia)
  var COSMIC_INSET = {
    srcLonMin: -28.0, srcLonMax: 53.0,
    srcLatMin: -9.0,  srcLatMax: 22.0,
    dstLonMin: 14.0,  dstLonMax: 37.0,
    dstLatMin: 16.75, dstLatMax: 26.75,
    scaleX: 23.0 / 81.0,
    scaleY: 10.0 / 31.0
  };

  // Shared Mythological island layout: cohesive & balanced on the left half while giving
  // breathing room around Aeaea/Sirens/Scylla/Thrinacia and letting the Real World sit larger
  var MYTH_ISLANDS = [
    { id: "gibraltar",  x0: -7.0, x1: -4.4, y0: 35.98, y1: 37.40, px: -5.66, py: 36.45, destLon: -2.80, destLat: 36.20, s: 0.52 },
    { id: "mountatlas", x0: -8.6, x1: -4.4, y0: 29.50, y1: 35.98, px: -6.39, py: 33.13, destLon: -3.10, destLat: 32.80, s: 0.50 },
    { id: "cyclopes",   x0: -4.2, x1: -0.5, y0: 37.15, y1: 39.60, px: -2.20, py: 38.25, destLon:  0.40, destLat: 39.20, s: 1.20 },
    { id: "ogygia",     x0: -3.8, x1: -0.4, y0: 32.40, y1: 35.25, px: -2.00, py: 34.00, destLon: -0.60, destLat: 28.40, s: 1.24 },
    { id: "telepylus",  x0: -1.4, x1:  1.6, y0: 35.25, y1: 37.15, px:  0.05, py: 36.21, destLon:  4.40, destLat: 36.20, s: 1.20 },
    { id: "lotus",      x0:  2.1, x1:  5.6, y0: 39.80, y1: 42.60, px:  3.86, py: 41.20, destLon:  2.20, destLat: 32.80, s: 1.08 },
    { id: "sirens",     x0:  4.7, x1: 7.04, y0: 28.80, y1: 31.10, px:  6.00, py: 30.00, destLon:  5.30, destLat: 28.60, s: 1.24 },
    { id: "messina",    x0: 7.04, x1: 9.25, y0: 27.50, y1: 30.35, px:  8.08, py: 29.00, destLon:  8.10, destLat: 25.80, s: 1.20 },
    { id: "aeaea",      x0:  7.7, x1: 12.1, y0: 30.35, y1: 33.70, px: 10.00, py: 32.00, destLon:  8.80, destLat: 32.20, s: 1.22 },
    { id: "thrinacia",  x0: 11.1, x1: 14.8, y0: 27.50, y1: 30.35, px: 13.09, py: 29.10, destLon: 11.60, destLat: 29.00, s: 1.20 },
    { id: "aeolia",     x0: 13.7, x1: 15.9, y0: 37.70, y1: 39.50, px: 14.90, py: 38.52, destLon:  8.60, destLat: 39.20, s: 2.05 },
    { id: "scheria",    x0: 15.6, x1: 18.5, y0: 33.80, y1: 36.60, px: 17.02, py: 35.17, destLon: 16.40, destLat: 35.20, s: 1.20 }
  ];

  function findMythIsland(lon, lat) {
    for (var i = 0; i < MYTH_ISLANDS.length; i++) {
      var isl = MYTH_ISLANDS[i];
      if (lon >= isl.x0 && lon <= isl.x1 && lat >= isl.y0 && lat <= isl.y1) {
        return isl;
      }
    }
    return null;
  }

  function transformMythPoint(lon, lat) {
    var isl = findMythIsland(lon, lat);
    if (!isl) return null;
    var nLon = isl.destLon + (lon - isl.px) * isl.s;
    var nLat = isl.destLat + (lat - isl.py) * isl.s;
    return [Number(nLon.toFixed(4)), Number(nLat.toFixed(4))];
  }

  function isCosmicInsetCoord(lon, lat) {
    return lat < 22.5;
  }

  function projectToCosmicInset(lon, lat) {
    var sx = COSMIC_INSET.scaleX || COSMIC_INSET.scale;
    var sy = COSMIC_INSET.scaleY || COSMIC_INSET.scale;
    var iLon = COSMIC_INSET.dstLonMin + (lon - COSMIC_INSET.srcLonMin) * sx;
    var iLat = COSMIC_INSET.dstLatMin + (lat - COSMIC_INSET.srcLatMin) * sy;
    return [Number(iLon.toFixed(4)), Number(iLat.toFixed(4))];
  }

  function inverseFromCosmicInset(lon, lat) {
    if (lon < COSMIC_INSET.dstLonMin || lon > COSMIC_INSET.dstLonMax ||
        lat < COSMIC_INSET.dstLatMin || lat > COSMIC_INSET.dstLatMax) {
      return null;
    }
    var sx = COSMIC_INSET.scaleX || COSMIC_INSET.scale;
    var sy = COSMIC_INSET.scaleY || COSMIC_INSET.scale;
    return {
      lon: COSMIC_INSET.srcLonMin + (lon - COSMIC_INSET.dstLonMin) / sx,
      lat: COSMIC_INSET.srcLatMin + (lat - COSMIC_INSET.dstLatMin) / sy
    };
  }

  function buildCurvedLine(fromCoord, toCoord, archFactor) {
    var x0 = fromCoord[0], y0 = fromCoord[1];
    var x1 = toCoord[0], y1 = toCoord[1];
    var mx = (x0 + x1) * 0.5;
    var my = (y0 + y1) * 0.5;
    var dx = x1 - x0, dy = y1 - y0;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var k = (archFactor || 0.14) * len;
    // Perpendicular offset for graceful cartographic curve
    var cx = mx - (dy / len) * k;
    var cy = my + (dx / len) * k;
    var pts = [];
    var steps = 16;
    for (var s = 0; s <= steps; s++) {
      var t = s / steps;
      var u = 1 - t;
      var px = u * u * x0 + 2 * u * t * cx + t * t * x1;
      var py = u * u * y0 + 2 * u * t * cy + t * t * y1;
      pts.push([Number(px.toFixed(4)), Number(py.toFixed(4))]);
    }
    return pts;
  }

  function buildSmoothSpline(waypoints, stepsPerSeg) {
    var n = waypoints.length;
    if (n < 2) return waypoints;
    var segSteps = stepsPerSeg || 10;
    var out = [];
    for (var i = 0; i < n - 1; i++) {
      var p0 = waypoints[Math.max(0, i - 1)];
      var p1 = waypoints[i];
      var p2 = waypoints[i + 1];
      var p3 = waypoints[Math.min(n - 1, i + 2)];
      for (var s = 0; s < segSteps; s++) {
        var t = s / segSteps;
        var t2 = t * t;
        var t3 = t2 * t;
        var x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        var y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        out.push([Number(x.toFixed(4)), Number(y.toFixed(4))]);
      }
    }
    var last = waypoints[n - 1];
    out.push([Number(last[0].toFixed(4)), Number(last[1].toFixed(4))]);
    return out;
  }

  window.OdysseyAtlas.COSMIC_INSET = COSMIC_INSET;
  window.OdysseyAtlas.MYTH_ISLANDS = MYTH_ISLANDS;
  window.OdysseyAtlas.transformMythPoint = transformMythPoint;
  window.OdysseyAtlas.projectToCosmicInset = projectToCosmicInset;
  window.OdysseyAtlas.inverseFromCosmicInset = inverseFromCosmicInset;

  function DataLoader() {
    this.locations = null;
    this.routes = null;
    this.timeline = null;
    this.passages = null;
    this.basemap = null;

    this.locationById = {};
    this.clusterMembers = {};
    this.routeBySegmentId = {};
    this.bookByNumber = {};
    this.phaseByNumber = {};
  }

  DataLoader.prototype.loadAll = function () {
    var self = this;
    if (window.__ATLAS_DATA__ && window.__ATLAS_DATA__.locations) {
      this._ingest(window.__ATLAS_DATA__);
      return Promise.resolve(this);
    }
    return Promise.all([
      fetch("data/locations.geojson").then(function (r) { return r.json(); }),
      fetch("data/routes.geojson").then(function (r) { return r.json(); }),
      fetch("data/timeline.json").then(function (r) { return r.json(); }),
      fetch("data/passages.json").then(function (r) { return r.json(); }),
      fetch("data/basemap.geojson").then(function (r) { return r.json(); })
    ]).then(function (res) {
      self._ingest({
        locations: res[0],
        routes: res[1],
        timeline: res[2],
        passages: res[3],
        basemap: res[4]
      });
      return self;
    });
  };

  DataLoader.prototype._ingest = function (bundle) {
    this.locations = bundle.locations;
    this.routes = bundle.routes;
    this.timeline = bundle.timeline;
    this.passages = bundle.passages;
    this.basemap = bundle.basemap;

    var i, j, feat, props, cid;
    var cosmicInsetLocIds = {};
    var movedLocIds = {};
    var locFeatures = this.locations.features || [];
    for (i = 0; i < locFeatures.length; i++) {
      feat = locFeatures[i];
      props = feat.properties;
      if (feat.geometry && feat.geometry.type === "Point" && feat.geometry.coordinates) {
        var c = feat.geometry.coordinates;
        if (props.world === "Cosmic" && isCosmicInsetCoord(c[0], c[1])) {
          props._origCoordinates = c.slice();
          feat.geometry.coordinates = projectToCosmicInset(c[0], c[1]);
          if (props.displayCoordinates) {
            props.displayCoordinates = projectToCosmicInset(props.displayCoordinates[0], props.displayCoordinates[1]);
          }
          props.inCosmicInset = true;
          cosmicInsetLocIds[props.id] = true;
          movedLocIds[props.id] = true;
        } else if (props.world === "Mythological" || props.id === 44 || props.id === 110) {
          var mp = transformMythPoint(c[0], c[1]);
          if (mp) {
            props._origCoordinates = c.slice();
            feat.geometry.coordinates = mp;
            if (props.displayCoordinates) {
              var mdp = transformMythPoint(props.displayCoordinates[0], props.displayCoordinates[1]);
              if (mdp) props.displayCoordinates = mdp;
            }
            movedLocIds[props.id] = true;
          }
        }
      }
      this.locationById[props.id] = feat;
      cid = props.clusterGroupId;
      if (cid && !props.isRevisitAlias && feat.geometry) {
        if (!this.clusterMembers[cid]) this.clusterMembers[cid] = [];
        this.clusterMembers[cid].push(feat);
      }
    }

    // Project Cosmic basemap features (River Oceanus stream & Cosmic islands) into the inset box
    var bmFeatures = (this.basemap && this.basemap.features) ? this.basemap.features : [];
    for (i = 0; i < bmFeatures.length; i++) {
      feat = bmFeatures[i];
      props = feat.properties || {};
      if (props.world !== "Cosmic" || !feat.geometry || !feat.geometry.coordinates) continue;
      if (feat.geometry.type === "LineString") {
        feat.geometry.coordinates = feat.geometry.coordinates.map(function (pt) {
          return projectToCosmicInset(pt[0], pt[1]);
        });
      } else if (feat.geometry.type === "Polygon") {
        feat.geometry.coordinates = feat.geometry.coordinates.map(function (ring) {
          return ring.map(function (pt) { return projectToCosmicInset(pt[0], pt[1]); });
        });
      }
    }

    // Project Cosmic routes & smoothly reconnect routes touching moved Mythological or Cosmic endpoints
    var routeFeatures = this.routes.features || [];
    for (i = 0; i < routeFeatures.length; i++) {
      feat = routeFeatures[i];
      props = feat.properties || {};
      var fromIn = !!cosmicInsetLocIds[props.fromLocationId];
      var toIn = !!cosmicInsetLocIds[props.toLocationId];
      var fromMoved = !!movedLocIds[props.fromLocationId];
      var toMoved = !!movedLocIds[props.toLocationId];

      if (feat.geometry && feat.geometry.coordinates) {
        if (fromIn && toIn) {
          if (feat.geometry.type === "LineString") {
            feat.geometry.coordinates = feat.geometry.coordinates.map(function (pt) {
              return projectToCosmicInset(pt[0], pt[1]);
            });
          } else if (feat.geometry.type === "MultiLineString") {
            feat.geometry.coordinates = feat.geometry.coordinates.map(function (line) {
              return line.map(function (pt) { return projectToCosmicInset(pt[0], pt[1]); });
            });
          }
        } else if (fromMoved || toMoved) {
          if (feat.geometry.type === "MultiLineString") {
            // Preserve multi-branch sea passages (e.g., sea-passage-57 Scherian Sea Lanes) by transforming each vertex
            feat.geometry.coordinates = feat.geometry.coordinates.map(function (line) {
              return line.map(function (pt) {
                var mp = transformMythPoint(pt[0], pt[1]);
                return mp || pt;
              });
            });
          } else {
            var fLoc = this.locationById[props.fromLocationId];
            var tLoc = this.locationById[props.toLocationId];
            if (fLoc && fLoc.geometry && tLoc && tLoc.geometry) {
              var fc = fLoc.properties.displayCoordinates || fLoc.geometry.coordinates;
              var tc = tLoc.properties.displayCoordinates || tLoc.geometry.coordinates;
              feat.geometry.type = "LineString";
              if (props.segmentId === "odysseus-leg-3") {
                // Sweep Cape Malea -> Lotus-Eaters cleanly south through open water (avoiding Scheria, Aeaea, Thrinacia & Messina)
                feat.geometry.coordinates = buildSmoothSpline([
                  fc,
                  [16.0, 29.5],
                  [11.8, 25.6],
                  [6.8,  23.2],
                  [2.5,  27.6],
                  tc
                ], 8);
              } else if (props.segmentId === "odysseus-leg-35") {
                // Ogygia -> Scheria (18-day raft crossing East-Northeast keeping the Bear on his left, Od. 5.276-277)
                // Threads cleanly through open sea between Lotus-Eaters/Sirens and north of Aeaea
                feat.geometry.coordinates = buildSmoothSpline([
                  fc,
                  [2.8,  30.4],
                  [5.4,  33.4],
                  [11.2, 35.8],
                  tc
                ], 8);
              } else if (props.segmentId === "odysseus-leg-18") {
                // House of Circe -> Oceanus: arch cleanly north-east around Thrinacia instead of cutting across it
                feat.geometry.coordinates = buildCurvedLine(fc, tc, 0.22);
              } else {
                feat.geometry.coordinates = buildCurvedLine(fc, tc, (i % 2 === 0 ? 0.13 : -0.13));
              }
            }
          }
        }
      }
      this.routeBySegmentId[props.segmentId] = feat;
    }

    var self = this;
    function recomputeBoundsIfMoved(obj, idList) {
      if (!idList || !idList.length) return;
      var touchesMoved = false;
      for (var k = 0; k < idList.length; k++) {
        if (movedLocIds[idList[k]]) { touchesMoved = true; break; }
      }
      if (!touchesMoved) return;
      var minLat = 90, maxLat = -90, minLon = 180, maxLon = -180, valid = 0;
      for (var m = 0; m < idList.length; m++) {
        var lf = self.locationById[idList[m]];
        if (lf && lf.geometry && lf.geometry.coordinates) {
          var dc = lf.properties.displayCoordinates || lf.geometry.coordinates;
          if (dc[1] < minLat) minLat = dc[1];
          if (dc[1] > maxLat) maxLat = dc[1];
          if (dc[0] < minLon) minLon = dc[0];
          if (dc[0] > maxLon) maxLon = dc[0];
          valid++;
        }
      }
      if (valid > 0) {
        var padLat = Math.max(1.5, (maxLat - minLat) * 0.18);
        var padLon = Math.max(2.0, (maxLon - minLon) * 0.18);
        obj.cameraBounds = [
          [Number((minLat - padLat).toFixed(3)), Number((minLon - padLon).toFixed(3))],
          [Number((maxLat + padLat).toFixed(3)), Number((maxLon + padLon).toFixed(3))]
        ];
      }
    }

    var nBooks = this.timeline.narrativeBooks || [];
    for (i = 0; i < nBooks.length; i++) {
      recomputeBoundsIfMoved(nBooks[i], nBooks[i].primaryLocationIds);
      this.bookByNumber[nBooks[i].book] = nBooks[i];
    }

    var cPhases = this.timeline.chronologicalPhases || [];
    for (i = 0; i < cPhases.length; i++) {
      recomputeBoundsIfMoved(cPhases[i], cPhases[i].locationIds);
      this.phaseByNumber[cPhases[i].phase] = cPhases[i];
    }
  };

  DataLoader.prototype.getLocation = function (id) {
    return this.locationById[id] || null;
  };

  DataLoader.prototype.getRoute = function (segmentId) {
    return this.routeBySegmentId[segmentId] || null;
  };

  DataLoader.prototype.getPassage = function (citationKey) {
    return this.passages[citationKey] || null;
  };

  window.OdysseyAtlas.DataLoader = DataLoader;
})();
