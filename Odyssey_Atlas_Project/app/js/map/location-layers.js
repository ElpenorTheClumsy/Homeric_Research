/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — LOCATION MARKERS, SYMBOLOGY & SPIDERFIER
   (app/js/map/location-layers.js)
   Renders the 107 point locations in screen-space SVG coordinates with:
   1. World color encoding (Real=Emerald, Mythological=Gold, Cosmic=Purple, Dual=Liminal/Olympus)
   2. Kind icon glyph (7 Gazetteer kinds: cities, islands, harbors, coastlines, sea-passages, realms, misc_landmarks)
   3. Epistemic Confidence ring & optional uncertainty halo
   4. DisplayLevel 1–3 zoom gating + parent cluster count badges (+N)
   5. Screen-space radial spiderfying (34–48px spokes) at intermediate zoom
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  var SVG_NS = "http://www.w3.org/2000/svg";

  var WORLD_COLORS = {
    Real: { fill: "#2d6a4f", stroke: "#d8f3dc", core: "#1b4332" },
    Mythological: { fill: "#d97706", stroke: "#fef3c7", core: "#92400e" },
    Cosmic: { fill: "#6d28d9", stroke: "#ede9fe", core: "#4c1d95" }
  };

  // Micro SVG glyph paths centered at (0,0) inside a r=8 marker
  function getKindGlyphMarkup(kind) {
    switch (kind) {
      case "cities":
        // Classical temple pediment / turret silhouette
        return '<path d="M-4.2,3.5 L4.2,3.5 M-3.5,3.5 L-3.5,-1.2 L0,-3.8 L3.5,-1.2 L3.5,3.5 M-1.2,3.5 L-1.2,0.4 L1.2,0.4 L1.2,3.5" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>';
      case "islands":
        // Mountain peak above wave line
        return '<path d="M-4.2,1.6 L-0.5,-3.6 L2.8,1.6 M-4.5,3.3 Q-2.2,2.1 0,3.3 T4.5,3.3" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>';
      case "harbors":
        // Classical anchor glyph
        return '<path d="M0,-3.5 L0,3.2 M-2.2,-1.5 L2.2,-1.5 M-3.4,1.0 Q0,4.5 3.4,1.0" fill="none" stroke="#fff" stroke-width="1.35" stroke-linecap="round"/>';
      case "coastlines":
        // Cliff bluff and wave scroll
        return '<path d="M-4,-3 L-1,-3 L0.5,1 L4,1 M-4,3.2 Q-1.5,1.8 1,3.2 T4,3.2" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>';
      case "realms":
        // Four-point cosmic/realm star
        return '<polygon points="0,-4.4 1.3,-1.3 4.4,0 1.3,1.3 0,4.4 -1.3,1.3 -4.4,0 -1.3,-1.3" fill="#fff"/>';
      case "sea-passages":
        // Twin sea-channel waves
        return '<path d="M-4,-1.2 Q-2,-2.8 0,-1.2 T4,-1.2 M-4,1.8 Q-2,0.2 0,1.8 T4,1.8" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>';
      default:
        // misc_landmarks: cave arch / sacred column diamond
        return '<path d="M-3.2,3.2 L-3.2,-0.5 A3.2,3.2 0 0,1 3.2,-0.5 L3.2,3.2 M0,-1.2 L0,3.2" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>';
    }
  }

  function LocationLayers(mapEngine, dataLoader, stateStore) {
    this.map = mapEngine;
    this.data = dataLoader;
    this.state = stateStore;

    this.markerPane = mapEngine.panes.markerPane;
    this.labelPane = mapEngine.panes.labelPane;

    // Exclude the 3 revisit alias records (107, 108, 109) and 3 null-geometry sea-passages (55, 56, 57) from point pins
    this.pointFeatures = (this.data.locations.features || []).filter(function (f) {
      return f.geometry && f.geometry.type === "Point" && !f.properties.isRevisitAlias;
    });

    var self = this;
    this.map.on("viewupdate", function () {
      self.render();
    });
    this.map.on("click-background", function () {
      var st = self.state.get();
      if (st.spiderfiedClusterId !== null) {
        self.state.update({ spiderfiedClusterId: null }, { skipUrlSync: true });
      }
    });
  }

  LocationLayers.prototype.getTimelineLocationSets = function (st) {
    var activeSet = {};
    var cumulativeSet = {};
    var frameLocationId = null;
    var beaconIds = {};

    if (st.filterScope === "all") {
      return { activeSet: null, cumulativeSet: null, frameLocationId: null, beaconIds: beaconIds };
    }

    var i, j, k, ev, lids;
    if (st.timelineMode === "narrative") {
      for (var b = 1; b <= st.activeBook; b++) {
        var bObj = this.data.bookByNumber[b];
        if (!bObj) continue;
        lids = bObj.primaryLocationIds || [];
        if (b < st.activeBook) {
          for (i = 0; i < lids.length; i++) cumulativeSet[lids[i]] = true;
        } else {
          for (i = 0; i < lids.length; i++) activeSet[lids[i]] = true;
          if (bObj.frameContext && bObj.frameContext.frameLocationId) {
            frameLocationId = bObj.frameContext.frameLocationId;
            activeSet[frameLocationId] = true;
            cumulativeSet[frameLocationId] = true;
          }
          var evs = bObj.events || [];
          for (k = 0; k <= Math.min(st.activeStep, evs.length - 1); k++) {
            if (evs[k] && evs[k].locationIds) {
              for (j = 0; j < evs[k].locationIds.length; j++) {
                cumulativeSet[evs[k].locationIds[j]] = true;
              }
            }
          }
          var activeEv = evs[st.activeStep] || evs[0];
          var activeEvMatchesChar = activeEv && (!activeEv.character || st.activeCharacters.indexOf(activeEv.character) >= 0);
          if (activeEv && activeEvMatchesChar && activeEv.locationIds) {
            for (j = 0; j < activeEv.locationIds.length; j++) {
              beaconIds[activeEv.locationIds[j]] = true;
              activeSet[activeEv.locationIds[j]] = true;
              cumulativeSet[activeEv.locationIds[j]] = true;
            }
          }
        }
      }
    } else {
      for (var p = 1; p <= st.activeChronoPhase; p++) {
        var pObj = this.data.phaseByNumber[p];
        if (!pObj) continue;
        lids = pObj.locationIds || [];
        if (p < st.activeChronoPhase) {
          for (i = 0; i < lids.length; i++) cumulativeSet[lids[i]] = true;
        } else {
          for (i = 0; i < lids.length; i++) activeSet[lids[i]] = true;
          var pEvs = pObj.events || [];
          for (k = 0; k <= Math.min(st.activeStep, pEvs.length - 1); k++) {
            if (pEvs[k] && pEvs[k].locationIds) {
              for (j = 0; j < pEvs[k].locationIds.length; j++) {
                cumulativeSet[pEvs[k].locationIds[j]] = true;
              }
            }
          }
          var pActiveEv = pEvs[st.activeStep] || pEvs[0];
          var pEvMatchesChar = pActiveEv && (!pActiveEv.character || st.activeCharacters.indexOf(pActiveEv.character) >= 0);
          if (pActiveEv && pEvMatchesChar && pActiveEv.locationIds) {
            for (j = 0; j < pActiveEv.locationIds.length; j++) {
              beaconIds[pActiveEv.locationIds[j]] = true;
              activeSet[pActiveEv.locationIds[j]] = true;
              cumulativeSet[pActiveEv.locationIds[j]] = true;
            }
          }
        }
      }
    }

    // Map revisit IDs (107->64, 108->65, 109->69) onto canonical parent markers
    var rev = { 107: 64, 108: 65, 109: 69 };
    for (var rk in rev) {
      var pid = rev[rk];
      if (activeSet[rk]) activeSet[pid] = true;
      if (cumulativeSet[rk]) cumulativeSet[pid] = true;
      if (beaconIds[rk]) beaconIds[pid] = true;
    }

    return {
      activeSet: activeSet,
      cumulativeSet: cumulativeSet,
      frameLocationId: frameLocationId,
      beaconIds: beaconIds
    };
  };

  LocationLayers.prototype.isFeatureVisible = function (feat, st, tSets) {
    var props = feat.properties;
    var id = props.id;

    // Always show currently selected location or spiderfied cluster members
    if (st.selectedLocationId === id) return true;

    // 1. World / Continent filter check
    if (!this.state.isWorldActiveForLocation(props)) return false;

    // Note: Traveler path toggles (activeCharacters) control route polylines only;
    // toggling off a path intentionally keeps all islands and locations visible on the map.

    // 2. Independent DisplayLevel checkbox check (Major=1, Regional=2, Local=3)
    var activeLevels = st.activeDisplayLevels || [1, 2, 3];
    if (activeLevels.indexOf(props.displayLevel) < 0) {
      return false;
    }

    // If this member belongs to the currently spiderfied cluster, reveal all its members immediately
    if (st.spiderfiedClusterId && props.clusterGroupId === st.spiderfiedClusterId) {
      return true;
    }

    // 3. Google-Maps-Style Progressive Zoom Gating (when Auto Zoom is enabled)
    var isBeacon = tSets.beaconIds && tSets.beaconIds[id];
    var isTimelineActive = tSets.activeSet && tSets.activeSet[id];
    if (st.detailAutoZoom && !isBeacon && !(st.filterScope === "active" && isTimelineActive)) {
      if (props.displayLevel > st.zoomDisplayLevel) {
        return false;
      }
    }

    // 4. Inside an unspiderfied cluster at zoom < 6.8 (in Auto Zoom mode):
    // Collapse DisplayLevel 3 micro-landmarks and exact base-coordinate duplicates into the cluster head
    if (
      st.detailAutoZoom &&
      props.clusterHeadId &&
      st.zoom < 6.8 &&
      st.spiderfiedClusterId !== props.clusterGroupId &&
      !isBeacon
    ) {
      if (props.displayLevel === 3) return false;
      var headFeat = this.data.getLocation(props.clusterHeadId);
      if (headFeat && headFeat.geometry && feat.geometry) {
        var hLon = headFeat.geometry.coordinates[0], hLat = headFeat.geometry.coordinates[1];
        var fLon = feat.geometry.coordinates[0], fLat = feat.geometry.coordinates[1];
        if (Math.abs(hLon - fLon) < 0.005 && Math.abs(hLat - fLat) < 0.005) {
          return false;
        }
      }
    }

    return true;
  };

  LocationLayers.prototype.render = function () {
    var st = this.state.get();
    this.markerPane.innerHTML = "";
    this.labelPane.innerHTML = "";

    var tSets = this.getTimelineLocationSets(st);
    var visibleFeatures = [];
    var i, feat;

    for (i = 0; i < this.pointFeatures.length; i++) {
      feat = this.pointFeatures[i];
      if (this.isFeatureVisible(feat, st, tSets)) {
        visibleFeatures.push(feat);
      }
    }

    // Update visible pin counter badge in left control panel
    var countEl = document.getElementById("visible-location-count");
    if (countEl) countEl.textContent = visibleFeatures.length + " pins";

    // Compute screen positions & apply radial spiderfying for active cluster if zoom < 8.5
    var screenPositions = {};
    var spiderClusterId = (st.zoom < 8.5) ? st.spiderfiedClusterId : null;
    var spiderMembers = [];

    for (i = 0; i < visibleFeatures.length; i++) {
      feat = visibleFeatures[i];
      var props = feat.properties;
      var dc = props.displayCoordinates || feat.geometry.coordinates;
      // Use raw coordinates at low zoom for cluster heads, displayCoordinates at high zoom
      var lon = (st.zoom >= 8.0 || !props.clusterHeadId) ? dc[0] : feat.geometry.coordinates[0];
      var lat = (st.zoom >= 8.0 || !props.clusterHeadId) ? dc[1] : feat.geometry.coordinates[1];
      var pt = this.map.latLngToContainerPoint(lat, lon);
      screenPositions[props.id] = { x: pt.x, y: pt.y, originX: pt.x, originY: pt.y, isSpiderSpoke: false };
      if (spiderClusterId && props.clusterGroupId === spiderClusterId) {
        spiderMembers.push(feat);
      }
    }

    if (spiderMembers.length > 1) {
      // Explicitly pick the cluster head (!clusterHeadId) and arrange sub-landmarks in concentric rings around it
      var headFeat = null;
      for (var h = 0; h < spiderMembers.length; h++) {
        if (!spiderMembers[h].properties.clusterHeadId) {
          headFeat = spiderMembers[h];
          break;
        }
      }
      if (!headFeat) headFeat = spiderMembers[0];
      var spokeFeats = spiderMembers.filter(function (f) { return f !== headFeat; });
      var headPos = screenPositions[headFeat.properties.id];
      var subCount = spokeFeats.length;
      for (var s = 0; s < subCount; s++) {
        var subFeat = spokeFeats[s];
        var ringIdx = (s < 10) ? 0 : 1;
        var countInRing = (ringIdx === 0) ? Math.min(10, subCount) : (subCount - 10);
        var idxInRing = (ringIdx === 0) ? s : (s - 10);
        var radiusPx = (ringIdx === 0) ? 44 : 76;
        var angle = (2 * Math.PI * idxInRing) / Math.max(1, countInRing) - Math.PI * 0.5;
        var sx = headPos.originX + Math.cos(angle) * radiusPx;
        var sy = headPos.originY + Math.sin(angle) * radiusPx;

        screenPositions[subFeat.properties.id] = {
          x: sx,
          y: sy,
          originX: headPos.originX,
          originY: headPos.originY,
          isSpiderSpoke: true
        };

        var spoke = document.createElementNS(SVG_NS, "line");
        spoke.setAttribute("x1", headPos.originX.toFixed(1));
        spoke.setAttribute("y1", headPos.originY.toFixed(1));
        spoke.setAttribute("x2", sx.toFixed(1));
        spoke.setAttribute("y2", sy.toFixed(1));
        spoke.setAttribute("class", "spider-spoke-line");
        this.markerPane.appendChild(spoke);
      }
    }

    // Sort so DisplayLevel 1 and selected/active markers render on top
    visibleFeatures.sort(function (a, b) {
      var pa = a.properties, pb = b.properties;
      if (pa.id === st.selectedLocationId) return 1;
      if (pb.id === st.selectedLocationId) return -1;
      return pb.displayLevel - pa.displayLevel;
    });

    this._labelQueue = [];
    this._markerCircles = [];
    for (i = 0; i < visibleFeatures.length; i++) {
      this._renderSingleMarker(visibleFeatures[i], screenPositions[visibleFeatures[i].properties.id], st, tSets);
    }

    if (st.layerVisibility.labels && this._labelQueue.length > 0) {
      this._renderLabelsWithoutOverlap(this._labelQueue, this._markerCircles);
    }
  };

  LocationLayers.prototype._renderSingleMarker = function (feat, pos, st, tSets) {
    var props = feat.properties;
    var id = props.id;
    var palette = WORLD_COLORS[props.world] || WORLD_COLORS.Real;
    var isSelected = (st.selectedLocationId === id);
    var isBeacon = tSets.beaconIds && tSets.beaconIds[id];
    var isNarratorFrame = (tSets.frameLocationId === id);

    // Check timeline filter dimming (respecting layerVisibility.timelineEvents)
    var isDimmed = false;
    if (st.layerVisibility.timelineEvents) {
      if (st.filterScope === "active" && tSets.activeSet && !tSets.activeSet[id] && !isSelected) {
        isDimmed = true;
      } else if (st.filterScope === "cumulative" && tSets.cumulativeSet && !tSets.cumulativeSet[id] && !isSelected) {
        isDimmed = true;
      }
    }

    var g = document.createElementNS(SVG_NS, "g");
    var cls = "atlas-marker-node";
    if (isSelected) cls += " selected";
    if (isDimmed) cls += " dimmed";
    g.setAttribute("class", cls);
    g.setAttribute("transform", "translate(" + pos.x.toFixed(1) + "," + pos.y.toFixed(1) + ")");
    g.setAttribute("data-location-id", id);

    var baseRadius = props.displayLevel === 1 ? 9.5 : (props.displayLevel === 2 ? 7.4 : 6.6);
    if (props.narrativeRole === "hub") baseRadius = 11.2;

    // Accessible label on pin (visual hover preview handled by #map-hover-card so native tooltip doesn't overlap)
    var modSuffix = (props.epistemic && props.epistemic.modernEquivalent) ? (" (" + props.epistemic.modernEquivalent + ")") : "";
    g.setAttribute("aria-label", props.label + modSuffix + " — " + props.world + " World");

    // 1. Narrator Frame Anchor Pulse Ring (Scheria in Books 9-12, Sparta in Book 4)
    if (isNarratorFrame && st.layerVisibility.timelineEvents) {
      var pulse = document.createElementNS(SVG_NS, "circle");
      pulse.setAttribute("cx", "0");
      pulse.setAttribute("cy", "0");
      pulse.setAttribute("r", "18");
      pulse.setAttribute("class", "narrator-anchor-pulse");
      g.appendChild(pulse);
    }

    // 2. Stationary Story Event Beacon Halo
    if (isBeacon && st.layerVisibility.timelineEvents) {
      var beacon = document.createElementNS(SVG_NS, "circle");
      beacon.setAttribute("cx", "0");
      beacon.setAttribute("cy", "0");
      beacon.setAttribute("r", String(baseRadius + 6));
      beacon.setAttribute("class", "story-event-beacon");
      g.appendChild(beacon);
    }

    // 3. Epistemic Uncertainty Halo (when toggled on)
    var conf = (props.epistemic && props.epistemic.confidence) ? props.epistemic.confidence : "Mythological";
    if (st.layerVisibility.uncertaintyHalos && conf !== "High") {
      var halo = document.createElementNS(SVG_NS, "circle");
      halo.setAttribute("cx", "0");
      halo.setAttribute("cy", "0");
      halo.setAttribute("r", String(baseRadius + (conf === "Medium" ? 6 : 10)));
      halo.setAttribute("fill", conf === "Medium" ? "rgba(234,179,8,0.16)" : "rgba(217,119,6,0.22)");
      halo.setAttribute("stroke", palette.fill);
      halo.setAttribute("stroke-width", "1.2");
      halo.setAttribute("stroke-dasharray", conf === "Medium" ? "4 2" : "2 2");
      g.appendChild(halo);
    }

    // 4. Secondary World / Liminal Outer Ring (for Scheria & Olympus)
    if (props.secondaryWorld || (st.showThresholds && props.narrativeRole)) {
      var outerRing = document.createElementNS(SVG_NS, "circle");
      outerRing.setAttribute("cx", "0");
      outerRing.setAttribute("cy", "0");
      outerRing.setAttribute("r", String(baseRadius + 3.2));
      outerRing.setAttribute("fill", "none");
      var secColor = props.secondaryWorld === "Cosmic" ? "#a855f7"
                   : props.narrativeRole === "liminal" ? "#2563eb"
                   : props.narrativeRole === "boundary" ? "#2dd4bf"
                   : "#f59e0b";
      outerRing.setAttribute("stroke", secColor);
      outerRing.setAttribute("stroke-width", "2");
      if (props.narrativeRole === "boundary") outerRing.setAttribute("stroke-dasharray", "3 2");
      g.appendChild(outerRing);
    }

    // 5. Core Marker Shape + Epistemic Confidence Border / Diamond Frame
    if (conf === "Mythological" || conf === "Cosmic") {
      var dSize = (baseRadius + 2.2) * 1.46;
      var diamond = document.createElementNS(SVG_NS, "rect");
      diamond.setAttribute("x", (-dSize * 0.5).toFixed(1));
      diamond.setAttribute("y", (-dSize * 0.5).toFixed(1));
      diamond.setAttribute("width", dSize.toFixed(1));
      diamond.setAttribute("height", dSize.toFixed(1));
      diamond.setAttribute("rx", "2");
      diamond.setAttribute("transform", "rotate(45)");
      diamond.setAttribute("fill", "none");
      diamond.setAttribute("stroke", palette.stroke);
      diamond.setAttribute("stroke-width", "1.2");
      diamond.setAttribute("opacity", "0.85");
      g.appendChild(diamond);
    }

    var core = document.createElementNS(SVG_NS, "circle");
    core.setAttribute("cx", "0");
    core.setAttribute("cy", "0");
    core.setAttribute("r", String(baseRadius));
    core.setAttribute("fill", palette.fill);
    core.setAttribute("stroke", palette.stroke);
    core.setAttribute("stroke-width", "1.8");
    core.setAttribute("class", "marker-core");
    if (conf === "Medium") {
      core.setAttribute("stroke-dasharray", "4 2");
    } else if (conf === "Low") {
      core.setAttribute("stroke-dasharray", "2 2");
    }
    g.appendChild(core);

    // 6. Inner Kind Glyph
    var glyphWrap = document.createElementNS(SVG_NS, "g");
    var glyphScale = baseRadius / 9.5;
    glyphWrap.setAttribute("transform", "scale(" + glyphScale.toFixed(2) + ")");
    glyphWrap.innerHTML = getKindGlyphMarkup(props.kind);
    g.appendChild(glyphWrap);

    // 7. Sub-Landmark Count Badge on Unexpanded Cluster Heads at Low/Medium Zoom
    var subIds = props.subLandmarkIds || [];
    if (subIds.length > 0 && st.zoom < 7.0 && st.spiderfiedClusterId !== props.clusterGroupId) {
      var badgeG = document.createElementNS(SVG_NS, "g");
      badgeG.setAttribute("transform", "translate(" + (baseRadius + 2) + "," + (-baseRadius - 1) + ")");
      var badgeRect = document.createElementNS(SVG_NS, "rect");
      badgeRect.setAttribute("x", "-8");
      badgeRect.setAttribute("y", "-7");
      badgeRect.setAttribute("width", "20");
      badgeRect.setAttribute("height", "13");
      badgeRect.setAttribute("rx", "6");
      badgeRect.setAttribute("fill", "#1f150d");
      badgeRect.setAttribute("stroke", "#d6ad60");
      badgeRect.setAttribute("stroke-width", "1");
      var badgeTxt = document.createElementNS(SVG_NS, "text");
      badgeTxt.setAttribute("x", "2");
      badgeTxt.setAttribute("y", "2.5");
      badgeTxt.setAttribute("text-anchor", "middle");
      badgeTxt.setAttribute("fill", "#f8eedb");
      badgeTxt.setAttribute("font-size", "8.5px");
      badgeTxt.setAttribute("font-weight", "700");
      badgeTxt.textContent = "+" + subIds.length;
      badgeG.appendChild(badgeRect);
      badgeG.appendChild(badgeTxt);
      g.appendChild(badgeG);
    }

    // Hover Preview Card + Click Handler: Select Location & Toggle Spiderfy if Cluster Head
    var self = this;
    function escAttr(s) {
      if (!s) return "";
      return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }
    g.addEventListener("mouseenter", function (e) {
      if (!window.OdysseyAtlas.showMapHoverCard) return;
      var artList = (window.OdysseyAtlas.ArtCatalog && window.OdysseyAtlas.ArtCatalog.getArtForLocation)
        ? window.OdysseyAtlas.ArtCatalog.getArtForLocation(props)
        : [];
      var thumbHtml = "";
      if (artList.length > 0) {
        var artPos = artList[0].position || "50% 50%";
        thumbHtml = '<div class="hover-pin-thumb"><img src="' + escAttr(artList[0].src) + '" alt="" style="object-position:' + escAttr(artPos) + ';" /></div>';
      }
      var books = (props.booksAppearing || []).slice(0, 6);
      var booksStr = books.length ? ("Books " + books.join(", ") + (props.booksAppearing.length > 6 ? "…" : "")) : "";
      var summary = props.summary || "";
      var html = [
        '<div class="hover-card-pin' + (thumbHtml ? ' has-thumb' : '') + '">',
        thumbHtml,
        '  <div class="hover-pin-body">',
        '    <div class="hover-card-top">',
        '      <span class="world-pill pill-' + escAttr(props.world) + '">' + escAttr(props.world) + '</span>',
        booksStr ? ('      <span class="hover-card-meta">' + escAttr(booksStr) + '</span>') : '',
        '    </div>',
        '    <div class="hover-card-title">' + escAttr(props.label) + '</div>',
        summary ? ('    <div class="hover-card-desc">' + escAttr(summary) + '</div>') : '',
        '    <div class="hover-card-hint">Click to inspect' + (subIds.length > 0 ? (' • +' + subIds.length + ' landmarks') : '') + '</div>',
        '  </div>',
        '</div>'
      ].join("");
      window.OdysseyAtlas.showMapHoverCard(html, e.clientX, e.clientY);
    });
    g.addEventListener("mouseleave", function () {
      if (window.OdysseyAtlas.hideMapHoverCard) window.OdysseyAtlas.hideMapHoverCard();
    });
    g.addEventListener("click", function (e) {
      e.stopPropagation();
      if (window.OdysseyAtlas.hideMapHoverCard) window.OdysseyAtlas.hideMapHoverCard();
      if (self.map._dragMoved) return;
      var nextSpider = st.spiderfiedClusterId;
      if (subIds.length > 0 && st.zoom < 8.5) {
        nextSpider = (st.spiderfiedClusterId === props.clusterGroupId && st.selectedLocationId === id)
          ? null
          : props.clusterGroupId;
      } else if (props.clusterGroupId && st.spiderfiedClusterId === props.clusterGroupId) {
        nextSpider = props.clusterGroupId;
      }
      self.state.update({ spiderfiedClusterId: nextSpider }, { skipUrlSync: true });
      self.state.selectLocation(id, { pushHistory: true });
    });

    this.markerPane.appendChild(g);
    if (!isDimmed) {
      this._markerCircles.push({ x: pos.x, y: pos.y, r: baseRadius + 2, id: id });
    }

    // 8. Queue Location Label for priority-ordered collision-free placement
    if (st.layerVisibility.labels && !isDimmed) {
      this._labelQueue.push({
        id: id,
        label: props.label,
        world: props.world,
        displayLevel: props.displayLevel,
        isSelected: isSelected,
        isSpiderSpoke: !!pos.isSpiderSpoke,
        x: pos.x,
        y: pos.y,
        r: baseRadius
      });
    }
  };

  function boxesOverlap(a, b) {
    return !(a.x2 <= b.x1 || a.x1 >= b.x2 || a.y2 <= b.y1 || a.y1 >= b.y2);
  }

  LocationLayers.prototype._renderLabelsWithoutOverlap = function (queue, markerCircles) {
    // Priority order: Selected -> Real World (Level 1..3) -> Myth/Cosmic (Level 1..3)
    queue.sort(function (a, b) {
      if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
      var aReal = (a.world === "Real") ? 0 : 1;
      var bReal = (b.world === "Real") ? 0 : 1;
      if (aReal !== bReal) return aReal - bReal;
      if (a.displayLevel !== b.displayLevel) return a.displayLevel - b.displayLevel;
      return a.y - b.y;
    });

    var placedBoxes = [];

    for (var i = 0; i < queue.length; i++) {
      var item = queue[i];
      var isReal = (item.world === "Real");
      var charW = isReal ? 6.9 : (item.displayLevel === 1 ? 6.9 : 6.1);
      var w = Math.max(26, item.label.length * charW + 8);
      var h = 14;
      var r = item.r;

      // 8 clean cardinal/diagonal anchor candidates around the pin, plus nudged fallbacks
      var candidates = [
        { dx:  r + 5, dy:  4,      anchor: "start"  },
        { dx:  r + 4, dy: -r - 3,  anchor: "start"  },
        { dx:  r + 4, dy:  r + 11, anchor: "start"  },
        { dx: -r - 5, dy:  4,      anchor: "end"    },
        { dx:  0,     dy: -r - 5,  anchor: "middle" },
        { dx:  0,     dy:  r + 13, anchor: "middle" },
        { dx: -r - 4, dy: -r - 3,  anchor: "end"    },
        { dx: -r - 4, dy:  r + 11, anchor: "end"    }
      ];
      if (isReal || item.isSelected || item.isSpiderSpoke) {
        candidates.push(
          { dx:  r + 10, dy: -r - 12, anchor: "start"  },
          { dx:  r + 10, dy:  r + 21, anchor: "start"  },
          { dx: -r - 10, dy: -r - 12, anchor: "end"    },
          { dx: -r - 10, dy:  r + 21, anchor: "end"    },
          { dx:  0,      dy: -r - 18, anchor: "middle" },
          { dx:  0,      dy:  r + 25, anchor: "middle" }
        );
      }

      var chosen = null;
      var chosenBox = null;

      for (var c = 0; c < candidates.length; c++) {
        var cand = candidates[c];
        var tx = item.x + cand.dx;
        var ty = item.y + cand.dy;
        var x1 = cand.anchor === "start" ? tx : (cand.anchor === "end" ? tx - w : tx - w * 0.5);
        var box = { x1: x1 - 2, y1: ty - h + 1, x2: x1 + w + 2, y2: ty + 3 };

        var hitsLabel = false;
        for (var p = 0; p < placedBoxes.length; p++) {
          if (boxesOverlap(box, placedBoxes[p])) {
            hitsLabel = true;
            break;
          }
        }
        if (hitsLabel) continue;

        // Avoid sitting directly on top of another marker's pin circle
        var hitsOtherPin = false;
        for (var m = 0; m < markerCircles.length; m++) {
          var mc = markerCircles[m];
          if (mc.id === item.id) continue;
          var pinBox = { x1: mc.x - mc.r, y1: mc.y - mc.r, x2: mc.x + mc.r, y2: mc.y + mc.r };
          if (boxesOverlap(box, pinBox)) {
            hitsOtherPin = true;
            break;
          }
        }
        if (!hitsOtherPin) {
          chosen = cand;
          chosenBox = box;
          break;
        }
      }

      // Second pass for Real / Selected / Spiderfied spoke labels: accept any candidate that avoids other labels
      if (!chosen && (isReal || item.isSelected || item.isSpiderSpoke)) {
        for (var c2 = 0; c2 < candidates.length; c2++) {
          var cand2 = candidates[c2];
          var tx2 = item.x + cand2.dx;
          var ty2 = item.y + cand2.dy;
          var x12 = cand2.anchor === "start" ? tx2 : (cand2.anchor === "end" ? tx2 - w : tx2 - w * 0.5);
          var box2 = { x1: x12 - 2, y1: ty2 - h + 1, x2: x12 + w + 2, y2: ty2 + 3 };
          var hits2 = false;
          for (var p2 = 0; p2 < placedBoxes.length; p2++) {
            if (boxesOverlap(box2, placedBoxes[p2])) { hits2 = true; break; }
          }
          if (!hits2) {
            chosen = cand2;
            chosenBox = box2;
            break;
          }
        }
      }

      if (!chosen) continue;

      placedBoxes.push(chosenBox);

      var lblGroup = document.createElementNS(SVG_NS, "g");
      lblGroup.setAttribute("transform", "translate(" + item.x.toFixed(1) + "," + item.y.toFixed(1) + ")");

      var txt = document.createElementNS(SVG_NS, "text");
      txt.setAttribute("x", String(chosen.dx));
      txt.setAttribute("y", String(chosen.dy));
      txt.setAttribute("text-anchor", chosen.anchor);
      var lblCls = "marker-label label-level-" + item.displayLevel;
      if (isReal) lblCls += " label-real";
      if (item.world === "Cosmic") lblCls += " label-cosmic";
      txt.setAttribute("class", lblCls);
      txt.textContent = item.label;
      lblGroup.appendChild(txt);

      this.labelPane.appendChild(lblGroup);
    }
  };

  window.OdysseyAtlas.LocationLayers = LocationLayers;
})();
