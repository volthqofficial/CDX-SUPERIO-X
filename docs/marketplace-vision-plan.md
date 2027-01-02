# CDX Marketplace vision: analysis, architecture, and implementation status

This document follows the founder’s instruction: analyse the requirements, identify missing functionality, propose a scalable architecture, and preserve the intended design philosophy. This revision implements the new spec in the static front end wherever that is honest, and marks every capability that still needs a backend.

Design philosophy to preserve: Apple simplicity, Tesla functional minimalism, SpaceX engineering identity, Netflix discovery, Amazon commercial breadth. No cheap, cluttered, or excessively commercial UI. No features added just to look bigger.

The most important distinctions:

1. CDX commercialises **both** the finished digital product **and** the underlying technology used to build it.
2. Users control AI and APPS discovery independently through two selectors, each with ALL / NONE / CUSTOM.
3. Discovery is an infinite feed that respects those selectors.

Status key: **done** = usable in this static preview; **partial** = UI and client data exist, live operation needs a backend; **preview** = labeled entry point only.

Storage: selector state lives in `cdx-marketplace:selectors-v1`. Local interest signals live in `cdx-marketplace:signals-v1`. Settings keys are untouched.

---

## Spec checklist

### 1. Main Marketplace categories — done

AI MODELS, AI AGENTS, COMPONENTS, TOOLS, EXTENSIONS, CODE, SOFTWARE, APPLICATIONS, APIs, DIGITAL PRODUCTS, DEVELOPER SERVICES, TEMPLATES, SOFTWARE PROJECTS, INFRASTRUCTURE TOOLS are in `marketplace-data.js`. AI-side aliases cover AI COMPONENTS, AI TOOLS, AI EXTENSIONS, AI APIs, and AI INFRASTRUCTURE TOOLS. Legacy ids (`developer-tools`, `datasets`, `automation`, `frontier-models`) still resolve.

### 2. AI & APPS dual category selectors — done

`marketplace-selectors.js` renders two compact selectors side by side. Each has ALL / NONE / CUSTOM. They persist independently. Filtering is de-duplicated by product id. NONE/NONE shows an empty discovery state that asks the user to pick categories. The five spec combinations are supported.

### 3. Frontier Models & Frontier Labs — partial

FRONTIER MODELS and FRONTIER LABS carousels are on the homepage. FRONTIER MODELS is editorial and has no paid slots. Capability facets (intelligence, reasoning, coding, agentic, multimodal, reliability, performance) are named on the product sheet as discovery dimensions, but no benchmark numbers are invented. Epoch AI, Artificial Analysis, Hugging Face ingest, and official benchmark import need a backend.

### 4. Discovery and homepage — infinite FYP — partial

Search, provider bar, spotlight, Trending, New, Staff Picks, Free, Independent, Most Used, TOP 10 with a category filter, and an infinite feed with lazy pagination are implemented. The feed respects the selectors and mixes AI and APPS when both allow it. Personalization uses on-device opens and searches only. Live popularity, ratings, and creator-credibility scores need measured backend signal. Trending / Most Used / TOP 10 stay honest: they do not invent usage or ranks. TOP 10 still shows the empty measured-signal state until rankings exist.

### 5. Complete software commercialization — partial

Listing types distinguish finished product, source code/software, both, components, and licenses. The product view states what the buyer is purchasing and shows ownership, redistribution, update, and commercial-use terms. Sample listings demonstrate the five offer types. Live delivery, entitlement checks, and anti-resale enforcement need a backend.

### 6. AI models, agents and API economy — partial

Models, agents, and APIs are discoverable and searchable. API Token Shopping has a labeled preview entry point. Official API listings exist as preview catalog records. Authorised third-party APIs, credits, usage management, and multi-provider key combination need a backend. Compare-and-use flows are not live.

### 7. Creator economy — partial

Creator and company profile views exist. Follow, subscribe, tips payouts, notifications, product updates, and paid subscriptions have preview or locked states. Ratings and reviews have a display slot that stays empty rather than inventing scores. Publishing and monetization need accounts and a backend.

