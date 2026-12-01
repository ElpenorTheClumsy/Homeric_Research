/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — MAP VIEW COORDINATOR (map-view.js)
   Coordinates the EPSG:4326 Map Engine, BasemapLayer, RouteLayers, and
   LocationLayers; handles Camera Quick-Jumps, zoom controls, and status pill.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  // Canonical Camera Presets in [[southLat, westLon], [northLat, eastLon]]
  var CAMERA_PRESETS = {
    all:    { bounds: [[16.5, -4.5],  [43.5, 37.5]], maxZoom: 5.75 },
    human:  { bounds: [[26.5, 18.5],  [42.5, 37.0]], maxZoom: 6.5 },
    ithaca: { bounds: [[38.28, 20.61],[38.51, 20.78]], maxZoom: 15.0 },
    wonder: { bounds: [[21.0, -4.2],  [42.6, 17.8]], maxZoom: 5.75 },
    cosmic: { bounds: [[16.4, 13.6],  [27.1, 37.4]], maxZoom: 8.75 }
  };

  function MapView(containerId, dataLoader, stateStore) {
    this.container = document.getElementById(containerId);
    this.data = dataLoader;
    this.state = stateStore;

    this.engine = new window.OdysseyAtlas.AtlasMapEngine(this.container, {
      minZoom: 2.5,
      maxZoom: 20.0,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      center: [30.0, 16.5],
      zoom: 4.75,
      maxBounds: [[13.5, -8.0], [46.5, 41.0]]
    });

    var selfView = this;
    this.basemapLayer = new window.OdysseyAtlas.BasemapLayer(this.engine, this.data, this.state);
    this.hdReliefLayer = window.OdysseyAtlas.HighZoomReliefLayer
      ? new window.OdysseyAtlas.HighZoomReliefLayer(this.engine, this.basemapLayer, this.state, function () {
          selfView._updateStatusReadouts();
        })
      : null;
    this.routeLayers = new window.OdysseyAtlas.RouteLayers(this.engine, this.data, this.state);
    this.locationLayers = new window.OdysseyAtlas.LocationLayers(this.engine, this.data, this.state);

    this._bindControls();
    this._bindStateEvents();

    // Initial framing
    this.jumpToRegion("all", { animate: false });
  }

  MapView.prototype.jumpToRegion = function (presetKey, opts) {
    var preset = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.all;
    this.engine.flyToBounds(preset.bounds, Object.assign({ maxZoom: preset.maxZoom }, opts || {}));

    // If jumping to Ithaca Detail, auto-spiderfy Ithaca cluster
    if (presetKey === "ithaca") {
      this.state.update({ spiderfiedClusterId: "ithaca-cluster" }, { skipUrlSync: true });
    }
  };

  MapView.prototype.flyToLocation = function (locId, opts) {
    var feat = this.data.getLocation(locId);
    if (!feat) return;
    var props = feat.properties;

    // Auto-reveal hidden world if needed
    var st = this.state.get();
    if (!this.state.isWorldActiveForLocation(props)) {
      this.state.toggleWorld(props.world, true);
      window.OdysseyAtlas.showToast("Enabled " + props.world + " World layer to reveal " + props.label);
    }

    if (!feat.geometry && props.linkedRouteFeatureId) {
      // Route-only sea-passage (IDs 55-57): auto-enable routes overlay if hidden & frame all route geometry vertices
      if (!st.layerVisibility.routes) {
        this.state.toggleOverlay("routes", true);
        window.OdysseyAtlas.showToast("Enabled Character Routes & Sea Lanes layer to reveal " + props.label);
      }
      var rFeat = this.data.getRoute(props.linkedRouteFeatureId);
      if (rFeat && rFeat.geometry && rFeat.geometry.coordinates) {
        var minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
        var lines = rFeat.geometry.type === "MultiLineString" ? rFeat.geometry.coordinates : [rFeat.geometry.coordinates];
        for (var l = 0; l < lines.length; l++) {
          for (var c = 0; c < lines[l].length; c++) {
            var pt = lines[l][c];
            if (pt[1] < minLat) minLat = pt[1];
            if (pt[1] > maxLat) maxLat = pt[1];
            if (pt[0] < minLon) minLon = pt[0];
            if (pt[0] > maxLon) maxLon = pt[0];
          }
        }
        if (minLat <= maxLat) {
          this.engine.flyToBounds([
            [minLat - 1.2, minLon - 1.6],
            [maxLat + 1.2, maxLon + 1.6]
          ], opts);
        }
      }
      return;
    }

    if (feat.geometry) {
      if (props.clusterGroupId) {
        this.state.update({ spiderfiedClusterId: props.clusterGroupId }, { skipUrlSync: true });
      }
      // Ithaca (ID 2) has 20 local sub-landmarks; frame the island closely just like the Ithaca Detail bookmark
      if (props.id === 2) {
        this.engine.flyToBounds(CAMERA_PRESETS.ithaca.bounds, Object.assign({ maxZoom: CAMERA_PRESETS.ithaca.maxZoom }, opts || {}));
        return;
      }

      var dc = props.displayCoordinates || feat.geometry.coordinates;
      var lon = dc[0], lat = dc[1];
      var span = props.inCosmicInset
        ? (props.displayLevel === 1 ? 0.65 : 0.35)
        : (props.displayLevel === 1 ? 0.95 : (props.displayLevel === 2 ? 0.45 : 0.075));
      var maxZ = props.inCosmicInset
        ? 12.5
        : (props.displayLevel === 3 ? 17.5 : (props.displayLevel === 2 ? 12.5 : 10.5));
      this.engine.flyToBounds([
        [lat - span, lon - span * 1.3],
        [lat + span, lon + span * 1.3]
      ], Object.assign({ maxZoom: maxZ }, opts || {}));
    }
  };

  MapView.prototype._bindControls = function () {
    var self = this;
    var btnIn = document.getElementById("btn-zoom-in");
    var btnOut = document.getElementById("btn-zoom-out");
    var btnReset = document.getElementById("btn-zoom-reset");

    if (btnIn) {
      btnIn.addEventListener("click", function () {
        self.engine.setZoom(self.engine.zoom + 0.75);
      });
    }
    if (btnOut) {
      btnOut.addEventListener("click", function () {
        self.engine.setZoom(self.engine.zoom - 0.75);
      });
    }
    if (btnReset) {
      btnReset.addEventListener("click", function () {
        self.state.update({ spiderfiedClusterId: null }, { skipUrlSync: true });
        self.jumpToRegion("all");
      });
    }

    this.engine.on("zoom", function (payload) {
      self.state.update({ zoom: payload.zoom }, { skipUrlSync: true });
      self._updateStatusReadouts();
    });

    this.engine.on("mousemove", function (ll) {
      var coordEl = document.getElementById("cursor-coords-readout");
      if (coordEl) {
        var insetLL = window.OdysseyAtlas.inverseFromCosmicInset
          ? window.OdysseyAtlas.inverseFromCosmicInset(ll.lon, ll.lat)
          : null;
        if (insetLL) {
          var ins = insetLL.lat >= 0 ? "N" : "S";
          var iew = insetLL.lon >= 0 ? "E" : "W";
          coordEl.textContent = "Cosmic Inset • " + Math.abs(insetLL.lat).toFixed(1) + "°" + ins + ", " + Math.abs(insetLL.lon).toFixed(1) + "°" + iew;
        } else {
          var ns = ll.lat >= 0 ? "N" : "S";
          var ew = ll.lon >= 0 ? "E" : "W";
          coordEl.textContent = Math.abs(ll.lat).toFixed(2) + "°" + ns + ", " + Math.abs(ll.lon).toFixed(2) + "°" + ew;
        }
      }
    });
  };

  MapView.prototype._updateStatusReadouts = function () {
    var st = this.state.get();
    var zInd = document.getElementById("zoom-level-indicator");
    var dlInd = document.getElementById("display-level-readout");
    var zStr = st.zoom.toFixed(1);
    var hdTz = (this.hdReliefLayer && st.zoom >= 7.0) ? this.hdReliefLayer.getActiveTileZoom() : null;
    if (zInd) {
      zInd.textContent = "Zoom " + zStr + " • Level 1" + (st.zoomDisplayLevel > 1 ? ("–" + st.zoomDisplayLevel) : "") + (hdTz ? (" • HD z" + hdTz) : "");
    }
    if (dlInd) {
      if (st.zoomDisplayLevel === 1) {
        dlInd.textContent = "Showing Major Anchors (Level 1 — zoom in for regional & local landmarks)";
      } else if (st.zoomDisplayLevel === 2) {
        dlInd.textContent = "Showing Regional Sites (Levels 1–2 — zoom in for local harbors & courts)";
      } else {
        dlInd.textContent = "Showing All Landmarks & Palace Micro-Sites (Levels 1–3)";
      }
    }
  };

  MapView.prototype._bindStateEvents = function () {
    var self = this;
    this.state.subscribe(function (st, changedKeys) {
      // If only continuous zoom changed (and not zoomDisplayLevel), viewupdate already re-projected markers
      if (changedKeys.length === 1 && changedKeys[0] === "zoom") {
        return;
      }

      self.basemapLayer.updateVisibility(st);
      self.routeLayers.render();
      self.locationLayers.render();

      // Smart distance-aware Auto-Focus camera: zooms in for same-island/local steps, zooms out for sea crossings
      var bookChanged = changedKeys.indexOf("activeBook") >= 0;
      var phaseChanged = changedKeys.indexOf("activeChronoPhase") >= 0;
      var scopeChanged = changedKeys.indexOf("filterScope") >= 0;
      var stepChanged = changedKeys.indexOf("activeStep") >= 0;

      if ((bookChanged || phaseChanged || stepChanged || (scopeChanged && st.filterScope !== "all")) && st.autoFocusCamera && st.filterScope !== "all") {
        self._autoFocusActiveStep(st, bookChanged || phaseChanged || scopeChanged);
      }
    });
  };

  MapView.prototype._autoFocusActiveStep = function (st, containerChanged) {
    var curContainer = st.timelineMode === "narrative"
      ? this.data.bookByNumber[st.activeBook]
      : this.data.phaseByNumber[st.activeChronoPhase];
    var evs = (curContainer && curContainer.events) ? curContainer.events : [];
    var curEv = evs[st.activeStep] || evs[0] || null;

    // Do not auto-focus onto another character's event when solo-tracking or filtering travelers
    if (curEv && curEv.character && st.activeCharacters.indexOf(curEv.character) < 0) {
      return;
    }

    // Collect display coordinates of all locations involved in the active step
    var locIds = [];
    if (curEv && curEv.locationIds && curEv.locationIds.length) {
      locIds = curEv.locationIds.slice();
    }
    if (curEv && curEv.segmentId && this.data.routeBySegmentId && this.data.routeBySegmentId[curEv.segmentId]) {
      var segProps = this.data.routeBySegmentId[curEv.segmentId].properties;
      if (segProps.fromLocationId && locIds.indexOf(segProps.fromLocationId) < 0) locIds.unshift(segProps.fromLocationId);
      if (segProps.toLocationId && locIds.indexOf(segProps.toLocationId) < 0) locIds.push(segProps.toLocationId);
    }

    var minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
    var validPts = 0;
    var cosmicInsetCount = 0;
    var clusterToExpand = null;
    var coordsList = [];

    for (var m = 0; m < locIds.length; m++) {
      var lf = this.data.getLocation(locIds[m]);
      if (lf && lf.geometry) {
        var props = lf.properties;
        var dc = props.displayCoordinates || lf.geometry.coordinates;
        coordsList.push(dc);
        if (props.inCosmicInset) cosmicInsetCount++;
        if (props.clusterGroupId) clusterToExpand = props.clusterGroupId;
        if (dc[1] < minLat) minLat = dc[1];
        if (dc[1] > maxLat) maxLat = dc[1];
        if (dc[0] < minLon) minLon = dc[0];
        if (dc[0] > maxLon) maxLon = dc[0];
        validPts++;
      }
    }

    // Fallback to container bounds only if the step has no point geometry
    if (validPts === 0) {
      if (curContainer && curContainer.cameraBounds) {
        this.engine.flyToBounds(curContainer.cameraBounds, { maxZoom: curContainer.isInteriorStationary ? 9.5 : 5.5 });
      }
      return;
    }

    // Sync cluster spiderfy state asynchronously (expand when entering a cluster, clear when leaving)
    if (st.spiderfiedClusterId !== clusterToExpand) {
      var selfView = this;
      var targetCluster = clusterToExpand;
      setTimeout(function () {
        if (selfView.state.get().spiderfiedClusterId !== targetCluster) {
          selfView.state.update({ spiderfiedClusterId: targetCluster }, { skipUrlSync: true });
        }
      }, 0);
    }

    var dLat = maxLat - minLat;
    var dLon = maxLon - minLon;
    var dist = Math.sqrt(dLat * dLat + dLon * dLon);
    var allCosmicInset = (validPts > 0 && cosmicInsetCount === validPts);

    var padLat, padLon, maxZoom, minIdealZoom, maxIdealZoom;
    if (allCosmicInset) {
      padLat = Math.max(0.55, dLat * 0.45);
      padLon = Math.max(0.90, dLon * 0.45);
      maxZoom = 9.5;
      minIdealZoom = 7.0;
      maxIdealZoom = 11.0;
    } else if (dist < 0.14) {
      // Same-site / Ithaca local landmarks & palace interior
      padLat = 0.07;
      padLon = 0.10;
      maxZoom = 13.5;
      minIdealZoom = 9.5;
      maxIdealZoom = 16.0;
    } else if (dist < 2.2) {
      // Same-island or tight strait/neighboring-island step (Cyclopes/Goat, Scheria, Telepylus, Messina, Thrinacia)
      padLat = Math.max(0.45, dLat * 0.55);
      padLon = Math.max(0.65, dLon * 0.55);
      maxZoom = 8.6;
      minIdealZoom = 6.2;
      maxIdealZoom = 10.5;
    } else if (dist < 7.0) {
      // Regional sea voyage
      padLat = Math.max(1.2, dLat * 0.35);
      padLon = Math.max(1.6, dLon * 0.35);
      maxZoom = 6.4;
      minIdealZoom = 4.6;
      maxIdealZoom = 7.5;
    } else {
      // Long open-sea crossing across the Mediterranean
      padLat = Math.max(1.8, dLat * 0.25);
      padLon = Math.max(2.2, dLon * 0.25);
      maxZoom = 5.4;
      minIdealZoom = 3.6;
      maxIdealZoom = 6.2;
    }

    // Check if all active endpoints are already comfortably framed AND at an appropriate zoom level
    var sz = this.engine.getSize();
    var outOfComfortZone = false;
    for (var c = 0; c < coordsList.length; c++) {
      var pt = this.engine.latLngToContainerPoint(coordsList[c][1], coordsList[c][0]);
      if (pt.x < sz.width * 0.16 || pt.x > sz.width * 0.84 || pt.y < sz.height * 0.16 || pt.y > sz.height * 0.84) {
        outOfComfortZone = true;
        break;
      }
    }
    var curZoom = this.engine.zoom;
    var zoomMismatch = (curZoom < minIdealZoom || curZoom > maxIdealZoom);

    if (outOfComfortZone || zoomMismatch || containerChanged) {
      this.engine.flyToBounds([
        [minLat - padLat, minLon - padLon],
        [maxLat + padLat, maxLon + padLon]
      ], { maxZoom: maxZoom, duration: 0.65 });
    }
  };

  window.OdysseyAtlas.MapView = MapView;
})();
