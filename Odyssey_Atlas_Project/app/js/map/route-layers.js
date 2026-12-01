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

  var CHARACTER_TOKEN_COLORS = {
    Odysseus: "#c8231c",   // Red
    Telemachus: "#2563eb", // Blue
    Menelaus: "#eab308",   // Yellow
    Suitors: "#7c3aed"     // Purple
  };

  var FIGHT_SEGMENTS = {
    "odysseus-leg-1": true,   // Cicones battle at Ismarus
    "odysseus-leg-7": true,   // Polyphemus / Cyclops Cave
    "odysseus-leg-14": true,  // Laestrygonian Harbor attack
    "odysseus-leg-15": true,  // Laestrygonians
    "odysseus-leg-29": true,  // Scylla attack
    "odysseus-leg-30": true,  // Scylla & Charybdis
    "odysseus-leg-58": true,  // Battle at Laertes' Farm
    "telemachus-leg-14": true,// Battle at Laertes' Farm
    "menelaus-leg-22": true   // Wrestling Proteus
  };

  var WALK_SEGMENTS = {
    "telemachus-leg-1": true, "telemachus-leg-2": true,
    "telemachus-leg-4": true, "telemachus-leg-5": true, "telemachus-leg-6": true,
    "telemachus-leg-7": true, "telemachus-leg-8": true,
    "telemachus-leg-11": true, "telemachus-leg-12": true, "telemachus-leg-13": true,
    "odysseus-leg-9": true, "odysseus-leg-12": true, "odysseus-leg-17": true,
    "odysseus-leg-20": true, "odysseus-leg-21": true, "odysseus-leg-22": true,
    "odysseus-leg-23": true, "odysseus-leg-24": true, "odysseus-leg-25": true,
    "odysseus-leg-33": true,
    "odysseus-leg-37": true, "odysseus-leg-38": true, "odysseus-leg-39": true,
    "odysseus-leg-40": true, "odysseus-leg-41": true, "odysseus-leg-42": true,
    "odysseus-leg-44": true, "odysseus-leg-45": true, "odysseus-leg-46": true,
    "odysseus-leg-47": true, "odysseus-leg-48": true, "odysseus-leg-49": true,
    "odysseus-leg-50": true, "odysseus-leg-51": true, "odysseus-leg-52": true,
    "odysseus-leg-53": true, "odysseus-leg-54": true, "odysseus-leg-55": true,
    "odysseus-leg-56": true, "odysseus-leg-57": true,
    "menelaus-leg-11": true, "menelaus-leg-12": true, "menelaus-leg-13": true,
    "psychopomp-leg-1": true, "psychopomp-leg-2": true, "psychopomp-leg-3": true,
    "psychopomp-leg-4": true, "psychopomp-leg-5": true
  };

  function classifyActionType(segmentId, activeEv, st) {
    if (segmentId) {
      if (FIGHT_SEGMENTS[segmentId]) return "fight";
      if (WALK_SEGMENTS[segmentId]) return "walk";
      return "sail";
    }
    // Stationary timeline event classification
    var bookNum = (activeEv && activeEv.narrativeBook) ? activeEv.narrativeBook : st.activeBook;
    var text = ((activeEv && activeEv.label) || "") + " " + ((activeEv && activeEv.summary) || "");
    if (bookNum === 22 || /\b(fight|battle|slaughter|slay|box|boxing|kill|ambush|attack|wrestl)\b/i.test(text)) {
      return "fight";
    }
    if (/\b(sail|voyage|ship|raft|sea|harbor|convoy)\b/i.test(text)) {
      return "sail";
    }
    return "walk";
  }

  function getActionGlyphMarkup(actionType, iconFill) {
    var f = iconFill || "#ffffff";
    if (actionType === "fight") {
      // Crisp diagonal classical sword (blade, crossguard, grip, pommel)
      return '<g fill="' + f + '" stroke="' + f + '" stroke-linecap="round" stroke-linejoin="round">' +
             '<path d="M-4.6,4.6 L-2.6,2.6" stroke-width="1.6"/>' +
             '<path d="M-3.8,0.8 L-0.8,3.8" stroke-width="1.7"/>' +
             '<polygon points="-2.4,2.4 4.8,-4.8 4.4,-2.4 -0.8,2.8" stroke="none"/>' +
             '<circle cx="-4.8" cy="4.8" r="1.1" stroke="none"/>' +
             '</g>';
    }
    if (actionType === "walk") {
      // Crisp staggered pair of footprints (left & right feet)
      return '<g fill="' + f + '">' +
             '<ellipse cx="-2.4" cy="-1.6" rx="1.45" ry="2.2" transform="rotate(-10 -2.4 -1.6)"/>' +
             '<circle cx="-2.0" cy="1.8" r="1.15"/>' +
             '<ellipse cx="2.3" cy="0.2" rx="1.45" ry="2.2" transform="rotate(10 2.3 0.2)"/>' +
             '<circle cx="1.9" cy="3.5" r="1.15"/>' +
             '</g>';
    }
    // Default: crisp classical sailing ship (hull + mast + billowed sail)
    return '<path d="M-5.0,2.0 L5.0,2.0 L3.4,4.5 L-3.4,4.5 Z M-0.5,-5.0 L-0.5,1.4 L4.4,-0.7 Z M-1.2,-3.6 L-1.2,1.4 L-4.1,1.4 Z" fill="' + f + '"/>';
  }

  var VOYAGE_WIND_CALLOUTS = {
    "odysseus-leg-3":  "9-Day North Gale",
    "odysseus-leg-10": "Zephyrus (9 Days)",
    "odysseus-leg-11": "Tempest: Bag of Winds",
    "odysseus-leg-13": "6 Days Rowing",
    "odysseus-leg-18": "Circe's North Wind",
    "odysseus-leg-34": "9-Day Drift on Keel",
    "odysseus-leg-35": "18-Day Raft Crossing",
    "odysseus-leg-43": "Overnight Phaeacian Convoy",
    "menelaus-leg-10": "Storm Off Cape Malea",
    "menelaus-leg-16": "5-Year Eastern Wanderings"
  };

  function escapeHoverHtml(str) {
    if (!str) return "";
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function positionMapHoverCard(clientX, clientY) {
    var card = document.getElementById("map-hover-card");
    var container = document.getElementById("map-container");
    if (!card || !container || card.classList.contains("hidden")) return;

    var rect = container.getBoundingClientRect();
    var relX = clientX - rect.left;
    var relY = clientY - rect.top;
    var cw = card.offsetWidth || 250;
    var ch = card.offsetHeight || 90;

    var left = relX + 14;
    var top = relY - ch - 12;
    if (left + cw > rect.width - 12) left = relX - cw - 14;
    if (left < 10) left = 10;
    if (top < 10) top = relY + 16;
    if (top + ch > rect.height - 10) top = Math.max(10, rect.height - ch - 10);

    card.style.left = Math.round(left) + "px";
    card.style.top = Math.round(top) + "px";
  }

  function showMapHoverCard(html, clientX, clientY) {
    var card = document.getElementById("map-hover-card");
    if (!card) return;
    card.innerHTML = html;
    card.classList.remove("hidden");
    card.setAttribute("aria-hidden", "false");
    positionMapHoverCard(clientX, clientY);
  }

  function hideMapHoverCard() {
    var card = document.getElementById("map-hover-card");
    if (!card) return;
    card.classList.add("hidden");
    card.setAttribute("aria-hidden", "true");
  }

  window.OdysseyAtlas.showMapHoverCard = showMapHoverCard;
  window.OdysseyAtlas.hideMapHoverCard = hideMapHoverCard;

  function RouteLayers(mapEngine, dataLoader, stateStore) {
    this.map = mapEngine;
    this.data = dataLoader;
    this.state = stateStore;
    this.routePane = mapEngine.panes.routePane;

    this._segmentEls = {};
    this._tokenAnimFrame = null;
    this._tokenGroup = null;
    this._decorGroup = null;
    this._tokenLatLng = null;
    this._tokenMarkupKey = null;
    this._activeAnimSegId = null;

    var self = this;
    this.map.on("viewupdate", function () {
      hideMapHoverCard();
      self._updateTokenScreenPosition();
      self._renderRouteDecorations();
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

      // Click & hover handlers for route legs and sea passages (IDs 55-57)
      (function (fProps) {
        path.addEventListener("mouseenter", function (e) {
          var color = CHARACTER_TOKEN_COLORS[fProps.character] || "#b88b4a";
          var title = fProps.seaPassageLocationId
            ? escapeHoverHtml(fProps.fromLabel || fProps.segmentId)
            : (escapeHoverHtml(fProps.fromLabel) + " &rarr; " + escapeHoverHtml(fProps.toLabel));
          var windBadge = VOYAGE_WIND_CALLOUTS[fProps.segmentId]
            ? ('<span class="hover-wind-pill">&#9784; ' + escapeHoverHtml(VOYAGE_WIND_CALLOUTS[fProps.segmentId]) + '</span>')
            : "";
          var bkBadge = fProps.narrativeBook ? ("Book " + fProps.narrativeBook) : "";
          var html = [
            '<div class="hover-card-route">',
            '  <div class="hover-card-top">',
            '    <span class="hover-char-dot" style="background:' + color + ';"></span>',
            '    <span class="hover-card-meta">' + escapeHoverHtml(fProps.character || "Voyage") + (bkBadge ? (" &bull; " + bkBadge) : "") + '</span>',
            '  </div>',
            '  <div class="hover-card-title">' + title + '</div>',
            windBadge,
            fProps.navigationSummary ? ('  <div class="hover-card-desc">' + escapeHoverHtml(fProps.navigationSummary) + '</div>') : '',
            '</div>'
          ].join("");
          showMapHoverCard(html, e.clientX, e.clientY);
        });
        path.addEventListener("mousemove", function (e) {
          positionMapHoverCard(e.clientX, e.clientY);
        });
        path.addEventListener("mouseleave", function () {
          hideMapHoverCard();
        });
        path.addEventListener("click", function (e) {
          e.stopPropagation();
          hideMapHoverCard();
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

    // Screen-space directional chevrons & long-sea-leg wind callouts
    this._decorGroup = document.createElementNS(SVG_NS, "g");
    this._decorGroup.setAttribute("class", "route-decorations-group");
    this._decorGroup.style.pointerEvents = "none";
    if (this.map.screenOverlayGroup) {
      this.map.screenOverlayGroup.appendChild(this._decorGroup);
    }

    // Animated Traveler Token Group appended directly to screenOverlayGroup (outside markerPane so LocationLayers.render() never wipes it)
    this._tokenGroup = document.createElementNS(SVG_NS, "g");
    this._tokenGroup.setAttribute("class", "route-traveler-token hidden");
    this._tokenGroup.style.pointerEvents = "none";
    if (this.map.screenOverlayGroup) {
      this.map.screenOverlayGroup.appendChild(this._tokenGroup);
    }
  };

  RouteLayers.prototype._getActiveStepEvent = function (st) {
    if (st.filterScope === "all") return null;
    if (st.timelineMode === "narrative") {
      var bObj = this.data.bookByNumber[st.activeBook];
      if (!bObj || !bObj.events || !bObj.events.length) return null;
      return bObj.events[st.activeStep] || bObj.events[0] || null;
    } else {
      var pObj = this.data.phaseByNumber[st.activeChronoPhase];
      if (!pObj || !pObj.events || !pObj.events.length) return null;
      return pObj.events[st.activeStep] || pObj.events[0] || null;
    }
  };

  RouteLayers.prototype._getActiveStepSegmentId = function (st) {
    var ev = this._getActiveStepEvent(st);
    return ev ? ev.segmentId : null;
  };

  RouteLayers.prototype.render = function () {
    var st = this.state.get();
    if (!st.layerVisibility.routes) {
      this.routePane.style.display = "none";
      if (this._decorGroup) this._decorGroup.innerHTML = "";
      this._activeAnimSegId = null;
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

    // Trigger traveler token animation (or stationary action icon) when timelineEvents is enabled
    var activeEv = this._getActiveStepEvent(st);
    if (!st.layerVisibility.timelineEvents || st.filterScope === "all") {
      this._activeAnimSegId = null;
      this._stopTokenAnimation();
    } else if (activeStepSegId) {
      var segItem = this._segmentEls[activeStepSegId];
      var segChar = segItem && segItem.props ? segItem.props.character : null;
      var segVisible = segItem && segItem.el && segItem.el.style.display !== "none" &&
                       (!segChar || st.activeCharacters.indexOf(segChar) >= 0);
      if (!segVisible) {
        this._activeAnimSegId = null;
        this._stopTokenAnimation();
      } else if (activeStepSegId !== this._activeAnimSegId) {
        this._activeAnimSegId = activeStepSegId;
        var actionType = classifyActionType(activeStepSegId, activeEv, st);
        this.animateTravelerAlongSegment(activeStepSegId, st.playbackSpeed === 2 ? 950 : 1750, actionType);
      }
    } else if (activeEv && activeEv.locationIds && activeEv.locationIds.length) {
      // Stationary event (e.g., Book 22 Slaughter of the Suitors, Ithaca palace scenes)
      var statLocId = activeEv.locationIds[activeEv.locationIds.length - 1];
      var statFeat = this.data.getLocation(statLocId);
      var statChar = activeEv.character
        ? activeEv.character
        : ((activeEv.characters && activeEv.characters.length)
          ? activeEv.characters[0]
          : ((statFeat && statFeat.properties.characters && statFeat.properties.characters.length) ? statFeat.properties.characters[0] : "Odysseus"));
      var statWorldVisible = statFeat && this.state.isWorldActiveForLocation(statFeat.properties);
      if (!statWorldVisible || st.activeCharacters.indexOf(statChar) < 0) {
        this._activeAnimSegId = null;
        this._stopTokenAnimation();
      } else {
        var statKey = "stat:" + st.timelineMode + ":" + st.activeBook + ":" + st.activeChronoPhase + ":" + st.activeStep;
        if (statKey !== this._activeAnimSegId) {
          this._activeAnimSegId = statKey;
          this._showStationaryToken(statLocId, activeEv, st);
        }
      }
    } else {
      this._activeAnimSegId = null;
      this._stopTokenAnimation();
    }

    this._renderRouteDecorations();
  };

  RouteLayers.prototype._renderRouteDecorations = function () {
    if (!this._decorGroup) return;
    this._decorGroup.innerHTML = "";

    var st = this.state.get();
    if (!st.layerVisibility.routes) return;

    var sz = this.map.getSize();
    var placedCallouts = [];

    for (var segKey in this._segmentEls) {
      var item = this._segmentEls[segKey];
      var el = item.el;
      var props = item.props;
      var geom = item.feat && item.feat.geometry;
      if (!el || el.style.display === "none" || !geom || geom.type !== "LineString") continue;
      if (props.featureKind === "sea-passage" || props.routeTrack === "referenced-past") continue;

      var coords = geom.coordinates;
      if (!coords || coords.length < 3) continue;

      var isDimmed = el.classList.contains("dimmed");
      var isActive = el.classList.contains("active-highlight");
      var pStart = this.map.latLngToContainerPoint(coords[0][1], coords[0][0]);
      var pEnd = this.map.latLngToContainerPoint(coords[coords.length - 1][1], coords[coords.length - 1][0]);
      var screenLen = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y);
      if (screenLen < 44) continue;

      var midIdx = Math.floor(coords.length * 0.5);
      var prevIdx = Math.max(0, midIdx - 1);
      var nextIdx = Math.min(coords.length - 1, midIdx + 1);
      var pMid = this.map.latLngToContainerPoint(coords[midIdx][1], coords[midIdx][0]);
      if (pMid.x < -20 || pMid.x > sz.width + 20 || pMid.y < -20 || pMid.y > sz.height + 20) continue;

      var pPrev = this.map.latLngToContainerPoint(coords[prevIdx][1], coords[prevIdx][0]);
      var pNext = this.map.latLngToContainerPoint(coords[nextIdx][1], coords[nextIdx][0]);
      var angleDeg = Math.atan2(pNext.y - pPrev.y, pNext.x - pPrev.x) * (180 / Math.PI);

      var color = CHARACTER_TOKEN_COLORS[props.character] || "#d97706";
      var opacity = isDimmed ? 0.16 : (isActive ? 1.0 : 0.88);

      // Midpoint directional chevron
      var chev = document.createElementNS(SVG_NS, "g");
      chev.setAttribute("transform", "translate(" + pMid.x.toFixed(1) + "," + pMid.y.toFixed(1) + ") rotate(" + angleDeg.toFixed(1) + ")");
      chev.setAttribute("opacity", String(opacity));
      var poly = document.createElementNS(SVG_NS, "polygon");
      poly.setAttribute("points", isActive ? "6,0 -4,-4.5 -2,0 -4,4.5" : "4.8,0 -3.4,-3.5 -1.6,0 -3.4,3.5");
      poly.setAttribute("fill", isActive ? "#fef08a" : color);
      poly.setAttribute("stroke", "#140e08");
      poly.setAttribute("stroke-width", "1.1");
      chev.appendChild(poly);
      this._decorGroup.appendChild(chev);

      // Wind & sailing-days callout pill on notable long sea crossings
      var callout = VOYAGE_WIND_CALLOUTS[segKey];
      if (callout && st.layerVisibility.labels && !isDimmed && screenLen >= 145) {
        var bx = pMid.x;
        var by = pMid.y - 14;
        var overlaps = false;
        for (var pc = 0; pc < placedCallouts.length; pc++) {
          if (Math.abs(placedCallouts[pc].x - bx) < 115 && Math.abs(placedCallouts[pc].y - by) < 22) {
            overlaps = true;
            break;
          }
        }
        if (!overlaps) {
          placedCallouts.push({ x: bx, y: by });
          var pillG = document.createElementNS(SVG_NS, "g");
          pillG.setAttribute("class", "route-wind-callout" + (isActive ? " is-active" : ""));
          pillG.setAttribute("transform", "translate(" + bx.toFixed(1) + "," + by.toFixed(1) + ")");
          var textW = callout.length * 5.6 + 16;
          var rect = document.createElementNS(SVG_NS, "rect");
          rect.setAttribute("x", (-textW * 0.5).toFixed(1));
          rect.setAttribute("y", "-9");
          rect.setAttribute("width", textW.toFixed(1));
          rect.setAttribute("height", "16");
          rect.setAttribute("rx", "8");
          var txt = document.createElementNS(SVG_NS, "text");
          txt.setAttribute("x", "0");
          txt.setAttribute("y", "2.5");
          txt.setAttribute("text-anchor", "middle");
          txt.textContent = callout;
          pillG.appendChild(rect);
          pillG.appendChild(txt);
          this._decorGroup.appendChild(pillG);
        }
      }
    }
  };

  RouteLayers.prototype._showStationaryToken = function (locId, activeEv, st) {
    this._stopTokenAnimation();
    var feat = this.data.getLocation(locId);
    if (!feat || !feat.geometry || !feat.geometry.coordinates) return;
    var dc = feat.properties.displayCoordinates || feat.geometry.coordinates;
    var charName = activeEv.character
      ? activeEv.character
      : ((activeEv.characters && activeEv.characters.length)
        ? activeEv.characters[0]
        : ((feat.properties.characters && feat.properties.characters.length) ? feat.properties.characters[0] : "Odysseus"));
    var color = CHARACTER_TOKEN_COLORS[charName] || CHARACTER_TOKEN_COLORS.Odysseus;
    var actionType = classifyActionType(null, activeEv, st);
    this._tokenLatLng = {
      lat: dc[1],
      lon: dc[0],
      color: color,
      character: charName,
      actionType: actionType
    };
    this._updateTokenScreenPosition();
  };

  RouteLayers.prototype.animateTravelerAlongSegment = function (segmentId, durationMs, actionType) {
    this._stopTokenAnimation();
    var item = this._segmentEls[segmentId];
    if (!item || !item.feat.geometry || item.feat.geometry.type !== "LineString") return;

    var coords = item.feat.geometry.coordinates;
    if (!coords || coords.length < 2) return;

    var charName = item.props.character || "Odysseus";
    var color = CHARACTER_TOKEN_COLORS[charName] || CHARACTER_TOKEN_COLORS.Odysseus;
    var act = actionType || classifyActionType(segmentId, null, this.state.get());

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
      self._tokenLatLng = { lat: lat, lon: lon, color: color, character: charName, actionType: act };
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

    // Cache SVG innerHTML by character + actionType to avoid DOM churn on every animation/pan frame
    var markupKey = (this._tokenLatLng.character || "") + "|" + (this._tokenLatLng.actionType || "sail") + "|" + this._tokenLatLng.color;
    if (this._tokenMarkupKey !== markupKey) {
      this._tokenMarkupKey = markupKey;
      var isYellow = (this._tokenLatLng.character === "Menelaus");
      var glyphFill = isYellow ? "#1c140d" : "#ffffff";
      var ringStroke = isYellow ? "#fef08a" : "#facc15";
      var glyphMarkup = getActionGlyphMarkup(this._tokenLatLng.actionType || "sail", glyphFill);

      this._tokenGroup.innerHTML = [
        '<circle cx="0" cy="0" r="15" fill="rgba(250, 204, 21, 0.28)" stroke="' + ringStroke + '" stroke-width="2"/>',
        '<circle cx="0" cy="0" r="9.8" fill="' + this._tokenLatLng.color + '" stroke="#ffffff" stroke-width="2"/>',
        glyphMarkup
      ].join("");
    }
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
