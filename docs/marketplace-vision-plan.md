# CDX Marketplace vision: analysis and architecture proposal

This document follows the founder’s instruction: analyse the requirements, identify missing functionality, propose a scalable architecture, and preserve the intended design philosophy **before** implementing the vision. This pull request does not build the commercial features below. It only records the current state and a phased plan.

Design philosophy to preserve (vision §14): Apple simplicity, Tesla functional minimalism, SpaceX engineering identity, Netflix discovery, Amazon commercial breadth. No cheap, cluttered, or excessively commercial UI. No features added just to look bigger.

The most important distinction (vision §4 and §15): CDX must commercialise **both** the finished digital product **and** the underlying technology used to build it.

---

## (a) Requirement map against the current code

Status key: **done** = present and usable in the preview UI; **partial** = a slice exists; **missing** = not in the code.

### 1. Main Marketplace categories

| Vision category | Status | Where today |
| --- | --- | --- |
| AI MODELS | partial | `marketplace-data.js` `categories` (`ai-models`); `marketplace-filters.js` `createCategorySelector` |
| AI AGENTS | partial | `categories` (`ai-agents`) |
| COMPONENTS | missing | no `components` category |
| TOOLS | partial | mapped to `developer-tools`, not a TOOLS category |
| EXTENSIONS | partial | `categories` (`extensions`) |
| CODE | missing | no CODE category; CODE tab is the IDE, not a Marketplace category |
| SOFTWARE | partial | `categories` (`software`) |
| APPLICATIONS | partial | `categories` (`applications`) |
| APIs | partial | `categories` (`apis`) |
| DIGITAL PRODUCTS | missing | no dedicated category |
| DEVELOPER SERVICES | missing | no services category |
| TEMPLATES | missing | no templates category |
| SOFTWARE PROJECTS | missing | no projects category |
| INFRASTRUCTURE TOOLS | partial | `categories` (`infrastructure`) |

Current selector also includes `frontier-models`, `datasets`, and `automation` (`marketplace-data.js` `categories`). Discovery is a single dropdown (`marketplace.js` `build` step 2), not a multi-level taxonomy.

### 2. Frontier Models and Frontier Labs

| Requirement | Status | Where today |
| --- | --- | --- |
| FRONTIER MODELS horizontal carousel | partial | Home row `row-frontier` in `marketplace-data.js` `rows`; rendered by `marketplace.js` `renderRows` / `buildRow`. Cards, not a dedicated editorial model carousel. |
| FRONTIER LABS carousel | missing | Providers appear in the Provider Bar (`marketplace.js` `renderProviders`), not as a labs carousel. |
| Premium editorial presentation | partial | Spotlight (`marketplace-data.js` `spotlight`, `marketplace.js` `renderSpotlight`) is editorial; Frontier rows are product cards. |
| Discovery by intelligence, reasoning, coding, agentic, multimodal, reliability, performance | missing | Products have `meta` strings only. No capability scores. |
| Sources: Epoch AI, Artificial Analysis, Hugging Face, official docs | missing | No ingest. Hugging Face exists only as a catalog provider/product. |
| FRONTIER MODELS must not be paid advertising | done (by omission) | `marketplace-data.js` comment: spotlight has no sponsor field. Rankings stay empty until measured (`rankings = []`). |

### 3. Discovery and homepage

| Requirement | Status | Where today |
| --- | --- | --- |
| Universal search | done | `marketplace-search.js` `createSearch`; mounted in `marketplace.js` `build` |
| Category selector | done | `marketplace-filters.js` `createCategorySelector` |
| Provider Bar | done | `marketplace.js` `renderProviders` |
| Editorial spotlight | done | `marketplace.js` `renderSpotlight` |
| Trending | missing | no trending row |
| New releases | missing | no new-releases row |
| Staff Picks | missing | no staff-picks row |
| Free products | partial | row `row-free` matches `pricingModel` containing Free/Open |
| Independent developers | missing | providers include some `kind: 'creator'`, no dedicated row |
| Most Used | missing | no usage data |
| TOP 10 — ALL, filterable | partial | `marketplace.js` `renderRankings` + `createRankingSelector`. Rankings array is empty; UI shows “Rankings need real signal”. |
| Horizontal carousels | done | `.mp-row-track` in `marketplace.css`; `buildRow` |
| Minimal, premium, fast, consistent | partial | Preview home exists; commercial depth does not |

