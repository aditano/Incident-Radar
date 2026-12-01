/**
 * @typedef {'police' | 'fire' | 'ems' | 'other'} Category
 */

/**
 * @typedef {Object} Incident
 * @property {string} id
 * @property {Category} category
 * @property {string} type
 * @property {string} time ISO 8601
 * @property {number} lat
 * @property {number} lon
 * @property {string | null} address
 * @property {string} source
 * @property {string | null} url
 * @property {string | null} status
 * @property {boolean} [includeOnMap]
 */

/**
 * @typedef {Object} SourceMeta
 * @property {string} id
 * @property {string} name
 * @property {string} agency
 * @property {string} coverageLabel
 * @property {{ lat: number, lon: number }} center
 * @property {number} coverageRadiusMiles
 * @property {number} [jurisdictionRadiusMiles] Tighter footprint for "covers your city" honesty checks
 * @property {string} typicalDelay
 * @property {string} termsUrl
 * @property {string} licenseNote
 * @property {string[]} categories
 */

/**
 * @typedef {Object} SourceFetchResult
 * @property {Incident[]} incidents
 * @property {string | null} fetchedAt ISO timestamp
 * @property {string | null} error
 * @property {boolean} activeForLocation
 * @property {string | null} [newestRecordAt] ISO timestamp of newest known record for freshness copy
 */

/**
 * @typedef {Object} SourceAdapter
 * @property {SourceMeta} meta
 * @property {(ctx: { lat: number, lon: number, radiusMiles: number, sinceIso: string, signal?: AbortSignal }) => Promise<SourceFetchResult>} fetchIncidents
 */

export {};
