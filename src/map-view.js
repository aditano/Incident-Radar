import L from "leaflet";
import "leaflet.markercluster";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";

const CATEGORY_COLORS = {
  police: "#3b82f6",
  fire: "#ef4444",
  ems: "#22c55e",
  other: "#f59e0b",
};

/**
 * @param {import('./types.js').Category} category
 */
function markerHtml(category) {
  const color = CATEGORY_COLORS[category] || CATEGORY_COLORS.other;
  return `<span class="ir-marker" style="--ir-color:${color}" title="${category}"></span>`;
}

export class MapView {
  /**
   * @param {HTMLElement} el
   * @param {{ onSelect: (id: string) => void }} handlers
   */
  constructor(el, handlers) {
    this.onSelect = handlers.onSelect;
    this.map = L.map(el, {
      zoomControl: true,
      attributionControl: true,
    }).setView([39.5, -98], 4);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(this.map);

    this.cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 50,
      spiderfyOnMaxZoom: true,
    });
    this.map.addLayer(this.cluster);
    /** @type {Map<string, L.Marker>} */
    this.markersById = new Map();
    this.userMarker = null;
    this.radiusCircle = null;
  }

  /**
   * @param {number} lat
   * @param {number} lon
   * @param {number} radiusMiles
   */
  setUserLocation(lat, lon, radiusMiles) {
    if (this.userMarker) this.map.removeLayer(this.userMarker);
    if (this.radiusCircle) this.map.removeLayer(this.radiusCircle);

    this.userMarker = L.circleMarker([lat, lon], {
      radius: 7,
      color: "#e8eef2",
      weight: 2,
      fillColor: "#0ea5e9",
      fillOpacity: 0.9,
    }).addTo(this.map);
    this.userMarker.bindTooltip("Selected location", { direction: "top" });

    this.radiusCircle = L.circle([lat, lon], {
      radius: radiusMiles * 1609.344,
      color: "#7dd3fc",
      weight: 1,
      fillColor: "#0ea5e9",
      fillOpacity: 0.06,
    }).addTo(this.map);

    this.map.fitBounds(this.radiusCircle.getBounds(), { padding: [24, 24], maxZoom: 13 });
  }

  /**
   * @param {import('./types.js').Incident[]} incidents
   */
  setIncidents(incidents) {
    this.cluster.clearLayers();
    this.markersById.clear();
    for (const incident of incidents) {
      if (incident.includeOnMap === false) continue;
      const icon = L.divIcon({
        className: "ir-divicon",
        html: markerHtml(incident.category),
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      const marker = L.marker([incident.lat, incident.lon], { icon, keyboard: true, title: incident.type });
      marker.on("click", () => this.onSelect(incident.id));
      this.markersById.set(incident.id, marker);
      this.cluster.addLayer(marker);
    }
  }

  /**
   * @param {string} id
   */
  focusIncident(id) {
    const marker = this.markersById.get(id);
    if (!marker) return;
    const latLng = marker.getLatLng();
    this.map.setView(latLng, Math.max(this.map.getZoom(), 14), { animate: true });
    marker.openTooltip?.();
  }

  invalidate() {
    this.map.invalidateSize();
  }
}