### 4. Complete software commercialization

| Requirement | Status | Where today |
| --- | --- | --- |
| Sell finished software | partial | Catalog lists finished products (`kind` such as Software, Application) as preview listings |
| Sell underlying source/software | missing | no source-code listing type |
| Sell both together | missing | |
| Sell components | missing | |
| Sell licenses / usage rights | missing | |
| Same model beyond games (apps, websites, engines, projects, libraries) | missing | |
| Buyer clearly understands what they are purchasing | missing | Product sheet (`marketplace.js` `openProduct`) shows existing preview fields only; catalog records do not carry a listing type |
| Listing distinguishes finished / source / both / components / licenses | missing | `marketplace-data.js` products have `kind`, not a commercial listing type |
| Clear licensing, ownership, redistribution, update, commercial-use terms | missing | Article shows license section only if `license` / `licenseTerms` exists |
| Protect IP and prevent unauthorised resale | missing | |

### 5. AI models, agents and API economy

| Requirement | Status | Where today |
| --- | --- | --- |
| Discover models, agents, APIs | partial | Category filter + rows |
| Compare | missing | |
| Purchase and use | missing | Cart is local preview only (`marketplace-cart.js`); copy says Preview |
| API Token Shopping | missing | |
| Multi-provider combine (GPT + Claude + Grok + Llama + independent) | missing | |
| Official APIs | partial | Preview API listings (`openai-api`, `claude-api`, `gemini-api`, `stripe-api`) |
| Authorised third-party APIs | missing | |
| AI agents | partial | Preview agent listings |
| Model access | missing | |
| API credits | missing | |
| Usage management | missing | |
| Developer tools | partial | Preview tool listings |
| AI infrastructure services | partial | Preview infrastructure listings |
| CDX makes multi-provider use easier to manage | missing | |

### 6. Creator economy

| Requirement | Status | Where today |
| --- | --- | --- |
| Publish and monetize | missing | No creator publish flow |
| Sell applications, software, source, games, models, agents, APIs, extensions, plugins, components, templates, projects, repositories, digital goods, services | missing as a seller system | Some finished-product previews exist in the catalog |
| Creator profiles | missing | Provider sheet (`marketplace.js` `openProvider`) is a read-only preview, marked not claimed |
| Followers / Following / Subscribers | missing | YOU tab has profile stats in `profile.js`, not Marketplace creator graphs |
| Ratings more important than likes | missing | No ratings. Data file refuses to invent them |
| Reviews | missing | |
| Notifications | missing | Settings notifications are locked (`settings-registry.js`) |
| Tips | partial | Cart tip percent UI in `marketplace-cart.js`; no payouts |
| Product updates | missing | |
| Paid subscriptions | missing | Some listings say `pricingModel: 'Subscription'` as a label only |

### 7. GitHub integration

| Requirement | Status | Where today |
| --- | --- | --- |
| Transfer or import projects/repositories into CDX | missing | YOU connectors can mention GitHub (`profile.js` `connectorsHtml`); no Marketplace import |
| Commercial distribution of authorised repositories | missing | |
| Turn existing projects into commercial products | missing | YOU “List in Marketplace” only switches tab (`profile.js` `list-creation`) |

### 8. Creator and company profiles

| Requirement | Status | Where today |
| --- | --- | --- |
| Public creator profile | missing | |
| Picture, banner, video banner | missing | YOU has banner/avatar for the signed-in user (`profile.js` `heroHtml`) |
| FOLLOWING, FOLLOWERS, AVERAGE RATING + count, PROJECTS, SUBSCRIBERS | missing | |
| Company profiles | partial | Provider records (`kind: 'company'`) and `openProvider` |
| CDX may create company profiles | partial | Catalog ships company provider stubs, `verified: false` |
| Legitimate companies claim and manage profiles for free | missing | UI states the profile is not claimed |

### 9. Monetization

