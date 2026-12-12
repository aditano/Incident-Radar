import { buildDemoIncidents } from "./demo-data.js";
import { dedupeById, filterByCategory, filterByRadius, filterByTime, sortByTimeDesc } from "./filters.js";
import { geocodeOpenMeteo } from "./geo.js";
import { MapView } from "./map-view.js";
import { activeMetroAdapters, adapters, CITY_SHORTCUTS, findNearestMetro } from "./sources/registry.js";
import {
  buildCoverageBanner,
  buildEmptyFeedMessage,
  formatRecordAge,
  newestIncidentTime,
} from "./status.js";

const REFRESH_MS = 90_000;
const DEFAULT_RADIUS = 5;
const DEFAULT_HOURS = 24;

export class App {
  /**
   * @param {Document} doc
   */
  constructor(doc) {
    this.doc = doc;
    this.state = {
      lat: null,
      lon: null,
      label: null,
      radiusMiles: DEFAULT_RADIUS,
      hours: DEFAULT_HOURS,
      categories: new Set(["police", "fire", "ems", "other"]),
      demoMode: false,
      incidents: /** @type {import('./types.js').Incident[]} */ ([]),
      sourceResults: /** @type {import('./types.js').SourceFetchResult[]} */ ([]),
      lastUpdated: null,
      selectedId: null,
      loading: false,
    };
    /** @type {AbortController | null} */
    this.abort = null;
    /** @type {number | null} */
    this.refreshTimer = null;

    this.els = {
      banner: doc.getElementById("status-banner"),
      list: doc.getElementById("incident-list"),
      count: doc.getElementById("incident-count"),
      sourceStatus: doc.getElementById("source-status"),
      lastUpdated: doc.getElementById("last-updated"),
      refreshState: doc.getElementById("refresh-state"),
      detail: doc.getElementById("detail-body"),
      detailDrawer: doc.getElementById("detail-drawer"),
      searchPanel: doc.getElementById("search-panel"),
      searchResults: doc.getElementById("search-results"),
      placeQuery: doc.getElementById("place-query"),
      btnLocate: doc.getElementById("btn-locate"),
      btnSearch: doc.getElementById("btn-search"),
      btnDemo: doc.getElementById("btn-demo"),
      cityChips: doc.getElementById("city-chips"),
      cityShortcuts: doc.querySelector(".city-shortcuts"),
    };

    this.map = new MapView(doc.getElementById("map"), {
      onSelect: (id) => this.selectIncident(id),
    });

    this.bindControls();
  }

