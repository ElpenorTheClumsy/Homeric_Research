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

  var HOMERIC_ARCS = [
    { start: 1, end: 4, label: "Telemachy" },
    { start: 5, end: 8, label: "Ogygia & Scheria" },
    { start: 9, end: 12, label: "Flashback (Apologoi)", isFlashback: true },
    { start: 13, end: 16, label: "Return to Ithaca" },
    { start: 17, end: 20, label: "Palace & Disguise" },
    { start: 21, end: 24, label: "Reckoning & Peace" }
  ];

  function TimelineBar(containerId, stateStore, dataLoader, mapView) {
    this.container = document.getElementById(containerId);
    this.state = stateStore;
    this.data = dataLoader;
    this.mapView = mapView;

    this._playTimer = null;
    this._isCollapsed = false;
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
      '  <div class="timeline-controls-group timeline-transport-cluster">',
      '    <button type="button" id="tl-btn-prev-major" class="transport-btn" title="Previous Book / Phase">|&lt;</button>',
      '    <button type="button" id="tl-btn-prev-step" class="transport-btn" title="Previous Sub-Step (&larr;)">&lt;</button>',
      '    <button type="button" id="tl-btn-play" class="transport-btn transport-btn-primary" title="Play / Pause Journey Animation (Space)">&#9654; Play</button>',
      '    <button type="button" id="tl-btn-next-step" class="transport-btn" title="Next Sub-Step (&rarr;)">&gt;</button>',
      '    <button type="button" id="tl-btn-next-major" class="transport-btn" title="Next Book / Phase">&gt;|</button>',
      '  </div>',
      '  <div id="timeline-story-banner" class="timeline-story-banner"></div>',
      '  <div class="timeline-controls-group timeline-options-cluster">',
      '    <div class="timeline-switch-wrap">',
      '      <span class="timeline-switch-label">Follow</span>',
      '      <select id="tl-select-traveler" class="timeline-select" aria-label="Track a specific traveler" title="Follow all travelers or isolate one character\'s journey">',
      '        <option value="all">All Travelers</option>',
      '        <option value="Odysseus">Odysseus Only</option>',
      '        <option value="Telemachus">Telemachus Only</option>',
      '        <option value="Menelaus">Menelaus Only</option>',
      '        <option value="Suitors">Suitors &amp; Hermes</option>',
      '      </select>',
      '    </div>',
      '    <div class="timeline-switch-wrap">',
      '      <span class="timeline-switch-label">Order</span>',
      '      <div class="segmented-switch" role="group" aria-label="Timeline Story Mode">',
      '        <button type="button" class="seg-btn" data-mode-btn="narrative" title="Homer\'s Storytelling Order (Books 1–24)">As Told</button>',
      '        <button type="button" class="seg-btn" data-mode-btn="chronological" title="Actual Story-Time Order (Phases 1–7)">Chrono</button>',
      '      </div>',
      '    </div>',
      '    <div class="timeline-switch-wrap">',
      '      <span class="timeline-switch-label">Show</span>',
      '      <div class="segmented-switch" role="group" aria-label="Timeline Filter Scope">',
      '        <button type="button" class="seg-btn" data-scope-btn="all" title="Show Full Unfiltered Atlas">Full Map</button>',
      '        <button type="button" class="seg-btn" data-scope-btn="cumulative" title="Show Journey Cumulative Up to Current Point">So Far</button>',
      '        <button type="button" class="seg-btn" data-scope-btn="active" title="Isolate Only Current Book or Phase">This Book</button>',
      '      </div>',
      '    </div>',
      '    <button type="button" id="tl-btn-speed" class="transport-btn transport-btn-subtle" title="Toggle Playback Speed (1x / 2x)">1x</button>',
      '    <label class="timeline-autofocus-toggle" title="Automatically pan and zoom camera as story progresses">',
      '      <input type="checkbox" id="tl-cb-autofocus" checked />',
      '      <span>Auto-Focus</span>',
      '    </label>',
      '    <button type="button" id="tl-btn-collapse" class="transport-btn transport-btn-subtle timeline-collapse-btn" title="Minimize or expand timeline tracks" aria-expanded="true">&#9662; Hide</button>',
      '  </div>',
      '</div>',
      '<div class="timeline-collapsible-body">',
      '  <div id="timeline-scrubber-track" class="scrubber-track"></div>',
      '  <div id="timeline-substep-strip" class="substep-strip"></div>',
      '</div>'
    ].join("\n");
  };

  TimelineBar.prototype._getCurrentContainerObj = function (st) {
    if (st.timelineMode === "narrative") {
      return this.data.bookByNumber[st.activeBook] || this.data.bookByNumber[1];
    } else {
      return this.data.phaseByNumber[st.activeChronoPhase] || this.data.phaseByNumber[1];
    }
  };

  TimelineBar.prototype._eventMatchesCharacters = function (ev, activeChars) {
    if (!ev) return false;
    if (!activeChars || activeChars.length === 0) return false;
    if (ev.character) {
      return activeChars.indexOf(ev.character) >= 0;
    }
    if (ev.characters && ev.characters.length) {
      for (var i = 0; i < ev.characters.length; i++) {
        if (activeChars.indexOf(ev.characters[i]) >= 0) return true;
      }
      return false;
    }
    return true;
  };

  TimelineBar.prototype._findMatchingStepIndex = function (containerObj, activeChars, startIdx, delta) {
    var evs = (containerObj && containerObj.events) ? containerObj.events : [];
    for (var i = startIdx; i >= 0 && i < evs.length; i += delta) {
      if (this._eventMatchesCharacters(evs[i], activeChars)) {
        return i;
      }
    }
    return -1;
  };

  TimelineBar.prototype._findMatchingContainer = function (st, startNum, delta, activeChars) {
    var maxNum = st.timelineMode === "narrative" ? 24 : 7;
    var lookup = st.timelineMode === "narrative" ? this.data.bookByNumber : this.data.phaseByNumber;
    for (var n = startNum; n >= 1 && n <= maxNum; n += delta) {
      var obj = lookup[n];
      if (!obj || !obj.events || !obj.events.length) continue;
      var stepIdx = delta > 0
        ? this._findMatchingStepIndex(obj, activeChars, 0, 1)
        : this._findMatchingStepIndex(obj, activeChars, obj.events.length - 1, -1);
      if (stepIdx >= 0) {
        return { num: n, stepIdx: stepIdx };
      }
    }
    return null;
  };

  TimelineBar.prototype._bindEvents = function () {
    var self = this;

    // Follow Traveler Dropdown (Solo Character Tracking)
    var travelerSel = document.getElementById("tl-select-traveler");
    if (travelerSel) {
      travelerSel.addEventListener("change", function (e) {
        var val = e.target.value;
        var st = self.state.get();
        var nextChars = val === "all"
          ? ["Odysseus", "Telemachus", "Menelaus", "Suitors"]
          : [val];

        var patch = {
          activeCharacters: nextChars,
          isPlaying: false
        };

        // If tracking a single character, jump straight to their first active step if current step isn't theirs
        if (val !== "all") {
          var curObj = self._getCurrentContainerObj(st);
          var curEv = (curObj && curObj.events) ? curObj.events[st.activeStep] : null;
          if (!self._eventMatchesCharacters(curEv, nextChars)) {
            var curNum = st.timelineMode === "narrative" ? st.activeBook : st.activeChronoPhase;
            var match = self._findMatchingContainer(st, curNum, 1, nextChars)
                     || self._findMatchingContainer(st, 1, 1, nextChars);
            if (match) {
              if (st.timelineMode === "narrative") patch.activeBook = match.num;
              else patch.activeChronoPhase = match.num;
              patch.activeStep = match.stepIdx;
            }
          }
          if (st.filterScope === "all") {
            patch.filterScope = "cumulative";
          }
          window.OdysseyAtlas.showToast("Tracking " + (val === "Suitors" ? "Suitors & Hermes" : val) + " only");
        } else {
          window.OdysseyAtlas.showToast("Showing all travelers");
        }

        self.state.update(patch);
      });
    }

    // Mode Buttons
    var modeBtns = this.container.querySelectorAll("[data-mode-btn]");
    for (var i = 0; i < modeBtns.length; i++) {
      modeBtns[i].addEventListener("click", function (e) {
        var m = e.currentTarget.getAttribute("data-mode-btn");
        var st = self.state.get();
        var nextScope = st.filterScope === "all" ? "cumulative" : st.filterScope;
        var nextSt = Object.assign({}, st, { timelineMode: m });
        var firstMatch = self._findMatchingContainer(nextSt, 1, 1, st.activeCharacters);
        var patch = {
          timelineMode: m,
          filterScope: nextScope,
          activeStep: firstMatch ? firstMatch.stepIdx : 0,
          isPlaying: false
        };
        if (firstMatch) {
          if (m === "narrative") patch.activeBook = firstMatch.num;
          else patch.activeChronoPhase = firstMatch.num;
        }
        self.state.update(patch);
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
      var patch = { isPlaying: nextPlay, filterScope: nextScope };
      if (nextPlay) {
        var curObj = self._getCurrentContainerObj(st);
        var curEv = (curObj && curObj.events) ? curObj.events[st.activeStep] : null;
        if (!self._eventMatchesCharacters(curEv, st.activeCharacters)) {
          var startNum = st.timelineMode === "narrative" ? st.activeBook : st.activeChronoPhase;
          var match = self._findMatchingContainer(st, startNum, 1, st.activeCharacters)
                   || self._findMatchingContainer(st, 1, 1, st.activeCharacters);
          if (match) {
            if (st.timelineMode === "narrative") patch.activeBook = match.num;
            else patch.activeChronoPhase = match.num;
            patch.activeStep = match.stepIdx;
          }
        }
      }
      self.state.update(patch, { skipUrlSync: true });
    });
    document.getElementById("tl-btn-speed").addEventListener("click", function () {
      var st = self.state.get();
      var nextSpd = st.playbackSpeed === 1 ? 2 : 1;
      self.state.update({ playbackSpeed: nextSpd }, { skipUrlSync: true });
    });
    document.getElementById("tl-cb-autofocus").addEventListener("change", function (e) {
      self.state.update({ autoFocusCamera: e.target.checked }, { skipUrlSync: true });
    });

    var collapseBtn = document.getElementById("tl-btn-collapse");
    if (collapseBtn) {
      collapseBtn.addEventListener("click", function () {
        self._isCollapsed = !self._isCollapsed;
        self.container.classList.toggle("collapsed", self._isCollapsed);
        collapseBtn.innerHTML = self._isCollapsed ? "&#9652; Timeline" : "&#9662; Hide";
        collapseBtn.setAttribute("aria-expanded", self._isCollapsed ? "false" : "true");
        if (self.mapView && self.mapView.engine) {
          setTimeout(function () {
            self.mapView.engine._updateViewTransform();
          }, 220);
        }
      });
    }
  };

  TimelineBar.prototype._bindKeyboard = function () {
    var self = this;
    document.addEventListener("keydown", function (e) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.code === "Space") {
        if (tag === "summary" || tag === "button" || tag === "a") return;
        e.preventDefault();
        var playBtn = document.getElementById("tl-btn-play");
        if (playBtn) playBtn.click();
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
    var curNum = st.timelineMode === "narrative" ? st.activeBook : st.activeChronoPhase;
    var match = this._findMatchingContainer(st, curNum + delta, delta, st.activeCharacters);
    if (match) {
      var patch = { activeStep: match.stepIdx, filterScope: nextScope };
      if (st.timelineMode === "narrative") patch.activeBook = match.num;
      else patch.activeChronoPhase = match.num;
      this.state.update(patch);
    }
  };

  TimelineBar.prototype.stepSub = function (delta, fromAutoPlay) {
    var st = this.state.get();
    var wasAllScope = (st.filterScope === "all");
    var nextScope = wasAllScope ? "cumulative" : st.filterScope;
    var curObj = this._getCurrentContainerObj(st);

    // If starting from Full Map overview with Next (>), activate Step 1 instead of skipping it
    var searchStart = (wasAllScope && delta > 0) ? st.activeStep : (st.activeStep + delta);
    var nextMatchingIdx = this._findMatchingStepIndex(curObj, st.activeCharacters, searchStart, delta);
    if (nextMatchingIdx >= 0) {
      this.state.update({ activeStep: nextMatchingIdx, filterScope: nextScope }, { skipUrlSync: fromAutoPlay });
      return;
    }

    // Otherwise roll over to the next/previous Book or Phase that has a matching event
    var curNum = st.timelineMode === "narrative" ? st.activeBook : st.activeChronoPhase;
    var nextContainer = this._findMatchingContainer(st, curNum + delta, delta, st.activeCharacters);
    if (nextContainer) {
      var patch = { activeStep: nextContainer.stepIdx, filterScope: nextScope };
      if (st.timelineMode === "narrative") patch.activeBook = nextContainer.num;
      else patch.activeChronoPhase = nextContainer.num;
      this.state.update(patch, { skipUrlSync: fromAutoPlay });
    } else if (delta > 0 && fromAutoPlay) {
      this.state.update({ isPlaying: false }, { skipUrlSync: true });
      var who = (st.activeCharacters && st.activeCharacters.length === 1)
        ? (st.activeCharacters[0] === "Suitors" ? "Suitors & Hermes" : st.activeCharacters[0]) + "'s"
        : (st.timelineMode === "narrative" ? "Narrative" : "Chronological");
      window.OdysseyAtlas.showToast("Completed " + who + " Journey");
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

    // Sync Follow Traveler Dropdown with activeCharacters
    var travelerSel = document.getElementById("tl-select-traveler");
    if (travelerSel) {
      var customOpt = travelerSel.querySelector('option[value="custom"]');
      var chars = st.activeCharacters || [];
      if (chars.length >= 4) {
        if (customOpt) customOpt.remove();
        travelerSel.value = "all";
      } else if (chars.length === 1 && ["Odysseus", "Telemachus", "Menelaus", "Suitors"].indexOf(chars[0]) >= 0) {
        if (customOpt) customOpt.remove();
        travelerSel.value = chars[0];
      } else {
        if (!customOpt) {
          customOpt = document.createElement("option");
          customOpt.value = "custom";
          travelerSel.appendChild(customOpt);
        }
        customOpt.textContent = chars.length === 0 ? "None Selected" : ("Custom (" + chars.length + ")");
        travelerSel.value = "custom";
      }
      travelerSel.classList.toggle("is-solo", chars.length === 1);
    }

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

        // Check if active character filter has any matching events in this Book/Phase
        var hasEventMatch = this._findMatchingStepIndex(curObj, st.activeCharacters, 0, 1) >= 0;
        if (!hasEventMatch && evs.length > 0) {
          var firstEvChar = evs[0].character || (curObj.activeCharacters && curObj.activeCharacters[0]) || "Odysseus";
          bannerParts.push(
            '<button type="button" class="flashback-frame-pill" id="btn-enable-missing-char" data-enable-char="' + firstEvChar + '">' +
            'Selected traveler(s) have no stops here — [Enable ' + firstEvChar + ']' +
            '</button>'
          );
        } else {
          var matchingActiveEv = (activeEv && this._eventMatchesCharacters(activeEv, st.activeCharacters)) ? activeEv : null;
          var descText = matchingActiveEv ? matchingActiveEv.summary : curObj.summary;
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
      if (enableCharBtn) {
        enableCharBtn.addEventListener("click", function () {
          var targetChar = enableCharBtn.getAttribute("data-enable-char") || "Odysseus";
          self.state.toggleCharacter(targetChar, true);
        });
      }
    }

    // 3. Tier 2 — Sub-Step Episode Strip (filtered to active travelers)
    var stripEl = document.getElementById("timeline-substep-strip");
    if (stripEl && curObj) {
      var visibleNum = 0;
      var stripHtml = [];
      for (var ei = 0; ei < evs.length; ei++) {
        var ev = evs[ei];
        if (!this._eventMatchesCharacters(ev, st.activeCharacters)) continue;
        visibleNum++;
        var isAct = (st.filterScope !== "all" && ei === st.activeStep);
        stripHtml.push(
          '<button type="button" class="substep-chip' + (isAct ? " active" : "") + '" data-substep-idx="' + ei + '" title="' + (ev.summary || "").replace(/"/g, "&quot;") + '">' +
          visibleNum + ". " + ev.label +
          '</button>'
        );
      }
      if (stripHtml.length === 0) {
        stripEl.innerHTML = '<span class="substep-empty-note">No stops for the selected traveler(s) in this ' + (st.timelineMode === "narrative" ? "book" : "phase") + '.</span>';
      } else {
        stripEl.innerHTML = stripHtml.join("");
      }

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
      trackEl.classList.add("arc-grouped-mode");
      var books = this.data.timeline.narrativeBooks || [];
      var bookMap = {};
      for (var bi = 0; bi < books.length; bi++) {
        bookMap[books[bi].book] = books[bi];
      }

      trackEl.innerHTML = HOMERIC_ARCS.map(function (arc) {
        var cellsHtml = [];
        for (var bNum = arc.start; bNum <= arc.end; bNum++) {
          var bObj = bookMap[bNum];
          if (!bObj) continue;
          var cls = "scrubber-cell";
          if (bNum === 4 || (bNum >= 9 && bNum <= 12)) cls += " is-flashback-book";
          if (st.filterScope !== "all") {
            if (bNum === st.activeBook) cls += " active";
            else if (st.filterScope === "cumulative" && bNum < st.activeBook) cls += " cumulative-visited";
          }
          var hasChar = self._findMatchingStepIndex(bObj, st.activeCharacters, 0, 1) >= 0;
          if (!hasChar) cls += " char-dimmed";

          cellsHtml.push(
            '<div class="' + cls + '" data-book-cell="' + bNum + '" title="Book ' + bNum + ': ' + bObj.title.replace(/"/g, "&quot;") + '">' + bNum + '</div>'
          );
        }
        return [
          '<div class="scrubber-arc-group' + (arc.isFlashback ? ' is-flashback-arc' : '') + '">',
          '  <div class="scrubber-arc-label">' + arc.label + '</div>',
          '  <div class="scrubber-arc-cells">' + cellsHtml.join("") + '</div>',
          '</div>'
        ].join("");
      }).join("");

      var bCells = trackEl.querySelectorAll("[data-book-cell]");
      for (var bc = 0; bc < bCells.length; bc++) {
        bCells[bc].addEventListener("click", function (e) {
          var bNum = parseInt(e.currentTarget.getAttribute("data-book-cell"), 10);
          var nextScope = st.filterScope === "all" ? "cumulative" : st.filterScope;
          var targetBook = self.data.bookByNumber[bNum];
          var firstIdx = self._findMatchingStepIndex(targetBook, st.activeCharacters, 0, 1);
          self.state.update({ activeBook: bNum, activeStep: firstIdx >= 0 ? firstIdx : 0, filterScope: nextScope, isPlaying: false });
        });
      }
    } else {
      trackEl.classList.remove("arc-grouped-mode");
      trackEl.classList.add("chrono-mode");
      var phases = this.data.timeline.chronologicalPhases || [];
      trackEl.innerHTML = phases.map(function (pObj) {
        var pNum = pObj.phase;
        var cls = "scrubber-cell";
        if (st.filterScope !== "all") {
          if (pNum === st.activeChronoPhase) cls += " active";
          else if (st.filterScope === "cumulative" && pNum < st.activeChronoPhase) cls += " cumulative-visited";
        }
        var hasChar = self._findMatchingStepIndex(pObj, st.activeCharacters, 0, 1) >= 0;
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
          var targetPhase = self.data.phaseByNumber[pNum];
          var firstIdx = self._findMatchingStepIndex(targetPhase, st.activeCharacters, 0, 1);
          self.state.update({ activeChronoPhase: pNum, activeStep: firstIdx >= 0 ? firstIdx : 0, filterScope: nextScope, isPlaying: false });
        });
      }
    }
  };

  window.OdysseyAtlas.TimelineBar = TimelineBar;
})();