| Requirement | Status | Where today |
| --- | --- | --- |
| Transaction commissions | missing | |
| Subscriptions | missing | |
| API hosting and usage tools | missing | |
| Credits | missing | |
| Tips infrastructure | partial | Cart tip percent only |
| Paid product promotion | missing | Intentionally absent from spotlight data |
| Developer and company services | missing | |
| Tiers FREE / DEV / CEO | missing | `entitlements.js` exists for the app shell; Marketplace does not implement these tiers |
| Do not invent tier prices | done | No Marketplace prices are invented (`marketplace-data.js` header comment) |

### 10. Promotion and advertising

| Requirement | Status | Where today |
| --- | --- | --- |
| BOOST PLACEMENTS | missing | |
| Paid promotion distinguishable from organic and editorial | missing (no ads yet) | Spotlight is editorial-only |
| No ads inside FRONTIER MODELS | done (by omission) | No ad slots in that row |
| Premium, trustworthy discovery | partial | Preview home; empty rankings rather than fake TOP 10 |

### 11. Verification and quality

| Requirement | Status | Where today |
| --- | --- | --- |
| Verification based on Security | missing | |
| CDX Quality Score | missing | |
| Trust, security, product quality | missing | |
| Verification is not a paid badge | missing (system absent) | Providers are explicitly unverified |
| Different requirements by listing kind (model, API, app, agent, source, service) | missing | |

### 12. Purchase types

| Requirement | Status | Where today |
| --- | --- | --- |
| Software / application purchases | missing | Add to cart only |
| Digital goods / in-app purchases | missing | |
| Subscriptions, licenses, usage-based payments | missing | Labels only |
| No artificial $100 cap on digital goods | done (no cap exists) | No payment capture |
| Higher-value transactions subject to provider rules and law | missing | |

### 13. Technical architecture

| Proposed file | Status | Role today |
| --- | --- | --- |
| `marketplace.html` | partial | Marketplace is a view inside `index.html` (`#view-marketplace`), not a separate document |
| `marketplace.css` | done | Visual system |
| `marketplace-data.js` | done | Catalog, providers, rows, spotlight, empty rankings |
| `marketplace-cards.js` | done | Product cards and provider buttons |
| `marketplace-search.js` | done | Universal search |
| `marketplace-filters.js` | done | Category and ranking selectors |
| `marketplace-cart.js` | done | Local cart + tip UI |
| `marketplace.js` | done | Home controller, product sheet, provider sheet |

Planned platform capabilities (auth, creator/company accounts, listings, search, payments, subscriptions, licensing, digital delivery, source delivery, API integrations, security, reviews, notifications, analytics, transactions) are **missing** as Marketplace systems. Search and discovery exist only as a static preview catalog.

### 14. Design philosophy

| Requirement | Status | Where today |
| --- | --- | --- |
| Apple / Tesla / SpaceX / Netflix / Amazon blend | partial | Preview home uses restrained type, carousels, and glass; commercial density is not built |
| Avoid cheap, cluttered, excessively commercial UI | partial | This PR removes Marketplace container borders in favour of fills |
| Do not add features just to look bigger | done | Empty rankings and Preview availability stay honest |
| Every feature has a clear purpose | partial | Home modules each have a job; vision modules are not stubbed as fake UI |

### 15. Final objective

The commercial ecosystem (companies distribute, developers sell software **and** source, creators monetize, users buy finished products, developers buy underlying technology, AI providers offer models and APIs, independents compete, businesses discover) is **missing**. The current Marketplace is a preview discovery surface.

---

## (b) Missing functionality

Nothing below is implemented in this PR beyond the iPhone fixes and the product-sheet hero treatment of existing preview fields.