  bindControls() {
    const { els, doc } = this;

    els.btnLocate.addEventListener("click", () => this.requestGeolocation());
    els.btnSearch.addEventListener("click", () => this.runSearch());
    els.placeQuery.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.runSearch();
      }
    });
    els.btnDemo.addEventListener("click", () => this.toggleDemo());
    els.cityChips?.querySelectorAll("[data-city]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-city");
        const city = CITY_SHORTCUTS.find((c) => c.id === id);
        if (!city) return;
        this.setLocation(city.lat, city.lon, city.label);
      });
    });

    doc.querySelectorAll("[data-radius]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.state.radiusMiles = Number(btn.getAttribute("data-radius"));
        this.syncChipGroup("[data-radius]", "data-radius", String(this.state.radiusMiles));
        this.onFilterChange();
      });
    });
    doc.querySelectorAll("[data-hours]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.state.hours = Number(btn.getAttribute("data-hours"));
        this.syncChipGroup("[data-hours]", "data-hours", String(this.state.hours));
        this.onFilterChange();
      });
    });
    doc.querySelectorAll("[data-category]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cat = btn.getAttribute("data-category");
        if (this.state.categories.has(cat)) this.state.categories.delete(cat);
        else this.state.categories.add(cat);
        btn.setAttribute("aria-pressed", String(this.state.categories.has(cat)));
        this.renderIncidents();
      });
    });

    window.addEventListener("resize", () => this.map.invalidate());
  }

  syncChipGroup(selector, attr, value) {
    this.doc.querySelectorAll(selector).forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.getAttribute(attr) === value));
    });
  }

  async start() {
    this.setBanner("Requesting your location…");
    this.renderIdleCoverage();
    this.requestGeolocation();
  }

  requestGeolocation() {
    if (!navigator.geolocation) {
      this.setBanner("Geolocation is not available. Search for a place or tap a covered city.");
      this.renderIdleCoverage();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.setLocation(pos.coords.latitude, pos.coords.longitude, "Your browser location");
      },
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Tap a covered city, search, or turn on Demo mode."
            : "Could not get your location. Tap a covered city or search for a place.";
        this.setBanner(msg);
        this.renderIdleCoverage();
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60_000 },
    );
  }

  renderIdleCoverage() {
    const ul = this.els.sourceStatus;
    ul.innerHTML = "";
    const li = this.doc.createElement("li");
    li.className = "source-card";
    li.innerHTML =
      "<strong>No area selected yet</strong><span>Tap Seattle, Austin, Philadelphia, DC, or Pittsburgh above for a real feed. Coverage kinds differ by city.</span>";
    ul.appendChild(li);
  }

  async runSearch() {
    const q = this.els.placeQuery.value.trim();
    if (!q) return;
    this.setBanner(`Searching for “${q}”…`);
    this.els.searchResults.innerHTML = "";
    try {
      const results = await geocodeOpenMeteo(q);
      if (!results.length) {
        this.setBanner("No places found. Try a city name.");
        return;
      }
      for (const r of results) {
        const li = this.doc.createElement("li");
        const btn = this.doc.createElement("button");
        btn.type = "button";
        btn.className = "search-result";
        btn.textContent = r.name;
        btn.addEventListener("click", () => {
          this.setLocation(r.lat, r.lon, r.name);
          this.els.searchResults.innerHTML = "";
        });
        li.appendChild(btn);
        this.els.searchResults.appendChild(li);
      }
      this.setBanner("Pick a search result.");
    } catch (err) {
      this.setBanner(`Search failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  toggleDemo() {
    this.state.demoMode = !this.state.demoMode;
    this.els.btnDemo.setAttribute("aria-pressed", String(this.state.demoMode));
    this.els.btnDemo.classList.toggle("active", this.state.demoMode);
    if (this.state.demoMode) {
      if (this.state.lat == null) {
        this.state.lat = 47.61;
        this.state.lon = -122.33;
        this.state.label = "Demo location (Seattle)";
      }
      this.syncCityChipSelection();
      this.setBanner("DEMO MODE: showing labeled sample data only. Not from open-data APIs.");
      this.stopRefresh();
      this.applyDemo();
    } else {
      this.setBanner("Demo mode off. Loading open-data feeds for this area…");
      this.refresh();
      this.scheduleRefresh();
    }
  }

  applyDemo() {
    const raw = buildDemoIncidents({ lat: this.state.lat, lon: this.state.lon });
    this.state.sourceResults = [
      {
        incidents: raw,
        fetchedAt: new Date().toISOString(),
        error: null,
        activeForLocation: true,
      },
    ];
    this.state.lastUpdated = new Date();
    this.map.setUserLocation(this.state.lat, this.state.lon, this.state.radiusMiles);
    this.renderSourceStatus(true);
    this.renderIncidents();
    this.els.lastUpdated.textContent = `Last updated: ${formatLocalClock(this.state.lastUpdated)}`;
  }

  setLocation(lat, lon, label) {
    this.state.lat = lat;
    this.state.lon = lon;
    this.state.label = label;
    this.syncCityChipSelection();
    this.map.setUserLocation(lat, lon, this.state.radiusMiles);
    if (this.state.demoMode) {
      this.applyDemo();
      return;
    }
    this.refresh();
    this.scheduleRefresh();
  }

  syncCityChipSelection() {
    if (!this.els.cityChips) return;
    const match = CITY_SHORTCUTS.find(
      (c) =>
        this.state.lat != null &&
        Math.abs(c.lat - this.state.lat) < 0.02 &&
        Math.abs(c.lon - this.state.lon) < 0.02,
    );
    this.els.cityChips.querySelectorAll("[data-city]").forEach((btn) => {
      const selected = match != null && btn.getAttribute("data-city") === match.id;
      btn.setAttribute("aria-pressed", String(selected));
    });
  }

  onFilterChange() {
    if (this.state.lat == null) return;
    this.map.setUserLocation(this.state.lat, this.state.lon, this.state.radiusMiles);
    if (this.state.demoMode) {
      this.applyDemo();
      return;
    }
    this.refresh();
  }

  scheduleRefresh() {
    this.stopRefresh();
    if (this.state.demoMode) return;
    this.refreshTimer = window.setInterval(() => this.refresh(), REFRESH_MS);
  }

  stopRefresh() {
    if (this.refreshTimer != null) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  async refresh() {
    if (this.state.lat == null || this.state.lon == null || this.state.demoMode) return;
    if (this.abort) this.abort.abort();
    this.abort = new AbortController();
    this.state.loading = true;
    this.els.refreshState.textContent = "Refreshing…";

    const sinceIso = new Date(Date.now() - this.state.hours * 3600_000).toISOString();
    const ctx = {
      lat: this.state.lat,
      lon: this.state.lon,
      radiusMiles: this.state.radiusMiles,
      sinceIso,
      signal: this.abort.signal,
    };

    const metros = activeMetroAdapters(this.state.lat, this.state.lon);
    const nationwide = adapters.filter((a) => a.meta.id === "nws-alerts" || a.meta.id === "usgs-quakes");
    const toFetch = [...metros, ...nationwide];

    this.setBanner(
      buildCoverageBanner({
        label: this.state.label,
        lat: this.state.lat,
        lon: this.state.lon,
        metros,
        nearest: metros.length ? null : findNearestMetro(this.state.lat, this.state.lon),
      }),
    );

    const results = await Promise.all(
      toFetch.map(async (adapter) => {
        const result = await adapter.fetchIncidents(ctx);
        if (!result.newestRecordAt) {
          result.newestRecordAt = newestIncidentTime(result.incidents || []);
        }
        return { adapter, result };
      }),
    );

    this.state.sourceResults = results.map((r) => ({ ...r.result, _meta: r.adapter.meta }));
    this.state.lastUpdated = new Date();
    this.state.loading = false;
    this.els.refreshState.textContent = `Auto-refresh every ${REFRESH_MS / 1000}s`;
    this.els.lastUpdated.textContent = `Last updated: ${formatLocalClock(this.state.lastUpdated)}`;
    this.renderSourceStatus(false, results);
    this.renderIncidents();
  }

  /**
   * @param {boolean} demo
   * @param {{ adapter: import('./types.js').SourceAdapter, result: import('./types.js').SourceFetchResult }[]} [results]
   */
  renderSourceStatus(demo, results = []) {
    const ul = this.els.sourceStatus;
    ul.innerHTML = "";
    if (demo) {
      const li = this.doc.createElement("li");
      li.className = "source-card demo";
      li.innerHTML =
        "<strong>Demo sample data</strong><span>Opt-in only. Not from open-data APIs. Not affiliated with any agency.</span>";
      ul.appendChild(li);
      return;
    }

    if (!results.length && this.state.lat == null) {
      this.renderIdleCoverage();
      return;
    }

    // Always show metro coverage cards for transparency.
    for (const adapter of adapters) {
      if (adapter.meta.id === "nws-alerts" || adapter.meta.id === "usgs-quakes") continue;
      const match = results.find((r) => r.adapter.meta.id === adapter.meta.id);
      const active = match?.result.activeForLocation ?? false;
      const err = match?.result.error;
      const count = match?.result.incidents?.length ?? 0;
      const fetchedAt = match?.result.fetchedAt
        ? formatLocalClock(match.result.fetchedAt)
        : "n/a";
      const newestAt = match?.result.newestRecordAt;
      const freshness = newestAt
        ? `${formatRecordAge(newestAt)} (${formatLocalClock(newestAt)})`
        : active
          ? "newest record age unknown"
          : null;
      const li = this.doc.createElement("li");
      li.className = `source-card ${active ? "active" : "inactive"}`;
      if (!active) li.hidden = true;
      const kinds = (adapter.meta.categories || []).join(", ") || "unspecified";
      li.innerHTML = `
        <strong>${adapter.meta.name}</strong>
        <span>${adapter.meta.coverageLabel}</span>
        <span>Kinds: ${escapeHtml(kinds)}</span>
        <span>Typical delay: ${adapter.meta.typicalDelay}</span>
        <span>${active ? `Active here · ${count} in window · fetched ${fetchedAt}` : "Not covering this location"}</span>
        ${freshness ? `<span class="freshness">${escapeHtml(freshness)}</span>` : ""}
        ${err ? `<span class="error">Error: ${err}</span>` : ""}
        <a href="${adapter.meta.termsUrl}" target="_blank" rel="noopener noreferrer">Source / terms</a>
      `;
      ul.appendChild(li);
    }

    for (const id of ["nws-alerts", "usgs-quakes"]) {
      const match = results.find((r) => r.adapter.meta.id === id);
      if (!match) continue;
      const adapter = match.adapter;
      const newestAt = match.result.newestRecordAt || newestIncidentTime(match.result.incidents);
      const freshness = newestAt
        ? `${formatRecordAge(newestAt)} (${formatLocalClock(newestAt)})`
        : formatRecordAge(null);
      const kinds = (adapter.meta.categories || []).join(", ") || "unspecified";
      const li = this.doc.createElement("li");
      li.className = "source-card active";
      li.innerHTML = `
        <strong>${adapter.meta.name}</strong>
        <span>${adapter.meta.coverageLabel}</span>
        <span>Kinds: ${escapeHtml(kinds)}</span>
        <span>Typical delay: ${adapter.meta.typicalDelay}</span>
        <span>${match.result.incidents.length} in window${match.result.error ? ` · Error: ${match.result.error}` : ""}</span>
        <span class="freshness">${escapeHtml(freshness)}</span>
        <a href="${adapter.meta.termsUrl}" target="_blank" rel="noopener noreferrer">Source / terms</a>
      `;
      ul.appendChild(li);
    }
  }

  visibleIncidents() {
    const sinceMs = Date.now() - this.state.hours * 3600_000;
    let all = [];
    for (const result of this.state.sourceResults) {
      all = all.concat(result.incidents || []);
    }
    all = dedupeById(all);
    all = filterByRadius(all, {
      lat: this.state.lat,
      lon: this.state.lon,
      radiusMiles: this.state.radiusMiles,
    });
    all = filterByTime(all, { sinceMs });
    all = filterByCategory(all, this.state.categories);
    return sortByTimeDesc(all);
  }

  renderIncidents() {
    const incidents = this.visibleIncidents();
    this.state.incidents = incidents;
    this.els.count.textContent = String(incidents.length);
    this.map.setIncidents(incidents);

    const ul = this.els.list;
    ul.innerHTML = "";
    if (!incidents.length) {
      const li = this.doc.createElement("li");
      li.className = "empty";
      const sourceSummaries = (this.state.sourceResults || [])
        .filter((r) => r._meta && r._meta.id !== "nws-alerts" && r._meta.id !== "usgs-quakes")
        .map((r) => ({
          name: r._meta.name,
          activeForLocation: !!r.activeForLocation,
          inWindowCount: (r.incidents || []).filter((inc) => {
            const t = Date.parse(inc.time);
            return Number.isFinite(t) && t >= Date.now() - this.state.hours * 3600_000;
          }).length,
          newestRecordAt: r.newestRecordAt || newestIncidentTime(r.incidents || []),
        }));
      const message = this.doc.createElement("p");
      message.className = "empty-message";
      message.textContent = buildEmptyFeedMessage({
        hours: this.state.hours,
        demoMode: this.state.demoMode,
        sourceSummaries,
      });
      li.appendChild(message);
      if (!this.state.demoMode && this.state.hours < 720) {
        const widen = this.doc.createElement("div");
        widen.className = "empty-actions";
        const oldestNeededMs = Math.max(
          0,
          ...sourceSummaries
            .filter((s) => s.activeForLocation && s.newestRecordAt)
            .map((s) => Date.now() - Date.parse(s.newestRecordAt)),
        );
        // If the newest known local record is older than 7 days, skip straight to 30 days.
        const targetHours = this.state.hours < 168 && oldestNeededMs <= 7 * 86400_000 ? 168 : 720;
        const btn = this.doc.createElement("button");
        btn.type = "button";
        btn.className = "btn";
        btn.textContent = targetHours === 168 ? "Widen to 7 days" : "Widen to 30 days";
        btn.addEventListener("click", () => {
          this.state.hours = targetHours;
          this.syncChipGroup("[data-hours]", "data-hours", String(this.state.hours));
          this.onFilterChange();
        });
        widen.appendChild(btn);
        li.appendChild(widen);
      }
      ul.appendChild(li);
      return;
    }

    for (const incident of incidents) {
      const li = this.doc.createElement("li");
      li.className = `incident-item cat-${incident.category}`;
      li.tabIndex = 0;
      li.setAttribute("role", "button");
      li.dataset.id = incident.id;
      li.innerHTML = `
        <span class="badge">${incident.category}</span>
        <span class="item-main">
          <strong>${escapeHtml(incident.type)}</strong>
          <span class="muted">${escapeHtml(incident.address || "No address")} · ${escapeHtml(formatLocalClock(incident.time))}</span>
        </span>
      `;
      const activate = () => this.selectIncident(incident.id);
      li.addEventListener("click", activate);
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activate();
        }
      });
      ul.appendChild(li);
    }
  }

  selectIncident(id) {
    this.state.selectedId = id;
    const incident = this.state.incidents.find((i) => i.id === id);
    this.doc.querySelectorAll(".incident-item").forEach((el) => {
      el.classList.toggle("selected", el.dataset.id === id);
    });
    if (!incident) return;
    this.map.focusIncident(id);
    this.els.detailDrawer.open = true;
    this.els.detail.innerHTML = `
      <p><span class="badge">${incident.category}</span> <strong>${escapeHtml(incident.type)}</strong></p>
      <p>${escapeHtml(incident.address || "No address provided")}</p>
      <p class="muted">${escapeHtml(formatLocalClock(incident.time))}</p>
      <p class="muted">Source: ${escapeHtml(incident.source)}${incident.status ? ` · ${escapeHtml(incident.status)}` : ""}</p>
      ${
        incident.url
          ? `<p><a href="${escapeAttr(incident.url)}" target="_blank" rel="noopener noreferrer">Open source record</a></p>`
          : ""
      }
    `;
  }

  setBanner(text) {
    this.els.banner.textContent = text;
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(s) {
  return escapeHtml(s).replaceAll("'", "&#39;");
}

/**
 * Viewer-local clock with an explicit short zone label.
 * @param {string | Date} value
 */
function formatLocalClock(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "time unknown";
  return d.toLocaleString(undefined, { timeZoneName: "short" });
}
