/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — DUAL-MODE TIMELINE & STORYTELLING BAR
   (app/js/ui/timeline-bar.js)
   Implements:
   1. Narrative Mode (Books 1–24) vs. Chronological Mode (Story Phases 1–7)
   2. Filter Scopes: All (Unfiltered), Cumulative (Up to Current), Active Only
   3. Two-Tier Scrubber: Primary Book/Phase Track + Sub-Step Episode Strip
   4. Frame-Story vs. Flashback Narrator Anchor Pill (Books 9–12 & Book 4)
   5. Character-Aware Book Dimming & Empty-State Recovery Prompt
   6. Automated Playback Loop (1x / 2x) across travel legs & stationary beacons
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  var SHORT_PHASE_LABELS = {
    1: "1. Troy & Aegean",
    2: "2. Early Wanderings",
    3: "3. Book 11 Katabasis",
    4: "4. Messina & Thrinacia",
    5: "5. Ogygia & Telemachy",
    6: "6. Scheria & Return",
    7: "7. Palace & Peace"
  };

  function TimelineBar(containerId, stateStore, dataLoader, mapView) {
    this.container = document.getElementById(containerId);
    this.state = stateStore;
    this.data = dataLoader;
    this.mapView = mapView;

    this._playTimer = null;
    this._renderShell();
    this._bindEvents();
    this._bindKeyboard();

    var self = this;
    this.state.subscribe(function (st, changedKeys) {
      if (changedKeys.length === 1 && changedKeys[0] === "zoom") return;
      self._syncUi(st);
      self._managePlaybackTimer(st);
    });

    this._syncUi(this.state.get());
  }

  TimelineBar.prototype._renderShell = function () {
    this.container.innerHTML = [
      '<div class="timeline-top-row">',
      '  <div class="timeline-controls-group">',
      '    <div class="segmented-switch" role="group" aria-label="Timeline Story Mode">',
      '      <button type="button" class="seg-btn" data-mode-btn="narrative" title="Homer\'s Storytelling Order (Books 1–24)">Narrative (Books 1–24)</button>',
      '      <button type="button" class="seg-btn" data-mode-btn="chronological" title="Actual Story-Time Order (Phases 1–7)">Chronological (1–7)</button>',
      '    </div>',
      '    <div class="segmented-switch" role="group" aria-label="Timeline Filter Scope">',
      '      <button type="button" class="seg-btn" data-scope-btn="all" title="Show Full Unfiltered Atlas">All Atlas</button>',
      '      <button type="button" class="seg-btn" data-scope-btn="cumulative" title="Show Journey Cumulative Up to Current Point">Cumulative</button>',
      '      <button type="button" class="seg-btn" data-scope-btn="active" title="Isolate Only Current Book or Phase">Active Only</button>',
      '    </div>',
      '    <button type="button" id="tl-btn-prev-major" class="transport-btn" title="Previous Book / Phase">|&lt;</button>',
      '    <button type="button" id="tl-btn-prev-step" class="transport-btn" title="Previous Sub-Step (&larr;)">&lt;</button>',
      '    <button type="button" id="tl-btn-play" class="transport-btn" title="Play / Pause Journey Animation (Space)">&#9654; Play</button>',
      '    <button type="button" id="tl-btn-next-step" class="transport-btn" title="Next Sub-Step (&rarr;)">&gt;</button>',
      '    <button type="button" id="tl-btn-next-major" class="transport-btn" title="Next Book / Phase">&gt;|</button>',
      '    <button type="button" id="tl-btn-speed" class="transport-btn" title="Toggle Playback Speed (1x / 2x)">1x</button>',
      '    <label class="layer-toggle-row" style="color:#e6d7b8;font-size:11.5px;padding:0 4px;" title="Automatically pan and zoom camera as story progresses">',
      '      <input type="checkbox" id="tl-cb-autofocus" checked />',
      '      <span>Auto-Focus</span>',
      '    </label>',
      '  </div>',
      '  <div id="timeline-story-banner" class="timeline-story-banner"></div>',
      '</div>',
      '<div id="timeline-substep-strip" class="substep-strip"></div>',
      '<div id="timeline-scrubber-track" class="scrubber-track"></div>'
    ].join("\n");
  };

  TimelineBar.prototype._getCurrentContainerObj = function (st) {
    if (st.timelineMode === "narrative") {
      return this.data.bookByNumber[st.activeBook] || this.data.bookByNumber[1];
    } else {
      return this.data.phaseByNumber[st.activeChronoPhase] || this.data.phaseByNumber[1];
    }
  };

  TimelineBar.prototype._bindEvents = function () {
    var self = this;

    // Mode Buttons
    var modeBtns = this.container.querySelectorAll("[data-mode-btn]");
    for (var i = 0; i < modeBtns.length; i++) {
      modeBtns[i].addEventListener("click", function (e) {
        var m = e.currentTarget.getAttribute("data-mode-btn");
        var st = self.state.get();
        var nextScope = st.filterScope === "all" ? "cumulative" : st.filterScope;
        self.state.update({
          timelineMode: m,
          filterScope: nextScope,
          activeStep: 0,
          isPlaying: false
        });
      });
    }

    // Scope Buttons
    var scopeBtns = this.container.querySelectorAll("[data-scope-btn]");
    for (var j = 0; j < scopeBtns.length; j++) {
      scopeBtns[j].addEventListener("click", function (e) {
        var sc = e.currentTarget.getAttribute("data-scope-btn");
        self.state.update({
          filterScope: sc,
          isPlaying: sc === "all" ? false : self.state.get().isPlaying
        });
        if (sc === "all") {
          self.mapView.jumpToRegion("all");
        }
      });
    }

    // Transport Controls
    document.getElementById("tl-btn-prev-major").addEventListener("click", function () {
      self.stepMajor(-1);
    });
    document.getElementById("tl-btn-next-major").addEventListener("click", function () {
      self.stepMajor(1);
    });
    document.getElementById("tl-btn-prev-step").addEventListener("click", function () {
      self.stepSub(-1, false);
    });
    document.getElementById("tl-btn-next-step").addEventListener("click", function () {
      self.stepSub(1, false);
    });
    document.getElementById("tl-btn-play").addEventListener("click", function () {
      var st = self.state.get();
      var nextPlay = !st.isPlaying;
      var nextScope = (nextPlay && st.filterScope === "all") ? "cumulative" : st.filterScope;
      self.state.update({ isPlaying: nextPlay, filterScope: nextScope }, { skipUrlSync: true });
    });
    document.getElementById("tl-btn-speed").addEventListener("click", function () {
      var st = self.state.get();
      var nextSpd = st.playbackSpeed === 1 ? 2 : 1;
      self.state.update({ playbackSpeed: nextSpd }, { skipUrlSync: true });
    });
    document.getElementById("tl-cb-autofocus").addEventListener("change", function (e) {
      self.state.update({ autoFocusCamera: e.target.checked }, { skipUrlSync: true });
    });
  };

  TimelineBar.prototype._bindKeyboard = function () {
    var self = this;
    document.addEventListener("keydown", function (e) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.code === "Space") {
        e.preventDefault();
        var st = self.state.get();
        var nextPlay = !st.isPlaying;
        var nextScope = (nextPlay && st.filterScope === "all") ? "cumulative" : st.filterScope;
        self.state.update({ isPlaying: nextPlay, filterScope: nextScope }, { skipUrlSync: true });
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        self.stepSub(1, false);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        self.stepSub(-1, false);
      }
    });
  };

  TimelineBar.prototype.stepMajor = function (delta) {
    var st = this.state.get();
    var nextScope = st.filterScope === "all" ? "cumulative" : st.filterScope;
    if (st.timelineMode === "narrative") {
      var nb = Math.max(1, Math.min(24, st.activeBook + delta));
      this.state.update({ activeBook: nb, activeStep: 0, filterScope: nextScope });
    } else {
      var np = Math.max(1, Math.min(7, st.activeChronoPhase + delta));
      this.state.update({ activeChronoPhase: np, activeStep: 0, filterScope: nextScope });
    }
  };

  TimelineBar.prototype.stepSub = function (delta, fromAutoPlay) {
    var st = this.state.get();
    var nextScope = st.filterScope === "all" ? "cumulative" : st.filterScope;
    var curObj = this._getCurrentContainerObj(st);
    var evs = (curObj && curObj.events) ? curObj.events : [];
    var nextStep = st.activeStep + delta;

    if (nextStep >= 0 && nextStep < evs.length) {
      this.state.update({ activeStep: nextStep, filterScope: nextScope }, { skipUrlSync: fromAutoPlay });
      return;
    }

    // Roll over to next or previous Book / Phase
    if (delta > 0) {
      if (st.timelineMode === "narrative") {
        if (st.activeBook < 24) {
          this.state.update({ activeBook: st.activeBook + 1, activeStep: 0, filterScope: nextScope }, { skipUrlSync: fromAutoPlay });
        } else if (fromAutoPlay) {
          this.state.update({ isPlaying: false }, { skipUrlSync: true });
          window.OdysseyAtlas.showToast("Completed Narrative Journey (Books 1–24)");
        }
      } else {
        if (st.activeChronoPhase < 7) {
          this.state.update({ activeChronoPhase: st.activeChronoPhase + 1, activeStep: 0, filterScope: nextScope }, { skipUrlSync: fromAutoPlay });
        } else if (fromAutoPlay) {
          this.state.update({ isPlaying: false }, { skipUrlSync: true });
          window.OdysseyAtlas.showToast("Completed Chronological Journey (Phases 1–7)");
        }
      }
    } else if (delta < 0) {
      if (st.timelineMode === "narrative" && st.activeBook > 1) {
        var prevB = this.data.bookByNumber[st.activeBook - 1];
        var lastIdx = (prevB && prevB.events && prevB.events.length) ? (prevB.events.length - 1) : 0;
        this.state.update({ activeBook: st.activeBook - 1, activeStep: lastIdx, filterScope: nextScope });
      } else if (st.timelineMode === "chronological" && st.activeChronoPhase > 1) {
        var prevP = this.data.phaseByNumber[st.activeChronoPhase - 1];
        var lastPIdx = (prevP && prevP.events && prevP.events.length) ? (prevP.events.length - 1) : 0;
        this.state.update({ activeChronoPhase: st.activeChronoPhase - 1, activeStep: lastPIdx, filterScope: nextScope });
      }
    }
  };

  TimelineBar.prototype._managePlaybackTimer = function (st) {
    if (this._playTimer) {
      clearInterval(this._playTimer);
      this._playTimer = null;
    }
    if (!st.isPlaying) return;

    var self = this;
    var intervalMs = st.playbackSpeed === 2 ? 1200 : 2300;
    this._playTimer = setInterval(function () {
      self.stepSub(1, true);
    }, intervalMs);
  };

  TimelineBar.prototype._syncUi = function (st) {
    var self = this;

    // 1. Mode & Scope Buttons
    var modeBtns = this.container.querySelectorAll("[data-mode-btn]");
    for (var i = 0; i < modeBtns.length; i++) {
      modeBtns[i].classList.toggle("active", modeBtns[i].getAttribute("data-mode-btn") === st.timelineMode);
    }
    var scopeBtns = this.container.querySelectorAll("[data-scope-btn]");
    for (var j = 0; j < scopeBtns.length; j++) {
      scopeBtns[j].classList.toggle("active", scopeBtns[j].getAttribute("data-scope-btn") === st.filterScope);
    }

    var playBtn = document.getElementById("tl-btn-play");
    if (playBtn) {
      playBtn.innerHTML = st.isPlaying ? "&#9208; Pause" : "&#9654; Play";
      playBtn.classList.toggle("play-active", st.isPlaying);
    }
    var spdBtn = document.getElementById("tl-btn-speed");
    if (spdBtn) spdBtn.textContent = st.playbackSpeed + "x";
    var afCb = document.getElementById("tl-cb-autofocus");
    if (afCb) afCb.checked = !!st.autoFocusCamera;

    // 2. Story Banner
    var bannerEl = document.getElementById("timeline-story-banner");
    var curObj = this._getCurrentContainerObj(st);
    var evs = (curObj && curObj.events) ? curObj.events : [];
    var activeEv = evs[st.activeStep] || evs[0] || null;

    if (bannerEl && curObj) {
      var bannerParts = [];
      if (st.filterScope === "all") {
        bannerParts.push('<span class="story-banner-title">Full Atlas Overview:</span>');
        bannerParts.push('<span class="story-banner-desc">Click any Book/Phase below or press Play to trace the journeys chronologically or as told by Homer.</span>');
      } else {
        var headerPrefix = st.timelineMode === "narrative"
          ? ("Book " + curObj.book + ": " + curObj.title)
          : ("Phase " + curObj.phase + ": " + curObj.title + " [Bks " + (curObj.correspondingBooks || []).join(", ") + "]");
        bannerParts.push('<span class="story-banner-title">' + headerPrefix + '</span>');

        // Frame Narrative Pill (Books 9-12 at Scheria, Book 4 at Sparta)
        if (st.timelineMode === "narrative" && curObj.frameContext && curObj.frameContext.isFlashback) {
          bannerParts.push(
            '<button type="button" class="flashback-frame-pill" id="btn-frame-jump" title="Click to inspect the frame narrator location">' +
            'Frame: ' + curObj.frameContext.frameLocationLabel +
            '</button>'
          );
        }

        // Check if active character filter excludes all characters in this Book/Phase
        var activeCharsInObj = curObj.activeCharacters || [];
        var hasCharOverlap = activeCharsInObj.some(function (c) { return st.activeCharacters.indexOf(c) >= 0; });
        if (!hasCharOverlap && activeCharsInObj.length > 0) {
          var missingChar = activeCharsInObj[0];
          bannerParts.push(
            '<button type="button" class="flashback-frame-pill" id="btn-enable-missing-char">' +
            'Selected travelers absent here — [Enable ' + missingChar + ']' +
            '</button>'
          );
        } else {
          var descText = activeEv ? activeEv.summary : curObj.summary;
          bannerParts.push('<span class="story-banner-desc">' + descText + '</span>');
        }
      }
      bannerEl.innerHTML = bannerParts.join(" ");

      var frameBtn = document.getElementById("btn-frame-jump");
      if (frameBtn && curObj.frameContext) {
        frameBtn.addEventListener("click", function () {
          self.state.selectLocation(curObj.frameContext.frameLocationId, { pushHistory: true });
        });
      }
      var enableCharBtn = document.getElementById("btn-enable-missing-char");
      if (enableCharBtn && curObj.activeCharacters && curObj.activeCharacters.length) {
        enableCharBtn.addEventListener("click", function () {
          self.state.toggleCharacter(curObj.activeCharacters[0], true);
        });
      }
    }

    // 3. Tier 2 — Sub-Step Episode Strip
    var stripEl = document.getElementById("timeline-substep-strip");
    if (stripEl && curObj) {
      stripEl.innerHTML = evs.map(function (ev, idx) {
        var isAct = (st.filterScope !== "all" && idx === st.activeStep);
        return '<button type="button" class="substep-chip' + (isAct ? " active" : "") + '" data-substep-idx="' + idx + '" title="' + (ev.summary || "").replace(/"/g, "&quot;") + '">' +
               (idx + 1) + ". " + ev.label +
               '</button>';
      }).join("");

      var chips = stripEl.querySelectorAll("[data-substep-idx]");
      for (var c = 0; c < chips.length; c++) {
        chips[c].addEventListener("click", function (e) {
          var idx = parseInt(e.currentTarget.getAttribute("data-substep-idx"), 10);
          var nextScope = st.filterScope === "all" ? "cumulative" : st.filterScope;
          self.state.update({ activeStep: idx, filterScope: nextScope, isPlaying: false });
          var targetEv = evs[idx];
          if (targetEv && targetEv.locationIds && targetEv.locationIds.length) {
            var targetLocId = targetEv.locationIds[targetEv.locationIds.length - 1];
            self.state.selectLocation(targetLocId, { pushHistory: true });
          }
        });
      }

      // Auto-scroll active sub-step chip into horizontal center of the strip
      var activeChip = stripEl.querySelector(".substep-chip.active");
      if (activeChip && stripEl.scrollWidth > stripEl.clientWidth) {
        var targetLeft = activeChip.offsetLeft - (stripEl.clientWidth * 0.5) + (activeChip.offsetWidth * 0.5);
        stripEl.scrollLeft = Math.max(0, targetLeft);
      }
    }

    // 4. Tier 1 — Primary Book 1-24 or Phase 1-7 Scrubber Track
    var trackEl = document.getElementById("timeline-scrubber-track");
    if (!trackEl) return;

    if (st.timelineMode === "narrative") {
      trackEl.classList.remove("chrono-mode");
      var books = this.data.timeline.narrativeBooks || [];
      trackEl.innerHTML = books.map(function (bObj) {
        var bNum = bObj.book;
        var cls = "scrubber-cell";
        if (bNum === 4 || (bNum >= 9 && bNum <= 12)) cls += " is-flashback-book";
        if (st.filterScope !== "all") {
          if (bNum === st.activeBook) cls += " active";
          else if (st.filterScope === "cumulative" && bNum < st.activeBook) cls += " cumulative-visited";
        }
        var hasChar = (bObj.activeCharacters || []).some(function (ch) { return st.activeCharacters.indexOf(ch) >= 0; });
        if (!hasChar) cls += " char-dimmed";

        return '<div class="' + cls + '" data-book-cell="' + bNum + '" title="Book ' + bNum + ': ' + bObj.title.replace(/"/g, "&quot;") + '">Bk ' + bNum + '</div>';
      }).join("");

      var bCells = trackEl.querySelectorAll("[data-book-cell]");
      for (var bc = 0; bc < bCells.length; bc++) {
        bCells[bc].addEventListener("click", function (e) {
          var bNum = parseInt(e.currentTarget.getAttribute("data-book-cell"), 10);
          var nextScope = st.filterScope === "all" ? "cumulative" : st.filterScope;
          self.state.update({ activeBook: bNum, activeStep: 0, filterScope: nextScope, isPlaying: false });
        });
      }
    } else {
      trackEl.classList.add("chrono-mode");
      var phases = this.data.timeline.chronologicalPhases || [];
      trackEl.innerHTML = phases.map(function (pObj) {
        var pNum = pObj.phase;
        var cls = "scrubber-cell";
        if (st.filterScope !== "all") {
          if (pNum === st.activeChronoPhase) cls += " active";
          else if (st.filterScope === "cumulative" && pNum < st.activeChronoPhase) cls += " cumulative-visited";
        }
        var hasChar = (pObj.activeCharacters || []).some(function (ch) { return st.activeCharacters.indexOf(ch) >= 0; });
        if (!hasChar) cls += " char-dimmed";

        var shortLbl = SHORT_PHASE_LABELS[pNum] || ("Phase " + pNum);
        var bkStr = "Bks " + (pObj.correspondingBooks || []).slice(0, 4).join(",");
        return '<div class="' + cls + '" data-phase-cell="' + pNum + '" title="' + pObj.title.replace(/"/g, "&quot;") + '">' +
               '<div>' + shortLbl + '</div>' +
               '<div style="font-size:9.5px;opacity:0.8;">' + bkStr + '</div>' +
               '</div>';
      }).join("");

      var pCells = trackEl.querySelectorAll("[data-phase-cell]");
      for (var pc = 0; pc < pCells.length; pc++) {
        pCells[pc].addEventListener("click", function (e) {
          var pNum = parseInt(e.currentTarget.getAttribute("data-phase-cell"), 10);
          var nextScope = st.filterScope === "all" ? "cumulative" : st.filterScope;
          self.state.update({ activeChronoPhase: pNum, activeStep: 0, filterScope: nextScope, isPlaying: false });
        });
      }
    }
  };

  window.OdysseyAtlas.TimelineBar = TimelineBar;
})();
