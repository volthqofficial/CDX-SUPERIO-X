/**
 * explore-data.js — SUPERIO-X-BENCHMARK / CDX CODE
 * Taxonomy + normalization + ranking + paginated feed source.
 * Load after explore-icons.js, before explore.js. No DOM here.
 *
 * Feed contract (any one):
 *   SuperioX.exploreFeed = [ ...items ]
 *   SuperioX.exploreFeed = { people:[], software:[], ai:[], agents:[], ads:[], boosts:[] }
 *   SuperioX.exploreFeed = { fetchPage: async ({section,type,area,ownOnly,cursor,limit}) =>
 *                              ({ items:[], nextCursor:'...', hasMore:true }) }
 *   SuperioX.exploreEndpoint = 'https://.../explore'  // GET ?section=&type=&area=&ownOnly=&cursor=&limit=
 *   section 'you' + type 'you' (in Trending) = only the signed-in
 *   user's own posts. Explore = everyone, including you.
 * Item fields: id,title,description,kind/type,area,category,tags,creatorName,
 *   creatorHandle,icon,media,url,cta,metrics{installs,runs,searches,views,
 *   viewers,chat,rating,reviews,retention,followers},featured/boosted,
 *   sponsored/isAd,keywords,live,launchedAt,updatedAt,accountType.
 * Paid buys position only. Ranking/metrics are earned, never sold.
 */
