/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — MAP VIEW COORDINATOR (map-view.js)
   Coordinates the EPSG:4326 Map Engine, BasemapLayer, RouteLayers, and
   LocationLayers; handles Camera Quick-Jumps, zoom controls, and status pill.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  // Canonical Camera Presets in [[southLat, westLon], [northLat, eastLon]]
  var CAMERA_PRESETS = {
    all:    { bounds: [[-6.0, -10.0], [43.0, 49.0]], maxZoom: 3.5 },
    human:  { bounds: [[28.0, 18.5],  [42.0, 38.5]], maxZoom: 5.25 },
    ithaca: { bounds: [[38.28, 20.61],[38.51, 20.78]], maxZoom: 14.0 },
    wonder: { bounds: [[28.0, -4.0],  [42.0, 20.0]], maxZoom: 4.5 },
    cosmic: { bounds: [[-6.0, -8.0],  [22.0, 50.0]], maxZoom: 3.75 }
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
      center: [22.5, 18.5],
      zoom: 3.25
    });

    this.basemapLayer = new window.OdysseyAtlas.BasemapLayer(this.engine, this.data, this.state);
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
      var dc = props.displayCoordinates || feat.geometry.coordinates;
      var lon = dc[0], lat = dc[1];
      var span = props.displayLevel === 1 ? 3.5 : (props.displayLevel === 2 ? 1.2 : 0.16);
      if (props.clusterGroupId) {
        this.state.update({ spiderfiedClusterId: props.clusterGroupId }, { skipUrlSync: true });
      }
      this.engine.flyToBounds([
        [lat - span, lon - span * 1.3],
        [lat + span, lon + span * 1.3]
      ], Object.assign({ maxZoom: props.displayLevel === 3 ? 15.5 : 6.75 }, opts || {}));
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
        var ns = ll.lat >= 0 ? "N" : "S";
        var ew = ll.lon >= 0 ? "E" : "W";
        coordEl.textContent = Math.abs(ll.lat).toFixed(2) + "°" + ns + ", " + Math.abs(ll.lon).toFixed(2) + "°" + ew;
      }
    });
  };

  MapView.prototype._updateStatusReadouts = function () {
    var st = this.state.get();
    var zInd = document.getElementById("zoom-level-indicator");
    var dlInd = document.getElementById("display-level-readout");
    var zStr = st.zoom.toFixed(1);
    if (zInd) {
      zInd.textContent = "Zoom " + zStr + " • Level 1" + (st.zoomDisplayLevel > 1 ? ("–" + st.zoomDisplayLevel) : "");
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

      // Auto-focus camera when book, phase, scope, or step changes and autoFocusCamera is enabled
      var bookChanged = changedKeys.indexOf("activeBook") >= 0;
      var phaseChanged = changedKeys.indexOf("activeChronoPhase") >= 0;
      var scopeChanged = changedKeys.indexOf("filterScope") >= 0;
      var stepChanged = changedKeys.indexOf("activeStep") >= 0;

      if ((bookChanged || phaseChanged || (scopeChanged && st.filterScope !== "all")) && st.autoFocusCamera && st.filterScope !== "all") {
        if (st.timelineMode === "narrative") {
          var bObj = self.data.bookByNumber[st.activeBook];
          if (bObj && bObj.cameraBounds) {
            if (bObj.isInteriorStationary) {
              var cid = (st.activeBook >= 6 && st.activeBook <= 8) ? "scheria-cluster" : (st.activeBook >= 14 ? "ithaca-cluster" : null);
              if (cid && st.spiderfiedClusterId !== cid) {
                self.state.update({ spiderfiedClusterId: cid }, { skipUrlSync: true });
              }
            }
            self.engine.flyToBounds(bObj.cameraBounds, { maxZoom: bObj.isInteriorStationary ? 9.5 : 5.5 });
          }
        } else {
          var pObj = self.data.phaseByNumber[st.activeChronoPhase];
          if (pObj && pObj.cameraBounds) {
            self.engine.flyToBounds(pObj.cameraBounds, { maxZoom: 5.5 });
          }
        }
      } else if (stepChanged && st.autoFocusCamera && st.filterScope !== "all") {
        // Keep active sub-step endpoints within the middle 76% of the viewport
        var curContainer = st.timelineMode === "narrative"
          ? self.data.bookByNumber[st.activeBook]
          : self.data.phaseByNumber[st.activeChronoPhase];
        var evs = (curContainer && curContainer.events) ? curContainer.events : [];
        var curEv = evs[st.activeStep];
        if (curEv && curEv.locationIds && curEv.locationIds.length) {
          var sz = self.engine.getSize();
          var outOfView = false;
          var minLat = 90, maxLat = -90, minLon = 180, maxLon = -180, validPts = 0;
          for (var m = 0; m < curEv.locationIds.length; m++) {
            var lf = self.data.getLocation(curEv.locationIds[m]);
            if (lf && lf.geometry) {
              var dc = lf.properties.displayCoordinates || lf.geometry.coordinates;
              var pt = self.engine.latLngToContainerPoint(dc[1], dc[0]);
              if (pt.x < sz.width * 0.12 || pt.x > sz.width * 0.88 || pt.y < sz.height * 0.12 || pt.y > sz.height * 0.88) {
                outOfView = true;
              }
              if (dc[1] < minLat) minLat = dc[1];
              if (dc[1] > maxLat) maxLat = dc[1];
              if (dc[0] < minLon) minLon = dc[0];
              if (dc[0] > maxLon) maxLon = dc[0];
              validPts++;
            }
          }
          if (outOfView && validPts > 0) {
            self.engine.flyToBounds([
              [minLat - 2.0, minLon - 2.5],
              [maxLat + 2.0, maxLon + 2.5]
            ], { maxZoom: Math.max(4.5, self.engine.zoom), duration: 0.55 });
          }
        }
      }
    });
  };

  window.OdysseyAtlas.MapView = MapView;
})();
