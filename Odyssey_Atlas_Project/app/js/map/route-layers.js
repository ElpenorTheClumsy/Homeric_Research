/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — ROUTE RENDERER & PLAYBACK ANIMATOR
   (app/js/map/route-layers.js)
   Renders curved cubic-Bézier polylines for Odysseus, Telemachus, Menelaus,
   Subplots (Asteris Ambush, Book 24 Psychopomp, Proteus Prophecy, Past Trips),
   and Named Sea-Passages (IDs 55, 56, 57), plus animated traveler ship token.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  var SVG_NS = "http://www.w3.org/2000/svg";

  function lineCoordsToPathD(coords, mapEngine) {
    var parts = [];
    for (var i = 0; i < coords.length; i++) {
      var pt = mapEngine.lonLatToSvg(coords[i][0], coords[i][1]);
      parts.push((i === 0 ? "M " : "L ") + pt.x.toFixed(2) + " " + pt.y.toFixed(2));
    }
    return parts.join(" ");
  }

  function multiLineCoordsToPathD(multiCoords, mapEngine) {
    var dList = [];
    for (var i = 0; i < multiCoords.length; i++) {
      dList.push(lineCoordsToPathD(multiCoords[i], mapEngine));
    }
    return dList.join(" ");
  }

  function RouteLayers(mapEngine, dataLoader, stateStore) {
    this.map = mapEngine;
    this.data = dataLoader;
    this.state = stateStore;
    this.routePane = mapEngine.panes.routePane;

    this._segmentEls = {};
    this._tokenAnimFrame = null;
    this._tokenGroup = null;
    this._tokenLatLng = null;
    this._activeAnimSegId = null;

    var self = this;
    this.map.on("viewupdate", function () {
      self._updateTokenScreenPosition();
    });

    this._buildDom();
    this.render();
  }

  RouteLayers.prototype._buildDom = function () {
    this.routePane.innerHTML = "";
    this._segmentEls = {};

    var features = (this.data.routes && this.data.routes.features) ? this.data.routes.features : [];
    var self = this;

    for (var i = 0; i < features.length; i++) {
      var feat = features[i];
      var props = feat.properties;
      var geom = feat.geometry;
      if (!geom) continue;

      var d = "";
      if (geom.type === "LineString") {
        d = lineCoordsToPathD(geom.coordinates, this.map);
      } else if (geom.type === "MultiLineString") {
        d = multiLineCoordsToPathD(geom.coordinates, this.map);
      }
      if (!d) continue;

      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("data-segment-id", props.segmentId);

      var cls = "route-segment";
      if (props.featureKind === "sea-passage") {
        cls += " route-sea-passage";
      } else if (props.routeTrack === "referenced-past") {
        cls += " route-referenced-past";
      } else if (props.character === "Odysseus") {
        cls += " route-odysseus";
        if (props.isFlashback) cls += " is-flashback";
        path.setAttribute("marker-end", "url(#arrow-odysseus)");
      } else if (props.character === "Telemachus") {
        cls += " route-telemachus";
        path.setAttribute("marker-end", "url(#arrow-telemachus)");
      } else if (props.character === "Menelaus") {
        cls += " route-menelaus";
        if (props.isProphetic) cls += " is-prophetic";
        path.setAttribute("marker-end", "url(#arrow-menelaus)");
      } else if (props.character === "Suitors") {
        cls += " route-suitors";
        path.setAttribute("marker-end", "url(#arrow-suitors)");
      }

      path.setAttribute("class", cls);

      // Click handler for route legs and sea passages (IDs 55-57)
      (function (fProps) {
        path.addEventListener("click", function (e) {
          e.stopPropagation();
          if (self.map._dragMoved) return;
          if (fProps.seaPassageLocationId) {
            self.state.selectLocation(fProps.seaPassageLocationId, { pushHistory: true });
            window.OdysseyAtlas.showToast(fProps.navigationSummary);
          } else {
            self.state.selectLocation(fProps.toLocationId, { pushHistory: true });
            window.OdysseyAtlas.showToast(
              fProps.character + ": " + fProps.fromLabel + " → " + fProps.toLabel + " (Book " + fProps.narrativeBook + ")"
            );
          }
        });
      })(props);

      this.routePane.appendChild(path);
      this._segmentEls[props.segmentId] = { el: path, feat: feat, props: props };
    }

    // Animated Traveler Token Group appended directly to screenOverlayGroup (outside markerPane so LocationLayers.render() never wipes it)
    this._tokenGroup = document.createElementNS(SVG_NS, "g");
    this._tokenGroup.setAttribute("class", "route-traveler-token hidden");
    this._tokenGroup.style.pointerEvents = "none";
    if (this.map.screenOverlayGroup) {
      this.map.screenOverlayGroup.appendChild(this._tokenGroup);
    }
  };

  RouteLayers.prototype._getActiveStepSegmentId = function (st) {
    if (st.filterScope === "all") return null;
    if (st.timelineMode === "narrative") {
      var bObj = this.data.bookByNumber[st.activeBook];
      if (!bObj || !bObj.events || !bObj.events.length) return null;
      var ev = bObj.events[st.activeStep] || bObj.events[0];
      return ev ? ev.segmentId : null;
    } else {
      var pObj = this.data.phaseByNumber[st.activeChronoPhase];
      if (!pObj || !pObj.events || !pObj.events.length) return null;
      var pev = pObj.events[st.activeStep] || pObj.events[0];
      return pev ? pev.segmentId : null;
    }
  };

  RouteLayers.prototype.render = function () {
    var st = this.state.get();
    if (!st.layerVisibility.routes) {
      this.routePane.style.display = "none";
      this._stopTokenAnimation();
      return;
    }
    this.routePane.style.display = "";

    var activeStepSegId = this._getActiveStepSegmentId(st);

    // Determine active & cumulative segment sets for current timeline selection
    var activeBookSegs = {};
    var cumulativeSegs = {};
    var i, sId;

    if (st.filterScope !== "all") {
      if (st.timelineMode === "narrative") {
        for (var b = 1; b <= st.activeBook; b++) {
          var bObj = this.data.bookByNumber[b];
          if (!bObj) continue;
          var bSegs = bObj.activeSegmentIds || [];
          for (i = 0; i < bSegs.length; i++) {
            sId = bSegs[i];
            cumulativeSegs[sId] = true;
            if (b === st.activeBook) activeBookSegs[sId] = true;
          }
        }
        // In cumulative mode, stop cumulative highlight at the current sub-step inside activeBook
        if (st.filterScope === "cumulative") {
          var curBook = this.data.bookByNumber[st.activeBook];
          if (curBook && curBook.events) {
            for (i = st.activeStep + 1; i < curBook.events.length; i++) {
              var futureSeg = curBook.events[i].segmentId;
              if (futureSeg) delete cumulativeSegs[futureSeg];
            }
          }
        }
      } else {
        for (var p = 1; p <= st.activeChronoPhase; p++) {
          var pObj = this.data.phaseByNumber[p];
          if (!pObj) continue;
          var pSegs = pObj.segmentIds || [];
          for (i = 0; i < pSegs.length; i++) {
            sId = pSegs[i];
            cumulativeSegs[sId] = true;
            if (p === st.activeChronoPhase) activeBookSegs[sId] = true;
          }
        }
        if (st.filterScope === "cumulative") {
          var curPhase = this.data.phaseByNumber[st.activeChronoPhase];
          if (curPhase && curPhase.events) {
            for (i = st.activeStep + 1; i < curPhase.events.length; i++) {
              var fSeg = curPhase.events[i].segmentId;
              if (fSeg) delete cumulativeSegs[fSeg];
            }
          }
        }
      }
    }

    for (var segKey in this._segmentEls) {
      var item = this._segmentEls[segKey];
      var el = item.el;
      var props = item.props;

      // 1. Character & Track Filter
      var charVisible = st.activeCharacters.indexOf(props.character) >= 0;
      if (props.routeTrack === "referenced-past" && !st.showReferencedPast) {
        charVisible = false;
      }
      // Hide duplicate standalone sea-passage-55 and 56 unless selected directly
      if (props.featureKind === "sea-passage" && props.seaPassageLocationId !== 57) {
        if (st.selectedLocationId !== props.seaPassageLocationId) {
          charVisible = false;
        }
      }

      // 2. World Filter (visible if either endpoint world is active)
      var fromLoc = this.data.getLocation(props.fromLocationId);
      var toLoc = this.data.getLocation(props.toLocationId);
      var worldVisible = false;
      if (fromLoc && this.state.isWorldActiveForLocation(fromLoc.properties)) worldVisible = true;
      if (toLoc && this.state.isWorldActiveForLocation(toLoc.properties)) worldVisible = true;

      if (!charVisible || !worldVisible) {
        el.style.display = "none";
        continue;
      }
      el.style.display = "";

      // 3. Flashback Dashed Toggle (dashed in Narrative Mode, solid in Chronological Mode)
      if (props.character === "Odysseus") {
        if (props.isFlashback && st.timelineMode === "narrative") {
          el.classList.add("is-flashback");
        } else {
          el.classList.remove("is-flashback");
        }
      }

      // 4. Timeline Scope Styling (respecting layerVisibility.timelineEvents)
      el.classList.remove("dimmed", "cumulative-past", "active-highlight");
      if (st.selectedLocationId && props.seaPassageLocationId === st.selectedLocationId) {
        el.classList.add("active-highlight");
      } else if (st.layerVisibility.timelineEvents && st.filterScope === "active") {
        if (segKey === activeStepSegId) {
          el.classList.add("active-highlight");
        } else if (activeBookSegs[segKey]) {
          // Other segments in the same book/phase stay clearly visible
        } else {
          el.classList.add("dimmed");
        }
      } else if (st.layerVisibility.timelineEvents && st.filterScope === "cumulative") {
        if (segKey === activeStepSegId) {
          el.classList.add("active-highlight");
        } else if (cumulativeSegs[segKey]) {
          el.classList.add("cumulative-past");
        } else {
          el.classList.add("dimmed");
        }
      }
    }

    // Trigger traveler token animation if activeStepSegId changed and timelineEvents is enabled
    if (!st.layerVisibility.timelineEvents) {
      this._activeAnimSegId = null;
      this._stopTokenAnimation();
    } else if (activeStepSegId && activeStepSegId !== this._activeAnimSegId) {
      this._activeAnimSegId = activeStepSegId;
      this.animateTravelerAlongSegment(activeStepSegId, st.playbackSpeed === 2 ? 950 : 1750);
    } else if (!activeStepSegId) {
      this._activeAnimSegId = null;
      this._stopTokenAnimation();
    }
  };

  RouteLayers.prototype.animateTravelerAlongSegment = function (segmentId, durationMs) {
    this._stopTokenAnimation();
    var item = this._segmentEls[segmentId];
    if (!item || !item.feat.geometry || item.feat.geometry.type !== "LineString") return;

    var coords = item.feat.geometry.coordinates;
    if (!coords || coords.length < 2) return;

    var color = item.props.character === "Telemachus" ? "#255c99"
              : item.props.character === "Menelaus" ? "#c47d1c"
              : item.props.character === "Suitors" ? "#7c3aed"
              : "#b8332a";

    var t0 = performance.now();
    var self = this;

    function frame(now) {
      var p = Math.min(1, (now - t0) / (durationMs || 1600));
      var floatIdx = p * (coords.length - 1);
      var i0 = Math.floor(floatIdx);
      var i1 = Math.min(coords.length - 1, i0 + 1);
      var frac = floatIdx - i0;

      var lon = coords[i0][0] + (coords[i1][0] - coords[i0][0]) * frac;
      var lat = coords[i0][1] + (coords[i1][1] - coords[i0][1]) * frac;
      self._tokenLatLng = { lat: lat, lon: lon, color: color };
      self._updateTokenScreenPosition();

      if (p < 1) {
        self._tokenAnimFrame = requestAnimationFrame(frame);
      } else {
        self._tokenAnimFrame = null;
      }
    }
    this._tokenAnimFrame = requestAnimationFrame(frame);
  };

  RouteLayers.prototype._updateTokenScreenPosition = function () {
    if (!this._tokenLatLng || !this._tokenGroup) return;
    var screenPt = this.map.latLngToContainerPoint(this._tokenLatLng.lat, this._tokenLatLng.lon);
    if (this.map.screenOverlayGroup && this._tokenGroup.parentNode !== this.map.screenOverlayGroup) {
      this.map.screenOverlayGroup.appendChild(this._tokenGroup);
    }
    this._tokenGroup.classList.remove("hidden");
    this._tokenGroup.setAttribute("transform", "translate(" + screenPt.x.toFixed(1) + "," + screenPt.y.toFixed(1) + ")");
    this._tokenGroup.innerHTML = [
      '<circle cx="0" cy="0" r="13" fill="rgba(250, 204, 21, 0.32)" stroke="#facc15" stroke-width="2"/>',
      '<circle cx="0" cy="0" r="7.5" fill="' + this._tokenLatLng.color + '" stroke="#fff" stroke-width="2"/>',
      '<path d="M-3.5,1.5 L3.5,1.5 L2,3.5 L-2,3.5 Z M0,-3.8 L0,1.2 L3,-0.5 Z" fill="#fff"/>'
    ].join("");
  };

  RouteLayers.prototype._stopTokenAnimation = function () {
    if (this._tokenAnimFrame) {
      cancelAnimationFrame(this._tokenAnimFrame);
      this._tokenAnimFrame = null;
    }
    this._tokenLatLng = null;
    if (this._tokenGroup) {
      this._tokenGroup.classList.add("hidden");
    }
  };

  window.OdysseyAtlas.RouteLayers = RouteLayers;
})();
