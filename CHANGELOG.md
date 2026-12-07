# SUPERIO-X Changelog

All notable changes to SUPERIO-X are listed here, newest first.

## V0.1.0 (unreleased, date to be set when published)

### Added
- Settings screens in the YOU tab, with ten categories: Appearance, Security & Privacy, Notifications, Account, Integrations, Connectors, Data & Storage, Billing & Subscription, Developer Settings, About.
- Theme: Auto, Light or Dark. Auto follows the device. The choice is saved on this device.
- Interface density: Comfortable or Compact.
- Animations: On or Off.
- Language for Settings and the YOU tab: Auto, English or Español.
- Export data and Import data (JSON backup of profile, settings and CODE projects).
- Storage usage, Clear local cache and Reset preferences.
- Developer Settings: developer mode, debug logs, environment and local storage details.

### Changed
- Options that need accounts, a server, billing or outside providers are shown as locked with the reason, instead of buttons that did nothing.

### Security
- News requests stay on the original client path: NewsAPI.org, then NewsData.io, then the on-device article cache. The keys remain in the page on purpose for this version. A server-side proxy is still required before those credentials are safe on a public site; this version does not add one and does not remove the keys.

### Fixed
- Two NEWS scripts were referenced with the wrong file names in index.html (`news-newsapi.js` and `news-detail-overlay.js`). The real files are `news-newapi.js` and `news-detail-overlays.js`, and NEWS could not start until those names matched.
- The YOU tab showed white text on a white background when the device was in light mode.
- Charts read the Appearance theme and redraw when it changes.
- `navigation.js` was loaded twice (classic script in `index.html`, then again by `app.js`). The second copy bound another set of listeners. A second load now does nothing if the first one already started.
