/* ==========================================================================
   THE ODYSSEY INTERACTIVE ATLAS — APPLICATION ENTRY POINT (app.js)
   Initializes DataLoader, AtlasState, MapView, LayerControls, TimelineBar,
   and DetailDrawer.
   ========================================================================== */

(function () {
  window.OdysseyAtlas = window.OdysseyAtlas || {};

  var toastTimer = null;
  window.OdysseyAtlas.showToast = function (msg, durationMs) {
    var el = document.getElementById("atlas-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.add("hidden");
    }, durationMs || 2800);
  };

  document.addEventListener("DOMContentLoaded", function () {
    var stateStore = new window.OdysseyAtlas.AtlasState();
    var dataLoader = new window.OdysseyAtlas.DataLoader();

    dataLoader.loadAll().then(function () {
      var mapView = new window.OdysseyAtlas.MapView("map-canvas", dataLoader, stateStore);
      var layerControls = new window.OdysseyAtlas.LayerControls(stateStore, dataLoader, mapView);
      var timelineBar = new window.OdysseyAtlas.TimelineBar("timeline-bar", stateStore, dataLoader, mapView);
      var detailDrawer = new window.OdysseyAtlas.DetailDrawer("detail-drawer", stateStore, dataLoader, mapView);

      window.OdysseyAtlas.instance = {
        state: stateStore,
        data: dataLoader,
        mapView: mapView,
        layerControls: layerControls,
        timelineBar: timelineBar,
        detailDrawer: detailDrawer
      };

      // If URL hash specified a selectedLocationId on startup, fly to it
      var initLoc = stateStore.get().selectedLocationId;
      if (initLoc !== null) {
        mapView.flyToLocation(initLoc, { animate: false });
      }
    }).catch(function (err) {
      console.error("Failed to initialize Odyssey Interactive Atlas:", err);
      window.OdysseyAtlas.showToast("Error loading atlas datasets: " + err.message, 6000);
    });
  });
})();
