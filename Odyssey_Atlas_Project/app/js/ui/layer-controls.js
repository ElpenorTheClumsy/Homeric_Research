/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — LAYER CONTROLS, OMNIBOX & HEADER ACTIONS
   (app/js/ui/layer-controls.js)
   Manages the Left Control Panel checkboxes, Top Header Camera Region Jumps,
   Location Search Omnibox (Ctrl+K / /), Share View deep-link button, and
   responsive < 1024px panel mutual exclusion.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  function LayerControls(stateStore, dataLoader, mapView) {
    this.state = stateStore;
    this.data = dataLoader;
    this.mapView = mapView;

    this._bindWorldToggles();
    this._bindDetailLevelControls();
    this._bindOverlayToggles();
    this._bindCharacterToggles();
    this._bindHeaderActions();
    this._bindSearchOmnibox();
    this._bindSidebarDirectory();
    this._bindKeyboardShortcuts();

    var self = this;
    this.state.subscribe(function (st, changedKeys) {
      self._syncUiFromState(st);
      if (self._syncDirectorySelection) {
        self._syncDirectorySelection(st.selectedLocationId);
      }
      // Responsive <= 1024px panel mutual exclusion: close left panel when drawer opens
      if (window.innerWidth <= 1024 && changedKeys.indexOf("selectedLocationId") >= 0 && st.selectedLocationId !== null) {
        var leftPanel = document.getElementById("left-control-panel");
        if (leftPanel) leftPanel.classList.add("collapsed");
      }
    });
    this._syncUiFromState(this.state.get());
  }

  LayerControls.prototype._bindWorldToggles = function () {
    var self = this;
    var checkboxes = document.querySelectorAll("[data-world-toggle]");
    for (var i = 0; i < checkboxes.length; i++) {
      checkboxes[i].addEventListener("change", function (e) {
        var w = e.target.getAttribute("data-world-toggle");
        self.state.toggleWorld(w, e.target.checked);
      });
    }

    var threshCb = document.getElementById("toggle-thresholds");
    if (threshCb) {
      threshCb.addEventListener("change", function (e) {
        self.state.update({ showThresholds: e.target.checked });
      });
    }

    var resetBtn = document.getElementById("btn-reset-layers");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        self.state.resetAllLayers();
        self.mapView.jumpToRegion("all");
        window.OdysseyAtlas.showToast("Reset all worlds, routes, and filters to default view");
      });
    }
  };

  LayerControls.prototype._bindDetailLevelControls = function () {
    var self = this;
    var modeBtns = document.querySelectorAll("[data-detail-mode]");
    for (var i = 0; i < modeBtns.length; i++) {
      modeBtns[i].addEventListener("click", function (e) {
        var isAuto = e.currentTarget.getAttribute("data-detail-mode") === "auto";
        self.state.update({ detailAutoZoom: isAuto });
      });
    }

    var levelCbs = document.querySelectorAll("[data-display-level]");
    for (var j = 0; j < levelCbs.length; j++) {
      levelCbs[j].addEventListener("change", function (e) {
        var lvl = parseInt(e.target.getAttribute("data-display-level"), 10);
        self.state.toggleDisplayLevel(lvl, e.target.checked);
      });
    }
  };

  LayerControls.prototype._bindOverlayToggles = function () {
    var self = this;
    var checkboxes = document.querySelectorAll("[data-overlay-toggle]");
    for (var i = 0; i < checkboxes.length; i++) {
      checkboxes[i].addEventListener("change", function (e) {
        var key = e.target.getAttribute("data-overlay-toggle");
        self.state.toggleOverlay(key, e.target.checked);
      });
    }
  };

  LayerControls.prototype._bindCharacterToggles = function () {
    var self = this;
    var checkboxes = document.querySelectorAll("[data-character-toggle]");
    for (var i = 0; i < checkboxes.length; i++) {
      checkboxes[i].addEventListener("change", function (e) {
        var ch = e.target.getAttribute("data-character-toggle");
        self.state.toggleCharacter(ch, e.target.checked);
      });
    }

    var pastCb = document.getElementById("toggle-referenced-past");
    if (pastCb) {
      pastCb.addEventListener("change", function (e) {
        self.state.update({ showReferencedPast: e.target.checked });
      });
    }
  };

  LayerControls.prototype._bindHeaderActions = function () {
    var self = this;

    // Sidebar Toggle Button
    var btnSidebar = document.getElementById("btn-toggle-sidebar");
    var leftPanel = document.getElementById("left-control-panel");
    if (btnSidebar && leftPanel) {
      btnSidebar.addEventListener("click", function () {
        var willOpen = leftPanel.classList.contains("collapsed");
        leftPanel.classList.toggle("collapsed");
        // Mutual exclusion on <= 1024px
        if (willOpen && window.innerWidth <= 1024) {
          self.state.selectLocation(null);
        }
        setTimeout(function () {
          self.mapView.engine._updateViewTransform();
        }, 230);
      });
    }

    // Camera Quick-Jump Buttons + Mobile Region Dropdown
    var jumpBtns = document.querySelectorAll("[data-jump]");
    var mobileRegionSel = document.getElementById("mobile-region-jump");
    for (var i = 0; i < jumpBtns.length; i++) {
      jumpBtns[i].addEventListener("click", function (e) {
        for (var j = 0; j < jumpBtns.length; j++) jumpBtns[j].classList.remove("active");
        e.currentTarget.classList.add("active");
        var key = e.currentTarget.getAttribute("data-jump");
        if (mobileRegionSel) mobileRegionSel.value = key;
        self.mapView.jumpToRegion(key);
      });
    }
    if (mobileRegionSel) {
      mobileRegionSel.addEventListener("change", function (e) {
        var key = e.target.value;
        for (var j = 0; j < jumpBtns.length; j++) {
          jumpBtns[j].classList.toggle("active", jumpBtns[j].getAttribute("data-jump") === key);
        }
        self.mapView.jumpToRegion(key);
      });
    }

    // Help & Quick-Start Guide Modal
    var btnHelp = document.getElementById("btn-atlas-help");
    var helpModal = document.getElementById("atlas-help-modal");
    var helpBackdrop = document.getElementById("help-modal-backdrop");
    var helpClose = document.getElementById("help-modal-close");

    function setHelpOpen(open) {
      if (!helpModal) return;
      helpModal.classList.toggle("hidden", !open);
    }
    if (btnHelp) btnHelp.addEventListener("click", function () { setHelpOpen(true); });
    if (helpBackdrop) helpBackdrop.addEventListener("click", function () { setHelpOpen(false); });
    if (helpClose) helpClose.addEventListener("click", function () { setHelpOpen(false); });

    document.addEventListener("keydown", function (e) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (e.key === "Escape" && helpModal && !helpModal.classList.contains("hidden")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setHelpOpen(false);
        return;
      }
      if (e.key === "?" && tag !== "input" && tag !== "textarea" && tag !== "select") {
        e.preventDefault();
        setHelpOpen(helpModal ? helpModal.classList.contains("hidden") : true);
      }
    });

    var presetBtns = document.querySelectorAll("[data-guide-preset]");
    for (var pb = 0; pb < presetBtns.length; pb++) {
      presetBtns[pb].addEventListener("click", function (e) {
        var preset = e.currentTarget.getAttribute("data-guide-preset");
        setHelpOpen(false);
        if (preset === "odysseus-chrono") {
          self.state.update({
            activeCharacters: ["Odysseus"],
            timelineMode: "chronological",
            filterScope: "cumulative",
            activeChronoPhase: 1,
            activeStep: 0,
            isPlaying: true
          });
        } else if (preset === "menelaus-solo") {
          self.state.update({
            activeCharacters: ["Menelaus"],
            timelineMode: "chronological",
            filterScope: "cumulative",
            activeChronoPhase: 1,
            activeStep: 2,
            isPlaying: true
          });
        } else if (preset === "underworld") {
          self.state.update({
            activeWorlds: ["Real", "Mythological", "Cosmic"],
            activeCharacters: ["Odysseus"],
            timelineMode: "narrative",
            filterScope: "active",
            activeBook: 11,
            activeStep: 0,
            isPlaying: false
          });
        } else if (preset === "ithaca-detail") {
          self.state.update({ filterScope: "all", isPlaying: false });
          self.mapView.jumpToRegion("ithaca");
          self.state.selectLocation(2, { pushHistory: true });
        }
      });
    }

    // Share View / Copy Link Button
    var btnShare = document.getElementById("btn-share-view");
    if (btnShare) {
      btnShare.addEventListener("click", function () {
        var url = window.location.href;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () {
            window.OdysseyAtlas.showToast("Copied shareable atlas link to clipboard!");
          }).catch(function () {
            window.OdysseyAtlas.showToast("Link updated in address bar: " + window.location.hash);
          });
        } else {
          window.OdysseyAtlas.showToast("Link updated in address bar: " + window.location.hash);
        }
      });
    }
  };

  LayerControls.prototype._bindSearchOmnibox = function () {
    var self = this;
    var input = document.getElementById("location-search-input");
    var dropdown = document.getElementById("search-results-dropdown");
    if (!input || !dropdown) return;

    var allLocs = (this.data.locations.features || []).filter(function (f) {
      return !f.properties.isRevisitAlias;
    });
    var activeResultIdx = -1;

    function updateActiveHighlight() {
      var items = dropdown.querySelectorAll("[data-search-loc-id]");
      for (var i = 0; i < items.length; i++) {
        var isAct = (i === activeResultIdx);
        items[i].classList.toggle("active", isAct);
        if (isAct && items[i].scrollIntoView) {
          items[i].scrollIntoView({ block: "nearest" });
        }
      }
    }

    function renderResults(query) {
      var q = (query || "").trim().toLowerCase();
      activeResultIdx = -1;
      if (!q) {
        dropdown.classList.add("hidden");
        dropdown.innerHTML = "";
        return;
      }

      var matches = [];
      for (var i = 0; i < allLocs.length; i++) {
        var p = allLocs[i].properties;
        var labelMatch = p.label.toLowerCase().indexOf(q) >= 0;
        var aliasMatch = (p.aliases || []).some(function (a) { return a.toLowerCase().indexOf(q) >= 0; });
        var modMatch = p.epistemic && p.epistemic.modernEquivalent && p.epistemic.modernEquivalent.toLowerCase().indexOf(q) >= 0;
        var kindMatch = p.kind.toLowerCase().indexOf(q) >= 0;
        var worldMatch = p.world.toLowerCase().indexOf(q) >= 0;

        if (labelMatch || aliasMatch || modMatch || kindMatch || worldMatch) {
          var score = p.label.toLowerCase().indexOf(q) === 0 ? 0 : (labelMatch ? 1 : (aliasMatch || modMatch ? 2 : 3));
          matches.push({ feat: allLocs[i], score: score });
        }
      }

      matches.sort(function (a, b) {
        if (a.score !== b.score) return a.score - b.score;
        return a.feat.properties.displayLevel - b.feat.properties.displayLevel;
      });

      var top = matches.slice(0, 12);
      if (top.length === 0) {
        dropdown.innerHTML = '<div class="search-result-item"><span class="search-result-sub">No matching locations found</span></div>';
        dropdown.classList.remove("hidden");
        return;
      }

      dropdown.innerHTML = top.map(function (m) {
        var p = m.feat.properties;
        var mod = (p.epistemic && p.epistemic.modernEquivalent) ? (" • " + p.epistemic.modernEquivalent) : "";
        return [
          '<div class="search-result-item" data-search-loc-id="' + p.id + '">',
          '  <div>',
          '    <div class="search-result-title">' + p.label + '</div>',
          '    <div class="search-result-sub">' + p.kind + mod + ' • Books ' + (p.booksAppearing || []).join(", ") + '</div>',
          '  </div>',
          '  <span class="world-pill pill-' + p.world + '">' + p.world + '</span>',
          '</div>'
        ].join("");
      }).join("");
      dropdown.classList.remove("hidden");

      var items = dropdown.querySelectorAll("[data-search-loc-id]");
      for (var k = 0; k < items.length; k++) {
        items[k].addEventListener("click", function (e) {
          var lid = parseInt(e.currentTarget.getAttribute("data-search-loc-id"), 10);
          dropdown.classList.add("hidden");
          input.value = "";
          self.state.selectLocation(lid, { pushHistory: true });
          self.mapView.flyToLocation(lid);
        });
      }
    }

    input.addEventListener("input", function () {
      renderResults(input.value);
    });

    input.addEventListener("keydown", function (e) {
      var items = dropdown.querySelectorAll("[data-search-loc-id]");
      if (e.key === "Escape") {
        dropdown.classList.add("hidden");
        input.blur();
      } else if (e.key === "ArrowDown") {
        if (items.length > 0) {
          e.preventDefault();
          activeResultIdx = (activeResultIdx + 1) % items.length;
          updateActiveHighlight();
        }
      } else if (e.key === "ArrowUp") {
        if (items.length > 0) {
          e.preventDefault();
          activeResultIdx = (activeResultIdx - 1 + items.length) % items.length;
          updateActiveHighlight();
        }
      } else if (e.key === "Enter") {
        var target = (activeResultIdx >= 0 && items[activeResultIdx]) ? items[activeResultIdx] : items[0];
        if (target) target.click();
      }
    });

    document.addEventListener("click", function (e) {
      var wrap = document.getElementById("search-omnibox-wrap");
      if (wrap && !wrap.contains(e.target)) {
        dropdown.classList.add("hidden");
      }
    });
  };

  LayerControls.prototype._bindSidebarDirectory = function () {
    var self = this;
    var tabBtns = document.querySelectorAll("[data-panel-tab]");
    var layersPane = document.getElementById("panel-tab-layers");
    var dirPane = document.getElementById("panel-tab-directory");
    var filterInput = document.getElementById("directory-filter-input");
    var filterPills = document.querySelectorAll("[data-dir-filter]");
    var listEl = document.getElementById("directory-list");
    var countEl = document.getElementById("directory-count-label");

    if (!listEl || !layersPane || !dirPane) return;

    // Tab switcher (Layers vs Islands & Places)
    for (var t = 0; t < tabBtns.length; t++) {
      tabBtns[t].addEventListener("click", function (e) {
        var target = e.currentTarget.getAttribute("data-panel-tab");
        for (var j = 0; j < tabBtns.length; j++) {
          var isAct = tabBtns[j].getAttribute("data-panel-tab") === target;
          tabBtns[j].classList.toggle("active", isAct);
          tabBtns[j].setAttribute("aria-selected", isAct ? "true" : "false");
        }
        layersPane.classList.toggle("hidden", target !== "layers");
        dirPane.classList.toggle("hidden", target !== "directory");
      });
    }

    // Well-known Odyssey islands whose source TSV kind was tagged 'cities' or 'misc_landmarks'
    var EXTRA_ISLAND_IDS = { 2: true, 17: true, 20: true, 25: true, 35: true, 77: true };
    var EXCLUDE_NON_ISLAND_IDS = { 53: true }; // Ethiopia is a coastal realm, not an island

    var allLocs = (this.data.locations.features || []).filter(function (f) {
      return !f.properties.isRevisitAlias;
    }).slice().sort(function (a, b) {
      return a.properties.label.localeCompare(b.properties.label);
    });

    var activeFilter = "islands";

    function isIslandFeature(props) {
      if (EXCLUDE_NON_ISLAND_IDS[props.id]) return false;
      return props.kind === "islands" || !!EXTRA_ISLAND_IDS[props.id];
    }

    function renderList() {
      var q = filterInput ? filterInput.value.trim().toLowerCase() : "";
      var selectedId = self.state.get().selectedLocationId;

      var filtered = allLocs.filter(function (f) {
        var p = f.properties;
        if (activeFilter === "islands" && !isIslandFeature(p)) return false;
        if ((activeFilter === "Real" || activeFilter === "Mythological" || activeFilter === "Cosmic") && p.world !== activeFilter) {
          return false;
        }
        if (q) {
          var inLabel = p.label.toLowerCase().indexOf(q) >= 0;
          var inMod = p.epistemic && p.epistemic.modernEquivalent && p.epistemic.modernEquivalent.toLowerCase().indexOf(q) >= 0;
          var inAlias = (p.aliases || []).some(function (a) { return a.toLowerCase().indexOf(q) >= 0; });
          if (!inLabel && !inMod && !inAlias) return false;
        }
        return true;
      });

      if (countEl) {
        var noun = activeFilter === "islands" ? "islands" : "places";
        countEl.textContent = filtered.length + " " + noun;
      }

      if (filtered.length === 0) {
        listEl.innerHTML = '<div class="directory-empty">No matching places found</div>';
        return;
      }

      listEl.innerHTML = filtered.map(function (f) {
        var p = f.properties;
        var isSel = (p.id === selectedId);
        var mod = (p.epistemic && p.epistemic.modernEquivalent) ? p.epistemic.modernEquivalent : p.kind;
        var swatchCls = p.world === "Mythological" ? "swatch-myth" : (p.world === "Cosmic" ? "swatch-cosmic" : "swatch-real");
        var hasArt = window.OdysseyAtlas.ArtCatalog && window.OdysseyAtlas.ArtCatalog.hasArtForLocation(p);
        var artBadge = hasArt
          ? '<span class="directory-art-badge" title="Includes curated artwork" aria-label="Has artwork">&#9635;</span>'
          : '';
        return [
          '<button type="button" class="directory-item' + (isSel ? " selected" : "") + '" data-dir-loc-id="' + p.id + '" role="listitem">',
          '  <span class="world-swatch ' + swatchCls + '"></span>',
          '  <span class="directory-item-text">',
          '    <span class="directory-item-title">' + p.label + artBadge + '</span>',
          '    <span class="directory-item-sub">' + mod + '</span>',
          '  </span>',
          '  <span class="directory-item-world">' + (p.world === "Mythological" ? "Myth" : p.world) + '</span>',
          '</button>'
        ].join("");
      }).join("");

      var items = listEl.querySelectorAll("[data-dir-loc-id]");
      for (var i = 0; i < items.length; i++) {
        items[i].addEventListener("click", function (e) {
          var lid = parseInt(e.currentTarget.getAttribute("data-dir-loc-id"), 10);
          var feat = self.data.getLocation(lid);
          if (feat && feat.properties) {
            // Ensure the location's world is turned on so the user immediately sees it
            var w = feat.properties.world;
            if (self.state.get().activeWorlds.indexOf(w) < 0) {
              self.state.toggleWorld(w, true);
            }
          }
          self.state.selectLocation(lid, { pushHistory: true });
          self.mapView.flyToLocation(lid);
        });
      }
    }

    for (var p = 0; p < filterPills.length; p++) {
      filterPills[p].addEventListener("click", function (e) {
        activeFilter = e.currentTarget.getAttribute("data-dir-filter");
        for (var k = 0; k < filterPills.length; k++) {
          filterPills[k].classList.toggle("active", filterPills[k] === e.currentTarget);
        }
        renderList();
      });
    }

    if (filterInput) {
      filterInput.addEventListener("input", renderList);
    }

    this._syncDirectorySelection = function (selId) {
      var items = listEl.querySelectorAll("[data-dir-loc-id]");
      for (var i = 0; i < items.length; i++) {
        var id = parseInt(items[i].getAttribute("data-dir-loc-id"), 10);
        items[i].classList.toggle("selected", id === selId);
      }
    };

    renderList();
  };

  LayerControls.prototype._bindKeyboardShortcuts = function () {
    var self = this;
    document.addEventListener("keydown", function (e) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      var isInput = (tag === "input" || tag === "textarea" || tag === "select");

      if ((e.ctrlKey && e.key.toLowerCase() === "k") || (!isInput && e.key === "/")) {
        e.preventDefault();
        var sInput = document.getElementById("location-search-input");
        if (sInput) sInput.focus();
        return;
      }

      if (isInput) return;

      var st = self.state.get();
      if (e.key === "Escape") {
        if (st.selectedLocationId !== null) {
          self.state.selectLocation(null);
        } else if (st.spiderfiedClusterId !== null) {
          self.state.update({ spiderfiedClusterId: null }, { skipUrlSync: true });
        }
      } else if (e.key === "1") {
        self.state.toggleWorld("Real", st.activeWorlds.indexOf("Real") < 0);
      } else if (e.key === "2") {
        self.state.toggleWorld("Mythological", st.activeWorlds.indexOf("Mythological") < 0);
      } else if (e.key === "3") {
        self.state.toggleWorld("Cosmic", st.activeWorlds.indexOf("Cosmic") < 0);
      } else if (e.key === "4") {
        self.state.update({ showThresholds: !st.showThresholds });
      }
    });
  };

  LayerControls.prototype._syncUiFromState = function (st) {
    var wCbs = document.querySelectorAll("[data-world-toggle]");
    for (var i = 0; i < wCbs.length; i++) {
      var w = wCbs[i].getAttribute("data-world-toggle");
      wCbs[i].checked = st.activeWorlds.indexOf(w) >= 0;
    }

    var threshCb = document.getElementById("toggle-thresholds");
    if (threshCb) threshCb.checked = !!st.showThresholds;

    var modeBtns = document.querySelectorAll("[data-detail-mode]");
    for (var m = 0; m < modeBtns.length; m++) {
      var isAutoBtn = modeBtns[m].getAttribute("data-detail-mode") === "auto";
      modeBtns[m].classList.toggle("active", isAutoBtn === !!st.detailAutoZoom);
    }

    var activeLvls = st.activeDisplayLevels || [1, 2, 3];
    var lvlCbs = document.querySelectorAll("[data-display-level]");
    for (var l = 0; l < lvlCbs.length; l++) {
      var lvlVal = parseInt(lvlCbs[l].getAttribute("data-display-level"), 10);
      lvlCbs[l].checked = activeLvls.indexOf(lvlVal) >= 0;
    }

    var oCbs = document.querySelectorAll("[data-overlay-toggle]");
    for (var j = 0; j < oCbs.length; j++) {
      var key = oCbs[j].getAttribute("data-overlay-toggle");
      oCbs[j].checked = !!st.layerVisibility[key];
    }

    var cCbs = document.querySelectorAll("[data-character-toggle]");
    for (var k = 0; k < cCbs.length; k++) {
      var ch = cCbs[k].getAttribute("data-character-toggle");
      cCbs[k].checked = st.activeCharacters.indexOf(ch) >= 0;
    }

    var pastCb = document.getElementById("toggle-referenced-past");
    if (pastCb) pastCb.checked = !!st.showReferencedPast;
  };

  window.OdysseyAtlas.LayerControls = LayerControls;
})();
