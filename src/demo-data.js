/**
 * Opt-in demo incidents only. Never mixed into open-data mode.
 * @returns {import('./types.js').Incident[]}
 */
export function buildDemoIncidents(center = { lat: 47.61, lon: -122.33 }) {
  const now = Date.now();
  const mk = (minsAgo, patch) => ({
    time: new Date(now - minsAgo * 60_000).toISOString(),
    lat: center.lat + (patch.dLat || 0),
    lon: center.lon + (patch.dLon || 0),
    address: patch.address,
    source: "Demo sample data",
    url: null,
    status: patch.status || null,
    ...patch,
  });

  return [
    mk(12, {
      id: "demo:1",
      category: "fire",
      type: "Automatic fire alarm",
      dLat: 0.012,
      dLon: -0.008,
      address: "100 Demo Block N",
      status: "Active",
    }),
    mk(28, {
      id: "demo:2",
      category: "ems",
      type: "Aid response",
      dLat: -0.01,
      dLon: 0.015,
      address: "200 Demo Ave",
    }),
    mk(55, {
      id: "demo:3",
      category: "police",
      type: "Traffic stop",
      dLat: 0.004,
      dLon: 0.02,
      address: "300 Example St",
    }),
    mk(90, {
      id: "demo:4",
      category: "other",
      type: "Sample weather notice",
      dLat: -0.02,
      dLon: -0.01,
      address: "Area around demo location",
      status: "Moderate",
    }),
  ];
}
