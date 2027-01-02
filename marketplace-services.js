/* marketplace-services.js — client preview layer for backend capabilities.
   Every method returns a labeled preview state. Nothing here charges a card,
   imports a private repository, or claims a live verification. */
(function (global) {
  'use strict';

  var NS = (global.CDXMarketplace = global.CDXMarketplace || {});
  if (NS.services) return;

  function preview(capability, detail) {
    return {
      ok: false,
      preview: true,
      capability: capability,
      status: 'needs-backend',
      message: detail || 'This action needs the CDX backend. The preview UI does not fake a live result.'
    };
  }

  NS.services = {
    auth: {
      session: function () { return preview('auth', 'Sign-in is not connected. Creator and company accounts need authentication.'); }
    },
    billing: {
      checkout: function () { return preview('payments', 'Checkout is preview-only. No purchase is created and nothing is charged.'); },
      subscribe: function () { return preview('subscriptions', 'Paid subscriptions need billing. No subscription is started here.'); },
      tiers: function () {
        return {
          preview: true,
          tiers: [
            { id: 'FREE', capabilities: ['Browse the preview catalog', 'Use AI and APPS selectors', 'Keep a local cart'] },
            { id: 'DEV', capabilities: ['Creator publishing tools', 'Usage dashboards', 'Defined after economics review'] },
            { id: 'CEO', capabilities: ['Company distribution tools', 'Team seats', 'Defined after economics review'] }
          ],
          note: 'Tier prices are not set. Capabilities stay provisional until the economics review.'
        };
      }
    },
    github: {
      importRepo: function () { return preview('github-import', 'GitHub import needs OAuth and an authorization check. No repository is transferred in this preview.'); }
    },
    verify: {
      status: function (listing) {
        return {
          preview: true,
          security: 'Not reviewed',
          qualityScore: null,
          listingKind: listing && listing.kind,
          note: 'Verification is not a paid badge. Security review and CDX Quality Score need the backend.'
        };
      }
    },
    api: {
      tokenShop: function () {
        return {
          preview: true,
          providers: ['OpenAI', 'Anthropic', 'Google', 'xAI', 'Meta', 'Independent'],
          note: 'API Token Shopping is a preview entry point. Credits, usage and multi-provider keys need the backend.'
        };
      }
    },
    profiles: {
      follow: function () { return preview('follow-graph', 'Followers, following and subscribers need accounts.'); },
      claim: function () { return preview('company-claim', 'Company claim is free for legitimate companies once identity exists.'); }
    },
    boost: {
      purchase: function () { return preview('boost', 'BOOST PLACEMENTS can be requested later. Paid slots stay labeled and out of FRONTIER MODELS.'); }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
