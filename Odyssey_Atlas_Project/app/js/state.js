/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — CENTRAL REACTIVE STATE STORE (state.js)
   Manages active worlds, overlays, travelers, timeline mode, book/phase/step,
   selected location, spiderfied cluster, and URL hash synchronization.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  var DEFAULT_STATE = {
    activeWorlds: ["Real", "Mythological", "Cosmic"],
    showThresholds: true,
    layerVisibility: {
      basemap: true,
      routes: true,
      timelineEvents: true,
      labels: true,
      uncertaintyHalos: false,
      modernGhost: false
    },
    detailAutoZoom: true,       // true = Google-Maps-style progressive reveal by zoom; false = show all checked levels at any zoom
    activeDisplayLevels: [1, 2, 3], // Independent checkboxes for Level 1 (Major), Level 2 (Regional), Level 3 (Local)
    activeCharacters: ["Odysseus", "Telemachus", "Menelaus", "Suitors"],
    showReferencedPast: false,
    timelineMode: "narrative", // 'narrative' | 'chronological'
    filterScope: "all",        // 'all' | 'cumulative' | 'active'
    activeBook: 1,             // 1..24
    activeChronoPhase: 1,      // 1..7
    activeStep: 0,             // 0-based index within current book/phase events[]
    isPlaying: false,
    playbackSpeed: 1,          // 1 | 2
    autoFocusCamera: true,
    selectedLocationId: null,  // 1..110 or null
    selectedSegmentId: null,
    spiderfiedClusterId: null, // clusterGroupId currently expanded
    activeTranslation: "butler", // 'butler' | 'murray' | 'greek'
    zoom: 3.2,
    zoomDisplayLevel: 1        // 1 (zoom < 4.75), 2 (4.75..6.99), 3 (>= 7.0)
  };

  function computeDisplayLevel(zoom) {
    if (zoom >= 6.8) return 3;
    if (zoom >= 4.5) return 2;
    return 1;
  }

  function AtlasState() {
    this._state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    this._listeners = [];
    this._suppressHashSync = false;
    this._initFromUrlHash();

    var self = this;
    window.addEventListener("popstate", function () {
      self._suppressHashSync = true;
      self._initFromUrlHash();
      self._notify(["popstate", "selectedLocationId", "timeline"]);
      self._suppressHashSync = false;
    });
  }

  AtlasState.prototype.get = function () {
    return this._state;
  };

  AtlasState.prototype.subscribe = function (fn) {
    this._listeners.push(fn);
    return function () {
      var idx = this._listeners.indexOf(fn);
      if (idx >= 0) this._listeners.splice(idx, 1);
    }.bind(this);
  };

  AtlasState.prototype.update = function (partial, options) {
    options = options || {};
    var changedKeys = [];
    for (var k in partial) {
      if (Object.prototype.hasOwnProperty.call(partial, k)) {
        this._state[k] = partial[k];
        changedKeys.push(k);
      }
    }
    if (partial.zoom !== undefined) {
      var dl = computeDisplayLevel(partial.zoom);
      if (dl !== this._state.zoomDisplayLevel) {
        this._state.zoomDisplayLevel = dl;
        changedKeys.push("zoomDisplayLevel");
      }
    }
    if (!this._suppressHashSync && !options.skipUrlSync) {
      this._syncToUrlHash(options.pushHistory === true);
    }
    this._notify(changedKeys);
  };

  AtlasState.prototype.toggleWorld = function (worldName, enabled) {
    var list = this._state.activeWorlds.slice();
    var idx = list.indexOf(worldName);
    if (enabled && idx < 0) list.push(worldName);
    if (!enabled && idx >= 0) list.splice(idx, 1);
    this.update({ activeWorlds: list });
  };

  AtlasState.prototype.toggleOverlay = function (overlayKey, enabled) {
    var lv = Object.assign({}, this._state.layerVisibility);
    lv[overlayKey] = !!enabled;
    this.update({ layerVisibility: lv });
  };

  AtlasState.prototype.toggleCharacter = function (charName, enabled) {
    var list = this._state.activeCharacters.slice();
    var idx = list.indexOf(charName);
    if (enabled && idx < 0) list.push(charName);
    if (!enabled && idx >= 0) list.splice(idx, 1);
    this.update({ activeCharacters: list });
  };

  AtlasState.prototype.toggleDisplayLevel = function (levelNum, enabled) {
    var list = this._state.activeDisplayLevels.slice();
    var idx = list.indexOf(levelNum);
    if (enabled && idx < 0) list.push(levelNum);
    if (!enabled && idx >= 0) list.splice(idx, 1);
    list.sort();
    this.update({ activeDisplayLevels: list });
  };

  AtlasState.prototype.resetAllLayers = function () {
    this.update({
      activeWorlds: ["Real", "Mythological", "Cosmic"],
      showThresholds: true,
      layerVisibility: {
        basemap: true,
        routes: true,
        timelineEvents: true,
        labels: true,
        uncertaintyHalos: false,
        modernGhost: false
      },
      detailAutoZoom: true,
      activeDisplayLevels: [1, 2, 3],
      activeCharacters: ["Odysseus", "Telemachus", "Menelaus", "Suitors"],
      showReferencedPast: false,
      filterScope: "all",
      isPlaying: false
    });
  };

  AtlasState.prototype.selectLocation = function (locId, options) {
    options = options || {};
    // Resolve revisit aliases (107->64, 108->65, 109->69) to parent card
    var revisitMap = { 107: 64, 108: 65, 109: 69 };
    var resolvedId = (locId !== null && revisitMap[locId]) ? revisitMap[locId] : locId;
    this.update(
      { selectedLocationId: resolvedId },
      { pushHistory: options.pushHistory !== false }
    );
  };

  AtlasState.prototype.isWorldActiveForLocation = function (props) {
    var aw = this._state.activeWorlds;
    if (aw.indexOf(props.world) >= 0) return true;
    if (props.secondaryWorld && aw.indexOf(props.secondaryWorld) >= 0) return true;
    return false;
  };

  AtlasState.prototype._notify = function (changedKeys) {
    for (var i = 0; i < this._listeners.length; i++) {
      try {
        this._listeners[i](this._state, changedKeys);
      } catch (e) {
        console.error("AtlasState listener error:", e);
      }
    }
  };

  AtlasState.prototype._initFromUrlHash = function () {
    var hash = window.location.hash ? window.location.hash.replace(/^#/, "") : "";
    if (!hash) return;
    var params = new URLSearchParams(hash);

    if (params.has("mode")) {
      var m = params.get("mode");
      if (m === "narrative" || m === "chronological") this._state.timelineMode = m;
    }
    if (params.has("scope")) {
      var sc = params.get("scope");
      if (sc === "all" || sc === "cumulative" || sc === "active") this._state.filterScope = sc;
    }
    if (params.has("book")) {
      var b = parseInt(params.get("book"), 10);
      if (b >= 1 && b <= 24) this._state.activeBook = b;
    }
    if (params.has("phase")) {
      var p = parseInt(params.get("phase"), 10);
      if (p >= 1 && p <= 7) this._state.activeChronoPhase = p;
    }
    if (params.has("step")) {
      var st = parseInt(params.get("step"), 10);
      if (st >= 0) this._state.activeStep = st;
    }
    if (params.has("worlds")) {
      var wStr = params.get("worlds");
      this._state.activeWorlds = wStr ? wStr.split(",").filter(Boolean) : [];
    }
    if (params.has("thresholds")) {
      this._state.showThresholds = params.get("thresholds") !== "0";
    }
    if (params.has("chars")) {
      var cStr = params.get("chars");
      this._state.activeCharacters = cStr ? cStr.split(",").filter(Boolean) : [];
    }
    if (params.has("loc")) {
      var lid = parseInt(params.get("loc"), 10);
      this._state.selectedLocationId = (!isNaN(lid) && lid >= 1 && lid <= 110) ? lid : null;
    }
    if (params.has("lang")) {
      var lg = params.get("lang");
      if (lg === "butler" || lg === "murray" || lg === "greek") this._state.activeTranslation = lg;
    }
  };

  AtlasState.prototype._syncToUrlHash = function (pushHistory) {
    var s = this._state;
    var params = new URLSearchParams();
    params.set("mode", s.timelineMode);
    params.set("scope", s.filterScope);
    if (s.timelineMode === "narrative") {
      params.set("book", String(s.activeBook));
    } else {
      params.set("phase", String(s.activeChronoPhase));
    }
    if (s.activeStep > 0) params.set("step", String(s.activeStep));
    params.set("worlds", s.activeWorlds.join(","));
    params.set("thresholds", s.showThresholds ? "1" : "0");
    params.set("chars", s.activeCharacters.join(","));
    if (s.selectedLocationId !== null) params.set("loc", String(s.selectedLocationId));
    params.set("lang", s.activeTranslation);

    var newHash = "#" + params.toString();
    if (window.location.hash === newHash) return;
    try {
      if (pushHistory) {
        window.history.pushState(null, "", newHash);
      } else {
        window.history.replaceState(null, "", newHash);
      }
    } catch (e) {
      // Fallback for restricted file:// contexts
      window.location.hash = newHash;
    }
  };

  window.OdysseyAtlas.AtlasState = AtlasState;
})();
