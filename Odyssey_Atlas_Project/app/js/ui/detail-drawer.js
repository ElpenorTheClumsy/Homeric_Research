/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — LOCATION & TRILINGUAL PASSAGE DRAWER
   (app/js/ui/detail-drawer.js)
   Implements the 4-card scholarly & literary inspection drawer:
   Card 1: Header, Aliases, World/Threshold Badges & Quick Actions
   Card 2: Homeric Narrative Summary, Clickable Books/Travelers & Multi-Visit Cards
   Card 3: Trilingual Primary Text Reader (Butler Prose, Murray Loeb, Perseus Greek)
   Card 4: Epistemic Confidence & Modern Identification Box + Connected Places
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatLatLon(coords) {
    if (!coords || coords.length < 2) return "Route Geometry (Non-Point Sea-Passage)";
    var lon = coords[0], lat = coords[1];
    var ns = lat >= 0 ? "N" : "S";
    var ew = lon >= 0 ? "E" : "W";
    return Math.abs(lat).toFixed(3) + "°" + ns + ", " + Math.abs(lon).toFixed(3) + "°" + ew;
  }

  function DetailDrawer(containerId, stateStore, dataLoader, mapView) {
    this.container = document.getElementById(containerId);
    this.contentEl = document.getElementById("detail-drawer-content");
    this.state = stateStore;
    this.data = dataLoader;
    this.mapView = mapView;

    this._lastRenderedId = null;
    this._lastRenderedLang = null;
    this._sheetMode = "half"; // 'peek' | 'half' | 'full' for < 768px mobile bottom sheet
    this._artIndex = 0;
    this._currentArtList = [];
    this._lightboxEl = null;

    var self = this;
    this.state.subscribe(function (st, changedKeys) {
      if (
        changedKeys.indexOf("selectedLocationId") >= 0 ||
        changedKeys.indexOf("activeTranslation") >= 0 ||
        changedKeys.indexOf("popstate") >= 0
      ) {
        self.render(st);
      }
    });

    this.render(this.state.get());
  }

  DetailDrawer.prototype._setOpenState = function (isOpen) {
    var wasClosed = this.container.classList.contains("is-closed");
    this.container.classList.remove("hidden");
    this.container.classList.toggle("is-closed", !isOpen);
    this.container.setAttribute("aria-hidden", isOpen ? "false" : "true");
    this.container.inert = !isOpen;

    if (wasClosed === isOpen && this.mapView && this.mapView.engine) {
      var engine = this.mapView.engine;
      clearTimeout(this._resizeSyncTimer);
      this._resizeSyncTimer = setTimeout(function () {
        engine._updateViewTransform();
      }, 240);
    }
  };

  DetailDrawer.prototype.render = function (st) {
    var locId = st.selectedLocationId;
    if (locId === null || locId === undefined) {
      this._closeLightbox();
      this._setOpenState(false);
      this._lastRenderedId = null;
      return;
    }

    var feat = this.data.getLocation(locId);
    if (!feat) {
      this._closeLightbox();
      this._setOpenState(false);
      return;
    }

    this._setOpenState(true);
    var isSameLocation = (this._lastRenderedId === locId);
    var savedScrollTop = (isSameLocation && this.contentEl) ? this.contentEl.scrollTop : 0;
    if (!isSameLocation) {
      this._closeLightbox();
      this._artIndex = 0;
    }
    this._lastRenderedId = locId;
    this._lastRenderedLang = st.activeTranslation || "butler";

    var props = feat.properties;
    var lang = this._lastRenderedLang;
    var artList = (window.OdysseyAtlas.ArtCatalog && window.OdysseyAtlas.ArtCatalog.getArtForLocation)
      ? window.OdysseyAtlas.ArtCatalog.getArtForLocation(props)
      : [];
    this._currentArtList = artList;
    if (this._artIndex >= artList.length) this._artIndex = 0;

    // Collect unique citation keys across all visits
    var citationKeys = [];
    var visits = props.visits || [];
    for (var i = 0; i < visits.length; i++) {
      var cks = visits[i].citationKeys || [];
      for (var j = 0; j < cks.length; j++) {
        if (citationKeys.indexOf(cks[j]) < 0) citationKeys.push(cks[j]);
      }
    }

    var html = [];

    // Mobile 3-Snap Bottom Sheet Grab Handle (< 768px)
    html.push(
      '<button type="button" id="drawer-sheet-handle" class="drawer-sheet-handle" title="Tap to resize panel (Peek / Half / Full)">' +
      '<span class="sheet-handle-bar"></span>' +
      '</button>'
    );

    // =========================================================================
    // STICKY TOP BAR: TITLE, PARENT LINK & CLOSE BUTTON
    // =========================================================================
    html.push('<div class="drawer-sticky-header">');
    if (props.clusterHeadId) {
      var headFeat = this.data.getLocation(props.clusterHeadId);
      if (headFeat) {
        html.push(
          '<div style="margin-bottom:5px;">' +
          '<button type="button" class="mini-text-btn" data-jump-loc-id="' + headFeat.properties.id + '" title="Inspect parent site">' +
          '&larr; Part of ' + escapeHtml(headFeat.properties.label) +
          '</button>' +
          '</div>'
        );
      }
    }
    html.push('<div class="drawer-header-top">');
    html.push('  <div style="min-width:0;">');
    html.push('    <h2 class="drawer-title">' + escapeHtml(props.label) + '</h2>');
    if (props.aliases && props.aliases.length > 0) {
      html.push('    <div class="drawer-aliases">Also known as: ' + escapeHtml(props.aliases.join(" • ")) + '</div>');
    }
    html.push('  </div>');
    html.push('  <button type="button" id="drawer-btn-close" class="drawer-close-btn" title="Close Panel (Esc)" aria-label="Close">&times;</button>');
    html.push('</div>');
    html.push('</div>');

    // =========================================================================
    // CARD 1: ARTWORK, ONTOLOGY BADGES & QUICK ACTIONS
    // =========================================================================
    html.push('<section class="drawer-card">');

    // Featured Museum Artwork Showcase + Thumbnail Strip (if location has curated art)
    if (artList.length > 0) {
      var activeArt = artList[this._artIndex] || artList[0];
      var heroPos = activeArt.position || "50% 50%";
      html.push('<div class="drawer-art-showcase">');
      html.push('  <div class="drawer-art-hero-wrap" id="drawer-art-hero-wrap" title="Click to enlarge in full-screen viewer">');
      html.push('    <img id="drawer-art-hero-img" class="drawer-art-hero-img" src="' + escapeHtml(activeArt.src) + '" alt="' + escapeHtml(activeArt.title) + '" style="object-position:' + escapeHtml(heroPos) + ';" loading="lazy" />');
      html.push('    <button type="button" id="drawer-art-expand-btn" class="drawer-art-expand-btn" title="View full-size artwork" aria-label="Enlarge artwork">&#x26F6;</button>');
      if (artList.length > 1) {
        html.push('    <button type="button" id="drawer-art-prev" class="drawer-art-nav drawer-art-prev" title="Previous artwork" aria-label="Previous artwork">&#8249;</button>');
        html.push('    <button type="button" id="drawer-art-next" class="drawer-art-nav drawer-art-next" title="Next artwork" aria-label="Next artwork">&#8250;</button>');
        html.push('    <span id="drawer-art-counter" class="drawer-art-counter">' + (this._artIndex + 1) + ' / ' + artList.length + '</span>');
      }
      html.push('  </div>');
      html.push('  <div class="drawer-art-caption">');
      html.push('    <div id="drawer-art-title" class="drawer-art-title">' + escapeHtml(activeArt.title) + '</div>');
      html.push('    <div id="drawer-art-artist" class="drawer-art-artist">' + escapeHtml(activeArt.artist) + '</div>');
      html.push('  </div>');
      if (artList.length > 1) {
        html.push('  <div class="drawer-art-thumbs" id="drawer-art-thumbs">');
        for (var ai = 0; ai < artList.length; ai++) {
          var isCur = (ai === this._artIndex);
          var thumbPos = artList[ai].position || "50% 50%";
          html.push(
            '    <button type="button" class="drawer-art-thumb-btn' + (isCur ? ' active' : '') + '" data-art-idx="' + ai + '" title="' + escapeHtml(artList[ai].title) + '">' +
            '<img src="' + escapeHtml(artList[ai].src) + '" alt="" style="object-position:' + escapeHtml(thumbPos) + ';" loading="lazy" />' +
            '</button>'
          );
        }
        html.push('  </div>');
      }
      html.push('</div>');
    }

    html.push('<div class="badge-row">');
    html.push('  <span class="world-pill pill-' + escapeHtml(props.world) + '">' + escapeHtml(props.world) + ' World</span>');
    if (props.secondaryWorld) {
      html.push('  <span class="world-pill pill-' + escapeHtml(props.secondaryWorld) + '">+ ' + escapeHtml(props.secondaryWorld) + '</span>');
    }
    if (props.narrativeRole) {
      var roleTitle = props.narrativeRole === "liminal" ? "Liminal Bridge"
                    : props.narrativeRole === "boundary" ? "Threshold Boundary"
                    : "Crossroads Hub";
      html.push('  <span class="world-pill pill-role" title="' + escapeHtml(props.roleLabel || "") + '">' + roleTitle + '</span>');
    }
    html.push('  <span class="world-pill pill-kind">' + escapeHtml(props.kind) + ' • Level ' + props.displayLevel + '</span>');
    html.push('</div>');

    if (props.roleLabel) {
      html.push('<div style="margin-top:7px;font-size:12px;font-weight:600;color:#7c2d12;">&#10022; ' + escapeHtml(props.roleLabel) + '</div>');
    }

    html.push('<div class="chip-list" style="margin-top:9px;">');
    html.push('  <button type="button" id="drawer-btn-focus" class="interactive-chip" title="Center and zoom map on this location">&#8982; Zoom to Place</button>');
    html.push('  <button type="button" id="drawer-btn-share" class="interactive-chip" title="Copy direct link to this location">&#128279; Copy Place Link</button>');
    html.push('</div>');
    html.push('</section>');

    // =========================================================================
    // CARD 2: HOMERIC NARRATIVE, BOOKS, TRAVELERS & JOURNEY VISITS
    // =========================================================================
    html.push('<section class="drawer-card">');
    html.push('  <h3 class="drawer-section-title">Homeric Narrative &amp; Journey Visits</h3>');
    html.push('  <p style="font-size:13.5px;color:var(--ink-primary);margin-bottom:9px;">' + escapeHtml(props.summary) + '</p>');

    // Clickable Books Appearing
    html.push('  <div style="font-size:11.5px;font-weight:700;color:var(--ink-secondary);margin-top:6px;">Books Appearing (click to scrub timeline):</div>');
    html.push('  <div class="chip-list">');
    var books = props.booksAppearing || [];
    for (var b = 0; b < books.length; b++) {
      html.push('    <button type="button" class="interactive-chip" data-scrub-book="' + books[b] + '">Book ' + books[b] + '</button>');
    }
    html.push('  </div>');

    // Clickable Associated Travelers
    html.push('  <div style="font-size:11.5px;font-weight:700;color:var(--ink-secondary);margin-top:9px;">Associated Travelers:</div>');
    html.push('  <div class="chip-list">');
    var chars = props.characters || [];
    for (var c = 0; c < chars.length; c++) {
      html.push('    <button type="button" class="interactive-chip" data-filter-char="' + escapeHtml(chars[c]) + '">' + escapeHtml(chars[c]) + '</button>');
    }
    html.push('  </div>');

    // Journey Visits Breakdown
    if (visits.length > 0) {
      html.push('  <div style="font-size:11.5px;font-weight:700;color:var(--ink-secondary);margin-top:11px;">Recorded Visits &amp; Navigation Evidence (' + visits.length + '):</div>');
      for (var v = 0; v < visits.length; v++) {
        var vis = visits[v];
        var vCites = (vis.citationKeys || []).map(function (ck) { return "Od. " + ck; }).join(", ");
        var stepBadges = [];
        if (vis.narrativeBook) stepBadges.push("Book " + vis.narrativeBook);
        if (vis.chronologicalStep) stepBadges.push("Chrono #" + vis.chronologicalStep);
        if (vis.narrativeStep) stepBadges.push("Narrative #" + vis.narrativeStep);

        html.push('  <div class="visit-item">');
        html.push('    <div class="visit-header">');
        html.push('      Visit ' + vis.visitIndex + ' (' + escapeHtml(vis.character) + ') &bull; ' + escapeHtml(stepBadges.join(" • ")));
        if (vis.narrativeBook) {
          html.push('      <button type="button" class="mini-text-btn" style="margin-left:6px;" data-visit-book="' + vis.narrativeBook + '" data-visit-loc="' + vis.locationId + '">View on Timeline</button>');
        }
        html.push('    </div>');
        html.push('    <div class="visit-note">' + escapeHtml(vis.navigationNote) + '</div>');

        var navMeta = [];
        if (vis.directionFromPrev) navMeta.push("Direction: " + vis.directionFromPrev);
        if (vis.windDirection) navMeta.push("Wind/Weather: " + vis.windDirection);
        if (vCites) navMeta.push("Passages: " + vCites);
        if (navMeta.length > 0) {
          html.push('    <div class="visit-meta">' + escapeHtml(navMeta.join(" | ")) + '</div>');
        }
        html.push('  </div>');
      }
    }
    html.push('</section>');

    // =========================================================================
    // CARD 3: TRILINGUAL PRIMARY TEXT READER (BUTLER / MURRAY / GREEK)
    // =========================================================================
    html.push('<section class="drawer-card">');
    html.push('  <h3 class="drawer-section-title">Primary Textual Evidence (Odyssey)</h3>');
    html.push('  <div class="edition-tabs" role="tablist">');
    html.push('    <button type="button" class="edition-tab-btn' + (lang === "butler" ? " active" : "") + '" data-edition-tab="butler">Butler (Prose)</button>');
    html.push('    <button type="button" class="edition-tab-btn' + (lang === "murray" ? " active" : "") + '" data-edition-tab="murray">Murray (Loeb)</button>');
    html.push('    <button type="button" class="edition-tab-btn' + (lang === "greek" ? " active" : "") + '" data-edition-tab="greek">Greek (Perseus)</button>');
    html.push('  </div>');

    if (citationKeys.length === 0) {
      html.push('  <div class="passage-box">No direct passage slice indexed for this record.</div>');
    } else {
      for (var pIdx = 0; pIdx < citationKeys.length; pIdx++) {
        var ck = citationKeys[pIdx];
        var pObj = this.data.getPassage(ck);
        if (!pObj) continue;
        var chunks = (pObj.editions && pObj.editions[lang]) ? pObj.editions[lang] : [];
        html.push('  <div class="passage-box' + (lang === "greek" ? " lang-greek" : "") + '">');
        html.push('    <div class="passage-cite-title">' + escapeHtml(pObj.displayLabel || ("Odyssey " + ck)) + '</div>');
        for (var chIdx = 0; chIdx < chunks.length; chIdx++) {
          var ch = chunks[chIdx];
          var formattedText = escapeHtml(ch.text);
          if (lang === "greek") {
            formattedText = formattedText.replace(/ \/ /g, "<br/>");
          }
          html.push('    <div class="passage-chunk"><span class="passage-line-num">[' + escapeHtml(ch.lineLabel) + ']</span>' + formattedText + '</div>');
        }
        html.push('  </div>');
      }
    }
    html.push('</section>');

    // =========================================================================
    // CARD 4: EPISTEMIC CONFIDENCE, MODERN IDENTIFICATION & CONNECTED PLACES
    // =========================================================================
    var ep = props.epistemic || {};
    var conf = ep.confidence || "Mythological";
    var modEq = ep.modernEquivalent || "Narrative / Ontological Topology (No Fixed Modern Equivalent)";
    var coordStr = feat.geometry ? formatLatLon(feat.geometry.coordinates) : "Sea-Passage Route Geometry";

    html.push('<section class="drawer-card">');
    html.push('  <h3 class="drawer-section-title">Geographical Interpretation &amp; Epistemic Status</h3>');
    html.push('  <div style="font-size:12.5px;display:flex;flex-direction:column;gap:4px;">');
    html.push('    <div><strong>Epistemic Confidence:</strong> ' + escapeHtml(conf) + ' (Raw Layer: ' + escapeHtml(props.sourceMapLayerRaw) + ')</div>');
    html.push('    <div><strong>Modern / Hybrid Equivalent:</strong> ' + escapeHtml(modEq) + '</div>');
    html.push('    <div><strong>Atlas Coordinates:</strong> ' + escapeHtml(coordStr) + ' (Gazetteer ID #' + props.id + ')</div>');
    if (ep.identificationNote) {
      html.push('    <div style="margin-top:4px;padding:6px 8px;background:rgba(140,109,70,0.12);border-radius:5px;font-size:12px;color:var(--ink-secondary);">' + escapeHtml(ep.identificationNote) + '</div>');
    }
    html.push('  </div>');

    // Local Sub-Landmarks within this cluster
    var subIds = props.subLandmarkIds || [];
    if (subIds.length > 0) {
      html.push('  <div style="font-size:11.5px;font-weight:700;color:var(--ink-secondary);margin-top:11px;">Local Sub-Landmarks in Cluster (' + subIds.length + '):</div>');
      html.push('  <div class="chip-list">');
      for (var s = 0; s < subIds.length; s++) {
        var sFeat = this.data.getLocation(subIds[s]);
        if (sFeat) {
          html.push('    <button type="button" class="interactive-chip" data-jump-loc-id="' + sFeat.properties.id + '">' + escapeHtml(sFeat.properties.label) + '</button>');
        }
      }
      html.push('  </div>');
    }

    // Connected Narrative Places
    var relIds = (props.relatedLocationIds || []).filter(function (rid) {
      return subIds.indexOf(rid) < 0 && rid !== props.clusterHeadId;
    });
    if (relIds.length > 0) {
      html.push('  <div style="font-size:11.5px;font-weight:700;color:var(--ink-secondary);margin-top:11px;">Connected Route Stops &amp; Gateways:</div>');
      html.push('  <div class="chip-list">');
      for (var r = 0; r < relIds.length; r++) {
        var rFeat = this.data.getLocation(relIds[r]);
        if (rFeat) {
          html.push('    <button type="button" class="interactive-chip" data-jump-loc-id="' + rFeat.properties.id + '">' + escapeHtml(rFeat.properties.label) + '</button>');
        }
      }
      html.push('  </div>');
    }
    html.push('</section>');

    this.contentEl.innerHTML = html.join("\n");
    this.contentEl.scrollTop = isSameLocation ? savedScrollTop : 0;
    this._bindCardActions(props);
  };

  DetailDrawer.prototype._bindCardActions = function (props) {
    var self = this;

    var closeBtn = document.getElementById("drawer-btn-close");
    if (closeBtn) {
      closeBtn.addEventListener("click", function () {
        self.state.selectLocation(null);
      });
    }

    var sheetHandle = document.getElementById("drawer-sheet-handle");
    if (sheetHandle) {
      sheetHandle.addEventListener("click", function () {
        var order = ["peek", "half", "full"];
        var nextIdx = (order.indexOf(self._sheetMode) + 1) % order.length;
        self._sheetMode = order[nextIdx];
        self.container.classList.remove("sheet-peek", "sheet-half", "sheet-full");
        self.container.classList.add("sheet-" + self._sheetMode);
      });
    }

    var focusBtn = document.getElementById("drawer-btn-focus");
    if (focusBtn) {
      focusBtn.addEventListener("click", function () {
        self.mapView.flyToLocation(props.id);
      });
    }

    var shareBtn = document.getElementById("drawer-btn-share");
    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        var url = window.location.href;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () {
            window.OdysseyAtlas.showToast("Copied link to " + props.label + "!");
          }).catch(function () {
            window.OdysseyAtlas.showToast("Deep link in address bar: " + window.location.hash);
          });
        } else {
          window.OdysseyAtlas.showToast("Deep link in address bar: " + window.location.hash);
        }
      });
    }

    // Artwork Showcase Controls (Prev/Next, Thumbnails, Lightbox Enlarge)
    if (this._currentArtList && this._currentArtList.length > 0) {
      var heroImg = document.getElementById("drawer-art-hero-img");
      var expandBtn = document.getElementById("drawer-art-expand-btn");
      var prevBtn = document.getElementById("drawer-art-prev");
      var nextBtn = document.getElementById("drawer-art-next");
      var thumbBtns = this.contentEl.querySelectorAll("[data-art-idx]");

      var openLb = function () { self._openLightbox(props.label); };
      if (heroImg) heroImg.addEventListener("click", openLb);
      if (expandBtn) expandBtn.addEventListener("click", function (e) { e.stopPropagation(); openLb(); });

      if (prevBtn) {
        prevBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          self._setActiveArtIndex((self._artIndex - 1 + self._currentArtList.length) % self._currentArtList.length);
        });
      }
      if (nextBtn) {
        nextBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          self._setActiveArtIndex((self._artIndex + 1) % self._currentArtList.length);
        });
      }
      for (var ti = 0; ti < thumbBtns.length; ti++) {
        thumbBtns[ti].addEventListener("click", function (e) {
          var idx = parseInt(e.currentTarget.getAttribute("data-art-idx"), 10);
          self._setActiveArtIndex(idx);
        });
      }
    }

    // Edition Switcher Tabs
    var edBtns = this.contentEl.querySelectorAll("[data-edition-tab]");
    for (var i = 0; i < edBtns.length; i++) {
      edBtns[i].addEventListener("click", function (e) {
        var lang = e.currentTarget.getAttribute("data-edition-tab");
        self.state.update({ activeTranslation: lang });
      });
    }

    // Book Scrub Chips (specifically scrub Narrative Book N)
    var bookBtns = this.contentEl.querySelectorAll("[data-scrub-book]");
    for (var b = 0; b < bookBtns.length; b++) {
      bookBtns[b].addEventListener("click", function (e) {
        var bNum = parseInt(e.currentTarget.getAttribute("data-scrub-book"), 10);
        self._jumpToBookAndLocationStep(bNum, props.id, true);
      });
    }

    // Visit "View on Timeline" Buttons (respect current Narrative or Chronological mode)
    var visitBtns = this.contentEl.querySelectorAll("[data-visit-book]");
    for (var v = 0; v < visitBtns.length; v++) {
      visitBtns[v].addEventListener("click", function (e) {
        var bNum = parseInt(e.currentTarget.getAttribute("data-visit-book"), 10);
        var vLocId = parseInt(e.currentTarget.getAttribute("data-visit-loc"), 10);
        self._jumpToBookAndLocationStep(bNum, vLocId || props.id, false);
      });
    }

    // Traveler Filter Chips
    var charBtns = this.contentEl.querySelectorAll("[data-filter-char]");
    for (var c = 0; c < charBtns.length; c++) {
      charBtns[c].addEventListener("click", function (e) {
        var ch = e.currentTarget.getAttribute("data-filter-char");
        self.state.toggleCharacter(ch, true);
        window.OdysseyAtlas.showToast("Filtered traveler route active: " + ch);
      });
    }

    // Connected Place & Sub-Landmark Jump Chips
    var locBtns = this.contentEl.querySelectorAll("[data-jump-loc-id]");
    for (var l = 0; l < locBtns.length; l++) {
      locBtns[l].addEventListener("click", function (e) {
        var targetId = parseInt(e.currentTarget.getAttribute("data-jump-loc-id"), 10);
        self.state.selectLocation(targetId, { pushHistory: true });
        self.mapView.flyToLocation(targetId);
      });
    }
  };

  DetailDrawer.prototype._jumpToBookAndLocationStep = function (bookNum, locId, forceNarrativeMode) {
    var st = this.state.get();
    var feat = this.data.getLocation(locId);
    var props = feat ? feat.properties : null;

    // Build candidate location IDs including revisit aliases (107-109) and paired Sparta/Lacedaemon (4/15)
    var candidates = [locId];
    if (props && props.revisitIds && props.revisitIds.length) {
      candidates = candidates.concat(props.revisitIds);
    }
    if (locId === 4) candidates.push(15);
    if (locId === 15) candidates.push(4);

    function eventMatchesLocation(ev) {
      var lids = ev.locationIds || [];
      if (locId === 55 && lids.indexOf(1) >= 0 && lids.indexOf(47) >= 0) return 2;
      if (locId === 56 && lids.indexOf(49) >= 0 && lids.indexOf(84) >= 0) return 2;
      if (locId === 57 && ev.segmentId === "sea-passage-57") return 2;
      if (lids.length > 0 && candidates.indexOf(lids[lids.length - 1]) >= 0) return 2; // Exact arrival match
      for (var c = 0; c < candidates.length; c++) {
        if (lids.indexOf(candidates[c]) >= 0) return 1; // Origin/participant match
      }
      return 0;
    }

    // Ensure the location's primary character is enabled in activeCharacters
    var activeChars = st.activeCharacters.slice();
    if (props && props.characters && props.characters.length) {
      var hasChar = props.characters.some(function (ch) { return activeChars.indexOf(ch) >= 0; });
      if (!hasChar) activeChars.push(props.characters[0]);
    }

    var nextScope = st.filterScope === "all" ? "cumulative" : st.filterScope;

    // If user is in Chronological Mode and clicked "View on Timeline" (not a specific Book chip), match inside chronologicalPhases
    if (!forceNarrativeMode && st.timelineMode === "chronological") {
      var phases = this.data.timeline.chronologicalPhases || [];
      var bestPhase = st.activeChronoPhase;
      var bestPStep = 0;
      var bestPScore = 0;
      for (var p = 0; p < phases.length; p++) {
        var pEvs = phases[p].events || [];
        for (var pe = 0; pe < pEvs.length; pe++) {
          var sc = eventMatchesLocation(pEvs[pe]);
          if (sc > 0 && pEvs[pe].narrativeBook === bookNum) sc += 2;
          if (sc > bestPScore) {
            bestPScore = sc;
            bestPhase = phases[p].phase;
            bestPStep = pe;
          }
        }
      }
      this.state.update({
        activeCharacters: activeChars,
        filterScope: nextScope,
        activeChronoPhase: bestPhase,
        activeStep: bestPStep,
        isPlaying: false
      });
      window.OdysseyAtlas.showToast("Jumped to Chronological Phase " + bestPhase + " (Step " + (bestPStep + 1) + ")");
      return;
    }

    var bObj = this.data.bookByNumber[bookNum];
    var stepIdx = 0;
    var bestScore = 0;
    if (bObj && bObj.events) {
      for (var i = 0; i < bObj.events.length; i++) {
        var score = eventMatchesLocation(bObj.events[i]);
        if (score > bestScore) {
          bestScore = score;
          stepIdx = i;
        }
      }
    }
    this.state.update({
      activeCharacters: activeChars,
      timelineMode: "narrative",
      filterScope: nextScope,
      activeBook: bookNum,
      activeStep: stepIdx,
      isPlaying: false
    });
    window.OdysseyAtlas.showToast("Jumped to Book " + bookNum + " (Step " + (stepIdx + 1) + ")");
  };

  DetailDrawer.prototype._setActiveArtIndex = function (idx) {
    if (!this._currentArtList || !this._currentArtList.length) return;
    this._artIndex = Math.max(0, Math.min(this._currentArtList.length - 1, idx));
    var art = this._currentArtList[this._artIndex];

    var heroImg = document.getElementById("drawer-art-hero-img");
    var titleEl = document.getElementById("drawer-art-title");
    var artistEl = document.getElementById("drawer-art-artist");
    var counterEl = document.getElementById("drawer-art-counter");
    if (heroImg) {
      heroImg.src = art.src;
      heroImg.alt = art.title;
      heroImg.style.objectPosition = art.position || "50% 50%";
    }
    if (titleEl) titleEl.textContent = art.title;
    if (artistEl) artistEl.textContent = art.artist;
    if (counterEl) counterEl.textContent = (this._artIndex + 1) + " / " + this._currentArtList.length;

    var thumbs = this.contentEl.querySelectorAll("[data-art-idx]");
    for (var i = 0; i < thumbs.length; i++) {
      var ti = parseInt(thumbs[i].getAttribute("data-art-idx"), 10);
      thumbs[i].classList.toggle("active", ti === this._artIndex);
    }

    if (this._lightboxEl && !this._lightboxEl.classList.contains("hidden")) {
      this._syncLightboxContent();
    }
  };

  DetailDrawer.prototype._ensureLightbox = function () {
    if (this._lightboxEl) return this._lightboxEl;
    var self = this;
    var lb = document.createElement("div");
    lb.id = "art-lightbox-modal";
    lb.className = "art-lightbox-modal hidden";
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-modal", "true");
    lb.setAttribute("aria-label", "Artwork Full-Screen Viewer");
    lb.innerHTML = [
      '<div class="art-lightbox-backdrop" data-lb-close="1"></div>',
      '<div class="art-lightbox-frame">',
      '  <button type="button" class="art-lightbox-close" data-lb-close="1" title="Close (Esc)" aria-label="Close">&times;</button>',
      '  <button type="button" id="lb-btn-prev" class="art-lightbox-nav art-lightbox-prev" title="Previous (&larr;)" aria-label="Previous">&#8249;</button>',
      '  <div class="art-lightbox-img-stage">',
      '    <img id="lb-img" class="art-lightbox-img" src="" alt="" />',
      '  </div>',
      '  <button type="button" id="lb-btn-next" class="art-lightbox-nav art-lightbox-next" title="Next (&rarr;)" aria-label="Next">&#8250;</button>',
      '  <div class="art-lightbox-footer">',
      '    <div>',
      '      <div id="lb-title" class="art-lightbox-title"></div>',
      '      <div id="lb-artist" class="art-lightbox-artist"></div>',
      '    </div>',
      '    <div id="lb-counter" class="art-lightbox-counter"></div>',
      '  </div>',
      '</div>'
    ].join("");
    document.body.appendChild(lb);
    this._lightboxEl = lb;

    var closeEls = lb.querySelectorAll("[data-lb-close]");
    for (var i = 0; i < closeEls.length; i++) {
      closeEls[i].addEventListener("click", function () { self._closeLightbox(); });
    }
    var prevBtn = document.getElementById("lb-btn-prev");
    var nextBtn = document.getElementById("lb-btn-next");
    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        self._setActiveArtIndex((self._artIndex - 1 + self._currentArtList.length) % self._currentArtList.length);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        self._setActiveArtIndex((self._artIndex + 1) % self._currentArtList.length);
      });
    }

    document.addEventListener("keydown", function (e) {
      if (!self._lightboxEl || self._lightboxEl.classList.contains("hidden")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        self._closeLightbox();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (self._currentArtList.length > 1) {
          self._setActiveArtIndex((self._artIndex - 1 + self._currentArtList.length) % self._currentArtList.length);
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (self._currentArtList.length > 1) {
          self._setActiveArtIndex((self._artIndex + 1) % self._currentArtList.length);
        }
      } else if (e.code === "Space" || e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
        // Prevent background timeline/layer shortcuts while viewing full-screen artwork
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);

    return lb;
  };

  DetailDrawer.prototype._syncLightboxContent = function () {
    if (!this._currentArtList || !this._currentArtList.length) return;
    var art = this._currentArtList[this._artIndex] || this._currentArtList[0];
    var imgEl = document.getElementById("lb-img");
    var titleEl = document.getElementById("lb-title");
    var artistEl = document.getElementById("lb-artist");
    var counterEl = document.getElementById("lb-counter");
    var prevBtn = document.getElementById("lb-btn-prev");
    var nextBtn = document.getElementById("lb-btn-next");
    if (imgEl) { imgEl.src = art.src; imgEl.alt = art.title; }
    if (titleEl) titleEl.textContent = art.title;
    if (artistEl) artistEl.textContent = art.artist + (this._lightboxPlaceName ? (" • " + this._lightboxPlaceName) : "");
    if (counterEl) counterEl.textContent = this._currentArtList.length > 1 ? ((this._artIndex + 1) + " / " + this._currentArtList.length) : "";
    var showNav = this._currentArtList.length > 1;
    if (prevBtn) prevBtn.style.display = showNav ? "" : "none";
    if (nextBtn) nextBtn.style.display = showNav ? "" : "none";
  };

  DetailDrawer.prototype._openLightbox = function (placeName) {
    if (!this._currentArtList || !this._currentArtList.length) return;
    this._lightboxPlaceName = placeName || "";
    var lb = this._ensureLightbox();
    this._syncLightboxContent();
    lb.classList.remove("hidden");
  };

  DetailDrawer.prototype._closeLightbox = function () {
    if (this._lightboxEl) {
      this._lightboxEl.classList.add("hidden");
    }
  };

  window.OdysseyAtlas.DetailDrawer = DetailDrawer;
})();
