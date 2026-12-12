/**
 * Polite JSON fetch with timeout and clear errors.
 * @param {string} url
 * @param {{ signal?: AbortSignal, timeoutMs?: number, headers?: Record<string, string> }} [opts]
 */
export async function fetchJson(url, opts = {}) {
  const { signal, timeoutMs = 20000, headers = {} } = opts;
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(new Error("Request timed out")), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}

/**
 * CKAN action API fetch. WPRDC omits Access-Control-Allow-Origin, so browsers use
 * CKAN's supported JSONP `callback=` transport; Node/tests use ordinary fetch.
 * @param {string} url
 * @param {{ signal?: AbortSignal, timeoutMs?: number }} [opts]
 */
export async function fetchCkanJson(url, opts = {}) {
  const canUseDomJsonp = typeof document !== "undefined" && typeof document.createElement === "function";
  if (!canUseDomJsonp) {
    return fetchJson(url, opts);
  }
  return fetchCkanJsonp(url, opts);
}

/**
 * @param {string} url
 * @param {{ signal?: AbortSignal, timeoutMs?: number }} [opts]
 */
function fetchCkanJsonp(url, opts = {}) {
  const { signal, timeoutMs = 20000 } = opts;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason instanceof Error ? signal.reason : new Error("Aborted"));
      return;
    }

    const callbackName = `incidentRadarCkan_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const script = document.createElement("script");
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
      delete globalThis[callbackName];
      script.remove();
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const onAbort = () => fail(signal?.reason instanceof Error ? signal.reason : new Error("Aborted"));
    if (signal) signal.addEventListener("abort", onAbort, { once: true });

    const timer = window.setTimeout(() => fail(new Error("Request timed out")), timeoutMs);

    globalThis[callbackName] = (payload) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(payload);
    };

    script.onerror = () => fail(new Error(`JSONP failed from ${new URL(url).hostname}`));
    const target = new URL(url);
    target.searchParams.set("callback", callbackName);
    script.src = target.toString();
    script.async = true;
    document.head.appendChild(script);
  });
}

/**
 * Build a Socrata $where clause for a time field and optional bbox.
 * @param {object} opts
 * @param {string} opts.timeField
 * @param {string} opts.sinceIso
 * @param {string} [opts.latField]
 * @param {string} [opts.lonField]
 * @param {{ minLat: number, maxLat: number, minLon: number, maxLon: number }} [opts.bbox]
 */
export function socrataWhere({ timeField, sinceIso, latField, lonField, bbox }) {
  const parts = [`${timeField} >= '${sinceIso.replace(/\.\d{3}Z$/, "")}'`];
  if (bbox && latField && lonField) {
    parts.push(`${latField} between ${bbox.minLat} and ${bbox.maxLat}`);
    parts.push(`${lonField} between ${bbox.minLon} and ${bbox.maxLon}`);
  }
  return parts.join(" AND ");
}

/**
 * Newest value of a Socrata time field (limit 1), or null.
 * @param {string} resourceUrl
 * @param {string} timeField
 * @param {{ signal?: AbortSignal, where?: string }} [opts]
 */
export async function socrataNewestIso(resourceUrl, timeField, opts = {}) {
  const url = new URL(resourceUrl);
  url.searchParams.set("$select", timeField);
  url.searchParams.set("$order", `${timeField} DESC`);
  url.searchParams.set("$limit", "1");
  if (opts.where) url.searchParams.set("$where", opts.where);
  const rows = await fetchJson(url.toString(), { signal: opts.signal });
  if (!Array.isArray(rows) || !rows.length) return null;
  const value = rows[0]?.[timeField];
  return value == null ? null : String(value);
}

/**
 * Classify fire/EMS call type text.
 * @param {string} typeText
 * @returns {'fire' | 'ems' | 'other'}
 */
export function classifyFireEms(typeText) {
  const t = (typeText || "").toLowerCase();
  if (
    /\b(aid|medic|ems|ambulance|rescue|medical|cardiac|overdose|cpr|injury|injured|patient|assist)\b/.test(
      t,
    )
  ) {
    return "ems";
  }
  if (/\b(fire|alarm|smoke|hazmat|gas|burn|structure|wildfire|brush)\b/.test(t)) {
    return "fire";
  }
  // Seattle "Aid Response" already matched; default remaining fire-dept calls to fire.
  return "fire";
}
