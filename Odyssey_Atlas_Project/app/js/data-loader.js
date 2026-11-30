/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — DATA LOADER & INDEXER (data-loader.js)
   Loads GeoJSON/JSON via window.__ATLAS_DATA__ (zero-CORS file:// bundle) or
   fetch() over HTTP, and constructs O(1) lookup tables for runtime views.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  function DataLoader() {
    this.locations = null;
    this.routes = null;
    this.timeline = null;
    this.passages = null;
    this.basemap = null;

    this.locationById = {};
    this.clusterMembers = {};
    this.routeBySegmentId = {};
    this.bookByNumber = {};
    this.phaseByNumber = {};
  }

  DataLoader.prototype.loadAll = function () {
    var self = this;
    if (window.__ATLAS_DATA__ && window.__ATLAS_DATA__.locations) {
      this._ingest(window.__ATLAS_DATA__);
      return Promise.resolve(this);
    }
    return Promise.all([
      fetch("data/locations.geojson").then(function (r) { return r.json(); }),
      fetch("data/routes.geojson").then(function (r) { return r.json(); }),
      fetch("data/timeline.json").then(function (r) { return r.json(); }),
      fetch("data/passages.json").then(function (r) { return r.json(); }),
      fetch("data/basemap.geojson").then(function (r) { return r.json(); })
    ]).then(function (res) {
      self._ingest({
        locations: res[0],
        routes: res[1],
        timeline: res[2],
        passages: res[3],
        basemap: res[4]
      });
      return self;
    });
  };

  DataLoader.prototype._ingest = function (bundle) {
    this.locations = bundle.locations;
    this.routes = bundle.routes;
    this.timeline = bundle.timeline;
    this.passages = bundle.passages;
    this.basemap = bundle.basemap;

    var i, feat, props, cid;
    var locFeatures = this.locations.features || [];
    for (i = 0; i < locFeatures.length; i++) {
      feat = locFeatures[i];
      props = feat.properties;
      this.locationById[props.id] = feat;
      cid = props.clusterGroupId;
      if (cid && !props.isRevisitAlias && feat.geometry) {
        if (!this.clusterMembers[cid]) this.clusterMembers[cid] = [];
        this.clusterMembers[cid].push(feat);
      }
    }

    var routeFeatures = this.routes.features || [];
    for (i = 0; i < routeFeatures.length; i++) {
      feat = routeFeatures[i];
      this.routeBySegmentId[feat.properties.segmentId] = feat;
    }

    var nBooks = this.timeline.narrativeBooks || [];
    for (i = 0; i < nBooks.length; i++) {
      this.bookByNumber[nBooks[i].book] = nBooks[i];
    }

    var cPhases = this.timeline.chronologicalPhases || [];
    for (i = 0; i < cPhases.length; i++) {
      this.phaseByNumber[cPhases[i].phase] = cPhases[i];
    }
  };

  DataLoader.prototype.getLocation = function (id) {
    return this.locationById[id] || null;
  };

  DataLoader.prototype.getRoute = function (segmentId) {
    return this.routeBySegmentId[segmentId] || null;
  };

  DataLoader.prototype.getPassage = function (citationKey) {
    return this.passages[citationKey] || null;
  };

  window.OdysseyAtlas.DataLoader = DataLoader;
})();