1. Full category set: COMPONENTS, CODE, DIGITAL PRODUCTS, DEVELOPER SERVICES, TEMPLATES, SOFTWARE PROJECTS, plus TOOLS as its own category if it stays distinct from developer tools.
2. FRONTIER LABS carousel, separate from FRONTIER MODELS and from the Provider Bar.
3. Model comparison dimensions: intelligence, reasoning, coding, agentic, multimodal, reliability, performance.
4. Benchmark ingest from Epoch AI, Artificial Analysis, Hugging Face, and official provider documentation.
5. Homepage rows: Trending, New releases, Staff Picks, Independent developers, Most Used.
6. Real TOP 10 fed by measured adoption, quality, and activity.
7. Listing types: finished product, source code/software, both, components, licenses — with buyer-facing explanation.
8. License, ownership, redistribution, update, and commercial-use terms; IP protection; anti-resale controls.
9. Compare, purchase, and use flows for models, agents, and APIs.
10. API Token Shopping, credits, usage management, official and authorised third-party APIs, multi-provider combination.
11. Creator publishing and monetization across every listed good and service.
12. Creator graph: profiles, followers, following, subscribers, ratings, reviews, notifications, tips payouts, product updates, paid subscriptions.
13. GitHub import/transfer and commercial distribution of authorised repositories.
14. Public creator profiles (picture, banner, video banner, following, followers, average rating + count, projects, subscribers).
15. Company profile claim and management, free for legitimate companies.
16. Revenue systems: commissions, subscriptions, API hosting/usage, credits, tips infrastructure, paid promotion, developer/company services.
17. Membership tiers FREE / DEV / CEO, with capabilities defined **after** economic evaluation — no prices in this plan.
18. BOOST PLACEMENTS, labelled as paid, excluded from FRONTIER MODELS, never mixed into organic rank or editorial.
19. Verification by Security and CDX Quality Score, with rules that vary by listing kind; not a paid badge.
20. Purchase types: software/application purchases and digital goods/in-app purchases, plus subscriptions, licenses, and usage-based payments, without a $100 digital-goods cap.
21. Platform services: authentication, creator accounts, company accounts, listing management, payments, subscriptions, licensing, digital delivery, source-code delivery, API integrations, security, reviews and ratings, notifications, creator analytics, transaction management.

---

## (c) Proposed scalable architecture

Keep the current static modules as the **presentation layer**. Add domain modules beside them. Do not collapse everything into `marketplace.js`.

### Suggested files

Existing (keep):

- `marketplace.css`, `marketplace-data.js`, `marketplace-cards.js`, `marketplace-search.js`, `marketplace-filters.js`, `marketplace-cart.js`, `marketplace.js`

Add when each phase starts:

| File | Responsibility |
| --- | --- |
| `marketplace-taxonomy.js` | Category tree covering every vision category, with aliases from today’s ids |
| `marketplace-listings.js` | Listing records and offer types |
| `marketplace-listing-page.js` | Product sheet (today’s `openProduct`) once listings are real |
| `marketplace-labs.js` | FRONTIER LABS carousel |
| `marketplace-models.js` | FRONTIER MODELS editorial carousel + capability facets |
| `marketplace-rank.js` | Organic TOP 10; never reads boost bids |
| `marketplace-boost.js` | Paid placements, labelled, excluded from FRONTIER MODELS |
| `marketplace-creators.js` | Creator profiles, follow graph, ratings |
| `marketplace-companies.js` | Company profiles and claim flow |
| `marketplace-github.js` | GitHub import of authorised repositories |
| `marketplace-license.js` | License terms, entitlements, anti-resale checks |
| `marketplace-delivery.js` | Finished-product delivery and source-code delivery |
| `marketplace-api.js` | API catalog, token shopping, credits, usage |
| `marketplace-billing.js` | Checkout, subscriptions, commissions; talks to the payment provider |
| `marketplace-verify.js` | Security review + CDX Quality Score |
| `marketplace-account.js` | FREE / DEV / CEO capability gates (no prices here) |
| `marketplace-analytics.js` | Creator analytics |
| `marketplace-notify.js` | Marketplace notifications |

A later `marketplace.html` can host the same modules if the Marketplace becomes its own document. Until then, `index.html` remains the shell.

### Data model

**Listing** (one sellable offer):

```text
Listing {
  id, slug, title, tagline, description,
  sellerId,                 // creator or company
  categoryIds[],
  listingType,              // finished | source | both | component | license
  artifacts: {
    finishedProduct?,       // binary / hosted app / download
    source?,                // repo snapshot or package
    components[]?,
    licenseGrant?
  },
  media: { cover?, gallery[]?, video? },
  pricing: { model, currency?, amount?, usageUnit? },  // amount only when real
  licenseId,
  quality: { securityStatus, cdxQualityScore?, verifiedAt? },
  organicSignals: { uses?, ratingAvg?, ratingCount? },
  availability
}
```

`listingType` is required before a listing can be purchased. The current product sheet does not show a listing type because catalog records do not carry one.

