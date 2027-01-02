// Kona's settings: the defaults and which of them the main process applies (session-policy.js).
// One file for both sides: the UI (window.KONA_SETTINGS, see app.js) and the main process (require),
// so a default can't differ between them. The main process still sanitizes what the UI sends.
(function (schema) {
  if (typeof module === 'object' && module.exports) module.exports = schema;
  else window.KONA_SETTINGS = schema;
})({
  DEFAULTS: {
    theme: 'dark',
    wallpaper: 'aurora',
    customImage: null,
    customImageTone: 'dark',
    curation: null, // [{ file, tone, author, link }] from the website's list (From the Curation)
    curationSkip: 0, // photos skipped ahead with the wheel next to the credit
    curationSeed: null, // random number of this install: each one shuffles the photos in its own order
    customColor: '#1e2430',
    sections: { favorites: true, frequent: false, privacy: false, reading: false },
    // General
    startup: 'newtab', searchEngine: 'google', suggestions: true, saveHistory: true, zoom: 1, sounds: true,
    smartAnswers: true, // address bar answers: Wikipedia card and weather (asks Wikipedia and Open-Meteo)
    // Performance: memory saver (renderer/memory-saver.js), like Chrome's
    memorySaver: true, memorySaverMode: 'balanced', keepActive: [],
    autoCloseTabs: 'never', // closes tabs not opened for: 'never' | 'day' | 'week' | 'month'
    // Privacy (applied in the main process — see MAIN_KEYS)
    cookies: 'block-third-party', // 'allow' | 'block-third-party' | 'block-all'
    clearOnExit: false, gpc: true,
    fingerprinting: true, // noise in what fingerprinting scripts read (main/security/farbling.js)
    httpsFirst: true, // tries HTTPS before HTTP (falls back to HTTP if the site doesn't have it)
    secureDns: true, // encrypted DNS (Quad9), which also blocks malware and phishing domains
    safeBrowsing: true, // scam and malware protection (O2)
    adblock: true, // blocks ads and trackers (adblock.js); per site: siteRules[site].ads = 'allow'
    permissions: { camera: 'ask', microphone: 'ask', location: 'ask', notifications: 'ask', clipboard: 'ask', apps: 'ask' },
    sites: {}, // { "https://site.com": { camera: 'allow' | 'block', ... } }
    siteZoom: {}, // zoom saved per site (host → factor), as in Chrome
    offerPasswords: true, // offer to save passwords (Kona's manager)
    autofillAddresses: true, autofillCards: true, // save and fill addresses and cards
    reader: { size: 5, font: 'system', theme: null }, // reader mode (theme null = follows Kona's theme)
    quoteCard: { style: 'neutral', format: 'square' }, // the last ones chosen for a quote card (renderer/quote-card.js)
    readerAuto: {}, // sites where reader mode opens on its own
    hiddenItems: {}, // hidden distracting items (D10): { "site.com": [CSS selector] }
    priceAlerts: true, priceWatch: [], // price drop alerts (D12): [{ url, title, currency, start, price, low, since, checked, goodAt?, failed?, written?, agreed? }] (checked: the last try; goodAt: the last good one, kept while the checks fail; failed: the last one did; written: where on the page the price is, when the store publishes none; agreed: the background check has read that same price)
    translate: { target: null, always: {}, never: {} }, // target language (null = the UI's), languages always translated, sites never translated
    popupsAllowed: [], // (old) sites with pop-ups always allowed: moved to siteRules
    // Per-site settings (N17), for the whole site (registrable domain, with subdomains):
    // { "site.com": { js: 'block', popups: 'allow' | 'block', cookies: 'allow' | 'block' } } (see site-info.js)
    siteRules: {},
    hiddenSites: [], // sites left out of search results, with their subdomains (renderer/hidden-sites.js)
    // Downloads
    downloadDir: null, downloadAsk: false,
  },
  // The settings the main process applies, per profile (sent over prefs:set)
  MAIN_KEYS: ['cookies', 'gpc', 'clearOnExit', 'httpsFirst', 'secureDns', 'safeBrowsing', 'adblock', 'fingerprinting', 'permissions', 'sites', 'siteRules', 'hiddenSites', 'downloadDir', 'downloadAsk'],
});