### 8. GitHub integration — preview

A GitHub import entry point explains that OAuth and authorization are required. No repository is transferred in this preview.

### 9. Creator and company profiles — partial

Profiles show picture mark, banner placeholder, following, followers, average rating + count, projects, and subscribers. Missing counts render as em dashes, not fake numbers. Company claim is a free preview action that needs identity.

### 10. Monetization — preview

Commission, subscription, credits, tips infrastructure, paid promotion, and developer/company services are documented. Membership shows FREE / DEV / CEO with provisional capabilities and **no prices**.

### 11. Promotion and advertising — partial

BOOST placements are labeled and kept in a separate shelf. They are excluded from FRONTIER MODELS and organic TOP 10. Purchasing a boost needs a backend. The current BOOST card is a clearly marked preview sample.

### 12. Verification and quality — preview

Product view shows Security and CDX Quality Score as unreviewed. Verification is not a paid badge. Rules that vary by listing kind need a backend review pipeline.

### 13. Purchase types — preview

Cart distinguishes listing type. Checkout stays disabled. Software/application purchases, digital goods, subscriptions, licenses, and usage-based payments need a payment provider. There is no artificial $100 digital-goods cap because no capture exists.

### 14. Technical architecture — partial

Modular files now include `marketplace-data.js`, `marketplace-cards.js`, `marketplace-search.js`, `marketplace-filters.js`, `marketplace-selectors.js`, `marketplace-feed.js`, `marketplace-services.js`, `marketplace-cart.js`, `marketplace.js`, and `marketplace.css`. Marketplace remains a view in `index.html` rather than a separate `marketplace.html`. Auth, payments, delivery, and analytics remain planned services.

### 15. Design philosophy — done

The preview keeps the borderless CDX language, compact selectors, labeled BOOST, and pagination instead of loading the whole catalog at once. Motion stays transform/opacity. `backdrop-filter` is not animated.

### 16. Final objective — partial

The static Marketplace now demonstrates discovery, dual selectors, listing types, profiles, and an infinite feed. Live commerce, identity, delivery, and measured ranking still need the backend.

---

## Backend contract

All of these stay server-authoritative. The browser preview must not invent success.

| Capability | Client today | Server contract |
| --- | --- | --- |
| Auth / creator / company accounts | Preview copy | Session, roles, claim workflow |
| Payments | Disabled checkout | Payment-provider intents, no client-trusted totals |
| Subscriptions | Preview sheet | Provider subscription ids and entitlement webhooks |
| GitHub import | Preview sheet | OAuth, repo authorization, draft listing |
| API token shopping | Preview sheet | Provider key vault, credits, usage ledger |
| Verification | Unreviewed labels | Security review + CDX Quality Score by listing kind |
| BOOST | Labeled preview shelf | Paid placement inventory, never written into organic rank |
| Delivery | None | Finished-product delivery and source-code delivery |
| Reviews | Empty state | Measured ratings; likes stay secondary |
| Tiers FREE / DEV / CEO | Capability lists, no prices | Entitlements after economics review |

---

## Architecture

Keep presentation modules separate from catalog data.

- `marketplace-data.js` — catalog, taxonomy, listing types, labs, boosts
- `marketplace-selectors.js` — AI/APPS ALL/NONE/CUSTOM + persistence
- `marketplace-feed.js` — pagination, lazy load, local interest signals
- `marketplace-services.js` — preview service layer for backend capabilities
- `marketplace-search.js` / `marketplace-filters.js` / `marketplace-cards.js` / `marketplace-cart.js`
- `marketplace.js` — homepage controller, product view, profiles

Later modules, when their data is real: listings admin, GitHub import, license/delivery, billing, verification, analytics, notifications.

### Data rules that stay in force

- No invented ratings, usage, rankings, follower counts, or tier prices for real companies.
- Sample listings are labeled `sample`.
- Editorial FRONTIER MODELS stay unpaid.
- Empty states stay honest.