**Offer types** (vision §4), never collapsed into one SKU:

- `finished` — the playable/usable product
- `source` — source code, engine, systems, architecture, tools
- `both` — finished product and underlying software together
- `component` — a module, library, mechanic, or reusable system
- `license` — commercial or other authorised usage rights, without transferring the whole product

**Party**:

```text
Creator { id, handle, avatar, banner, videoBanner, followerCount, followingCount, ratingAvg, ratingCount, projectCount, subscriberCount }
Company { id, name, profile, claimedBy?, claimStatus }  // claim is free for legitimate companies
```

**GitHub import**:

```text
RepoImport { githubRepoId, owner, name, defaultBranch, licenseSpdx?, authorizedBy, listingDraftId }
```

Import creates a draft listing. The seller still chooses `listingType` and license terms. Unauthorised repositories cannot be listed.

**Commerce**:

```text
Cart, Order, OrderLine { listingId, listingType, licenseId }
Subscription { listingId or tierId, status }
Entitlement { buyerId, listingId, listingType, licenseId }
Payout, Commission
ApiCreditAccount, UsageRecord
Tip
```

**Quality**:

```text
VerificationCase { listingId, listingKind, securityChecks[], qualityScore?, status }
```

Rules differ for AI model, API, application, agent, source-code project, and software service. Payment never grants verification.

**Promotion**:

```text
BoostPlacement { listingId, slot, startsAt, endsAt, labelled: true }
```

`marketplace-rank.js` reads organic signals only. `marketplace-boost.js` renders in labelled slots. FRONTIER MODELS never reads `BoostPlacement`.

**Tiers** (capabilities only; prices after economics review):

```text
Membership { accountId, tier: FREE | DEV | CEO, capabilities[] }
```

Do not hard-code prices in client data.

### Design constraints that stay in force

- No invented ratings, usage, rankings, or prices.
- Editorial FRONTIER MODELS stay unpaid.
- Empty states stay honest.
- Surfaces stay quiet: fills and spacing, not dense borders or ad chrome.

---

## (d) Phased build plan

Each phase ships only when its data is real. Later phases must not rewrite earlier listing types.

**Phase 0 — Foundation (this PR’s docs + current preview)**  
Keep the modular preview. Product sheet reads existing fields only. Document the vision. No payments, no fake TOP 10.

**Phase 1 — Catalog truth**  
Add `listingType`, license fields, and the missing categories to the data model. Seller-facing draft form. Buyer sheet shows type and terms when present. Still no live checkout.

**Phase 2 — Identity**  
Auth, creator accounts, company accounts, public profiles, free company claim. Follow graph. Ratings and reviews, with ratings weighted above likes.

**Phase 3 — GitHub import**  
Authorised repository import into draft listings. Seller chooses finished / source / both / component / license.

**Phase 4 — Delivery and licensing**  
Digital delivery for finished products, source-code delivery, license grants, entitlement checks, anti-resale controls.

**Phase 5 — Payments**  
Software/application purchases and digital goods/in-app purchases; subscriptions; licenses; usage-based payments. No $100 digital-goods cap. Commissions. Provider rules and applicable law. Tips infrastructure.

**Phase 6 — API economy**  
Official and authorised third-party APIs, token shopping, credits, usage management, multi-provider combination.

**Phase 7 — Discovery quality**  
FRONTIER LABS; model capability facets; ingest from Epoch AI, Artificial Analysis, Hugging Face, and official docs. Trending, New releases, Staff Picks, Independent developers, Most Used. Organic TOP 10 from measured signal.

**Phase 8 — Trust**  
Security verification and CDX Quality Score, with rules by listing kind. Not a paid badge.

**Phase 9 — Promotion and membership**  
BOOST PLACEMENTS, labelled and kept out of FRONTIER MODELS and organic rank. FREE / DEV / CEO capabilities after economics review. Creator analytics and notifications.

**Phase 10 — Ecosystem**  
Developer services, templates, software projects, infrastructure tools as first-class commerce. Independent creators can compete on the same listing types as companies.

Do not silently drop source-code sales, licenses, GitHub import, FRONTIER LABS, boost separation, verification, or the dual purchase types. Those stay in the plan until they ship.
