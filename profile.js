/* profile.js — SUPERIO-X-BENCHMARK · YOU view (self-contained)
 * ------------------------------------------------------------------
 * Hero identity (banner picture/video + huge avatar + real stats +
 * caption), expanding YOU search, LATEST masonry with moving squares
 * when there is not enough real data, large creation cards,
 * CONNECTORS showing everything, Settings, then Superior Account
 * Center + More from Superior last.
 *
 * Real data only: following / followers / rating render only when a
 * real value exists. Creations come from experiments, projects
 * (codeService + localStorage, same discovery Search uses), agents
 * and APIs in state. Nothing is invented.
 *
 * Exposes window.AppProfile.show()/hide()/refresh()/toast() and
 * setProfile(partial) so a backend can push real account data in.
 * ------------------------------------------------------------------ */
(function () {
  'use strict';

  if (window.__superioXProfileLoaded) return;
  window.__superioXProfileLoaded = true;

  var STORAGE_KEY = 'superio-x-benchmark:profile-v1';

  var state = {
    name: 'You',
    handle: '',
    avatar: null,
    banner: null,
    bannerType: null, /* 'image' | 'video' */
    bannerPoster: null,
    bannerFrame: { x: 50, y: 50, scale: 1, start: 0, end: 0, muted: true },
    avatarFrame: { x: 50, y: 50, scale: 1 },
    caption: '',
    following: null,
    followers: null,
    rating: null,
    ratingCount: null,
    connectors: {},
    createdAt: Date.now()
  };

  var ui = {
    query: '',
    searchOpen: false,
    sort: 'latest',       /* latest | popular | less | rated | all */
    typeFilter: 'ALL',    /* ALL | AI | AGENTS | SOFTWARE | APIs */
    menu: null,           /* hero | sort | filter | card:<id> */
    remoteProjects: [],
    discovering: false
  };

  var section = null;
  var currentCreations = [];
  var bannerObjectUrl = null; /* live object URL for the IDB-stored banner video */
  var bannerVideoEl = null; /* ONE persistent banner <video>: renders move it, never recreate it */
  var bannerUserPaused = false; /* paused by the user in the big viewer only */
  var thumbCache = {}; /* file key -> { duration, results } filmstrips already built */
  var editor = null;
  var bannerViewer = null;
  var settingsRoot = null;
  var settingsObserver = null;
  var settingsTimer = null;
  var settingsPolishTimers = [];
  var settingsTagged = [];

  function bannerSrc() {
    if (bannerObjectUrl) return bannerObjectUrl;
    if (state.banner && state.banner.indexOf('idb:') !== 0) return state.banner;
    return '';
  }
  function frameStyle(f) {
    var x = Math.max(0, Math.min(100, f.x || 50));
    var y = Math.max(0, Math.min(100, f.y || 50));
    var s = Math.max(1, Math.min(3, f.scale || 1));
    return ' style="object-position:' + x + '% ' + y + '%;transform:scale(' + s +
      ');transform-origin:' + x + '% ' + y + '%"';
  }

  var SORTS = [
    { key: 'latest', label: 'LATEST' },
    { key: 'popular', label: 'MOST POPULAR' },
    { key: 'less', label: 'LESS POPULAR' },
    { key: 'rated', label: 'BEST RATED' },
    { key: 'all', label: 'ALL' }
  ];
  var TYPES = ['ALL', 'AI', 'AGENTS', 'SOFTWARE', 'APIs'];

  var CONNECTOR_CATALOG = [
    { id: 'github', name: 'GitHub', mark: 'GH', color: '#24292f' },
    { id: 'gitlab', name: 'GitLab', mark: 'GL', color: '#fc6d26' },
    { id: 'vercel', name: 'Vercel', mark: '▲', color: '#000000' },
    { id: 'netlify', name: 'Netlify', mark: 'N', color: '#00ad9f' },
    { id: 'supabase', name: 'Supabase', mark: 'S', color: '#3ecf8e' },
    { id: 'firebase', name: 'Firebase', mark: 'F', color: '#ffca28' },
    { id: 'openai', name: 'OpenAI', mark: 'OA', color: '#10a37f' },
    { id: 'anthropic', name: 'Anthropic', mark: 'A', color: '#d97757' },
    { id: 'huggingface', name: 'Hugging Face', mark: 'HF', color: '#ffd21e' },
    { id: 'docker', name: 'Docker', mark: 'D', color: '#2496ed' },
    { id: 'npm', name: 'npm', mark: 'npm', color: '#cb3837' },
    { id: 'figma', name: 'Figma', mark: 'Fi', color: '#a259ff' },
    { id: 'notion', name: 'Notion', mark: 'N', color: '#111111' },
    { id: 'slack', name: 'Slack', mark: 'Sl', color: '#611f69' },
    { id: 'discord', name: 'Discord', mark: 'Di', color: '#5865f2' },
    { id: 'stripe', name: 'Stripe', mark: 'St', color: '#635bff' },
    { id: 'cloudflare', name: 'Cloudflare', mark: 'CF', color: '#f38020' },
    { id: 'aws', name: 'AWS', mark: 'aws', color: '#ff9900' }
  ];

  /* ================================================================
   * Storage
   * ================================================================ */
  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return;
      ['name', 'handle', 'caption'].forEach(function (k) {
        if (typeof d[k] === 'string') state[k] = d[k];
      });
      if (!state.name.trim()) state.name = 'You';
      if (typeof d.avatar === 'string' || d.avatar === null) state.avatar = d.avatar;
      if (typeof d.banner === 'string' || d.banner === null) state.banner = d.banner;
      if (d.bannerType === 'image' || d.bannerType === 'video') state.bannerType = d.bannerType;
      if (typeof d.bannerPoster === 'string' && d.bannerPoster.indexOf('data:image') === 0) {
        state.bannerPoster = d.bannerPoster;
      }
      if (typeof state.banner === 'string' && state.banner.indexOf('blob:') === 0) state.banner = null;
      if (typeof state.avatar === 'string' && state.avatar.indexOf('blob:') === 0) state.avatar = null;
      if (d.bannerFrame && typeof d.bannerFrame === 'object') {
        ['x', 'y', 'scale', 'start', 'end'].forEach(function (k) {
          if (typeof d.bannerFrame[k] === 'number' && isFinite(d.bannerFrame[k])) state.bannerFrame[k] = d.bannerFrame[k];
        });
        if (typeof d.bannerFrame.muted === 'boolean') state.bannerFrame.muted = d.bannerFrame.muted;
      }
      if (d.avatarFrame && typeof d.avatarFrame === 'object') {
        ['x', 'y', 'scale'].forEach(function (k) {
          if (typeof d.avatarFrame[k] === 'number' && isFinite(d.avatarFrame[k])) state.avatarFrame[k] = d.avatarFrame[k];
        });
      }
      ['following', 'followers', 'rating', 'ratingCount'].forEach(function (k) {
        if (typeof d[k] === 'number' && isFinite(d[k])) state[k] = d[k];
      });
      if (d.connectors && typeof d.connectors === 'object') state.connectors = d.connectors;
      if (typeof d.createdAt === 'number') state.createdAt = d.createdAt;
    } catch (e) { /* corrupted storage: keep defaults */ }
  }

  function save() {
    try {
      var copy = {};
      Object.keys(state).forEach(function (k) { copy[k] = state[k]; });
      if (typeof copy.banner === 'string' && copy.banner.indexOf('blob:') === 0) copy.banner = null;
      if (typeof copy.avatar === 'string' && copy.avatar.indexOf('blob:') === 0) copy.avatar = null;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
      return true;
    } catch (e) {
      toast('Storage full: that file is too large to keep on this device');
      return false;
    }
  }

  /* ================================================================
   * Helpers
   * ================================================================ */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function tr(key, fallback) {
    return window.SuperioI18n ? window.SuperioI18n.t(key) : fallback;
  }
  function numOrNull(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : null;
  }
  function fmtCount(n) {
    if (n == null) return '';
    if (Math.abs(n) >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (Math.abs(n) >= 10000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    return n.toLocaleString();
  }
  function parseTime(v) {
    if (v == null) return 0;
    if (typeof v === 'number') return v;
    var t = new Date(v).getTime();
    return isNaN(t) ? 0 : t;
  }
  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function matches(text) {
    if (!ui.query.trim()) return true;
    var hay = norm(text);
    return norm(ui.query).split(/\s+/).every(function (tok) {
      return !tok || hay.indexOf(tok) !== -1;
    });
  }
  function sortLabel() {
    for (var i = 0; i < SORTS.length; i++) if (SORTS[i].key === ui.sort) return SORTS[i].label;
    return 'LATEST';
  }
  function getMemberSince() {
    try {
      return new Date(state.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    } catch (e) { return ''; }
  }
  function handleLabel() {
    var h = (state.handle || '').trim().replace(/^@/, '');
    return h ? '@' + h : '';
  }

  /* ================================================================
   * Real data sources (defensive, read-only)
   * ================================================================ */
  function readState() {
    var candidates = [
      window.SuperioX && window.SuperioX.state,
      window.SuperioXBench && window.SuperioXBench.state,
      window.SuperioState
    ];
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i] && typeof candidates[i] === 'object') return candidates[i];
    }
    return {};
  }

  function accountStats() {
    var st = readState();
    var acct = st.account || st.profile || st.user ||
      (window.SuperioX && (window.SuperioX.account || window.SuperioX.profile)) || {};
    function pick(key, alt) {
      var v = numOrNull(acct[key]);
      if (v == null && alt) v = numOrNull(acct[alt]);
      if (v == null) v = numOrNull(state[key]);
      return v;
    }
    return {
      following: pick('following', 'followingCount'),
      followers: pick('followers', 'followersCount'),
      rating: pick('rating', 'averageRating'),
      ratingCount: pick('ratingCount', 'ratings')
    };
  }

  function typeFrom(raw, fallback) {
    var s = norm(raw && (raw.type || raw.kind || raw.category || ''));
    if (s.indexOf('agent') !== -1) return 'AGENTS';
    if (s.indexOf('api') !== -1) return 'APIs';
    if (s.indexOf('software') !== -1 || s.indexOf('app') !== -1 ||
        s.indexOf('project') !== -1 || s.indexOf('code') !== -1 ||
        s.indexOf('template') !== -1 || s.indexOf('tool') !== -1) return 'SOFTWARE';
    if (s.indexOf('ai') !== -1 || s.indexOf('model') !== -1) return 'AI';
    return fallback;
  }

  function normalizeCreation(raw, fallbackType, idPrefix) {
    if (!raw || typeof raw !== 'object') return null;
    var id = raw.id != null ? String(raw.id)
      : (raw.projectId != null ? String(raw.projectId) : '');
    var title = String(raw.title || raw.name || '').trim();
    if (!id && !title) return null;
    if (!id) id = idPrefix + ':' + norm(title);
    if (!title) title = id;
    if (/^(prj[_-])?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(title) ||
        /^prj[_-][0-9a-f-]{8,}$/i.test(title)) {
      title = 'Untitled project';
    }
    var media = [];
    if (Array.isArray(raw.media)) media = raw.media.filter(function (m) { return typeof m === 'string'; });
    else if (Array.isArray(raw.images)) media = raw.images.filter(function (m) { return typeof m === 'string'; });
    var image = raw.image || raw.cover || raw.thumbnail || raw.poster || media[0] || null;
    if (image && media.indexOf(image) === -1) media.unshift(image);
    var popularity = numOrNull(raw.views);
    if (popularity == null) popularity = numOrNull(raw.uses);
    if (popularity == null) popularity = numOrNull(raw.runs);
    if (popularity == null) popularity = numOrNull(raw.installs);
    if (popularity == null) popularity = numOrNull(raw.downloads);
    return {
      id: idPrefix + ':' + id,
      rawId: id,
      title: title,
      type: typeFrom(raw, fallbackType),
      subtitle: String(raw.caption || raw.description || raw.category || raw.status || '').trim(),
      status: String(raw.status || raw.state || '').trim(),
      image: typeof image === 'string' ? image : null,
      media: media,
      popularity: popularity,
      rating: numOrNull(raw.rating != null ? raw.rating : raw.averageRating),
      ratingCount: numOrNull(raw.ratingCount != null ? raw.ratingCount : raw.ratings),
      duration: typeof raw.duration === 'string' ? raw.duration : null,
      price: (typeof raw.price === 'string' && raw.price) ? raw.price
        : (numOrNull(raw.price) > 0 ? '$' + raw.price : null),
      time: Math.max(
        parseTime(raw.updatedAt || raw.updated_at || raw.modifiedAt),
        parseTime(raw.createdAt || raw.created_at || raw.completedAt || raw.startedAt)
      ),
      raw: raw
    };
  }

  function creationsFromLocalStorage() {
    var out = [];
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var key = window.localStorage.key(i);
        if (!key) continue;
        var agent = key.match(/^cdx:agent:(.+)$/);
        if (agent) {
          var a = normalizeCreation({ id: agent[1], name: agent[1] }, 'AGENTS', 'agent');
          if (a) out.push(a);
          continue;
        }
        var session = key.match(/^cdx:session:(.+)$/);
        if (session) {
          var s = normalizeCreation({ id: session[1], name: session[1] }, 'SOFTWARE', 'project');
          if (s) out.push(s);
          continue;
        }
        if (/project/i.test(key)) {
          try {
            var parsed = JSON.parse(window.localStorage.getItem(key) || 'null');
            var arr = Array.isArray(parsed) ? parsed : (parsed && (parsed.projects || parsed.items));
            if (Array.isArray(arr)) {
              arr.forEach(function (p) {
                var np = normalizeCreation(p, 'SOFTWARE', 'project');
                if (np) out.push(np);
              });
            }
          } catch (e) { /* not JSON projects: skip */ }
        }
      }
    } catch (e) { /* storage unavailable */ }
    return out;
  }

  function collectCreations() {
    var st = readState();
    var all = [];
    function add(list, fallbackType, prefix) {
      if (!Array.isArray(list)) return;
      list.forEach(function (raw) {
        var c = normalizeCreation(raw, fallbackType, prefix);
        if (c) all.push(c);
      });
    }
    add(st.creations || st.posts, 'SOFTWARE', 'creation');
    add(st.experiments, 'AI', 'experiment');
    add(st.agents, 'AGENTS', 'agent');
    add(st.apis, 'APIs', 'api');
    add(st.software || st.apps || st.projects, 'SOFTWARE', 'project');
    all = all.concat(creationsFromLocalStorage());
    ui.remoteProjects.forEach(function (p) {
      var c = normalizeCreation(p, 'SOFTWARE', 'project');
      if (c) all.push(c);
    });
    var seen = {}, deduped = [];
    all.forEach(function (c) {
      if (seen[c.id]) return;
      seen[c.id] = true;
      deduped.push(c);
    });
    return deduped;
  }

  function discoverProjects() {
    if (ui.discovering) return;
    var service = window.SuperioX && window.SuperioX.codeService;
    if (!service) return;
    var methods = ['listProjects', 'getProjects', 'listAllProjects', 'getAllProjects', 'fetchProjects', 'allProjects'];
    ui.discovering = true;
    var chain = Promise.resolve(null);
    methods.forEach(function (name) {
      chain = chain.then(function (result) {
        if (result && result.length) return result;
        if (typeof service[name] !== 'function') return result;
        return Promise.resolve()
          .then(function () { return service[name](); })
          .then(function (arr) { return Array.isArray(arr) && arr.length ? arr : result; })
          .catch(function () { return result; });
      });
    });
    chain.then(function (result) {
      ui.discovering = false;
      if (result && result.length) {
        var alreadyPainted = !!(ui.remoteProjects && ui.remoteProjects.length);
        ui.remoteProjects = result;
        if (!alreadyPainted && section && !section.hidden &&
            !(window.AppSettings && window.AppSettings.isOpen())) render(true);
      }
    });
  }

  function visibleCreations() {
    var list = collectCreations().filter(function (c) {
      if (ui.typeFilter !== 'ALL' && c.type !== ui.typeFilter) return false;
      return matches(c.title + ' ' + c.rawId + ' ' + c.type + ' ' + c.subtitle + ' ' + c.status);
    });
    function pop(c) { return c.popularity == null ? -1 : c.popularity; }
    if (ui.sort === 'popular') {
      list.sort(function (a, b) { return pop(b) - pop(a) || b.time - a.time; });
    } else if (ui.sort === 'less') {
      list.sort(function (a, b) {
        var pa = a.popularity == null ? Infinity : a.popularity;
        var pb = b.popularity == null ? Infinity : b.popularity;
        return pa - pb || b.time - a.time;
      });
    } else if (ui.sort === 'rated') {
      list.sort(function (a, b) {
        var ra = a.rating == null ? -1 : a.rating;
        var rb = b.rating == null ? -1 : b.rating;
        return rb - ra || (b.ratingCount || 0) - (a.ratingCount || 0) || b.time - a.time;
      });
    } else if (ui.sort === 'latest') {
      list.sort(function (a, b) { return b.time - a.time; });
    }
    /* 'all' keeps source order, every type already allowed by filter */
    return list;
  }

  function connectorCatalog() {
    var ext = window.SuperioConnectors;
    if (ext && Array.isArray(ext.catalog) && ext.catalog.length) {
      return ext.catalog.map(function (c) {
        return {
          id: String(c.id || norm(c.name)),
          name: String(c.name || c.id || ''),
          mark: String(c.mark || (c.name || '?').slice(0, 2)),
          color: c.color || '#333'
        };
      }).filter(function (c) { return c.name; });
    }
    return CONNECTOR_CATALOG;
  }

  /* ================================================================
   * Icons (SVG, stroke style like the rest of the app)
   * ================================================================ */
  function svg(paths) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  }
  var ICON = {
    camera: svg('<path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/>'),
    dots: svg('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
    plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    x: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
    chev: svg('<polyline points="9 18 15 12 9 6"/>'),
    chevDown: svg('<polyline points="6 9 12 15 18 9"/>'),
    sliders: svg('<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>'),
    eye: svg('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'),
    clock: svg('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'),
    share: svg('<path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>'),
    check: svg('<polyline points="20 6 9 17 4 12"/>'),
    inf: svg('<path d="M6.5 8C3.5 8 2 10 2 12s1.5 4 4.5 4c4 0 5.5-8 11-8 3 0 4.5 2 4.5 4s-1.5 4-4.5 4c-5.5 0-7-8-11-8z"/>'),
    note: svg('<path d="M9.2 3h5.6"/><path d="M10.2 3v5.2L5 17.1a2.6 2.6 0 0 0 2.3 3.9h9.4a2.6 2.6 0 0 0 2.3-3.9l-5.2-8.9V3"/><path d="M7.5 14h9"/>'),
    list: svg('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>'),
    cal: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'),
    spark: svg('<path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z"/>'),
    palette: svg('<path d="M12 22a10 10 0 110-20c5.5 0 10 4.5 10 10 0 1.7-1.3 3-3 3h-2.5a2 2 0 00-1.4 3.4c.3.3.4.7.4 1.1A2.5 2.5 0 0113 22z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16.5" cy="10.5" r="1"/>'),
    shield: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
    down: svg('<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
    up: svg('<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>'),
    info: svg('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'),
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>',
    back10: svg('<polyline points="11 17 6 12 11 7"/><polyline points="18 17 13 12 18 7"/>'),
    fwd10: svg('<polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/>'),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.58 1.58 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.58 1.58 0 0 0-1.82-.33 1.58 1.58 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.58 1.58 0 0 0 9 19.4a1.58 1.58 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.58 1.58 0 0 0 .33-1.82 1.58 1.58 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.58 1.58 0 0 0 4.6 9a1.58 1.58 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.58 1.58 0 0 0 1.82.33H9a1.58 1.58 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.58 1.58 0 0 0 1 1.51 1.58 1.58 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.58 1.58 0 0 0-.33 1.82V9a1.58 1.58 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.58 1.58 0 0 0-1.51 1z"/>')
  };

  /* ================================================================
   * Render pieces
   * ================================================================ */
  function menuHtml(items) {
    return '<div class="you-menu" role="menu">' + items.map(function (it) {
      return '<button type="button" class="you-menu-item' + (it.active ? ' is-active' : '') +
        '" data-act="' + esc(it.act) + '"' +
        (it.value != null ? ' data-value="' + esc(it.value) + '"' : '') + '>' +
        '<span>' + esc(it.label) + '</span>' +
        (it.active ? '<span class="you-menu-check">' + ICON.check + '</span>' : '') +
        '</button>';
    }).join('') + '</div>';
  }

  function heroHtml() {
    var stats = accountStats();
    var initial = (state.name || 'You').trim().charAt(0).toUpperCase() || 'Y';
    var bannerInner = '';
    var bSrc = bannerSrc();
    var isVideoBanner = !!(bSrc && state.bannerType === 'video');
    if (isVideoBanner) {
      bannerInner = '<video class="you-banner-media" data-trim="1" src="' + esc(bSrc) + '"' +
        (state.bannerPoster ? ' poster="' + esc(state.bannerPoster) + '"' : '') +
        frameStyle(state.bannerFrame) +
        ' autoplay muted loop playsinline webkit-playsinline preload="auto"' +
        ' disablepictureinpicture disableremoteplayback aria-hidden="true"></video>';
    } else if (bSrc) {
      bannerInner = '<img class="you-banner-media" src="' + esc(bSrc) + '" alt=""' +
        frameStyle(state.bannerFrame) + '>';
    } else if (state.bannerType === 'video' && state.bannerPoster) {
      /* Video blob still loading from IndexedDB: poster, not a blank. */
      bannerInner = '<img class="you-banner-media" src="' + esc(state.bannerPoster) +
        '" alt=""' + frameStyle(state.bannerFrame) + '>';
    }
    var avatarInner = state.avatar
      ? '<img src="' + esc(state.avatar) + '" alt=""' + frameStyle(state.avatarFrame) + '>'
      : '<span class="you-avatar-initial">' + esc(initial) + '</span>';

    var statItems = [];
    if (stats.following != null) {
      statItems.push('<div class="you-stat"><span class="you-stat-value">' +
        esc(fmtCount(stats.following)) + '</span><span class="you-stat-label">FOLLOWING</span></div>');
    }
    if (stats.followers != null) {
      statItems.push('<div class="you-stat"><span class="you-stat-value">' +
        esc(fmtCount(stats.followers)) + '</span><span class="you-stat-label">FOLLOWERS</span></div>');
    }
    if (stats.rating != null && stats.ratingCount > 0) {
      statItems.push('<div class="you-stat"><span class="you-stat-value">' +
        esc(stats.rating.toFixed(1)) + '</span><span class="you-stat-label">AVERAGE RATING</span>' +
        '<span class="you-stat-sub">' + esc(fmtCount(stats.ratingCount)) + ' ratings</span></div>');
    }

    var heroMenu = ui.menu === 'hero' ? menuHtml([
      { act: 'edit-name', label: 'Edit name' },
      { act: 'edit-caption', label: 'Edit caption' },
      { act: 'pick-banner', label: 'Change banner' },
      { act: 'pick-avatar', label: 'Change avatar' },
      { act: 'share-profile', label: 'Share profile' },
      { act: 'open-settings', label: 'Settings' }
    ]) : '';

    return '' +
    '<div class="you-hero">' +
      '<div class="you-banner"><div class="you-banner-clip' +
        (isVideoBanner
          ? ' is-video" data-act="open-banner" role="button" tabindex="0" aria-label="Watch banner video'
          : '') + '">' + bannerInner +
        '<div class="you-banner-shade"></div></div>' +
        '<button type="button" class="you-glass-btn you-banner-camera" data-act="pick-banner" aria-label="Change banner">' + ICON.camera + '</button>' +
        '<div class="you-banner-actions">' +
          '<button type="button" class="you-glass-btn" data-act="toggle-search" aria-label="Search YOU" aria-expanded="' + ui.searchOpen + '">' + ICON.search + '</button>' +
          '<div class="you-menu-root you-menu-root-right" data-menu-root>' +
            '<button type="button" class="you-glass-btn" data-act="hero-menu" aria-label="More options" aria-haspopup="menu">' + ICON.dots + '</button>' +
            heroMenu +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="you-search' + (ui.searchOpen ? ' is-open' : '') + '">' +
        '<div class="you-search-bar">' + ICON.search +
          '<input id="you-search-input" type="search" value="' + esc(ui.query) +
            '" placeholder="Search your creations, connectors, settings" autocomplete="off" aria-label="Search YOU">' +
          (ui.query
            ? '<button type="button" class="you-search-clear" data-act="clear-search" aria-label="Clear search">' + ICON.x + '</button>'
            : '') +
        '</div>' +
      '</div>' +
      '<div class="you-identity">' +
        '<button type="button" class="you-avatar" data-act="pick-avatar" aria-label="Change avatar">' +
          '<span class="you-avatar-ring">' + avatarInner + '</span>' +
          '<span class="you-avatar-plus">' + ICON.plus + '</span>' +
        '</button>' +
        '<input id="you-name-input" class="you-name" type="text" value="' + esc(state.name) +
          '" maxlength="40" placeholder="Your name" aria-label="Your name" autocomplete="off">' +
        (handleLabel() ? '<p class="you-handle">' + esc(handleLabel()) + '</p>' : '') +
        (statItems.length ? '<div class="you-stats">' + statItems.join('') + '</div>' : '') +
        '<textarea id="you-caption-input" class="you-caption" rows="2" maxlength="160" ' +
          'placeholder="Add a caption" aria-label="Caption">' + esc(state.caption) + '</textarea>' +
        (getMemberSince() ? '<p class="you-member">Member since ' + esc(getMemberSince()) + '</p>' : '') +
      '</div>' +
    '</div>';
  }

  function metricLabel(c) {
    if (c.popularity != null) return fmtCount(c.popularity) + ' views';
    if (c.rating != null && c.ratingCount > 0) return c.rating.toFixed(1) + ' rating';
    if (c.status) return c.status;
    return '';
  }

  function latestHtml(creations) {
    var searching = !!ui.query.trim();
    if (searching && !creations.length) return '';
    var heights = [150, 190, 132, 172, 202, 142, 182, 136, 196];
    var slots = creations.slice();
    if (!searching && slots.length < 9) {
      while (slots.length < 9) slots.push(null); /* moving squares fill the rest */
    }
    var columns = [[], [], []];
    slots.forEach(function (c, i) { columns[i % 3].push({ c: c, h: heights[i % heights.length] }); });

    var colsHtml = columns.map(function (col, ci) {
      var cards = col.map(function (item) {
        if (!item.c) {
          return '<div class="you-square" style="height:' + item.h + 'px" aria-hidden="true"></div>';
        }
        var c = item.c;
        var media = c.image
          ? '<img class="you-latest-img" src="' + esc(c.image) + '" alt="" loading="lazy">'
          : '<span class="you-latest-initial">' + esc(c.title.charAt(0).toUpperCase()) + '</span>';
        var metric = metricLabel(c);
        return '<button type="button" class="you-latest-card" style="height:' + item.h + 'px" ' +
          'data-act="open-creation" data-value="' + esc(c.id) + '">' + media +
          '<span class="you-type-badge">' + esc(c.type) + '</span>' +
          '<span class="you-latest-shade"></span>' +
          '<span class="you-latest-text"><span class="you-latest-title">' + esc(c.title) + '</span>' +
          (metric ? '<span class="you-latest-metric">' + esc(metric) + '</span>' : '') +
          '</span></button>';
      }).join('');
      return '<div class="you-latest-col you-latest-col-' + ci + '"><div class="you-latest-track">' +
        cards + '</div></div>';
    }).join('');

    var sortMenu = ui.menu === 'sort' ? menuHtml(SORTS.map(function (s) {
      return { act: 'set-sort', value: s.key, label: s.label, active: ui.sort === s.key };
    })) : '';
    var filterMenu = ui.menu === 'filter' ? menuHtml(TYPES.map(function (t) {
      return {
        act: 'set-type', value: t,
        label: t === 'ALL' ? 'ALL TYPES' : t,
        active: ui.typeFilter === t
      };
    })) : '';

    return '' +
    '<section class="you-block" aria-label="Latest creations">' +
      '<div class="you-block-head">' +
        '<div class="you-menu-root" data-menu-root>' +
          '<button type="button" class="you-block-title" data-act="sort-menu" aria-haspopup="menu">' +
            '<span>' + esc(sortLabel()) + '</span>' + ICON.chevDown +
          '</button>' + sortMenu +
        '</div>' +
        '<div class="you-menu-root you-menu-root-right" data-menu-root>' +
          '<button type="button" class="you-filter-btn" data-act="filter-menu" aria-haspopup="menu">' +
            ICON.sliders + '<span>' + esc(ui.typeFilter === 'ALL' ? 'ALL' : ui.typeFilter) + '</span>' +
          '</button>' + filterMenu +
        '</div>' +
      '</div>' +
      '<div class="you-latest' + (searching || ui.menu ? ' is-paused' : '') + '">' + colsHtml + '</div>' +
    '</section>';
  }

  function railHtml(creations) {
    if (!creations.length) return '';
    var initial = (state.name || 'You').trim().charAt(0).toUpperCase() || 'Y';
    var avatar = state.avatar
      ? '<img src="' + esc(state.avatar) + '" alt="">'
      : '<span>' + esc(initial) + '</span>';
    var cards = creations.map(function (c) {
      var first = c.media[0] || c.image;
      var mediaHtml;
      if (first && /\.(mp4|webm|mov)(\?|$)/i.test(first)) {
        mediaHtml = '<video class="you-card-media" src="' + esc(first) + '" muted loop playsinline></video>';
      } else if (first) {
        mediaHtml = '<img class="you-card-media" src="' + esc(first) + '" alt="" loading="lazy">';
      } else {
        mediaHtml = '<span class="you-card-initial">' + esc(c.title.charAt(0).toUpperCase()) + '</span>';
      }
      var dots = c.media.length > 1
        ? '<span class="you-card-dots">' + c.media.map(function (_, i) {
            return '<span class="' + (i === 0 ? 'is-on' : '') + '"></span>';
          }).join('') + '</span>'
        : '';
      var pills = [];
      if (c.popularity != null) {
        pills.push('<span class="you-pill">' + ICON.eye + esc(fmtCount(c.popularity)) + ' views</span>');
      }
      if (c.duration) pills.push('<span class="you-pill">' + ICON.clock + esc(c.duration) + '</span>');
      if (c.rating != null && c.ratingCount > 0) {
        pills.push('<span class="you-pill">★ ' + esc(c.rating.toFixed(1)) + '</span>');
      }
      if (c.price) pills.push('<span class="you-pill">' + esc(c.price) + '</span>');
      var cardMenu = ui.menu === 'card:' + c.id ? menuHtml([
        { act: 'edit-creation', value: c.id, label: 'Edit' },
        { act: 'list-creation', value: c.id, label: 'List in Marketplace' },
        { act: 'share-creation', value: c.id, label: 'Share' }
      ]) : '';
      return '' +
      '<article class="you-card">' +
        '<div class="you-card-head">' +
          '<span class="you-card-avatar">' + avatar + '</span>' +
          '<span class="you-card-head-text">' +
            '<span class="you-card-title">' + esc(c.title) + '</span>' +
            '<span class="you-card-sub">' + esc(handleLabel() || c.type) + '</span>' +
          '</span>' +
          '<button type="button" class="you-open-btn" data-act="open-creation" data-value="' + esc(c.id) + '">OPEN</button>' +
          '<div class="you-menu-root you-menu-root-right" data-menu-root>' +
            '<button type="button" class="you-card-dots-btn" data-act="card-menu" data-value="' + esc(c.id) +
              '" aria-label="Creation options" aria-haspopup="menu">' + ICON.dots + '</button>' + cardMenu +
          '</div>' +
        '</div>' +
        '<button type="button" class="you-card-media-wrap" data-act="open-creation" data-value="' + esc(c.id) + '">' +
          mediaHtml + '<span class="you-type-badge">' + esc(c.type) + '</span>' + dots +
        '</button>' +
        (c.subtitle ? '<p class="you-card-caption">' + esc(c.subtitle) + '</p>' : '') +
        '<div class="you-card-pills">' + pills.join('') +
          '<button type="button" class="you-pill you-pill-share" data-act="share-creation" data-value="' + esc(c.id) + '">' +
            ICON.share + '<span>Share</span></button>' +
        '</div>' +
      '</article>';
    }).join('');
    return '<section class="you-block" aria-label="Your creations">' +
      '<div class="you-rail">' + cards + '</div></section>';
  }

  function connectorTile(c, duplicate) {
    var connected = !!state.connectors[c.id];
    return '<button type="button" class="you-connector' + (connected ? ' is-connected' : '') + '"' +
      (duplicate ? ' tabindex="-1" aria-hidden="true"' : '') +
      ' data-act="toggle-connector" data-value="' + esc(c.id) + '">' +
      '<span class="you-connector-mark" style="background:' + esc(c.color) + '">' + esc(c.mark) + '</span>' +
      '<span class="you-connector-name">' + esc(c.name) + '</span>' +
      (connected ? '<span class="you-connector-check">' + ICON.check + '</span>' : '') +
      '</button>';
  }

  function connectorsHtml() {
    var catalog = connectorCatalog();
    var searching = !!ui.query.trim();
    var visible = catalog.filter(function (c) { return matches(c.name + ' connector'); });
    if (searching && !visible.length) return '';
    var body;
    if (searching) {
      body = '<div class="you-connectors-static">' +
        visible.map(function (c) { return connectorTile(c, false); }).join('') + '</div>';
    } else {
      var half = Math.ceil(catalog.length / 2);
      var rows = [catalog.slice(0, half), catalog.slice(half)];
      body = rows.map(function (row, ri) {
        var tiles = row.map(function (c) { return connectorTile(c, false); }).join('') +
          row.map(function (c) { return connectorTile(c, true); }).join('');
        return '<div class="you-marquee"><div class="you-marquee-track' +
          (ri === 1 ? ' is-reverse' : '') + '">' + tiles + '</div></div>';
      }).join('');
    }
    return '' +
    '<section class="you-block you-connectors" aria-label="Connectors">' +
      '<div class="you-block-head"><h3 class="you-block-heading">CONNECTORS</h3></div>' +
      '<div class="you-connectors-box">' + body + '</div>' +
    '</section>';
  }

  function settingsRows() {
    var themePref = (window.SuperioSettings && window.SuperioSettings.get('appearance.theme')) || 'auto';
    var themeLabel = tr('val.' + themePref, themePref.charAt(0).toUpperCase() + themePref.slice(1));
    var version = window.SuperioSettings ? window.SuperioSettings.APP_VERSION : '0.1.0';
    var versionLabel = 'v' + String(version).split('.').slice(0, 2).join('.');
    return [
      { action: 'appearance', icon: ICON.palette, label: tr('cat.appearance', 'Appearance'), value: themeLabel },
      { action: 'security', icon: ICON.shield, label: tr('profile.row.security', 'Security') },
      { action: 'export', icon: ICON.down, label: tr('item.export', 'Export data') },
      { action: 'import', icon: ICON.up, label: tr('item.import', 'Import data') },
      { action: 'about', icon: ICON.info, label: tr('cat.about', 'About SUPERIO-X'), value: versionLabel },
      { action: 'all', icon: ICON.gear, label: tr('settings.all', 'All settings') }
    ];
  }

  function settingsHtml() {
    var rows = settingsRows().filter(function (r) {
      return matches(r.label + ' settings ' + (r.value || ''));
    });
    if (ui.query.trim() && !rows.length) return '';
    return '' +
    '<section class="you-block" aria-label="Settings">' +
      '<div class="you-block-head"><h3 class="you-block-heading">' +
        esc(tr('settings.title', 'Settings')) + '</h3></div>' +
      '<div class="profile-list">' + rows.map(function (r) {
        return '<button class="profile-list-item" type="button" data-act="settings" data-value="' + esc(r.action) + '">' +
          '<span class="profile-list-icon">' + r.icon + '</span>' +
          '<span class="profile-list-label">' + esc(r.label) + '</span>' +
          (r.value ? '<span class="profile-list-value">' + esc(r.value) + '</span>' : '') +
          '<span class="profile-list-chevron">' + ICON.chev + '</span></button>';
      }).join('') + '</div>' +
      '<p class="you-madeby">MADE BY SUPERIOX WITH LOVE</p>' +
    '</section>';
  }

  function accountMoreHtml() {
    if (ui.query.trim() &&
        !matches('Superiox Account Center control experience security sync More of Superiox coming soon')) {
      return '';
    }
    return '' +
    '<button class="account-center-card" type="button" data-act="account-center">' +
      '<span class="account-center-icon">' + ICON.inf + '</span>' +
      '<span class="account-center-body">' +
        '<span class="account-center-title">SUPERIOX ACCOUNT CENTER</span>' +
        '<span class="account-center-desc">Control your experience, security, and sync across all your apps.</span>' +
      '</span>' +
      '<span class="account-center-chevron">' + ICON.chev + '</span>' +
    '</button>' +
    '<section class="you-block" aria-label="More of Superiox">' +
      '<div class="you-block-head"><h3 class="you-block-heading you-block-heading-dim">MORE OF SUPERIOX</h3></div>' +
      '<p class="you-more-coming">COMING SOON</p>' +
    '</section>';
  }

  function render(keepSearchFocus) {
    if (!section) return;
    if (window.AppSettings && window.AppSettings.isOpen()) {
      /* Keep the live .settings-view node. Replacing it mid-transition
       * snaps Settings open/drill/close on phones. */
      if (!section.querySelector('.settings-view')) window.AppSettings.render(section);
      tagSettings();
      return;
    }
    stopSettingsWatch();
    var creations = visibleCreations();
    currentCreations = creations;
    var latest = latestHtml(creations);
    var rail = railHtml(creations);
    var connectors = connectorsHtml();
    var settings = settingsHtml();
    var accountMore = accountMoreHtml();
    var noResults = ui.query.trim() && !latest && !rail && !connectors && !settings && !accountMore;

    section.innerHTML =
      heroHtml() +
      '<div class="you-body">' +
        latest + rail + connectors + settings + accountMore +
        (noResults ? '<p class="you-no-results">No results in YOU for “' + esc(ui.query.trim()) + '”</p>' : '') +
        '<div class="profile-footer"><p>SUPERIO-X-BENCHMARK</p>' +
        '<p class="profile-footer-sub">Made with care.</p></div>' +
      '</div>';

    /* Move the SAME banner <video> into the fresh hero. Recreating it
       (the old innerHTML-only render) restarted the loop on every
       render: the ... menu, search, camera, everything. */
    var placeholder = section.querySelector('.you-banner-media[data-trim]');
    if (bannerViewer) {
      if (placeholder) placeholder.remove(); /* real video is in the big viewer */
    } else if (placeholder) {
      var persistent = syncBannerVideoEl();
      if (persistent && persistent !== placeholder) placeholder.replaceWith(persistent);
    }
    bindBannerVideo();
    if (keepSearchFocus && ui.searchOpen) {
      var input = section.querySelector('#you-search-input');
      if (input) {
        input.focus();
        var end = input.value.length;
        try { input.setSelectionRange(end, end); } catch (e) { /* search inputs may reject */ }
      }
    }
  }

  /* ================================================================
   * Actions
   * ================================================================ */
  function findCreation(id) {
    for (var i = 0; i < currentCreations.length; i++) {
      if (currentCreations[i].id === id) return currentCreations[i];
    }
    return null;
  }
  function goView(view) {
    try {
      if (window.SuperioNav && typeof window.SuperioNav.setView === 'function') {
        window.SuperioNav.setView(view); return true;
      }
      if (window.SuperioNav && typeof window.SuperioNav.show === 'function') {
        window.SuperioNav.show(view); return true;
      }
    } catch (e) { /* fall through */ }
    return false;
  }
  function openCreation(c) {
    if (!c) return;
    document.dispatchEvent(new CustomEvent('superio:open-creation', { detail: c }));
    var service = window.SuperioX && window.SuperioX.codeService;
    if (service && typeof service.openProject === 'function' &&
        (c.type === 'SOFTWARE' || c.type === 'AGENTS')) {
      try { service.openProject(c.rawId); } catch (e) { /* noop */ }
      goView('code');
      return;
    }
    if (c.type === 'SOFTWARE' || c.type === 'AGENTS') { goView('code'); return; }
    toast(c.title);
  }
  function shareText(title, text) {
    if (navigator.share) {
      navigator.share({ title: title, text: text }).catch(function () { /* user cancelled */ });
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('Copied'); });
      return;
    }
    toast(text);
  }
  function toggleConnector(id) {
    var catalog = connectorCatalog();
    var c = null;
    catalog.forEach(function (x) { if (x.id === id) c = x; });
    if (!c) return;
    var willConnect = !state.connectors[id];
    function apply() {
      if (willConnect) state.connectors[id] = true;
      else delete state.connectors[id];
      save();
      render(true);
      toast(c.name + (willConnect ? ' connected on this device' : ' disconnected'));
    }
    var ext = window.SuperioConnectors;
    var fn = ext && (willConnect ? ext.connect : ext.disconnect);
    if (typeof fn === 'function') {
      Promise.resolve()
        .then(function () { return fn(id); })
        .then(apply)
        .catch(function () { toast(c.name + ' could not be ' + (willConnect ? 'connected' : 'disconnected')); });
    } else {
      apply();
    }
  }


  /* ================================================================
   * Settings sizing
   * AppSettings owns its markup and may render inside #view-you or
   * as a body overlay, so profile.css cannot rely on one class
   * name. Tag the real root wherever it lands; the scoped rules in
   * profile.css (.you-settings-root) then bring it to normal app
   * scale. Internal navigation re-renders inside that root, so
   * watch it and re-polish new nodes.
   * ================================================================ */
  function stopSettingsWatch() {
    if (settingsObserver) { settingsObserver.disconnect(); settingsObserver = null; }
    if (settingsTimer) { clearTimeout(settingsTimer); settingsTimer = null; }
    settingsPolishTimers.forEach(function (t) { clearTimeout(t); });
    settingsPolishTimers = [];
    settingsRoot = null;
    settingsTagged = [];
    Array.prototype.forEach.call(
      document.querySelectorAll('.you-settings-root'), function (el) {
        el.classList.remove('you-settings-root');
      });
  }
  function inProfileBody(el) {
    return !!(el.closest && el.closest('.you-hero, .you-body'));
  }
  function settingsCandidates() {
    var out = settingsTagged.filter(function (el) { return el.isConnected; });
    function push(el) {
      if (el && el !== section && el !== document.body &&
          el !== document.documentElement && el.tagName !== 'MAIN' &&
          !inProfileBody(el) && !(el.querySelector &&
            el.querySelector('.you-hero, .you-body')) &&
          out.indexOf(el) === -1) out.push(el);
    }
    function climbToPanel(el) {
      var node = el;
      for (var up = 0; up < 8 && node && node !== document.body; up++) {
        var cs = window.getComputedStyle(node);
        var parent = node.parentElement;
        if (cs.position === 'fixed' || cs.position === 'absolute' ||
            !parent || parent === document.body ||
            (node.offsetWidth >= window.innerWidth * 0.92 &&
             node.offsetHeight >= 240)) return node;
        node = parent;
      }
      return el;
    }
    if (section) {
      Array.prototype.forEach.call(section.children, function (ch) {
        if (!ch.classList.contains('you-hero') && !ch.classList.contains('you-body')) push(ch);
      });
    }
    /* Anywhere in the document, not just body children: the panel
       may be pre-created hidden at init and only unhidden on open,
       under a generic class, inside main or another wrapper. */
    Array.prototype.forEach.call(
      document.querySelectorAll('[class*="setting" i], [id*="setting" i]'),
      function (el) {
        if (inProfileBody(el)) return;
        var covered = out.some(function (r) { return r.contains(el); });
        if (!covered) push(climbToPanel(el));
      });
    if (out.length) return out;
    /* Last resort: find known settings text outside the profile
       list and climb to the panel that contains it. */
    var anchors = ['Data & Storage', 'Billing & Subscription',
      'Developer Settings', 'Interface density', 'Business backend',
      'Security & Privacy', 'Requires backend', 'System Appearance'];
    var all = document.querySelectorAll('div, section, aside, main');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (inProfileBody(el) || !el.textContent ||
          (el.querySelector && el.querySelector('.you-hero, .you-body'))) continue;
      var hit = anchors.some(function (a) { return el.textContent.indexOf(a) !== -1; });
      if (!hit) continue;
      push(climbToPanel(el));
      return out;
    }
    return out;
  }
  function settingsScreenOf(root, el) {
    var rootW = root.getBoundingClientRect().width || window.innerWidth;
    var node = el.parentElement;
    for (var up = 0; up < 8 && node && node !== root; up++) {
      if (node.querySelectorAll &&
          node.querySelectorAll('.you-set-title').length > 1) break;
      var r = node.getBoundingClientRect();
      if (r.width >= rootW * 0.85 && r.height >= 240 &&
          node.querySelector &&
          node.querySelector('.you-set-card, .you-set-row')) return node;
      node = node.parentElement;
    }
    return null;
  }
  /* Both screens' top letters showed at once because the incoming
     screen inside the opaque root was itself transparent/fading.
     Tag each real inner screen so profile.css can paint it solid
     at full opacity. Once settled, a screen that has finished
     leaving (no pointer events / fading out / marked leaving)
     stops painting altogether. */
  function classifySettingsScreens(root, settled) {
    var screens = [];
    Array.prototype.forEach.call(
      root.querySelectorAll('.you-set-title, .you-set-back'), function (el) {
        var scr = settingsScreenOf(root, el);
        if (scr && screens.indexOf(scr) === -1) screens.push(scr);
      });
    Array.prototype.forEach.call(
      root.querySelectorAll('.you-set-screen'), function (el) {
        if (screens.indexOf(el) === -1) {
          el.classList.remove('you-set-screen', 'you-set-screen-live',
            'you-set-screen-active', 'you-set-screen-cover',
            'you-set-screen-done');
        }
      });
    if (!screens.length) return screens;
    var active = null, activeScore = -Infinity;
    screens.forEach(function (scr, idx) {
      var cs = window.getComputedStyle(scr);
      var cn = String(scr.className || '')
        .replace(/you-set-screen(-live|-active|-cover|-done)?/g, '');
      var inlineOpacity = scr.style && scr.style.opacity !== ''
        ? parseFloat(scr.style.opacity) : null;
      var hidden = !!scr.hidden ||
        (scr.getAttribute && scr.getAttribute('aria-hidden') === 'true') ||
        cs.display === 'none' || cs.visibility === 'hidden' ||
        inlineOpacity === 0 ||
        /\b(hidden|inactive|closed)\b/i.test(cn);
      scr.classList.add('you-set-screen');
      scr.classList.toggle('you-set-screen-cover',
        cs.position === 'absolute' || cs.position === 'fixed');
      if (hidden) {
        scr.classList.remove('you-set-screen-live', 'you-set-screen-active');
        return;
      }
      if (!settled) scr.classList.remove('you-set-screen-done');
      scr.classList.add('you-set-screen-live');
      var score = idx * 2;
      if (/\b(active|current|open|visible|shown|entered)\b/i.test(cn)) score += 30;
      if (cs.pointerEvents !== 'none') score += 15;
      if (inlineOpacity !== null && isFinite(inlineOpacity)) {
        score += inlineOpacity * 4;
      }
      if (score > activeScore) { activeScore = score; active = scr; }
    });
    screens.forEach(function (scr) {
      var isActive = scr === active;
      scr.classList.toggle('you-set-screen-active', isActive);
      if (isActive) {
        scr.classList.remove('you-set-screen-done');
        scr.classList.add('you-set-screen-live');
      } else if (settled && active) {
        var cs = window.getComputedStyle(scr);
        var cn = String(scr.className || '')
          .replace(/you-set-screen(-live|-active|-cover|-done)?/g, '');
        var inlineOpacity = scr.style && scr.style.opacity !== ''
          ? parseFloat(scr.style.opacity) : null;
        if (cs.pointerEvents === 'none' ||
            (inlineOpacity !== null && inlineOpacity < 1) ||
            /\b(hidden|inactive|closed|leaving|exit|previous)\b/i.test(cn)) {
          scr.classList.remove('you-set-screen-live');
          scr.classList.add('you-set-screen-done');
        }
      }
    });
    return screens;
  }
  /* After the last option inside Settings (About SUPERIO-X). */
  function ensureSettingsMadeBy(root, screens) {
    var dev = null;
    Array.prototype.forEach.call(root.querySelectorAll('*'), function (el) {
      if (dev) return;
      var direct = '';
      Array.prototype.forEach.call(el.childNodes, function (n) {
        if (n.nodeType === 3) direct += n.textContent;
      });
      if (direct.replace(/\s+/g, ' ').trim().toLowerCase() ===
          'developer settings') dev = el;
    });
    if (!dev) return;
    var scope = root;
    (screens || []).forEach(function (scr) {
      if (scr.contains(dev)) scope = scr;
    });
    if (scope === root &&
        root.querySelectorAll('.you-set-title').length > 1) return;
    if ((scope.textContent || '').indexOf('About SUPERIO-X') === -1) return;
    var allCards = scope.querySelectorAll('.you-set-card');
    var cards = Array.prototype.filter.call(allCards, function (card) {
      return !Array.prototype.some.call(allCards, function (o) {
        return o !== card && o.contains(card);
      });
    });
    if (!cards.length || !cards[cards.length - 1].parentNode) return;
    var last = cards[cards.length - 1];
    var foot = scope.querySelector('.you-madeby[data-you-madeby]');
    if (foot && foot.previousElementSibling === last) {
      if (foot.textContent !== 'MADE BY SUPERIOX WITH LOVE') {
        foot.textContent = 'MADE BY SUPERIOX WITH LOVE';
      }
      return;
    }
    if (!foot) {
      foot = document.createElement('p');
      foot.className = 'you-madeby';
      foot.dataset.youMadeby = '1';
    }
    foot.textContent = 'MADE BY SUPERIOX WITH LOVE';
    last.parentNode.insertBefore(foot, last.nextSibling);
  }
  function polishSettings(root, settled) {
    if (!root || !root.querySelectorAll) return;
    /* Screenshot scale, applied by structure instead of guessed
       class names: AppSettings owns its markup, so nodes are
       classified by geometry + computed type and tagged; the
       exact sizes live in profile.css (.you-set-*). Only sizing
       is touched, never content, order or handlers. */
    /* Undo last run's overlap margin so rects below are the
       unpatched ones; it is re-added only if still overlapping. */
    Array.prototype.forEach.call(
      root.querySelectorAll('[data-you-overlap]'), function (el) {
        el.style.marginBottom = el.dataset.youOverlap || '';
        delete el.dataset.youOverlap;
      });
    Array.prototype.forEach.call(
      root.querySelectorAll('[data-you-overlap-top]'), function (el) {
        el.style.marginTop = el.dataset.youOverlapTop || '';
        delete el.dataset.youOverlapTop;
      });
    Array.prototype.forEach.call(
      root.querySelectorAll('[data-you-fs], [data-you-box]'), function (el) {
        ['font-size', 'min-height', 'padding-top', 'padding-bottom',
         'gap', 'zoom', 'width', 'height', 'flex', 'margin', 'padding']
          .forEach(function (prop) { el.style.removeProperty(prop); });
        Array.prototype.forEach.call(el.querySelectorAll('svg'), function (svgEl) {
          svgEl.style.removeProperty('width');
          svgEl.style.removeProperty('height');
        });
        delete el.dataset.youFs;
        delete el.dataset.youBox;
      });
    var rootRect = root.getBoundingClientRect();
    var rootW = rootRect.width || window.innerWidth;
    var info = [];
    Array.prototype.forEach.call(root.querySelectorAll('*'), function (el) {
      var tag = el.tagName;
      if (tag === 'SVG' || tag === 'PATH' || tag === 'CIRCLE' ||
          tag === 'RECT' || tag === 'LINE' || tag === 'POLYLINE' ||
          tag === 'SCRIPT' || tag === 'STYLE') return;
      var rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      var cs = window.getComputedStyle(el);
      var direct = '';
      Array.prototype.forEach.call(el.childNodes, function (n) {
        if (n.nodeType === 3) direct += n.textContent;
      });
      info.push({
        el: el, rect: rect, cs: cs,
        direct: direct.replace(/\s+/g, ' ').trim(),
        text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
        fs: parseFloat(cs.fontSize) || 0,
        fw: parseInt(cs.fontWeight, 10) || 400
      });
    });
    function inButton(el) {
      return !!(el.closest &&
        el.closest('button, a, [role="button"], [role="tab"]'));
    }
    /* Rows: full-width, 44-92px tall, with an icon. Keep only the
       innermost match so a wrapper and its button are not both
       padded. Screenshot rows are 52px single-line, 60px with a
       description, 30px icon tile, label starting at 55px. */
    var rows = info.filter(function (it) {
      var el = it.el;
      return it.rect.width >= rootW * 0.85 &&
        it.rect.height >= 44 && it.rect.height <= 92 &&
        it.text.length >= 2 &&
        el.querySelector && el.querySelector('svg') &&
        !(el.tagName !== 'BUTTON' && el.querySelectorAll &&
          el.querySelectorAll('button').length >= 2);
    });
    rows = rows.filter(function (it) {
      return !rows.some(function (o) {
        return o !== it && it.el.contains(o.el);
      });
    });
    rows.forEach(function (it) { it.el.classList.add('you-set-row'); });
    function inRow(el) {
      return rows.some(function (r) {
        return r.el === el || r.el.contains(el);
      });
    }
    function tagHead(el) {
      var head = el.parentElement;
      for (var up = 0; up < 4 && head && head !== root; up++) {
        if (head.getBoundingClientRect().height > 300) break;
        if (head.querySelector && head.querySelector('.you-set-row')) break;
        head.classList.add('you-set-head');
        head = head.parentElement;
      }
    }
    info.forEach(function (it) {
      var el = it.el, direct = it.direct;
      if (inRow(el) && el.querySelector && el.querySelector('svg') &&
          it.rect.width >= 14 && it.rect.width <= 52 &&
          it.rect.height >= 14 && it.rect.height <= 52) {
        if (it.rect.width >= 24 && it.rect.height >= 24 &&
            it.rect.left - rootRect.left < 80) {
          el.classList.add('you-set-tile');
        } else if (rootRect.right - it.rect.right < 70) {
          el.classList.add('you-set-chev');
        }
      }
      if (!direct) return;
      if (/^(‹|←)?\s*(Back|Atrás)$/i.test(direct)) {
        el.classList.add('you-set-back');
        tagHead(el);
        return;
      }
      /* Screen title: screenshot is 24px, not the native ~34px.
         Titles already near 24px (Data & Storage, About) missed
         the old fs>=26 test, so they never got the gap fix and
         the first card sat over their letters. Near the top,
         bold and short is a title at either size. */
      var nearTop = it.rect.top - rootRect.top < 240;
      var knownTitle = /^(Settings|Appearance|Security & Privacy|Notifications|Account|Integrations|Connectors|Data & Storage|Billing & Subscription|Developer Settings|About SUPERIO-X)$/
        .test(direct);
      if (direct.length <= 34 && nearTop && !inRow(el) && !inButton(el) &&
          it.rect.height <= 68 &&
          ((knownTitle && it.fs >= 20) ||
           (it.fs >= 26 && it.fw >= 600) ||
           (it.fs >= 22 && it.fw >= 650) ||
           el.classList.contains('you-set-title'))) {
        el.classList.add('you-set-title');
        tagHead(el);
        return;
      }
      if (inRow(el)) {
        if (it.fs >= 16) el.classList.add('you-set-row-label');
        else if (it.fs >= 12 && direct.length >= 9) {
          el.classList.add('you-set-row-desc');
        }
        return;
      }
      /* Descriptions under a label: 15px in the screenshots. */
      if (direct.length >= 28 && it.fs >= 13.5 && it.fs <= 17 &&
          it.fw <= 560) {
        el.classList.add('you-set-desc'); return;
      }
      /* Oversized card headings come down to the 17px label size. */
      if (direct.length <= 42 && it.fs >= 19 && it.fs < 26 &&
          it.fw >= 500 && !inButton(el)) {
        el.classList.add('you-set-label'); return;
      }
      /* Muted section headings (System Appearance, Personalization
         Premium): 17px semibold in the screenshots. White
         semibold short text is a control, already sized, skip it. */
      if (direct.length <= 42 && it.fs >= 13.5 && it.fs <= 16.5 &&
          it.fw >= 600 && !inButton(el) && it.rect.height <= 32) {
        var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(it.cs.color || '');
        var sum = m ? (+m[1] + +m[2] + +m[3]) : 999;
        if (sum < 650) el.classList.add('you-set-section');
      }
    });
    info.forEach(function (it) {
      var el = it.el;
      /* Grouped cards: edge-to-edge, 14px radius, as screenshot.
         Never a screen/wrapper: once a screen paints solid it
         otherwise re-tags as a card on the next polish, turns
         relative, and lets the previous screen show under it. */
      if (it.rect.width >= rootW * 0.85 && it.rect.height >= 96 &&
          !inRow(el) && el.querySelector &&
          !el.classList.contains('you-set-screen') &&
          !el.querySelector('.you-set-title, .you-set-back') &&
          (el.querySelector('.you-set-row') ||
           el.querySelector('.you-set-desc') ||
           el.querySelector('.you-set-label'))) {
        var radius = parseFloat(it.cs.borderTopLeftRadius) || 0;
        var bg = it.cs.backgroundColor || '';
        if (radius >= 8 ||
            (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)')) {
          el.classList.add('you-set-card');
        }
      }
      /* Segmented controls (Comfortable/Compact, language):
         42px track in the screenshots. */
      if (it.rect.height >= 34 && it.rect.height <= 54 &&
          it.rect.width >= rootW * 0.72 && el.children &&
          el.children.length >= 2 &&
          !(el.querySelector && el.querySelector('svg'))) {
        var btns = Array.prototype.filter.call(el.children, function (ch) {
          return ch.tagName === 'BUTTON' ||
            (ch.getAttribute && ch.getAttribute('role') === 'tab');
        });
        if (btns.length >= 2 && btns.length === el.children.length) {
          el.classList.add('you-set-seg');
          btns.forEach(function (b) { b.classList.add('you-set-seg-btn'); });
        }
      }
    });
    var screens = classifySettingsScreens(root, settled);
    /* Header overlap: shrinking the title to 24px left the next
       heading/card pulled up over it (Appearance over System
       Appearance, first card over Settings / Data & Storage /
       About). The missing gap goes on the following card or
       heading as marginTop, not on the title as marginBottom:
       a title inside a fixed-height header cannot push the card
       down, which is why the old margin changed nothing on
       those screens. A minimum gap under Back/title is kept;
       screens that already space correctly are untouched, and
       the chain resets at each screen so a leaving screen's
       last card is never measured against the next screen's
       Back/title. */
    function screenFor(el) {
      for (var i = 0; i < screens.length; i++) {
        if (screens[i].contains(el)) return screens[i];
      }
      return null;
    }
    var prev = null;
    Array.prototype.forEach.call(
      root.querySelectorAll(
        '.you-set-back, .you-set-title, .you-set-section, .you-set-card'),
      function (el) {
        var r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        if (prev && prev.el.contains(el)) return;
        var prevScreen = prev ? screenFor(prev.el) : null;
        var elScreen = screenFor(el);
        if (prev && ((prevScreen && elScreen && prevScreen !== elScreen) ||
            r.top < prev.rect.top - 2)) {
          prev = { el: el, rect: r };
          return;
        }
        if (prev && !el.contains(prev.el)) {
          var isTitle = prev.el.classList.contains('you-set-title');
          var isBack = prev.el.classList.contains('you-set-back');
          var overlap = prev.rect.bottom - r.top;
          var want = isTitle
            ? (el.classList.contains('you-set-card') ? 16 : 18)
            : isBack ? 12
            : overlap > 2
              ? (el.classList.contains('you-set-card') ? 12 : 20) : 0;
          var missing = prev.rect.bottom + want - r.top;
          if (missing > 2) {
            var cur = parseFloat(
              window.getComputedStyle(el).marginTop) || 0;
            el.dataset.youOverlapTop = el.style.marginTop || '';
            el.style.marginTop = (cur + missing) + 'px';
            r = el.getBoundingClientRect();
          }
        }
        prev = { el: el, rect: r };
      });
    ensureSettingsMadeBy(root, screens);
  }
  function pickSettingsRoot(cands) {
    /* ONE root. Tagging every candidate (screens, cards, rows) made
       them all fight over size/position and overlap each other. */
    var best = null, bestScore = -1;
    cands.forEach(function (el) {
      if (!el.isConnected) return;
      var r = el.getBoundingClientRect();
      var text = el.textContent || '';
      var depth = 0, node = el;
      while (node && node !== document.body) { depth++; node = node.parentElement; }
      var score = r.width * r.height / 1000 - depth * 40;
      if (text.indexOf('Back') !== -1) score += 4000;
      if (/Settings|Appearance|Security|Notifications|Account/.test(text)) score += 2000;
      if (score > bestScore) { bestScore = score; best = el; }
    });
    return best || cands[0];
  }
  function isSettingsScreen(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    /* "Back" but not "Backend". */
    return r.width >= window.innerWidth * 0.9 &&
      r.height >= window.innerHeight * 0.5 &&
      /Back(?![a-z])/.test(el.textContent || '');
  }
  function tagSettings() {
    if (window.AppSettings && typeof window.AppSettings.isOpen === 'function' &&
        !window.AppSettings.isOpen()) {
      Array.prototype.forEach.call(
        document.querySelectorAll('.you-settings-root'), function (el) {
          el.classList.remove('you-settings-root');
        });
      return; /* never resurrect a closed settings panel */
    }
    var cands = settingsCandidates();
    if (!cands.length) return;
    /* Tag EVERY screen, not just one. During navigation the
       outgoing and incoming screens coexist; tagging only one
       left the other in normal flow, showing through offset
       behind it (the ghost overlap in the video). Each screen
       becomes its own opaque full-screen root, so the incoming
       one covers the outgoing one cleanly. Ancestors that merely
       contain a screen are dropped in favour of the screen. */
    var screens = cands.filter(isSettingsScreen);
    screens = screens.filter(function (el) {
      return !screens.some(function (o) {
        return o !== el && el.contains(o);
      });
    });
    var visibleScreens = screens.filter(function (el) {
      return !el.hidden &&
        !(el.getAttribute && el.getAttribute('aria-hidden') === 'true');
    });
    if (visibleScreens.length) screens = visibleScreens;
    var roots = screens.length ? screens : [pickSettingsRoot(cands)];
    Array.prototype.forEach.call(
      document.querySelectorAll('.you-settings-root'), function (el) {
        if (roots.indexOf(el) === -1) el.classList.remove('you-settings-root');
      });
    roots.forEach(function (r) { r.classList.add('you-settings-root'); });
    /* Only the active screen is forced opaque (see profile.css):
       a previous screen kept in the stack may be hidden by
       opacity, and forcing it visible would resurrect it. The
       incoming screen is normally last in the DOM and/or marked
       active; that outweighs its mid-fade opacity. */
    var activeRoot = roots[0], activeScore = -Infinity;
    roots.forEach(function (r, idx) {
      var score = idx * 20;
      var cn = String(r.className || '');
      if (/\b(active|current|open|visible|shown|entered)\b/i.test(cn)) score += 20;
      if (/\b(hidden|inactive|closed|leaving|exit|previous)\b/i.test(cn)) score -= 20;
      var cs = window.getComputedStyle(r);
      score += (parseFloat(cs.opacity) || 0) * 2;
      if (cs.visibility === 'hidden' || cs.display === 'none') score -= 50;
      r.classList.remove('you-set-screen-active');
      if (score > activeScore) { activeScore = score; activeRoot = r; }
    });
    if (activeRoot) activeRoot.classList.add('you-set-screen-active');
    var root = roots[roots.length - 1];
    settingsRoot = root;
    if (window.MutationObserver) {
      if (!settingsObserver) {
        settingsObserver = new MutationObserver(function () {
          if (settingsTimer) clearTimeout(settingsTimer);
          settingsTimer = setTimeout(function () {
            settingsTimer = null;
            if (window.AppSettings && typeof window.AppSettings.isOpen === 'function' &&
                !window.AppSettings.isOpen() && section && !section.hidden &&
                !section.querySelector('.you-hero')) {
              render(false); /* settings closed without a profile render */
              return;
            }
            tagSettings();
          }, 60);
        });
      }
      if (section) settingsObserver.observe(section, { childList: true });
      settingsObserver.observe(document.body, { childList: true });
      roots.forEach(function (r) {
        settingsObserver.observe(r, { childList: true, subtree: true });
      });
    }
    roots.forEach(function (r) { polishSettings(r, false); });
    /* Re-polish once the slide settles: rects measured mid-slide
       can add a gap that is wrong at rest, and a screen that has
       finished leaving must stop painting over the active one. */
    /* Not cleared on re-tag: openSettings re-tags at 80/300/800/
       1500ms, and clearing would postpone settling to 2.7s. */
    settingsPolishTimers = settingsPolishTimers.concat(
      [450, 1200].map(function (ms) {
      return setTimeout(function () {
        if (window.AppSettings &&
            typeof window.AppSettings.isOpen === 'function' &&
            !window.AppSettings.isOpen()) return;
        roots.forEach(function (r) {
          if (r.isConnected) polishSettings(r, ms >= 1200);
        });
      }, ms);
      }));
  }
  function openSettings(target) {
    if (!window.AppSettings) { toast('Settings unavailable'); return; }
    var before = Array.prototype.slice.call(document.body.children);
    function tagNewBodyRoots() {
      /* If AppSettings mounts an overlay on body under a generic
         class name, the new node itself is the settings root. */
      Array.prototype.forEach.call(document.body.children, function (ch) {
        var idc = String((ch.id || '') + ' ' + (ch.className || '')).toLowerCase();
        if (before.indexOf(ch) === -1 && idc.indexOf('toast') === -1 &&
            idc.indexOf('you-editor') === -1 && idc.indexOf('you-banner-viewer') === -1 &&
            settingsTagged.indexOf(ch) === -1) {
          settingsTagged.push(ch);
        }
      });
      tagSettings();
    }
    window.AppSettings.open(section, target);
    tagNewBodyRoots();
    [80, 300, 800, 1500].forEach(function (ms) {
      setTimeout(tagNewBodyRoots, ms); /* async / unhidden panel */
    });
    if (window.MutationObserver && !settingsObserver) {
      settingsObserver = new MutationObserver(function () {
        if (settingsTimer) clearTimeout(settingsTimer);
        settingsTimer = setTimeout(function () {
          settingsTimer = null;
          tagSettings();
        }, 60);
      });
      settingsObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  /* ================================================================
   * Media picking + crop/trim editor
   * No size limit when picking. After picking, the limiter applies:
   * images are cropped + compressed, videos are trimmed to a
   * 3-15 second segment the user chooses and stored as a Blob in IndexedDB (localStorage
   * data URLs were why video failed and pictures felt delayed).
   * Preview is instant via object URL.
   * ================================================================ */
  var bannerWakeBound = false;
  var TRIM_MIN = 3;  /* banner video segment: 3-15 seconds, inclusive */
  var TRIM_MAX = 15;
  function trimLimits(duration) {
    /* A source shorter than 3s can only give its whole length;
       anything 3s or longer is clamped to 3-15s. */
    var d = duration > 0 ? duration : TRIM_MAX;
    return { min: Math.min(TRIM_MIN, d), max: Math.min(TRIM_MAX, d) };
  }
  function bannerSegment() {
    var start = Math.max(0, state.bannerFrame.start || 0);
    var end = state.bannerFrame.end || 0;
    if (end <= start) end = 0; /* no trim stored: whole video */
    else if (end - start > TRIM_MAX) end = start + TRIM_MAX;
    else if (end - start < TRIM_MIN) end = start + TRIM_MIN;
    return { start: start, end: end };
  }
  function syncBannerVideoEl() {
    var src = bannerSrc();
    if (!src || state.bannerType !== 'video') return null;
    if (!bannerVideoEl) {
      bannerVideoEl = document.createElement('video');
      bannerVideoEl.className = 'you-banner-media';
      bannerVideoEl.setAttribute('data-trim', '1');
      bannerVideoEl.setAttribute('autoplay', '');
      bannerVideoEl.setAttribute('muted', '');
      bannerVideoEl.setAttribute('loop', '');
      bannerVideoEl.setAttribute('playsinline', '');
      bannerVideoEl.setAttribute('webkit-playsinline', '');
      bannerVideoEl.setAttribute('preload', 'auto');
      bannerVideoEl.setAttribute('disablepictureinpicture', '');
      bannerVideoEl.setAttribute('disableremoteplayback', '');
      bannerVideoEl.setAttribute('aria-hidden', 'true');
    }
    var v = bannerVideoEl;
    if (v.dataset.youSrc !== src) {
      v.dataset.youSrc = src;
      v.src = src;
      try { v.load(); } catch (e) {}
    }
    if (state.bannerPoster && v.getAttribute('poster') !== state.bannerPoster) {
      v.setAttribute('poster', state.bannerPoster);
    }
    if (bannerViewer) return v; /* system controls/mute belong to the viewer */
    var f = state.bannerFrame;
    v.style.objectPosition = (f.x || 50) + '% ' + (f.y || 50) + '%';
    v.style.transform = 'scale(' + Math.max(1, Math.min(3, f.scale || 1)) + ')';
    v.style.transformOrigin = (f.x || 50) + '% ' + (f.y || 50) + '%';
    bindBannerVideo(v);
    return v;
  }
  function preloadBannerVideo() {
    /* Warm the persistent element (metadata + first frames + trim
       start) before YOU is ever opened, so entering shows it already
       looping instead of loading in front of the user. */
    syncBannerVideoEl();
  }
  function wakeBanner() {
    if (!section || section.hidden) return;
    if (state.banner === 'idb:banner-video' && !bannerObjectUrl) {
      loadBannerVideo(); /* IndexedDB was not ready on first load */
      return;
    }
    bindBannerVideo();
  }
  function bindBannerVideo(v) {
    if (bannerViewer) return; /* never reset the system player mid-view */
    v = v || syncBannerVideoEl();
    if (!v) return;
    if (v.dataset.youBound && v._youGo) { v._youGo(); return; }
    v.dataset.youBound = '1';
    if (!bannerWakeBound) {
      bannerWakeBound = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) wakeBanner();
      });
      window.addEventListener('pageshow', wakeBanner);
      window.addEventListener('focus', wakeBanner);
      document.addEventListener('pointerdown', function () {
        var b = section && section.querySelector('.you-banner-media[data-trim]');
        if (b && b.paused && !bannerUserPaused) wakeBanner(); /* first touch unblocks it */
      }, true);
    }
    /* A moving background, not a player: silent, looping, no chrome,
       never the native iOS player. */
    v.muted = true;
    v.loop = true;
    v.controls = false;
    v.removeAttribute('controls');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.setAttribute('disablepictureinpicture', '');
    v.setAttribute('disableremoteplayback', '');
    if ('disablePictureInPicture' in v) v.disablePictureInPicture = true;
    if (v.webkitSetPresentationMode) {
      try { v.webkitSetPresentationMode('inline'); } catch (e) {}
    }
    v.addEventListener('enterpictureinpicture', function () {
      if (document.exitPictureInPicture) document.exitPictureInPicture().catch(function () {});
    });
    v.addEventListener('webkitbeginfullscreen', function () {
      try { if (v.webkitExitFullscreen) v.webkitExitFullscreen(); } catch (e) {}
    });
    function inSegment(t) {
      var seg = bannerSegment();
      return t >= seg.start - 0.05 && (!seg.end || t < seg.end - 0.02);
    }
    function play() {
      if (bannerUserPaused) return;
      if (v.isConnected && section && section.hidden) return;
      var p = v.play();
      if (p && p.catch) p.catch(function () {
        setTimeout(function () {
          if (!bannerUserPaused && section && !section.hidden && v.paused) {
            var p2 = v.play(); if (p2 && p2.catch) p2.catch(function () {});
          }
        }, 350);
      });
    }
    function go() {
      var seg = bannerSegment();
      if (v.readyState >= 1 && !inSegment(v.currentTime)) {
        /* Only seek when OUTSIDE the chosen segment. The old go()
           seeked to the start on every wake/bind, which is why
           tapping ..., search or camera restarted the banner. */
        try { v.currentTime = seg.start; } catch (e) { /* not ready */ }
      }
      if (!v.isConnected) return; /* preloading off-DOM: buffer, don't play yet */
      if (section && section.hidden) return;
      play();
    }
    v._youGo = go;
    v._youPlay = play;
    v.addEventListener('loadedmetadata', go);
    v.addEventListener('canplay', go);
    v.addEventListener('loadeddata', go);
    v.addEventListener('timeupdate', function () {
      if (bannerViewer) return; /* big viewer: full video, system scrubber */
      var seg = bannerSegment();
      if (seg.end && v.currentTime >= seg.end - 0.04) {
        try { v.currentTime = seg.start; } catch (e) { /* not ready */ }
      }
    });
    v.addEventListener('ended', function () { if (!bannerViewer) go(); });
    v.addEventListener('playing', function capturePoster() {
      v.removeEventListener('playing', capturePoster);
      if (state.bannerPoster || !v.videoWidth) return;
      setTimeout(function () {
        try {
          var pc = document.createElement('canvas');
          pc.width = 640; pc.height = 380;
          var ps = Math.max(640 / v.videoWidth, 380 / v.videoHeight);
          pc.getContext('2d').drawImage(v,
            (640 - v.videoWidth * ps) / 2, (380 - v.videoHeight * ps) / 2,
            v.videoWidth * ps, v.videoHeight * ps);
          state.bannerPoster = pc.toDataURL('image/jpeg', 0.68);
          save();
        } catch (e) {}
      }, 350);
    });
    v.addEventListener('pause', function () {
      /* iOS pauses offscreen/hidden videos and does not resume them
         by itself. A pause in the big viewer is the user's: the
         system controls own it, never auto-resume there. */
      setTimeout(function () {
        if (!bannerViewer && !bannerUserPaused && section && !section.hidden &&
            !document.hidden && v.paused && v.isConnected) {
          var r = v.getBoundingClientRect();
          if (r.bottom > 0 && r.top < window.innerHeight) go();
        }
      }, 400);
    });
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) go();
          else if (!v.paused && !bannerViewer) v.pause();
        });
      }, { threshold: 0.12 }).observe(v);
    }
    go();
    [120, 600].forEach(function (ms) {
      setTimeout(function () { if (v.paused) go(); }, ms);
    });
  }

  /* Focus view: tap the banner and the SAME video goes big with the
     SYSTEM player controls (play/pause, -10s/+10s, scrubber, mute,
     fullscreen). Full video here, not just the banner segment, and
     the mute choice from the editor is how it starts. The overlay
     lives on body so no ancestor can shrink/contain it. */
  function closeBannerViewer() {
    if (!bannerViewer) return;
    var overlay = bannerViewer.overlay;
    if (bannerViewer.onKey) {
      document.removeEventListener('keydown', bannerViewer.onKey, true);
    }
    bannerViewer = null;
    bannerUserPaused = false;
    var v = bannerVideoEl;
    if (v) {
      v.controls = false;
      v.removeAttribute('controls');
      v.muted = true; /* banner itself always autoplays muted */
      v.loop = true;
      var clip = section && section.querySelector('.you-banner-clip.is-video');
      if (clip) {
        var shade = clip.querySelector('.you-banner-shade');
        if (shade) clip.insertBefore(v, shade); else clip.appendChild(v);
      }
      var seg = bannerSegment();
      if (v.readyState >= 1 &&
          (v.currentTime < seg.start - 0.05 ||
           (seg.end && v.currentTime >= seg.end - 0.02))) {
        try { v.currentTime = seg.start; } catch (e) {}
      }
    }
    if (overlay) overlay.remove();
    bindBannerVideo(); /* back to the looping banner segment */
  }
  function openBannerViewer() {
    if (!section || state.bannerType !== 'video') return;
    if (bannerViewer) { closeBannerViewer(); return; }
    var v = syncBannerVideoEl();
    if (!v) return;
    bannerUserPaused = false;
    var overlay = document.createElement('div');
    overlay.className = 'you-banner-viewer';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Banner video');
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'you-banner-viewer-close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.innerHTML = ICON.x;
    closeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closeBannerViewer();
    });
    overlay.appendChild(v); /* same element, same position */
    overlay.appendChild(closeBtn);
    document.body.appendChild(overlay);
    var onKey = function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); closeBannerViewer(); }
    };
    document.addEventListener('keydown', onKey, true);
    bannerViewer = { overlay: overlay, closeBtn: closeBtn, onKey: onKey };
    v.style.transform = 'none';
    v.loop = false;
    v.muted = state.bannerFrame.muted !== false; /* editor choice */
    v.volume = 1;
    v.controls = true; /* system reproduction controls */
    v.setAttribute('controls', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    var p = v.play(); /* inside the tap, so sound is allowed */
    if (p && p.catch) p.catch(function () {});
  }
  function idbOpen(cb) {
    if (!window.indexedDB) { cb(null); return; }
    var req = indexedDB.open('superio-profile-media', 1);
    req.onupgradeneeded = function () { req.result.createObjectStore('files'); };
    req.onsuccess = function () { cb(req.result); };
    req.onerror = function () { cb(null); };
  }
  function idbPut(key, blob, cb) {
    idbOpen(function (db) {
      if (!db) { if (cb) cb(false); return; }
      var tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').put(blob, key);
      tx.oncomplete = function () { if (cb) cb(true); };
      tx.onerror = function () { if (cb) cb(false); };
    });
  }
  function idbGet(key, cb) {
    idbOpen(function (db) {
      if (!db) { cb(null); return; }
      var req = db.transaction('files', 'readonly').objectStore('files').get(key);
      req.onsuccess = function () { cb(req.result || null); };
      req.onerror = function () { cb(null); };
    });
  }
  function loadBannerVideo() {
    if (state.banner !== 'idb:banner-video') return;
    idbGet('banner-video', function (blob) {
      if (!blob) return;
      bannerObjectUrl = URL.createObjectURL(blob);
      preloadBannerVideo(); /* buffer + trim start before YOU opens */
      if (section && !section.hidden) render(true);
    });
  }

  function pickMedia(accept, cb) {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    document.body.appendChild(input);
    input.onchange = function () {
      var file = input.files && input.files[0];
      setTimeout(function () { input.remove(); }, 100);
      if (file) cb(file); /* no size limit at pick time */
    };
    input.click();
  }
  function pickAvatar() {
    pickMedia('image/*', function (file) { openEditor('avatar', file); });
  }
  function pickBanner() {
    pickMedia('image/*,video/*', function (file) { openEditor('banner', file); });
  }

  function cropImageToDataUrl(file, aspect, outW, outH, frame, cb) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      try {
        var W = img.naturalWidth, H = img.naturalHeight, a = W / H, z = frame.scale || 1;
        var fw = (a > aspect ? aspect / a : 1) / z;
        var fh = (a > aspect ? 1 : a / aspect) / z;
        var cw = W * fw, ch = H * fh;
        var left = (W - cw) * (frame.x / 100), top = (H - ch) * (frame.y / 100);
        var canvas = document.createElement('canvas');
        canvas.width = outW; canvas.height = outH;
        canvas.getContext('2d').drawImage(img, left, top, cw, ch, 0, 0, outW, outH);
        URL.revokeObjectURL(url);
        cb(canvas.toDataURL('image/jpeg', 0.87));
      } catch (e) { URL.revokeObjectURL(url); cb(null); }
    };
    img.onerror = function () { URL.revokeObjectURL(url); cb(null); };
    img.src = url;
  }

  function closeEditor(keepUrl) {
    if (!editor) return;
    if (editor.raf) cancelAnimationFrame(editor.raf);
    if (editor.thumbJob) { editor.thumbJob.cancel(); editor.thumbJob = null; }
    if (!keepUrl && editor.url) URL.revokeObjectURL(editor.url);
    if (editor.el) editor.el.remove();
    document.removeEventListener('keydown', editor.onKey, true);
    editor = null;
  }

  /* Filmstrip builder: starts the moment a video is selected, BEFORE
     the editor is built, and runs on its own worker <video>s in
     parallel. The preview is never paused or seeked for thumbnails
     (that was the unsmooth jump-through-the-video loading), slots are
     fixed placeholders that fade in, and a re-picked file is instant
     from cache. */
  function startThumbJob(file, url) {
    var key = file.name + '|' + file.size + '|' + file.lastModified;
    var job = {
      key: key, frames: 10, duration: 0,
      results: new Array(10), slots: [], workers: [],
      cancelled: false, finished: false, onDone: null,
      cancel: function () {
        job.cancelled = true;
        job.workers.forEach(function (w) {
          try { w.pause(); w.removeAttribute('src'); w.load(); } catch (e) {}
          w.remove();
        });
        job.workers = [];
      },
      attach: function (imgs) {
        job.slots = imgs;
        job.results.forEach(function (src, i) { if (src) job.fill(i, src); });
      },
      fill: function (i, src) {
        job.results[i] = src;
        var img = job.slots[i];
        if (img && img.getAttribute('src') !== src) {
          img.src = src;
          img.classList.add('is-ready');
        }
      }
    };
    var cached = thumbCache[key];
    if (cached) {
      job.duration = cached.duration;
      job.results = cached.results.slice();
      job.finished = true;
      return job;
    }
    var remaining = job.frames;
    function jobDone() {
      if (job.finished) return;
      job.finished = true;
      /* No black holes: any slot a worker could not capture takes the
         nearest captured frame. */
      var good = job.results.filter(Boolean);
      if (good.length) {
        for (var i = 0; i < job.frames; i++) {
          if (!job.results[i]) job.fill(i, good[Math.min(good.length - 1, i)]);
        }
        thumbCache[key] = { duration: job.duration, results: job.results.slice() };
      }
      job.cancel();
      if (job.onDone) job.onDone(good.length);
    }
    function capture(w, done) {
      var canvas = document.createElement('canvas');
      canvas.width = 120; canvas.height = 68;
      var vw = w.videoWidth || 120, vh = w.videoHeight || 68;
      var scale = Math.max(120 / vw, 68 / vh); /* cover, no stretch */
      try {
        canvas.getContext('2d').drawImage(w,
          (120 - vw * scale) / 2, (68 - vh * scale) / 2, vw * scale, vh * scale);
      } catch (e) { done(null); return; }
      try {
        var px = canvas.getContext('2d').getImageData(0, 0, 120, 68).data;
        var sum = 0, n = 0;
        for (var k = 0; k < px.length; k += 64) { sum += px[k] + px[k + 1] + px[k + 2]; n++; }
        if (n && sum / n < 6) { done(null); return; } /* black frame */
      } catch (e) { /* keep the frame */ }
      try { done(canvas.toDataURL('image/jpeg', 0.62)); } catch (e) { done(null); }
    }
    function runWorker(indices) {
      var w = document.createElement('video');
      w.className = 'you-thumb-worker';
      w.muted = true;
      w.setAttribute('muted', '');
      w.setAttribute('playsinline', '');
      w.setAttribute('webkit-playsinline', '');
      w.setAttribute('preload', 'auto');
      w.setAttribute('aria-hidden', 'true');
      w.src = url;
      document.body.appendChild(w);
      job.workers.push(w);
      var pos = 0;
      function next() {
        if (job.cancelled) return;
        if (pos >= indices.length) return;
        var i = indices[pos++];
        var tries = 0, settled = false;
        function settle(src) {
          if (settled) return;
          settled = true;
          if (src) job.fill(i, src);
          if (--remaining <= 0) jobDone(); else next();
        }
        function grab() {
          if (job.cancelled || settled) return;
          capture(w, function (src) {
            if (!src && tries < 1) {
              tries++;
              setTimeout(grab, 140); /* one retry, not a stall */
              return;
            }
            settle(src);
          });
        }
        function presented() {
          if (w.requestVideoFrameCallback) {
            var fired = false;
            w.requestVideoFrameCallback(function () {
              if (!fired) { fired = true; grab(); }
            });
            setTimeout(function () { if (!fired) { fired = true; grab(); } }, 450);
          } else {
            requestAnimationFrame(function () {
              requestAnimationFrame(function () { setTimeout(grab, 30); });
            });
          }
        }
        var seekTimer = setTimeout(presented, 1400);
        w.addEventListener('seeked', function onSeeked() {
          w.removeEventListener('seeked', onSeeked);
          clearTimeout(seekTimer);
          presented();
        });
        try { w.currentTime = job.duration * (i + 0.5) / job.frames; }
        catch (e) { clearTimeout(seekTimer); presented(); }
      }
      function begin() {
        if (job.cancelled) return;
        if (!job.duration && isFinite(w.duration) && w.duration > 0) {
          job.duration = w.duration;
        }
        if (job.duration) next();
      }
      if (w.readyState >= 1) begin();
      else w.addEventListener('loadedmetadata', begin);
      w.addEventListener('error', function () {
        /* This worker's frames count as missing; jobDone fills gaps. */
        remaining -= (indices.length - pos);
        pos = indices.length;
        if (remaining <= 0) jobDone();
      }, { once: true });
    }
    /* 3 workers, interleaved indices: the strip fills evenly across
       its whole width instead of crawling left to right. */
    runWorker([0, 3, 6, 9]);
    runWorker([1, 4, 7]);
    runWorker([2, 5, 8]);
    return job;
  }

  function openEditor(kind, file) {
    closeEditor(false);
    var isVideo = file.type.indexOf('video') === 0;
    if (kind === 'avatar' && isVideo) { toast('Avatar must be a picture'); return; }
    var url = URL.createObjectURL(file); /* instant preview, no reading delay */
    /* Timeline starts loading NOW, while the editor is still being
       built and animating in, not after it appears. */
    var thumbJob = isVideo ? startThumbJob(file, url) : null;
    editor = {
      kind: kind, file: file, url: url, isVideo: isVideo,
      x: 50, y: 50, scale: 1, duration: 0, start: 0, length: 15, muted: true,
      el: null, onKey: null, raf: null, thumbJob: thumbJob
    };
    var title = kind === 'banner' ? 'Banner' : 'Avatar';
    var media = isVideo
      ? '<video class="you-editor-media" src="' + esc(url) + '" autoplay muted loop playsinline webkit-playsinline preload="auto"></video>'
      : '<img class="you-editor-media" src="' + esc(url) + '" alt="" draggable="false">';
    /* CapCut-style trim: a filmstrip of the whole video with a
       draggable selection window. The preview above keeps playing
       the selected segment while you drag. */
    var trim = isVideo
      ? '<div class="you-editor-trim">' +
          '<div class="you-trim-head"><span>Trim</span>' +
            '<output class="you-trim-out">0:00 – 0:00 · 0.0s</output></div>' +
          '<div class="you-trim-track" role="group" aria-label="Video trim, 3 to 15 seconds">' +
            '<div class="you-trim-strip" aria-hidden="true">' +
              '<span class="you-trim-thumb"><img alt="" draggable="false"></span>'.repeat(10) +
            '</div>' +
            '<div class="you-trim-dim is-left" aria-hidden="true"></div>' +
            '<div class="you-trim-dim is-right" aria-hidden="true"></div>' +
            '<div class="you-trim-window" data-trim="window">' +
              '<div class="you-trim-handle is-left" data-trim="left" tabindex="0" role="slider"' +
                ' aria-label="Trim start" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><span></span></div>' +
              '<div class="you-trim-handle is-right" data-trim="right" tabindex="0" role="slider"' +
                ' aria-label="Trim end" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><span></span></div>' +
            '</div>' +
            '<div class="you-trim-playhead" aria-hidden="true"></div>' +
          '</div>' +
          '<div class="you-trim-scale"><span>0:00</span><span class="you-trim-dur">0:00</span></div>' +
          '<p class="you-editor-note">Drag the edges to choose 3–15 seconds, drag the selection to move it</p>' +
          '<div class="you-editor-sound"><span>Sound</span>' +
            '<span class="you-editor-sound-state">Muted</span>' +
            '<button type="button" class="you-editor-switch" data-ed="sound" role="switch" ' +
              'aria-checked="false" aria-label="Video sound"><span></span></button></div>' +
        '</div>'
      : '';
    var el = document.createElement('div');
    el.className = 'you-editor';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', title + ' editor');
    el.innerHTML =
      '<div class="you-editor-panel">' +
        '<div class="you-editor-head">' +
          '<button type="button" class="you-editor-btn" data-ed="cancel">Cancel</button>' +
          '<strong>' + title + '</strong>' +
          '<button type="button" class="you-editor-btn is-done" data-ed="done">USE ' +
            (kind === 'banner' ? 'BANNER' : 'AVATAR') + '</button>' +
        '</div>' +
        '<div class="you-editor-stage is-' + kind + '">' + media +
          '<div class="you-editor-scale" aria-hidden="true">1.0x</div>' +
          (isVideo
            ? '<div class="you-editor-play" hidden aria-hidden="true">' +
              '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg></div>'
            : '') +
        '</div>' +
        '<p class="you-editor-hint">Pinch to zoom · Drag to position' +
          (isVideo ? ' · Tap to pause' : ' · Double-tap to zoom') + '</p>' +
        trim +
      '</div>';
    document.body.appendChild(el);
    editor.el = el;

    var stage = el.querySelector('.you-editor-stage');
    var mediaEl = el.querySelector('.you-editor-media');
    if (thumbJob) {
      thumbJob.attach(Array.prototype.slice.call(
        el.querySelectorAll('.you-trim-thumb img')));
    }
    var scaleBadge = el.querySelector('.you-editor-scale');
    var playBadge = el.querySelector('.you-editor-play');
    var badgeTimer = null;

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function applyFrame(showBadge) {
      mediaEl.style.objectPosition = editor.x + '% ' + editor.y + '%';
      mediaEl.style.transform = 'scale(' + editor.scale + ')';
      mediaEl.style.transformOrigin = editor.x + '% ' + editor.y + '%';
      if (showBadge && scaleBadge) {
        scaleBadge.textContent = editor.scale.toFixed(1) + 'x';
        scaleBadge.classList.add('is-on');
        if (badgeTimer) clearTimeout(badgeTimer);
        badgeTimer = setTimeout(function () { scaleBadge.classList.remove('is-on'); }, 650);
      }
    }
    applyFrame(false);

    /* ---- Pinch to zoom + drag to position (image and video) ---- */
    var pointers = {};
    var gesture = null;
    var lastTap = 0;
    var scaleAnim = null;
    function pointerPts() {
      return Object.keys(pointers).map(function (k) { return pointers[k]; });
    }
    function animateScale(target) {
      if (scaleAnim) cancelAnimationFrame(scaleAnim);
      var from = editor.scale, t0 = performance.now();
      function step(now) {
        var t = clamp((now - t0) / 260, 0, 1);
        var e = 1 - Math.pow(1 - t, 3);
        editor.scale = from + (target - from) * e;
        applyFrame(true);
        if (t < 1 && editor && editor.el === el) scaleAnim = requestAnimationFrame(step);
      }
      scaleAnim = requestAnimationFrame(step);
    }
    function snapshotGesture() {
      var pts = pointerPts();
      var base = {
        x: editor.x, y: editor.y, scale: editor.scale,
        w: stage.clientWidth || 1, h: stage.clientHeight || 1,
        moved: gesture ? gesture.moved : 0,
        max: Math.max(gesture ? gesture.max : 0, pts.length),
        t: gesture ? gesture.t : Date.now()
      };
      if (pts.length >= 2) {
        base.mode = 'pinch';
        base.dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        base.midX = (pts[0].x + pts[1].x) / 2;
        base.midY = (pts[0].y + pts[1].y) / 2;
      } else if (pts.length === 1) {
        base.mode = 'pan';
        base.px = pts[0].x; base.py = pts[0].y;
      }
      gesture = base;
    }
    stage.addEventListener('pointerdown', function (e) {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      if (scaleAnim) cancelAnimationFrame(scaleAnim);
      snapshotGesture();
    });
    stage.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId] || !gesture) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var pts = pointerPts();
      if (gesture.mode === 'pinch' && pts.length >= 2) {
        var dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        var midX = (pts[0].x + pts[1].x) / 2;
        var midY = (pts[0].y + pts[1].y) / 2;
        editor.scale = clamp(gesture.scale * dist / gesture.dist, 1, 3);
        editor.x = clamp(gesture.x - (midX - gesture.midX) / gesture.w * 100 / editor.scale, 0, 100);
        editor.y = clamp(gesture.y - (midY - gesture.midY) / gesture.h * 100 / editor.scale, 0, 100);
        gesture.moved = Math.max(gesture.moved, Math.abs(dist - gesture.dist));
        applyFrame(true);
      } else if (gesture.mode === 'pan' && pts.length === 1) {
        var dx = pts[0].x - gesture.px, dy = pts[0].y - gesture.py;
        gesture.moved = Math.max(gesture.moved, Math.hypot(dx, dy));
        editor.x = clamp(gesture.x - dx / gesture.w * 100 / editor.scale, 0, 100);
        editor.y = clamp(gesture.y - dy / gesture.h * 100 / editor.scale, 0, 100);
        applyFrame(false);
      }
    });
    function endPointer(e) {
      if (!pointers[e.pointerId]) return;
      delete pointers[e.pointerId];
      var pts = pointerPts();
      if (pts.length >= 1) { snapshotGesture(); return; } /* pinch -> pan, no jump */
      var wasTap = gesture && gesture.max === 1 && gesture.moved < 7 &&
        Date.now() - gesture.t < 400;
      gesture = null;
      if (!wasTap) return;
      if (isVideo) {
        if (mediaEl.paused) { userPaused = false; playPreview(); }
        else { userPaused = true; mediaEl.pause(); }
      } else {
        var now = Date.now();
        if (now - lastTap < 320) {
          lastTap = 0;
          animateScale(editor.scale > 1.05 ? 1 : 2);
        } else {
          lastTap = now;
        }
      }
    }
    stage.addEventListener('pointerup', endPointer);
    stage.addEventListener('pointercancel', endPointer);
    stage.addEventListener('dblclick', function () {
      animateScale(editor.scale > 1.05 ? 1 : 2);
    });
    stage.addEventListener('wheel', function (e) {
      e.preventDefault(); /* desktop: scroll / trackpad pinch zooms */
      editor.scale = clamp(editor.scale * Math.exp(-e.deltaY * 0.0015), 1, 3);
      applyFrame(true);
    }, { passive: false });
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (name) {
      stage.addEventListener(name, function (e) { e.preventDefault(); }); /* iOS page zoom */
    });

    /* ---- Video: live segment preview + filmstrip trim ---- */
    var trimDrag = null;
    var userPaused = false;
    function playPreview() {
      if (!isVideo) return;
      var p = mediaEl.play();
      if (p && p.catch) p.catch(function () {
        if (playBadge) playBadge.hidden = false;
      });
    }
    if (isVideo) {
      mediaEl.muted = editor.muted;
      var soundBtn = el.querySelector('[data-ed="sound"]');
      var soundState = el.querySelector('.you-editor-sound-state');
      if (soundBtn) soundBtn.addEventListener('click', function () {
        editor.muted = !editor.muted;
        mediaEl.muted = editor.muted;
        soundBtn.classList.toggle('is-on', !editor.muted);
        soundBtn.setAttribute('aria-checked', String(!editor.muted));
        if (soundState) soundState.textContent = editor.muted ? 'Muted' : 'Sound on';
        if (!editor.muted) { userPaused = false; playPreview(); }
      });
      mediaEl.loop = false; /* segment loop is handled below */
      var track = el.querySelector('.you-trim-track');
      var strip = el.querySelector('.you-trim-strip');
      var winEl = el.querySelector('.you-trim-window');
      var dimL = el.querySelector('.you-trim-dim.is-left');
      var dimR = el.querySelector('.you-trim-dim.is-right');
      var playhead = el.querySelector('.you-trim-playhead');
      var trimOut = el.querySelector('.you-trim-out');
      var trimDur = el.querySelector('.you-trim-dur');
      var handleL = el.querySelector('.you-trim-handle.is-left');
      var handleR = el.querySelector('.you-trim-handle.is-right');

      function fmt(s) {
        s = Math.max(0, Math.round(s || 0));
        return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
      }
      function seekPreview(t) {
        try {
          if (Math.abs(mediaEl.currentTime - t) > 0.03) mediaEl.currentTime = t;
        } catch (e) { /* not ready */ }
      }
      function paintTrim() {
        var d = editor.duration;
        if (!d) return;
        var left = editor.start / d * 100;
        var width = editor.length / d * 100;
        winEl.style.left = left + '%';
        winEl.style.width = width + '%';
        dimL.style.width = left + '%';
        dimR.style.left = (left + width) + '%';
        dimR.style.width = (100 - left - width) + '%';
        trimOut.textContent = fmt(editor.start) + ' – ' + fmt(editor.start + editor.length) +
          ' · ' + editor.length.toFixed(1) + 's';
        trimDur.textContent = fmt(d);
        handleL.setAttribute('aria-valuemax', d.toFixed(1));
        handleL.setAttribute('aria-valuenow', editor.start.toFixed(1));
        handleR.setAttribute('aria-valuemax', d.toFixed(1));
        handleR.setAttribute('aria-valuenow', (editor.start + editor.length).toFixed(1));
      }
      function tick() {
        if (!editor || editor.el !== el) return;
        var d = editor.duration;
        if (d) {
          playhead.style.left = clamp(mediaEl.currentTime / d * 100, 0, 100) + '%';
          var scrubbingEnd = trimDrag && trimDrag.mode === 'right';
          if (!mediaEl.paused && !scrubbingEnd &&
              (mediaEl.currentTime >= editor.start + editor.length - 0.03 ||
               mediaEl.currentTime < editor.start - 0.08)) {
            seekPreview(editor.start);
          }
        }
        editor.raf = requestAnimationFrame(tick);
      }
      mediaEl.addEventListener('seeked', function () {
        if (!editor) return;
        if (!userPaused && !(trimDrag && trimDrag.mode === 'right')) playPreview();
      });
      mediaEl.addEventListener('play', function () { if (playBadge) playBadge.hidden = true; });
      mediaEl.addEventListener('pause', function () {
        if (playBadge) playBadge.hidden = false;
      });
      mediaEl.addEventListener('loadedmetadata', function () {
        var d = mediaEl.duration;
        if (!isFinite(d) || d <= 0) {
          toast('Could not load that video');
          closeEditor(false);
          return;
        }
        /* Starts at 15s (or the whole video if shorter); the edges
           can then be dragged anywhere between 3 and 15 seconds. */
        editor.duration = d;
        editor.start = 0;
        var lim0 = trimLimits(d);
        editor.length = Math.min(lim0.max, Math.max(lim0.min, d));
        paintTrim();
        tick();
        if (!userPaused) playPreview(); /* preview plays; strip loads beside it */
      });
      mediaEl.addEventListener('error', function () {
        toast('Could not load that video');
        closeEditor(false);
      }, { once: true });

      track.addEventListener('pointerdown', function (e) {
        if (!editor.duration) return;
        e.preventDefault();
        var hit = e.target.closest ? e.target.closest('[data-trim]') : null;
        var mode = hit ? hit.getAttribute('data-trim') : 'window';
        var rect = track.getBoundingClientRect();
        var tapTime = clamp((e.clientX - rect.left) / rect.width, 0, 1) * editor.duration;
        if (!hit && (tapTime < editor.start || tapTime > editor.start + editor.length)) {
          /* Tap outside the selection: bring the window to the tap. */
          editor.start = clamp(tapTime - editor.length / 2, 0, editor.duration - editor.length);
          paintTrim();
          seekPreview(editor.start);
          playPreview();
        }
        trimDrag = {
          mode: mode, px: e.clientX, rect: rect,
          start: editor.start, length: editor.length
        };
        try { track.setPointerCapture(e.pointerId); } catch (err) {}
        if (mode === 'right') {
          mediaEl.pause(); /* scrub the end frame while dragging */
          seekPreview(Math.max(editor.start, editor.start + editor.length - 0.05));
        } else {
          seekPreview(editor.start);
          playPreview(); /* keep watching the segment while adjusting */
        }
      });
      track.addEventListener('pointermove', function (e) {
        if (!trimDrag || !editor.duration) return;
        var dt = (e.clientX - trimDrag.px) / trimDrag.rect.width * editor.duration;
        var end0 = trimDrag.start + trimDrag.length;
        var lim = trimLimits(editor.duration);
        if (trimDrag.mode === 'left') {
          editor.start = clamp(trimDrag.start + dt,
            Math.max(0, end0 - lim.max), end0 - lim.min);
          editor.length = end0 - editor.start;
          seekPreview(editor.start);
          playPreview();
        } else if (trimDrag.mode === 'right') {
          var newEnd = clamp(end0 + dt, trimDrag.start + lim.min,
            Math.min(editor.duration, trimDrag.start + lim.max));
          editor.length = newEnd - editor.start;
          seekPreview(Math.max(editor.start, newEnd - 0.05));
        } else {
          editor.start = clamp(trimDrag.start + dt, 0, editor.duration - editor.length);
          seekPreview(editor.start);
          playPreview();
        }
        paintTrim();
      });
      function endTrim() {
        if (!trimDrag) return;
        var wasRight = trimDrag.mode === 'right';
        trimDrag = null;
        if (wasRight) seekPreview(editor.start);
        playPreview(); /* resume watching the chosen segment */
      }
      track.addEventListener('pointerup', endTrim);
      track.addEventListener('pointercancel', endTrim);
      track.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        var hit = e.target.closest ? e.target.closest('[data-trim]') : null;
        if (!hit || !editor.duration) return;
        e.preventDefault();
        var step = (e.key === 'ArrowRight' ? 0.5 : -0.5);
        var end0 = editor.start + editor.length;
        var lim = trimLimits(editor.duration);
        if (hit.getAttribute('data-trim') === 'left') {
          editor.start = clamp(editor.start + step,
            Math.max(0, end0 - lim.max), end0 - lim.min);
          editor.length = end0 - editor.start;
        } else {
          editor.length = clamp(editor.length + step, lim.min,
            Math.min(lim.max, editor.duration - editor.start));
        }
        paintTrim();
        seekPreview(editor.start);
        playPreview();
      });
    }

    editor.onKey = function (e) {
      if (e.key === 'Escape') closeEditor(false);
    };
    document.addEventListener('keydown', editor.onKey, true);

    el.querySelector('[data-ed="cancel"]').addEventListener('click', function () {
      closeEditor(false);
    });
    el.querySelector('[data-ed="done"]').addEventListener('click', function () {
      if (!editor) return;
      var ed = editor;
      if (ed.kind === 'avatar') {
        state.avatar = ed.url; /* instant */
        state.avatarFrame = { x: 50, y: 50, scale: 1 };
        closeEditor(true);
        render(true); syncNavAvatar();
        cropImageToDataUrl(ed.file, 1, 640, 640, ed, function (data) {
          if (data) { state.avatar = data; save(); render(true); syncNavAvatar(); }
          URL.revokeObjectURL(ed.url);
          toast('Avatar updated');
        });
      } else if (ed.isVideo) {
        try {
          var pv = el.querySelector('.you-editor-media');
          if (pv && pv.videoWidth) {
            var pc = document.createElement('canvas');
            pc.width = 640; pc.height = 380;
            var ps = Math.max(640 / pv.videoWidth, 380 / pv.videoHeight);
            pc.getContext('2d').drawImage(pv,
              (640 - pv.videoWidth * ps) / 2, (380 - pv.videoHeight * ps) / 2,
              pv.videoWidth * ps, pv.videoHeight * ps);
            state.bannerPoster = pc.toDataURL('image/jpeg', 0.68);
          }
        } catch (e) { /* poster only prevents a black enter flash */ }
        if (bannerObjectUrl && bannerObjectUrl !== ed.url) URL.revokeObjectURL(bannerObjectUrl);
        bannerObjectUrl = ed.url; /* instant */
        bannerUserPaused = false;
        if (bannerVideoEl) bannerVideoEl.dataset.youSrc = ''; /* force new src + trim start */
        state.banner = 'idb:banner-video';
        state.bannerType = 'video';
        /* Final guard: whatever the drag state, the stored segment
           is always 3-15 seconds (or the whole source if shorter). */
        var limSave = trimLimits(ed.duration || ed.length);
        ed.length = Math.max(limSave.min, Math.min(limSave.max, ed.length));
        if (ed.duration) {
          ed.start = Math.max(0, Math.min(ed.start,
            Math.max(0, ed.duration - ed.length)));
        }
        state.bannerFrame = { x: ed.x, y: ed.y, scale: ed.scale,
          start: ed.start, end: ed.start + ed.length, muted: ed.muted };
        closeEditor(true);
        save(); render(true);
        idbPut('banner-video', ed.file, function (ok) {
          toast(ok ? 'Banner updated' : 'Banner set for this session, storage unavailable');
        });
      } else {
        if (bannerVideoEl) {
          try { bannerVideoEl.pause(); bannerVideoEl.removeAttribute('src'); bannerVideoEl.load(); } catch (e) {}
          bannerVideoEl.dataset.youSrc = '';
        }
        if (bannerObjectUrl) { URL.revokeObjectURL(bannerObjectUrl); bannerObjectUrl = null; }
        state.banner = ed.url; /* instant */
        state.bannerType = 'image';
        state.bannerPoster = null;
        state.bannerFrame = { x: 50, y: 50, scale: 1, start: 0, end: 0, muted: true };
        closeEditor(true);
        render(true);
        cropImageToDataUrl(ed.file, 1600 / 952, 1600, 952, ed, function (data) {
          if (data) { state.banner = data; save(); render(true); }
          URL.revokeObjectURL(ed.url);
          toast('Banner updated');
        });
      }
    });
  }

  function onClick(e) {
    var btn = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!btn || !section.contains(btn)) return;
    var act = btn.getAttribute('data-act');
    var value = btn.getAttribute('data-value');

    switch (act) {
      case 'pick-banner': ui.menu = null; pickBanner(); break;
      case 'pick-avatar': ui.menu = null; pickAvatar(); break;
      case 'toggle-search':
        ui.searchOpen = !ui.searchOpen;
        ui.menu = null;
        if (!ui.searchOpen) ui.query = '';
        render(ui.searchOpen);
        break;
      case 'clear-search': ui.query = ''; render(true); break;
      case 'hero-menu': ui.menu = ui.menu === 'hero' ? null : 'hero'; render(true); break;
      case 'sort-menu': ui.menu = ui.menu === 'sort' ? null : 'sort'; render(true); break;
      case 'filter-menu': ui.menu = ui.menu === 'filter' ? null : 'filter'; render(true); break;
      case 'card-menu':
        ui.menu = ui.menu === 'card:' + value ? null : 'card:' + value;
        render(true);
        break;
      case 'set-sort': ui.sort = value; ui.menu = null; render(true); break;
      case 'set-type': ui.typeFilter = value; ui.menu = null; render(true); break;
      case 'edit-name': {
        ui.menu = null; render(true);
        var n = section.querySelector('#you-name-input');
        if (n) { n.focus(); n.select(); }
        break;
      }
      case 'edit-caption': {
        ui.menu = null; render(true);
        var cap = section.querySelector('#you-caption-input');
        if (cap) { cap.focus(); cap.select(); }
        break;
      }
      case 'share-profile':
        ui.menu = null; render(true);
        shareText(state.name, state.name + (handleLabel() ? ' ' + handleLabel() : '') +
          (state.caption ? ' — ' + state.caption : ''));
        break;
      case 'open-settings':
        ui.menu = null;
        openSettings(null);
        break;
      case 'open-banner':
        if (bannerViewer) { closeBannerViewer(); break; }
        if (ui.menu) { ui.menu = null; render(true); break; }
        openBannerViewer();
        break;
      case 'open-creation': ui.menu = null; openCreation(findCreation(value)); break;
      case 'edit-creation': {
        ui.menu = null; render(true);
        var c1 = findCreation(value);
        document.dispatchEvent(new CustomEvent('superio:edit-creation', { detail: c1 }));
        if (c1 && (c1.type === 'SOFTWARE' || c1.type === 'AGENTS')) goView('code');
        else if (c1) toast('Edit ' + c1.title);
        break;
      }
      case 'list-creation': {
        ui.menu = null; render(true);
        var c2 = findCreation(value);
        document.dispatchEvent(new CustomEvent('superio:list-creation', { detail: c2 }));
        if (!goView('marketplace') && c2) toast('List ' + c2.title + ' in Marketplace');
        break;
      }
      case 'share-creation': {
        ui.menu = null; render(true);
        var c3 = findCreation(value);
        if (c3) shareText(c3.title, c3.title + ' · ' + c3.type +
          (handleLabel() ? ' by ' + handleLabel() : ''));
        break;
      }
      case 'toggle-connector': toggleConnector(value); break;
      case 'settings': {
        var target = { appearance: 'appearance', security: 'security', export: 'data',
          import: 'data', about: 'about', all: null }[value];
        if (target === undefined) return;
        openSettings(target);
        break;
      }
      case 'account-center': toast('Account Center coming soon'); break;
    }
  }

  function onInput(e) {
    var id = e.target && e.target.id;
    if (id === 'you-search-input') {
      ui.query = e.target.value;
      ui.menu = null;
      render(true);
    } else if (id === 'you-name-input') {
      state.name = e.target.value.trim() || 'You';
      save();
      syncNavAvatar();
    } else if (id === 'you-caption-input') {
      state.caption = e.target.value;
      save();
    }
  }
  function onFocusOut(e) {
    if (e.target && e.target.id === 'you-name-input' && !e.target.value.trim()) {
      state.name = 'You';
      e.target.value = 'You';
      save();
      syncNavAvatar();
    }
  }
  function onKeydown(e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.closest &&
        e.target.closest('[data-act="open-banner"]')) {
      e.preventDefault();
      openBannerViewer();
      return;
    }
    if (e.key === 'Escape') {
      if (ui.menu) { ui.menu = null; render(true); }
      else if (ui.searchOpen) { ui.searchOpen = false; ui.query = ''; render(false); }
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'you-name-input') {
      e.preventDefault();
      e.target.blur();
    }
  }

  /* ================================================================
   * Nav avatar sync + toast (preserved)
   * ================================================================ */
  function syncNavAvatar() {
    var circle = document.querySelector('#account-btn .avatar-circle');
    if (!circle) return;
    if (state.avatar) {
      circle.innerHTML = '<img src="' + esc(state.avatar) + '" alt="">';
      circle.classList.add('has-image');
    } else {
      circle.textContent = (state.name || 'You').trim().charAt(0).toUpperCase() || 'S';
      circle.classList.remove('has-image');
    }
  }
  function toast(msg) {
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText =
      'position:fixed;bottom:100px;left:50%;transform:translateX(-50%) translateY(16px);' +
      'background:rgba(20,20,20,0.94);color:#f5f5f7;padding:12px 24px;border-radius:999px;' +
      'font-size:14px;font-weight:600;z-index:9999;box-shadow:0 4px 24px rgba(0,0,0,0.35);' +
      'opacity:0;transition:opacity .28s ease,transform .28s ease;white-space:nowrap;pointer-events:none;';
    document.body.appendChild(t);
    requestAnimationFrame(function () {
      t.style.opacity = '1';
      t.style.transform = 'translateX(-50%) translateY(0)';
    });
    setTimeout(function () {
      t.style.opacity = '0';
      setTimeout(function () { t.remove(); }, 300);
    }, 2000);
  }

  /* ================================================================
   * Lifecycle
   * ================================================================ */
  function createSection() {
    var existing = document.getElementById('view-you');
    if (existing) {
      section = existing;
    } else {
      section = document.createElement('section');
      section.id = 'view-you';
      section.hidden = true;
      var main = document.getElementById('main') || document.body;
      main.appendChild(section);
    }
    section.classList.add('view', 'profile-view');
    section.setAttribute('aria-labelledby', 'view-you-title');
    section.addEventListener('click', onClick);
    section.addEventListener('input', onInput);
    section.addEventListener('focusout', onFocusOut);
    section.addEventListener('keydown', onKeydown);
  }
  function show() {
    if (!section) return;
    section.hidden = false;
    section.classList.add('is-active', 'is-cached');
    if (state.banner === 'idb:banner-video' && !bannerObjectUrl) loadBannerVideo();
    if (!section.childNodes.length || !section.querySelector('.you-body, .settings-view')) {
      render(false);
    }
    wakeBanner();
    syncNavAvatar();
    discoverProjects();
  }
  function hide() {
    if (!section) return;
    section.hidden = true;
    section.classList.remove('is-active');
    section.classList.add('is-cached');
    ui.menu = null;
    closeBannerViewer();
    stopSettingsWatch();
    if (window.AppSettings) window.AppSettings.close();
  }
  function refresh() {
    if (section && !section.hidden) render(true);
    discoverProjects();
  }
  function setProfile(partial) {
    if (!partial || typeof partial !== 'object') return;
    ['name', 'handle', 'caption'].forEach(function (k) {
      if (typeof partial[k] === 'string') state[k] = partial[k];
    });
    ['following', 'followers', 'rating', 'ratingCount'].forEach(function (k) {
      if (typeof partial[k] === 'number' && isFinite(partial[k])) state[k] = partial[k];
    });
    save();
    syncNavAvatar();
    refresh();
  }
  function getCurrentView() {
    if (window.SuperioNav && typeof window.SuperioNav.getView === 'function') {
      return window.SuperioNav.getView();
    }
    if (window.SuperioState && window.SuperioState.currentView) {
      return window.SuperioState.currentView;
    }
    return null;
  }

  window.AppProfile = {
    show: show,
    hide: hide,
    refresh: refresh,
    toast: toast,
    setProfile: setProfile
  };

  function init() {
    load();
    loadBannerVideo();
    preloadBannerVideo();
    createSection();
    syncNavAvatar();
    document.addEventListener('click', function (e) {
      if (!ui.menu || !section || section.hidden) return;
      if (e.target.closest && e.target.closest('[data-menu-root]')) return;
      ui.menu = null;
      render(true);
    });
    if (getCurrentView() === 'you') show();
    if (window.SuperioSettings) {
      window.SuperioSettings.subscribe(function () {
        if (!(window.AppSettings && window.AppSettings.isOpen())) refresh();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