(function () {
  'use strict';

  var SECTIONS = [
    { key: 'explore',  label: 'Explore' },
    { key: 'trending', label: 'Trending' },
    { key: 'software', label: 'Software' },
    { key: 'ai',       label: 'AI' },
    { key: 'accounts', label: 'Accounts' },
    { key: 'you',      label: 'YOU' }
  ];

  /* Areas: what a software / AI / agent is FOR. Finance and Dev first. */
  var AREAS = [
    { key: 'all',          label: 'All',          words: [] },
    { key: 'finance',      label: 'Finance',      words: ['finance','fintech','bank','banking','invest','trading','stock','crypto','payment','budget','accounting','invoice','tax','wallet','money'] },
    { key: 'dev',          label: 'Dev',          words: ['dev','developer','code','coding','programming','api','sdk','git','deploy','debug','terminal','database tool','framework','compiler','ide'] },
    { key: 'productivity', label: 'Productivity', words: ['productivity','notes','calendar','tasks','todo','workflow','automation','docs','email','meeting','organize','planner'] },
    { key: 'design',       label: 'Design',       words: ['design','ui','ux','logo','brand','figma','illustration','typography','color','prototype'] },
    { key: 'business',     label: 'Business',     words: ['business','sales','marketing','crm','startup','commerce','store','shop','analytics for business','hr','recruit'] },
    { key: 'education',    label: 'Education',    words: ['education','learn','school','student','course','tutor','study','language learning','math','teaching'] },
    { key: 'health',       label: 'Health',       words: ['health','fitness','medical','doctor','workout','nutrition','sleep','mental','therapy','wellness'] },
    { key: 'security',     label: 'Security',     words: ['security','privacy','password','vpn','encryption','auth','firewall','threat','antivirus'] },
    { key: 'data',         label: 'Data',         words: ['data','dataset','analytics','charts','dashboard','statistics','etl','warehouse','visualization','spreadsheet'] },
    { key: 'creative',     label: 'Creative',     words: ['creative','video','photo','music','audio','writing','story','art','image generation','editor','podcast'] },
    { key: 'games',        label: 'Games',        words: ['game','games','gaming','play','arcade','rpg','puzzle'] },
    { key: 'social',       label: 'Social',       words: ['social','chat','community','messaging','forum','dating','network'] },
    { key: 'research',     label: 'Research',     words: ['research','science','reasoning','paper','experiment','benchmark','lab','knowledge','search engine'] },
    { key: 'utilities',    label: 'Utilities',    words: ['utility','utilities','converter','calculator','timer','file manager','backup','cleaner','tool'] }
  ];

  var TRENDING_TYPES = [
    { key: 'all', label: 'All', icon: 'all' },
    { key: 'software', label: 'Software', icon: 'software' },
    { key: 'ai', label: 'AI', icon: 'ai' },
    { key: 'agent', label: 'AI Agents', icon: 'agent' },
    { key: 'account', label: 'Accounts', icon: 'accounts' },
    { key: 'you', label: 'YOU', icon: 'you' }
  ];
  /* Explore: the master ALL. Every type combined in one bar,
     every area combined below it. Same options as Trending. */
  var EXPLORE_TYPES = [
    { key: 'all', label: 'All', icon: 'all' },
    { key: 'software', label: 'Software', icon: 'software' },
    { key: 'ai', label: 'AI', icon: 'ai' },
    { key: 'agent', label: 'AI Agents', icon: 'agent' },
    { key: 'account', label: 'Accounts', icon: 'accounts' },
    { key: 'you', label: 'YOU', icon: 'you' }
  ];
  /* Inside YOU: your own things, by type. */
  var YOU_TYPES = [
    { key: 'all', label: 'All', icon: 'all' },
    { key: 'software', label: 'Software', icon: 'software' },
    { key: 'ai', label: 'AI', icon: 'ai' },
    { key: 'agent', label: 'AI Agents', icon: 'agent' },
    { key: 'account', label: 'Accounts', icon: 'accounts' }
  ];
  var AI_TYPES = [
    { key: 'ai', label: 'AI', icon: 'ai' },
    { key: 'agent', label: 'AI Agents', icon: 'agent' }
  ];
  var ACCOUNT_TYPES = [
    { key: 'all', label: 'All', icon: 'all' },
    { key: 'creator', label: 'Creators', icon: 'creator' },
    { key: 'developer', label: 'Developers', icon: 'developer' },
    { key: 'company', label: 'Companies', icon: 'company' }
  ];

  function norm(v) {
    return String(v == null ? '' : v).toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }
  function cleanText(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return max && s.length > max ? s.slice(0, max - 1).trim() + '…' : s;
  }
  function num(v) {
    var n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : 0;
  }
  function formatCount(v) {
    var n = num(v);
    if (n >= 1000000) return (Math.round(n / 100000) / 10) + 'M';
    if (n >= 1000) return (Math.round(n / 100) / 10) + 'K';
    return String(Math.round(n));
  }
  function areaByKey(key) {
    for (var i = 0; i < AREAS.length; i++) if (AREAS[i].key === key) return AREAS[i];
    return null;
  }
  function inferArea(raw, kind, title, description, category, tags) {
    var explicit = norm(raw.area || raw.field || raw.domain || raw.sector || '');
    if (explicit) {
      for (var i = 0; i < AREAS.length; i++) {
        if (AREAS[i].key === explicit || norm(AREAS[i].label) === explicit) {
          return { area: AREAS[i].key, explicit: true };
        }
      }
    }
    var hay = ' ' + norm([category, title, description, (tags || []).join(' ')].join(' ')) + ' ';
    var best = null, bestScore = 0;
    AREAS.forEach(function (a) {
      if (a.key === 'all') return;
      var score = 0;
      if (norm(category) === norm(a.label)) score += 6;
      a.words.forEach(function (w) { if (hay.indexOf(w) !== -1) score += w.length > 4 ? 2 : 1; });
      if (score > bestScore) { bestScore = score; best = a.key; }
    });
    if (best) return { area: best, explicit: false };
    if (raw.own === true && (kind === 'software' || kind === 'agent' || kind === 'person')) {
      return { area: 'dev', explicit: false };
    }
    if (raw.own === true && kind === 'ai') return { area: 'research', explicit: false };
    return { area: 'utilities', explicit: false };
  }

  function kindOf(raw, fallback) {
    var k = norm(raw && (raw.kind || raw.type) || fallback || 'software').replace(/[^a-z]/g, '');
    var cat = norm(raw && raw.category);
    if (raw && (raw.isAgent === true || raw.agent === true)) return 'agent';
    if (['agent','agents','aiagent','aiagents'].indexOf(k) !== -1 || cat === 'ai agents') return 'agent';
    if (['person','people','creator','user','profile','account','accounts','company','companies'].indexOf(k) !== -1) return 'person';
    if (['ai','model','models','aimodel','aimodels'].indexOf(k) !== -1) return 'ai';
    if (['ad','ads','sponsored','advertisement'].indexOf(k) !== -1) return 'ad';
    if (['live','demo','stream'].indexOf(k) !== -1) return 'live';
    if (['launch','launches','release'].indexOf(k) !== -1) return 'launch';
    if (['template','templates'].indexOf(k) !== -1) return 'template';
    if (['integration','integrations','api'].indexOf(k) !== -1) return 'integration';
    if (['collection','collections'].indexOf(k) !== -1) return 'collection';
    if (['update','updates'].indexOf(k) !== -1) return 'update';
    if (['tool','tools'].indexOf(k) !== -1) return 'tool';
    return 'software';
  }
  function typeOfKind(kind) {
    if (kind === 'person') return 'account';
    if (kind === 'ai') return 'ai';
    if (kind === 'agent') return 'agent';
    if (kind === 'ad') return 'ad';
    if (kind === 'live') return 'live';
    if (kind === 'launch') return 'launch';
    return 'software';
  }
  function targetTypeOf(raw, kind) {
    var t = norm(raw.targetType || raw.underlyingType || raw.forType || '').replace(/[^a-z]/g, '');
    if (t === 'agent' || t === 'agents' || t === 'aiagent' || t === 'aiagents') return 'agent';
    if (t === 'ai' || t === 'model') return 'ai';
    if (t === 'account' || t === 'person' || t === 'creator' || t === 'company') return 'account';
    if (t === 'software' || t === 'app' || t === 'code') return 'software';
    if (kind === 'live' || kind === 'launch' || kind === 'ad') {
      var cat = norm(raw.category);
      if (cat === 'ai agents') return 'agent';
      if (cat === 'ai' || cat === 'ai models') return 'ai';
      if (cat === 'people' || cat === 'accounts') return 'account';
      if (cat === 'software') return 'software';
      return null; /* any section */
    }
    return typeOfKind(kind);
  }
  function defaultCategory(kind) {
    return { person:'Accounts', ai:'AI', agent:'AI Agents', software:'Software',
      template:'Templates', integration:'Integrations', tool:'Tools',
      collection:'Collections', update:'Updates', live:'Live',
      launch:'Launches', ad:'Sponsored' }[kind] || 'Explore';
  }
  function accountTypeOf(raw, kind) {
    if (kind !== 'person') return '';
    var t = norm(raw.accountType || raw.profileType || raw.category || '');
    if (t.indexOf('compan') !== -1 || t.indexOf('business') !== -1 || t.indexOf('brand') !== -1) return 'company';
    if (t.indexOf('develop') !== -1 || t.indexOf('engineer') !== -1 || t.indexOf('builder') !== -1) return 'developer';
    return 'creator';
  }

  function normalizeItem(raw, fallbackKind) {
    if (!raw || typeof raw !== 'object') return null;
    var title = cleanText(raw.title || raw.name || raw.headline || '', 90);
    if (!title) return null;
    var kind = kindOf(raw, fallbackKind);
    var creator = (raw.creator && typeof raw.creator === 'object') ? raw.creator
      : (raw.author && typeof raw.author === 'object') ? raw.author
      : (raw.owner && typeof raw.owner === 'object') ? raw.owner : {};
    var m = (raw.metrics && typeof raw.metrics === 'object') ? raw.metrics : {};
    function metric(keys) {
      for (var i = 0; i < keys.length; i++) {
        if (m[keys[i]] != null) return num(m[keys[i]]);
        if (raw[keys[i]] != null) return num(raw[keys[i]]);
      }
      return 0;
    }
    var sponsored = kind === 'ad' || raw.sponsored === true || raw.isAd === true || raw.paidAd === true;
    var featured = !sponsored && (raw.featured === true || raw.boosted === true || raw.paidPlacement === true);
    var icon = raw.icon || raw.image || raw.avatar || raw.logo || creator.avatar || '';
    var media = raw.media || raw.cover || raw.banner || raw.thumbnail || '';
    if (media && media === icon) media = '';
    var description = cleanText(raw.description || raw.pitch || raw.summary || raw.subtitle || '', 240);
    var category = cleanText(raw.category || defaultCategory(kind), 40);
    var tags = Array.isArray(raw.tags) ? raw.tags : [];
    var areaInfo = inferArea(raw, kind, title, description, category, tags);
    var item = {
      id: String(raw.id || (kind + ':' + norm(title))),
      kind: kind,
      type: typeOfKind(kind),
      targetType: targetTypeOf(raw, kind),
      area: areaInfo.area,
      areaExplicit: areaInfo.explicit,
      accountType: accountTypeOf(raw, kind),
      title: title,
      description: description,
      creatorName: cleanText(creator.name || raw.creatorName || raw.authorName || '', 60),
      creatorHandle: cleanText(creator.handle || raw.creatorHandle || raw.handle || '', 40),
      icon: icon,
      media: media,
      category: category,
      tags: tags,
      keywords: Array.isArray(raw.keywords) ? raw.keywords : (raw.keywords ? [raw.keywords] : []),
      url: raw.url || raw.href || raw.link || '',
      action: raw.action || null,
      cta: cleanText(raw.cta || raw.actionLabel || '', 24),
      status: cleanText(raw.status || '', 40),
      live: raw.live === true || norm(raw.status) === 'live' || kind === 'live' ||
        (norm(raw.status) === 'running' && (kind === 'agent' || kind === 'ai' || kind === 'live')),
      launchedAt: raw.launchedAt || raw.launchDate || raw.createdAt || '',
      updatedAt: raw.updatedAt || raw.createdAt || '',
      featured: featured,
      sponsored: sponsored,
      own: raw.own === true,
      placement: norm(raw.placement || ''),
      why: cleanText(raw.why || raw.targetingReason || '', 180),
      bidScore: num(raw.bidScore != null ? raw.bidScore : raw.bid),
      relevanceScore: raw.relevanceScore == null ? null : num(raw.relevanceScore),
      approved: raw.approved !== false && raw.qualityApproved !== false &&
        ['rejected','blocked'].indexOf(norm(raw.status)) === -1,
      followable: raw.followable !== false,
      metrics: {
        installs: metric(['installs','installCount','downloads']),
        runs: metric(['runs','runCount','executions']),
        searches: metric(['searches','searchCount']),
        views: metric(['views','viewCount']),
        viewers: metric(['viewers','watching','liveViewers']),
        chat: metric(['chat','chatCount','inChat']),
        rating: metric(['rating','scoreRating']),
        reviews: metric(['reviews','reviewCount']),
        retention: metric(['retention','retentionRate']),
        followers: metric(['followers','followerCount'])
      },
      customMetrics: Array.isArray(raw.customMetrics) ? raw.customMetrics.filter(function (x) {
        return x && x.label && x.value != null && String(x.value) !== '0';
      }) : []
    };
    if ((sponsored || featured) && (!item.description || !(item.icon || item.media || item.url || item.action))) return null;
    if ((sponsored || featured) && item.relevanceScore != null && item.relevanceScore < 0.15) return null;
    return item;
  }

  function flatten(data, out, fallbackKind) {
    out = out || [];
    if (!data) return out;
    if (Array.isArray(data)) {
      data.forEach(function (raw) {
        var item = normalizeItem(raw, fallbackKind);
        if (item) out.push(item);
      });
      return out;
    }
    if (typeof data === 'object') {
      var map = {
        items:null, creations:null, feed:null, results:null, data:null,
        people:'person', creators:'person', users:'person', accounts:'person', companies:'person',
        ais:'ai', ai:'ai', models:'ai',
        agents:'agent', aiAgents:'agent', ai_agents:'agent',
        software:'software', code:'software', apps:'software', projects:'software',
        templates:'template', integrations:'integration', tools:'tool',
        collections:'collection', updates:'update',
        live:'live', launches:'launch', releases:'launch',
        ads:'ad', sponsored:'ad', boosts:null, featured:null
      };
      var pushed = false;
      Object.keys(map).forEach(function (key) {
        if (Array.isArray(data[key])) {
          var before = out.length;
          flatten(data[key], out, map[key]);
          if (key === 'boosts' || key === 'featured') {
            for (var i = before; i < out.length; i++) {
              if (!out[i].sponsored) out[i].featured = true;
            }
          }
          if (out.length > before) pushed = true;
        }
      });
      if (!pushed && (data.title || data.name)) {
        var single = normalizeItem(data, fallbackKind);
        if (single) out.push(single);
      }
    }
    return out;
  }
  function dedupe(items) {
    var seen = {}, out = [];
    (items || []).forEach(function (item) {
      if (!item || seen[item.id]) return;
      seen[item.id] = true;
      out.push(item);
    });
    return out;
  }

  function trendingScore(item) {
    var m = item.metrics;
    if (!(m.installs > 0 || m.runs > 0 || m.searches > 0)) return 0;
    return Math.log(1 + m.installs) * 3 + Math.log(1 + m.runs) * 2 +
      Math.log(1 + m.searches) + (m.retention > 0 ? Math.min(m.retention, 1) * 2 : 0);
  }
  function isLaunch(item) {
    if (item.kind === 'launch' && !item.launchedAt) return true;
    var t = Date.parse(item.launchedAt || '');
    var week = 7 * 24 * 60 * 60 * 1000;
    return isFinite(t) && t <= Date.now() && Date.now() - t <= week;
  }
  function matchesType(item, desired) {
    if (!desired || desired === 'all') return true;
    if (item.sponsored) return !item.targetType || item.targetType === desired;
    if (item.type === desired) return true;
    if ((item.type === 'live' || item.type === 'launch') && item.targetType === desired) return true;
    return false;
  }
  function matchesArea(item, area) {
    if (!area || area === 'all') return true;
    if (item.sponsored && !item.areaExplicit) return true;
    return item.area === area;
  }
  function visibleItems(items, hiddenIds) {
    var hidden = hiddenIds || [];
    return (items || []).filter(function (item) {
      return item.approved && hidden.indexOf(item.id) === -1;
    });
  }
  function sortFeed(items) {
    return items.slice().sort(function (a, b) {
      if (a.live !== b.live) return a.live ? -1 : 1;
      var d = trendingScore(b) - trendingScore(a);
      if (d) return d;
      return (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0);
    });
  }

  /* opts: {section, subType, area, accountType, hiddenIds} */
  function filterItems(items, opts) {
    opts = opts || {};
    var list = visibleItems(items, opts.hiddenIds);
    var section = opts.section || 'explore';
    if (section === 'trending') {
      return list.filter(function (item) {
        if (item.sponsored || item.featured || trendingScore(item) <= 0) return false;
        if (!matchesArea(item, opts.area)) return false;
        if (opts.subType === 'you') return !!item.own;
        return matchesType(item, opts.subType || 'all');
      }).sort(function (a, b) { return trendingScore(b) - trendingScore(a); });
    }
    if (section === 'you') {
      list = list.filter(function (item) {
        return !!item.own && !item.sponsored &&
          matchesType(item, opts.subType || 'all') && matchesArea(item, opts.area);
      });
    } else
    if (section === 'software') {
      list = list.filter(function (item) {
        return matchesType(item, 'software') && matchesArea(item, opts.area);
      });
    } else if (section === 'ai') {
      list = list.filter(function (item) {
        return matchesType(item, opts.subType || 'ai') && matchesArea(item, opts.area);
      });
    } else if (section === 'accounts') {
      list = list.filter(function (item) {
        if (!matchesType(item, 'account') || !matchesArea(item, opts.area)) return false;
        if (item.sponsored) return true;
        return !opts.accountType || opts.accountType === 'all' ||
          item.accountType === opts.accountType;
      });
    } else { /* explore: ALL types + ALL areas combined */
      list = list.filter(function (item) {
        if (!matchesArea(item, opts.area)) return false;
        if (opts.subType === 'you') return !!item.own && !item.sponsored;
        if (opts.subType === 'live') return !!item.live;
        if (opts.subType === 'launches') return isLaunch(item);
        if (!opts.subType || opts.subType === 'foryou') return true;
        return matchesType(item, opts.subType);
      });
    }
    return opts.preserveOrder ? list : sortFeed(list);
  }

  function featuredTop(items, opts) {
    var list = visibleItems(items, opts && opts.hiddenIds).filter(function (item) {
      if (!item.featured) return false;
      var section = (opts && opts.section) || 'explore';
      if (section === 'you') return false;
      if (section === 'trending' && opts.subType === 'you' && !item.own) return false;
      if (section === 'software') return matchesType(item, 'software') && matchesArea(item, opts.area);
      if (section === 'ai') return matchesType(item, opts.subType || 'ai') && matchesArea(item, opts.area);
      if (section === 'accounts') return matchesType(item, 'account') && matchesArea(item, opts.area);
      if (section === 'trending') {
        return matchesType(item, opts.subType || 'all') && matchesArea(item, opts.area);
      }
      /* explore: featured must match the combined bars too */
      if (!matchesArea(item, opts.area)) return false;
      if (opts.subType === 'you') return !!item.own;
      if (opts.subType === 'live') return !!item.live;
      if (opts.subType === 'launches') return isLaunch(item);
      if (!opts.subType || opts.subType === 'foryou') return true;
      return matchesType(item, opts.subType);
    }).sort(function (a, b) {
      var ap = a.placement === 'top' ? 1 : 0, bp = b.placement === 'top' ? 1 : 0;
      return bp - ap || b.bidScore - a.bidScore;
    });
    return list[0] || null;
  }

  /* Leveling: 1 paid per 5 organic, never adjacent, never first. */
  function composeFeed(items, opts) {
    opts = opts || {};
    var exclude = opts.excludeId || null;
    var organic = items.filter(function (i) {
      return !i.sponsored && !i.featured && i.id !== exclude;
    });
    var paid = items.filter(function (i) {
      return (i.sponsored || i.featured) && i.id !== exclude;
    }).sort(function (a, b) {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.bidScore - a.bidScore;
    });
    if (!organic.length) return paid.slice(0, 3);
    var out = [], paidIdx = 0, sincePaid = 0;
    organic.forEach(function (item, idx) {
      out.push(item);
      sincePaid++;
      if (sincePaid >= 5 && paidIdx < paid.length && idx < organic.length - 1) {
        out.push(paid[paidIdx++]);
        sincePaid = 0;
      }
    });
    if (paidIdx === 0 && paid.length && organic.length < 5) out.push(paid[0]);
    return out;
  }

  function areaCounts(items, opts) {
    var base = Object.assign({}, opts || {}, { area: 'all' });
    var list = filterItems(items, base).filter(function (i) { return !i.sponsored; });
    var counts = { all: list.length };
    list.forEach(function (item) { counts[item.area] = (counts[item.area] || 0) + 1; });
    return counts;
  }

  function searchMatch(items, query, hiddenIds) {
    var q = norm(query).trim();
    if (!q) return null;
    var tokens = q.split(/\s+/).filter(Boolean);
    var matches = visibleItems(items, hiddenIds).filter(function (item) {
      if (!item.sponsored && !item.featured) return false;
      var text = norm([item.title, item.description, item.category, item.creatorName,
        item.keywords.join(' '), item.tags.join(' ')].join(' '));
      return tokens.every(function (t) { return text.indexOf(t) !== -1; });
    }).sort(function (a, b) {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.bidScore - a.bidScore;
    });
    return matches[0] || null;
  }

  /* ---------- Paginated worldwide source ---------- */
  function candidateOf(override) {
    if (override != null) return override;
    var sx = window.SuperioX || {};
    var candidates = [sx.exploreFeed, sx.launchpad, sx.explore, sx.marketplace, sx.catalog];
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i]) return candidates[i];
    }
    if (sx.exploreEndpoint) return { endpoint: sx.exploreEndpoint };
    try {
      var raw = window.localStorage && window.localStorage.getItem('superio:explore:feed');
      if (raw) return JSON.parse(raw);
    } catch (e) { /* noop */ }
    return null;
  }
  function isPaginated(candidate) {
    if (!candidate || typeof candidate !== 'object') return false;
    return !!(candidate.endpoint || candidate.fetchPage || candidate.getPage ||
      candidate.listPage || candidate.fetchFeedPage);
  }
  function parsePage(data) {
    if (!data) return { items: [], nextCursor: null, hasMore: false };
    var items = dedupe(flatten(data, []));
    var nextCursor = null, hasMore = false;
    if (typeof data === 'object' && !Array.isArray(data)) {
      nextCursor = data.nextCursor != null ? data.nextCursor
        : data.next_cursor != null ? data.next_cursor
        : data.cursor != null && data.hasMore ? data.cursor : null;
      hasMore = data.hasMore === true || data.has_more === true || nextCursor != null;
    }
    return { items: items, nextCursor: nextCursor, hasMore: hasMore };
  }
  function fetchPage(params, override) {
    params = params || {};
    var candidate = candidateOf(override);
    if (!candidate) return Promise.resolve({ items: [], nextCursor: null, hasMore: false, external: false, paginated: false });
    var paginated = isPaginated(candidate);
    function done(data) {
      var page = parsePage(data);
      page.external = page.items.length > 0;
      page.paginated = paginated;
      return page;
    }
    try {
      if (candidate.endpoint) {
        var url = new URL(candidate.endpoint, window.location.href);
        ['section','type','area','accountType','ownOnly','cursor','limit'].forEach(function (k) {
          if (params[k] != null && params[k] !== '' && params[k] !== false) url.searchParams.set(k, params[k]);
        });
        return fetch(url.toString(), { credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(done).catch(function () { return done(null); });
      }
      var fn = null;
      if (typeof candidate === 'function') fn = candidate;
      else if (typeof candidate.fetchPage === 'function') fn = candidate.fetchPage.bind(candidate);
      else if (typeof candidate.getPage === 'function') fn = candidate.getPage.bind(candidate);
      else if (typeof candidate.listPage === 'function') fn = candidate.listPage.bind(candidate);
      else if (typeof candidate.fetchFeedPage === 'function') fn = candidate.fetchFeedPage.bind(candidate);
      else if (typeof candidate.getFeed === 'function') fn = candidate.getFeed.bind(candidate);
      else if (typeof candidate.fetch === 'function') fn = candidate.fetch.bind(candidate);
      else if (typeof candidate.list === 'function') fn = candidate.list.bind(candidate);
      else if (typeof candidate.load === 'function') fn = candidate.load.bind(candidate);
      if (fn) {
        return Promise.resolve(fn(params)).then(done)
          .catch(function () { return done(null); });
      }
      /* Static array/object: first page only. */
      if (params.cursor) return Promise.resolve(done(null));
      return Promise.resolve(done(candidate));
    } catch (e) {
      return Promise.resolve(done(null));
    }
  }

  window.SuperioExploreData = {
    SECTIONS: SECTIONS, AREAS: AREAS,
    TRENDING_TYPES: TRENDING_TYPES, EXPLORE_TYPES: EXPLORE_TYPES, YOU_TYPES: YOU_TYPES, AI_TYPES: AI_TYPES, ACCOUNT_TYPES: ACCOUNT_TYPES,
    norm: norm, cleanText: cleanText, num: num, formatCount: formatCount,
    areaByKey: areaByKey, normalizeItem: normalizeItem, flatten: flatten, dedupe: dedupe,
    trendingScore: trendingScore, isLaunch: isLaunch,
    matchesType: matchesType, matchesArea: matchesArea,
    filterItems: filterItems, featuredTop: featuredTop, composeFeed: composeFeed,
    areaCounts: areaCounts, searchMatch: searchMatch,
    candidateOf: candidateOf, isPaginated: isPaginated, fetchPage: fetchPage
  };
})();
