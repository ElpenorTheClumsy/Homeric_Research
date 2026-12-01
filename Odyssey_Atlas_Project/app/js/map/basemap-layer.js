/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — TOLKIEN PHYSICAL-FANTASY BASEMAP LAYER
   (app/js/map/basemap-layer.js)
   Renders 1:10m Natural Earth Mediterranean coastlines (with seamless SVG
   gradient fade mask — zero box cuts), sage-green lowlands, nested topographic
   elevation contours, turquoise coastal shelves, smooth open-curve River
   Oceanus, hand-drawn Tolkien mountain ridges & sacred forests, and Cosmic
   chthonic continents.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  var SVG_NS = "http://www.w3.org/2000/svg";

  function ringToPathD(ring, mapEngine) {
    var parts = [];
    for (var i = 0; i < ring.length; i++) {
      var pt = mapEngine.lonLatToSvg(ring[i][0], ring[i][1]);
      parts.push((i === 0 ? "M " : "L ") + pt.x.toFixed(2) + " " + pt.y.toFixed(2));
    }
    return parts.join(" ") + " Z";
  }

  function lineToPathD(coords, mapEngine) {
    var parts = [];
    for (var i = 0; i < coords.length; i++) {
      var pt = mapEngine.lonLatToSvg(coords[i][0], coords[i][1]);
      parts.push((i === 0 ? "M " : "L ") + pt.x.toFixed(2) + " " + pt.y.toFixed(2));
    }
    return parts.join(" ");
  }

  function BasemapLayer(mapEngine, dataLoader, stateStore) {
    this.map = mapEngine;
    this.data = dataLoader;
    this.state = stateStore;

    this.basemapPane = mapEngine.panes.basemapPane;
    this.thresholdPane = mapEngine.panes.thresholdPane;

    this._featureEls = [];
    this._ghostEls = [];
    this._macroTextEls = [];
    this._renderBasemap();
    this._renderThresholds();
    this.updateVisibility(this.state.get());

    var self = this;
    this.map.on("viewupdate", function () {
      self._updateMacroTextScale();
    });
    this._updateMacroTextScale();
  }

  BasemapLayer.prototype._renderBasemap = function () {
    this.basemapPane.innerHTML = "";
    this._featureEls = [];
    this._ghostEls = [];
    this._macroTextEls = [];

    // Expanded Real & Mythological Atlas Frame Bounds (Lon -4.5..37.5, Lat 16.5..43.5)
    // Gives Real World ~45%+ of the frame width, keeps Myth World cohesive on the left,
    // and frames Cosmic World generously in the bottom-right corner
    var FX = -45, FY = -435, FW = 420, FH = 270;
    var inset = window.OdysseyAtlas.COSMIC_INSET || {
      dstLonMin: 14.0, dstLonMax: 37.0, dstLatMin: 16.75, dstLatMax: 26.75
    };
    var IX = inset.dstLonMin * 10.0;
    var IY = -inset.dstLatMax * 10.0;
    var IW = (inset.dstLonMax - inset.dstLonMin) * 10.0;
    var IH = (inset.dstLatMax - inset.dstLatMin) * 10.0;

    var mythIslands = window.OdysseyAtlas.MYTH_ISLANDS || [];

    var mythClipDefs = mythIslands.map(function (isl) {
      var cx = (isl.x0 * 10.0).toFixed(2);
      var cy = (-isl.y1 * 10.0).toFixed(2);
      var cw = ((isl.x1 - isl.x0) * 10.0).toFixed(2);
      var ch = ((isl.y1 - isl.y0) * 10.0).toFixed(2);
      return '<clipPath id="mythClip-' + isl.id + '"><rect x="' + cx + '" y="' + cy + '" width="' + cw + '" height="' + ch + '" /></clipPath>';
    }).join("");

    // Local clipPaths & Cosmic inset Aegean-teal ocean gradient (harmonized with main atlas sea)
    var localDefs = document.createElementNS(SVG_NS, "defs");
    localDefs.innerHTML = [
      '<clipPath id="atlasFrameClip"><rect x="' + FX + '" y="' + FY + '" width="' + FW + '" height="' + FH + '" /></clipPath>',
      '<clipPath id="cosmicInsetClip"><rect x="' + IX.toFixed(2) + '" y="' + IY.toFixed(2) + '" width="' + IW.toFixed(2) + '" height="' + IH.toFixed(2) + '" /></clipPath>',
      mythClipDefs,
      '<linearGradient id="cosmicInsetAbyssGrad" x1="0%" y1="0%" x2="0%" y2="100%">',
      '  <stop offset="0%" stop-color="#113744" />',
      '  <stop offset="52%" stop-color="#0d2b37" />',
      '  <stop offset="100%" stop-color="#091e28" />',
      '</linearGradient>'
    ].join("");
    this.basemapPane.appendChild(localDefs);

    var clippedRoot = document.createElementNS(SVG_NS, "g");
    clippedRoot.setAttribute("clip-path", "url(#atlasFrameClip)");
    this.basemapPane.appendChild(clippedRoot);

    // 1. High-Resolution Painted Deep-Teal Ocean Backdrop (placed at full plate coords, clipped to expanded Real+Myth frame)
    var oceanImg = document.createElementNS(SVG_NS, "image");
    oceanImg.setAttribute("href", "assets/basemap/ocean-backdrop.png");
    oceanImg.setAttribute("x", "-280");
    oceanImg.setAttribute("y", "-450");
    oceanImg.setAttribute("width", "810");
    oceanImg.setAttribute("height", "540");
    oceanImg.setAttribute("preserveAspectRatio", "none");
    oceanImg.setAttribute("class", "basemap-relief-image");
    clippedRoot.appendChild(oceanImg);

    // 2. Subtle Antique Graticule Grid Lines (Main Real + Mythological Frame)
    var gratGroup = document.createElementNS(SVG_NS, "g");
    var lon, lat, p1, p2, line;
    for (lon = 0; lon <= 35; lon += 5) {
      p1 = this.map.lonLatToSvg(lon, 16.5);
      p2 = this.map.lonLatToSvg(lon, 43.5);
      line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", p1.x);
      line.setAttribute("y1", p1.y);
      line.setAttribute("x2", p2.x);
      line.setAttribute("y2", p2.y);
      line.setAttribute("class", "graticule-line");
      gratGroup.appendChild(line);
    }
    for (lat = 20; lat <= 40; lat += 5) {
      p1 = this.map.lonLatToSvg(-4.5, lat);
      p2 = this.map.lonLatToSvg(37.5, lat);
      line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", p1.x);
      line.setAttribute("y1", p1.y);
      line.setAttribute("x2", p2.x);
      line.setAttribute("y2", p2.y);
      line.setAttribute("class", "graticule-line");
      gratGroup.appendChild(line);
    }
    clippedRoot.appendChild(gratGroup);

    // 3. Tightly-Framed Ultra-High-Res Shaded-Relief Plates for Real World
    var reliefPlates = [
      // Real World Eastern Med (Lon 18..53, Lat 24..45 — 140 px/deg REAL z=8 SRTM DEM!)
      { href: "assets/basemap/relief-real.png",   world: "Real", x: 180, y: -450, w: 350, h: 210 },
      // Ultra-High-Res Ithaca & Ionian Detail Inset (Lon 20.0..21.4, Lat 37.7..39.1 — 1142 px/deg REAL z=12 SRTM!)
      { href: "assets/basemap/relief-ithaca.png", world: "Real", x: 200, y: -391, w: 14,  h: 14  }
    ];
    for (var rp = 0; rp < reliefPlates.length; rp++) {
      var plate = reliefPlates[rp];
      var img = document.createElementNS(SVG_NS, "image");
      img.setAttribute("href", plate.href);
      img.setAttribute("x", String(plate.x));
      img.setAttribute("y", String(plate.y));
      img.setAttribute("width", String(plate.w));
      img.setAttribute("height", String(plate.h));
      img.setAttribute("preserveAspectRatio", "none");
      img.setAttribute("class", "basemap-relief-image");
      clippedRoot.appendChild(img);
      this._featureEls.push({ el: img, props: { world: plate.world, featureType: "relief-plate" } });
    }

    // 3a. Mythological World Relief Plate with per-island spread & balanced scaling
    var mythReliefGroup = document.createElementNS(SVG_NS, "g");
    mythReliefGroup.setAttribute("class", "basemap-relief-image");
    for (var mi = 0; mi < mythIslands.length; mi++) {
      var isl = mythIslands[mi];
      var pivX = isl.px * 10.0;
      var pivY = -isl.py * 10.0;
      var dstX = isl.destLon * 10.0;
      var dstY = -isl.destLat * 10.0;
      var islG = document.createElementNS(SVG_NS, "g");
      islG.setAttribute(
        "transform",
        "translate(" + dstX.toFixed(2) + "," + dstY.toFixed(2) + ") scale(" + isl.s + ") translate(" + (-pivX).toFixed(2) + "," + (-pivY).toFixed(2) + ")"
      );
      var islImg = document.createElementNS(SVG_NS, "image");
      islImg.setAttribute("href", "assets/basemap/relief-myth.png");
      islImg.setAttribute("x", "-120");
      islImg.setAttribute("y", "-430");
      islImg.setAttribute("width", "320");
      islImg.setAttribute("height", "200");
      islImg.setAttribute("preserveAspectRatio", "none");
      islImg.setAttribute("clip-path", "url(#mythClip-" + isl.id + ")");
      islG.appendChild(islImg);
      mythReliefGroup.appendChild(islG);
    }
    clippedRoot.appendChild(mythReliefGroup);
    this._featureEls.push({ el: mythReliefGroup, props: { world: "Mythological", featureType: "relief-plate" } });

    // 3b. Dynamic High-Zoom HD DEM Relief Tile Container (visibility owned exclusively by HighZoomReliefLayer)
    this.hdReliefGroup = document.createElementNS(SVG_NS, "g");
    this.hdReliefGroup.setAttribute("class", "pane-hd-relief");
    this.hdReliefGroup.style.display = "none";
    clippedRoot.appendChild(this.hdReliefGroup);

    // 3c. Framed Cosmic World & Underworld Inset Box (Bottom-Right Corner beneath Egypt/Libya)
    var cosmicInsetGroup = document.createElementNS(SVG_NS, "g");
    cosmicInsetGroup.setAttribute("class", "cosmic-inset-container");
    clippedRoot.appendChild(cosmicInsetGroup);
    this._featureEls.push({ el: cosmicInsetGroup, props: { world: "Cosmic", featureType: "cosmic-inset-box" } });

    // Drop shadow backing behind inset box
    var insetShadow = document.createElementNS(SVG_NS, "rect");
    insetShadow.setAttribute("x", (IX - 2.0).toFixed(2));
    insetShadow.setAttribute("y", (IY - 2.0).toFixed(2));
    insetShadow.setAttribute("width", (IW + 5.5).toFixed(2));
    insetShadow.setAttribute("height", (IH + 5.5).toFixed(2));
    insetShadow.setAttribute("rx", "2");
    insetShadow.setAttribute("class", "cosmic-inset-shadow");
    cosmicInsetGroup.appendChild(insetShadow);

    // Clipped interior of the Cosmic Inset Box
    var cosmicInsetInterior = document.createElementNS(SVG_NS, "g");
    cosmicInsetInterior.setAttribute("clip-path", "url(#cosmicInsetClip)");
    cosmicInsetGroup.appendChild(cosmicInsetInterior);

    var insetBg = document.createElementNS(SVG_NS, "rect");
    insetBg.setAttribute("x", IX.toFixed(2));
    insetBg.setAttribute("y", IY.toFixed(2));
    insetBg.setAttribute("width", IW.toFixed(2));
    insetBg.setAttribute("height", IH.toFixed(2));
    insetBg.setAttribute("fill", "url(#cosmicInsetAbyssGrad)");
    cosmicInsetInterior.appendChild(insetBg);

    // Cosmic Relief Plate scaled cleanly inside the inset box (styled to harmonize with Real & Myth relief)
    var cosmicImg = document.createElementNS(SVG_NS, "image");
    cosmicImg.setAttribute("href", "assets/basemap/relief-cosmic.png");
    cosmicImg.setAttribute("x", IX.toFixed(2));
    cosmicImg.setAttribute("y", IY.toFixed(2));
    cosmicImg.setAttribute("width", IW.toFixed(2));
    cosmicImg.setAttribute("height", IH.toFixed(2));
    cosmicImg.setAttribute("preserveAspectRatio", "none");
    cosmicImg.setAttribute("class", "basemap-relief-image cosmic-relief-harmonized");
    cosmicInsetInterior.appendChild(cosmicImg);

    // River Oceanus container sits inside the Cosmic Inset clip
    var oceanusGroup = document.createElementNS(SVG_NS, "g");
    cosmicInsetInterior.appendChild(oceanusGroup);

    // Antique Double-Ruled Cosmic Inset Border Frame + Corner Accents + Cartouche Title
    var insetOuterFrame = document.createElementNS(SVG_NS, "rect");
    insetOuterFrame.setAttribute("x", (IX - 1.8).toFixed(2));
    insetOuterFrame.setAttribute("y", (IY - 1.8).toFixed(2));
    insetOuterFrame.setAttribute("width", (IW + 3.6).toFixed(2));
    insetOuterFrame.setAttribute("height", (IH + 3.6).toFixed(2));
    insetOuterFrame.setAttribute("class", "cosmic-inset-frame-outer");
    cosmicInsetGroup.appendChild(insetOuterFrame);

    var insetInnerFrame = document.createElementNS(SVG_NS, "rect");
    insetInnerFrame.setAttribute("x", IX.toFixed(2));
    insetInnerFrame.setAttribute("y", IY.toFixed(2));
    insetInnerFrame.setAttribute("width", IW.toFixed(2));
    insetInnerFrame.setAttribute("height", IH.toFixed(2));
    insetInnerFrame.setAttribute("class", "cosmic-inset-frame-inner");
    cosmicInsetGroup.appendChild(insetInnerFrame);

    // Realm Watermark Title inside Cosmic Inset — placed in pin-free lower-left open sea (clear of Oceanus!)
    var insetTitle = document.createElementNS(SVG_NS, "text");
    insetTitle.setAttribute("x", (IX + IW * 0.31).toFixed(2));
    insetTitle.setAttribute("y", (IY + IH - 16.0).toFixed(2));
    insetTitle.setAttribute("font-size", "9.2");
    insetTitle.setAttribute("class", "realm-watermark watermark-cosmic");
    insetTitle.textContent = "COSMIC WORLD";
    cosmicInsetGroup.appendChild(insetTitle);
    this._macroTextEls.push({ el: insetTitle, baseSize: 9.2, maxZoom: 9.5 });

    // 4. Vector Accents & Terrain Flourishes
    var realFadedGroup = document.createElementNS(SVG_NS, "g");
    realFadedGroup.setAttribute("mask", "url(#realWorldFadeMask)");
    var islandStrokeGroup = document.createElementNS(SVG_NS, "g");
    var terrainGroup = document.createElementNS(SVG_NS, "g");

    clippedRoot.appendChild(realFadedGroup);
    clippedRoot.appendChild(islandStrokeGroup);
    clippedRoot.appendChild(terrainGroup);

    var features = (this.data.basemap && this.data.basemap.features) ? this.data.basemap.features : [];
    for (var i = 0; i < features.length; i++) {
      var f = features[i];
      var props = f.properties || {};
      var geom = f.geometry;
      if (!geom || !geom.coordinates) continue;

      // Open-curve River Oceanus LineString
      if (props.featureType === "oceanus-stream" && geom.type === "LineString") {
        var lineD = lineToPathD(geom.coordinates, this.map);
        var riverGlow = document.createElementNS(SVG_NS, "path");
        riverGlow.setAttribute("d", lineD);
        riverGlow.setAttribute("class", "basemap-oceanus-glow");
        oceanusGroup.appendChild(riverGlow);
        this._featureEls.push({ el: riverGlow, props: props });

        var riverCurrent = document.createElementNS(SVG_NS, "path");
        riverCurrent.setAttribute("d", lineD);
        riverCurrent.setAttribute("class", "basemap-oceanus-current");
        oceanusGroup.appendChild(riverCurrent);
        this._featureEls.push({ el: riverCurrent, props: props });
        continue;
      }

      if (geom.type !== "Polygon" || !geom.coordinates[0]) continue;
      // Skip flat topo-contour polygons (replaced by true 3D painted hillshade relief plates)
      if (props.featureType === "topo-contour" || props.featureType === "cosmic-topo-contour") continue;

      // Skip vector shoreline strokes for real-coastline & mythic-island (high-res real-DEM relief plates carry razor-sharp ink shorelines!)
      if (props.featureType === "real-coastline" || props.featureType === "mythic-island") continue;

      var dStr = ringToPathD(geom.coordinates[0], this.map);
      var isFadedRealContinent = (props.featureType === "real-coastline" && (props.id || "").indexOf("ne10m-real-") === 0);
      var targetGroup = (props.featureType === "cosmic-island")
        ? cosmicInsetInterior
        : (isFadedRealContinent ? realFadedGroup : islandStrokeGroup);

      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", dStr);
      path.setAttribute("data-world", props.world || "Real");
      path.setAttribute("data-ftype", props.featureType || "");

      var cls = "basemap-real-coastline";
      if (props.featureType === "cosmic-island") {
        cls = "basemap-cosmic-island basemap-cosmic-land-" + (props.darknessLevel || 2);
        if (props.role === "elysium") cls += " basemap-cosmic-elysium";
      } else if (props.featureType === "mythic-island") {
        cls = "basemap-mythic-island";
        if (props.role === "hub") cls += " basemap-mythic-hub";
        if (props.role === "liminal") cls += " basemap-mythic-liminal";
      } else if (props.featureType === "modern-ghost-coastline") {
        cls = "basemap-modern-ghost";
        this._ghostEls.push(path);
      } else if (props.region === "Hybrid Anchor") {
        cls = "basemap-hybrid-anchor";
      }
      path.setAttribute("class", cls);
      targetGroup.appendChild(path);
      this._featureEls.push({ el: path, props: props });
    }

    // 5. Subtle Sea Details & Engraved Compass Rose
    this._renderTerrainFlourishes(terrainGroup);
    this._renderCompassRose(clippedRoot);

    // 6. Realm Watermark Titles — positioned in open, pin-free sea zones with generous border margins
    var watermarks = [
      { text: "REAL WORLD",         lon: 28.8,  lat: 33.4, cls: "watermark-human",  world: "Real",         size: 10.0 },
      { text: "MYTHOLOGICAL WORLD", lon: 9.5,   lat: 41.2, cls: "watermark-wonder", world: "Mythological", size: 9.6 }
    ];
    for (var w = 0; w < watermarks.length; w++) {
      var wm = watermarks[w];
      var wPt = this.map.lonLatToSvg(wm.lon, wm.lat);
      var txt = document.createElementNS(SVG_NS, "text");
      txt.setAttribute("x", wPt.x);
      txt.setAttribute("y", wPt.y);
      txt.setAttribute("font-size", wm.size);
      txt.setAttribute("class", "realm-watermark " + wm.cls);
      txt.textContent = wm.text;
      clippedRoot.appendChild(txt);
      this._featureEls.push({ el: txt, props: { world: wm.world, featureType: "watermark" } });
      this._macroTextEls.push({ el: txt, baseSize: wm.size, maxZoom: 7.2 });
    }

    // 7. Sleek Defined Antique Atlas Frame Border (World-Edge Boundary You Zoom Inside Of)
    this._renderMapFrameBorder(FX, FY, FW, FH);
  };

  BasemapLayer.prototype._renderCompassRose = function (parent) {
    // Centered cleanly in the bottom-left open sea with balanced margins on all sides
    var pt = this.map.lonLatToSvg(0.4, 21.4);
    var g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("transform", "translate(" + pt.x.toFixed(1) + "," + pt.y.toFixed(1) + ") scale(0.80)");
    g.setAttribute("class", "atlas-compass-rose");
    g.innerHTML = [
      '<circle cx="0" cy="0" r="24" class="compass-ring-outer" />',
      '<circle cx="0" cy="0" r="18" class="compass-ring-inner" />',
      '<polygon points="0,-29 4.5,-5 0,-8 -4.5,-5" class="compass-needle-n" />',
      '<polygon points="0,29 4.5,5 0,8 -4.5,5" class="compass-needle-s" />',
      '<polygon points="29,0 5,4.5 8,0 5,-4.5" class="compass-needle-s" />',
      '<polygon points="-29,0 -5,4.5 -8,0 -5,-4.5" class="compass-needle-s" />',
      '<polygon points="17,-17 3,-1 1,-3" class="compass-needle-minor" />',
      '<polygon points="-17,-17 -3,-1 -1,-3" class="compass-needle-minor" />',
      '<polygon points="17,17 3,1 1,3" class="compass-needle-minor" />',
      '<polygon points="-17,17 -3,1 -1,3" class="compass-needle-minor" />',
      '<circle cx="0" cy="0" r="3.2" class="compass-hub" />',
      '<text x="0" y="-33" class="compass-cardinal">N</text>',
      '<text x="0" y="40" class="compass-cardinal">S</text>',
      '<text x="35" y="3.5" class="compass-cardinal">E</text>',
      '<text x="-35" y="3.5" class="compass-cardinal">W</text>'
    ].join("");
    parent.appendChild(g);
  };

  BasemapLayer.prototype._renderMapFrameBorder = function (x, y, w, h) {
    var frameG = document.createElementNS(SVG_NS, "g");
    frameG.setAttribute("class", "atlas-world-frame");

    var band = 6.5; // Neatline degree-graduation border thickness (in SVG world units)
    var ox = x - band, oy = y - band, ow = w + band * 2, oh = h + band * 2;

    // 1. Dark-bronze backing band around the map edge (never covers any interior map area!)
    var bandPath = document.createElementNS(SVG_NS, "path");
    bandPath.setAttribute("fill-rule", "evenodd");
    bandPath.setAttribute("d",
      "M " + ox + " " + oy + " H " + (ox + ow) + " V " + (oy + oh) + " H " + ox + " Z " +
      "M " + x + " " + y + " H " + (x + w) + " V " + (y + h) + " H " + x + " Z"
    );
    bandPath.setAttribute("class", "atlas-frame-band");
    frameG.appendChild(bandPath);

    // 2. Classic Cartographic Alternating Degree Graduation Bars (every 5° Lon & 5° Lat)
    var step = 50; // 5 degrees = 50 SVG units
    var idx = 0;
    for (var gx = x; gx < x + w; gx += step) {
      var segW = Math.min(step, x + w - gx);
      var isGold = (idx % 2 === 0);
      var topBar = document.createElementNS(SVG_NS, "rect");
      topBar.setAttribute("x", String(gx));
      topBar.setAttribute("y", String(y - band + 1.5));
      topBar.setAttribute("width", String(segW));
      topBar.setAttribute("height", String(band - 3.0));
      topBar.setAttribute("class", isGold ? "atlas-frame-bar-gold" : "atlas-frame-bar-dark");
      frameG.appendChild(topBar);

      var botBar = document.createElementNS(SVG_NS, "rect");
      botBar.setAttribute("x", String(gx));
      botBar.setAttribute("y", String(y + h + 1.5));
      botBar.setAttribute("width", String(segW));
      botBar.setAttribute("height", String(band - 3.0));
      botBar.setAttribute("class", isGold ? "atlas-frame-bar-gold" : "atlas-frame-bar-dark");
      frameG.appendChild(botBar);
      idx++;
    }
    idx = 0;
    for (var gy = y; gy < y + h; gy += step) {
      var segH = Math.min(step, y + h - gy);
      var isGoldV = (idx % 2 === 0);
      var leftBar = document.createElementNS(SVG_NS, "rect");
      leftBar.setAttribute("x", String(x - band + 1.5));
      leftBar.setAttribute("y", String(gy));
      leftBar.setAttribute("width", String(band - 3.0));
      leftBar.setAttribute("height", String(segH));
      leftBar.setAttribute("class", isGoldV ? "atlas-frame-bar-gold" : "atlas-frame-bar-dark");
      frameG.appendChild(leftBar);

      var rightBar = document.createElementNS(SVG_NS, "rect");
      rightBar.setAttribute("x", String(x + w + 1.5));
      rightBar.setAttribute("y", String(gy));
      rightBar.setAttribute("width", String(band - 3.0));
      rightBar.setAttribute("height", String(segH));
      rightBar.setAttribute("class", isGoldV ? "atlas-frame-bar-gold" : "atlas-frame-bar-dark");
      frameG.appendChild(rightBar);
      idx++;
    }

    // 3. Triple-Ruled Antique Gold & Dark-Bronze Framing Lines
    var outerRim = document.createElementNS(SVG_NS, "rect");
    outerRim.setAttribute("x", String(ox - 1.5));
    outerRim.setAttribute("y", String(oy - 1.5));
    outerRim.setAttribute("width", String(ow + 3.0));
    outerRim.setAttribute("height", String(oh + 3.0));
    outerRim.setAttribute("class", "atlas-frame-outer");
    frameG.appendChild(outerRim);

    var midRim = document.createElementNS(SVG_NS, "rect");
    midRim.setAttribute("x", String(ox));
    midRim.setAttribute("y", String(oy));
    midRim.setAttribute("width", String(ow));
    midRim.setAttribute("height", String(oh));
    midRim.setAttribute("class", "atlas-frame-inner");
    frameG.appendChild(midRim);

    var innerRim = document.createElementNS(SVG_NS, "rect");
    innerRim.setAttribute("x", String(x));
    innerRim.setAttribute("y", String(y));
    innerRim.setAttribute("width", String(w));
    innerRim.setAttribute("height", String(h));
    innerRim.setAttribute("class", "atlas-frame-inner");
    frameG.appendChild(innerRim);

    // 4. Ornate Corner Filigree Medallions
    var corners = [
      [x - band * 0.5,     y - band * 0.5],
      [x + w + band * 0.5, y - band * 0.5],
      [x - band * 0.5,     y + h + band * 0.5],
      [x + w + band * 0.5, y + h + band * 0.5]
    ];
    for (var c = 0; c < corners.length; c++) {
      var cx = corners[c][0], cy = corners[c][1];
      var med = document.createElementNS(SVG_NS, "g");
      med.setAttribute("transform", "translate(" + cx + "," + cy + ")");
      med.innerHTML = [
        '<rect x="-5.5" y="-5.5" width="11" height="11" class="atlas-frame-corner-box" />',
        '<polygon points="0,-4.4 1.3,-1.3 4.4,0 1.3,1.3 0,4.4 -1.3,1.3 -4.4,0 -1.3,-1.3" class="atlas-frame-stud" />',
        '<circle cx="0" cy="0" r="1.2" fill="#24190d" />'
      ].join("");
      frameG.appendChild(med);
    }

    this.basemapPane.appendChild(frameG);
  };

  BasemapLayer.prototype._renderTerrainFlourishes = function (terrainGroup) {
    // Charybdis Whirlpool Vortex (smooth dual-arm logarithmic spiral centered in the strait channel)
    var chRaw = window.OdysseyAtlas.transformMythPoint
      ? (window.OdysseyAtlas.transformMythPoint(8.16, 28.84) || [8.16, 28.84])
      : [8.16, 28.84];
    var chPt = this.map.lonLatToSvg(chRaw[0], chRaw[1]);
    var whirlG = document.createElementNS(SVG_NS, "g");
    whirlG.setAttribute("transform", "translate(" + chPt.x.toFixed(2) + "," + chPt.y.toFixed(2) + ")");
    whirlG.innerHTML = [
      '<circle cx="0" cy="0" r="3.4" fill="rgba(6, 24, 38, 0.42)" />',
      '<path d="M 3.2,0 C 3.2,1.9 1.6,3.1 -0.2,2.9 C -1.9,2.7 -2.8,1.2 -2.4,-0.5 C -2.0,-1.8 -0.6,-2.3 0.6,-1.8 C 1.5,-1.4 1.8,-0.3 1.2,0.5 C 0.7,1.1 -0.2,1.1 -0.6,0.5 C -0.9,0.0 -0.5,-0.6 0.1,-0.5" class="terrain-whirlpool-spiral"/>',
      '<path d="M -3.2,0 C -3.2,-1.9 -1.6,-3.1 0.2,-2.9 C 1.9,-2.7 2.8,-1.2 2.4,0.5 C 2.0,1.8 0.6,2.3 -0.6,1.8 C -1.5,1.4 -1.8,0.3 -1.2,-0.5" class="terrain-whirlpool-spiral" opacity="0.68"/>',
      '<circle cx="0" cy="0" r="0.6" fill="#061420" />'
    ].join("");
    terrainGroup.appendChild(whirlG);
    this._featureEls.push({ el: whirlG, props: { world: "Mythological", featureType: "terrain" } });
  };

  BasemapLayer.prototype._renderThresholds = function () {
    this.thresholdPane.innerHTML = "";

    // 1. Cape Malea Fracture Arc (36.456N, 23.200E)
    var maleaArc = document.createElementNS(SVG_NS, "path");
    var m1 = this.map.lonLatToSvg(21.4, 35.1);
    var m2 = this.map.lonLatToSvg(22.5, 36.2);
    var m3 = this.map.lonLatToSvg(23.8, 36.9);
    maleaArc.setAttribute("d", "M " + m1.x + " " + m1.y + " Q " + m2.x + " " + m2.y + " " + m3.x + " " + m3.y);
    maleaArc.setAttribute("class", "threshold-malea-arc");
    this.thresholdPane.appendChild(maleaArc);

    var maleaLblPt = this.map.lonLatToSvg(21.55, 34.95);
    var maleaLbl = document.createElementNS(SVG_NS, "text");
    maleaLbl.setAttribute("x", maleaLblPt.x);
    maleaLbl.setAttribute("y", maleaLblPt.y);
    maleaLbl.setAttribute("class", "threshold-label");
    maleaLbl.textContent = "MALEA THRESHOLD";
    this.thresholdPane.appendChild(maleaLbl);

    // 2. Scheria Liminal Bridge Halo (follows Scheria transform)
    var schRaw = window.OdysseyAtlas.transformMythPoint
      ? (window.OdysseyAtlas.transformMythPoint(17.0, 35.15) || [17.0, 35.15])
      : [17.0, 35.15];
    var schPt = this.map.lonLatToSvg(schRaw[0], schRaw[1]);
    var schHalo = document.createElementNS(SVG_NS, "circle");
    schHalo.setAttribute("cx", schPt.x);
    schHalo.setAttribute("cy", schPt.y);
    schHalo.setAttribute("r", "12.5");
    schHalo.setAttribute("fill", "url(#scheriaHaloGrad)");
    schHalo.setAttribute("class", "threshold-scheria-halo");
    this.thresholdPane.appendChild(schHalo);

    var schLbl = document.createElementNS(SVG_NS, "text");
    schLbl.setAttribute("x", schPt.x);
    schLbl.setAttribute("y", schPt.y + 15.5);
    schLbl.setAttribute("class", "threshold-label");
    schLbl.textContent = "LIMINAL BRIDGE";
    this.thresholdPane.appendChild(schLbl);

    // 3. Aeaea Crossroads Compass Rose Halo (follows Aeaea transform)
    var aeaRaw = window.OdysseyAtlas.transformMythPoint
      ? (window.OdysseyAtlas.transformMythPoint(10.0, 32.0) || [10.0, 32.0])
      : [10.0, 32.0];
    var aeaPt = this.map.lonLatToSvg(aeaRaw[0], aeaRaw[1]);
    var aeaHalo = document.createElementNS(SVG_NS, "circle");
    aeaHalo.setAttribute("cx", aeaPt.x);
    aeaHalo.setAttribute("cy", aeaPt.y);
    aeaHalo.setAttribute("r", "16.5");
    aeaHalo.setAttribute("fill", "url(#aeaeaHubGrad)");
    aeaHalo.setAttribute("class", "threshold-aeaea-rose");
    this.thresholdPane.appendChild(aeaHalo);

    // Relocated cleanly into open water north of Aeaea
    var aeaLblPt = this.map.lonLatToSvg(aeaRaw[0], aeaRaw[1] + 2.35);
    var aeaLbl = document.createElementNS(SVG_NS, "text");
    aeaLbl.setAttribute("x", aeaLblPt.x);
    aeaLbl.setAttribute("y", aeaLblPt.y);
    aeaLbl.setAttribute("class", "threshold-label");
    aeaLbl.textContent = "MYTHIC CROSSROADS";
    this.thresholdPane.appendChild(aeaLbl);

    // 4. River Oceanus Cosmic Boundary Inscription (compact label inside the Cosmic Inset Box)
    var ocRaw = window.OdysseyAtlas.projectToCosmicInset
      ? window.OdysseyAtlas.projectToCosmicInset(14.0, 12.6)
      : [14.0, 12.6];
    var ocPt = this.map.lonLatToSvg(ocRaw[0], ocRaw[1]);
    var ocLbl = document.createElementNS(SVG_NS, "text");
    ocLbl.setAttribute("x", ocPt.x);
    ocLbl.setAttribute("y", ocPt.y);
    ocLbl.setAttribute("class", "threshold-label threshold-label-light");
    ocLbl.textContent = "RIVER OCEANUS";
    this.thresholdPane.appendChild(ocLbl);

    this._macroTextEls.push(
      { el: maleaLbl, baseSize: 2.9, maxZoom: 6.5 },
      { el: schLbl,   baseSize: 2.9, maxZoom: 6.2 },
      { el: aeaLbl,   baseSize: 2.9, maxZoom: 6.2 },
      { el: ocLbl,    baseSize: 2.1, maxZoom: 10.5 }
    );
  };

  BasemapLayer.prototype._updateMacroTextScale = function () {
    var z = this.map.zoom;
    var scale = this.map.getPixelsPerDegree(z) / 10.0;
    for (var i = 0; i < this._macroTextEls.length; i++) {
      var item = this._macroTextEls[i];
      if (!item.isGroup) {
        var invFont = (item.baseSize * 1.45) / Math.max(1.2, Math.pow(scale, 0.72));
        item.el.setAttribute("font-size", invFont.toFixed(2));
      }
      item.el.style.display = (z > item.maxZoom) ? "none" : "";
    }
  };

  BasemapLayer.prototype.updateVisibility = function (state) {
    var showBasemap = state.layerVisibility.basemap;
    var showGhost = state.layerVisibility.modernGhost;
    var activeWorlds = state.activeWorlds;

    this.basemapPane.style.display = showBasemap ? "" : "none";
    this.thresholdPane.style.display = state.showThresholds ? "" : "none";

    for (var i = 0; i < this._featureEls.length; i++) {
      var item = this._featureEls[i];
      var ftype = item.props.featureType;
      if (ftype === "modern-ghost-coastline") {
        item.el.style.display = showGhost ? "" : "none";
      } else {
        var w = item.props.world || "Real";
        var visible = activeWorlds.indexOf(w) >= 0;
        if (!visible && item.props.region === "Hybrid Anchor" && activeWorlds.indexOf("Real") >= 0) {
          visible = true;
        }
        item.el.style.display = "";
        item.el.style.opacity = visible ? "" : "0.09";
      }
    }
  };

  window.OdysseyAtlas.BasemapLayer = BasemapLayer;
})();
