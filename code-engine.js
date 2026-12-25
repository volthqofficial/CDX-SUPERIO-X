/**
 * CDX CODE engine. Pure project intelligence, no DOM, no design.
 * Owns: languages, diagnostics, codebase index/search/symbols,
 * diff, preview bundling, provider adapter, agent plan validation,
 * project terminal, local snapshots, public GitHub clone.
 * Load BEFORE code-workspace.js. Testable in Node (see code-engine.test.js).
 */
(function (global) {
  'use strict';
  global.SuperioX = global.SuperioX || {};

  /* ---------------- Languages ---------------- */
  var LANGS = {
    js: ['JavaScript', '//'], mjs: ['JavaScript', '//'], cjs: ['JavaScript', '//'],
    jsx: ['JavaScript React', '//'], ts: ['TypeScript', '//'], tsx: ['TypeScript React', '//'],
    html: ['HTML', '<!--'], htm: ['HTML', '<!--'], css: ['CSS', '/*'], scss: ['SCSS', '//'],
    sass: ['Sass', '//'], less: ['Less', '//'], json: ['JSON', ''], jsonc: ['JSON', '//'],
    md: ['Markdown', '<!--'], markdown: ['Markdown', '<!--'], py: ['Python', '#'],
    java: ['Java', '//'], c: ['C', '//'], h: ['C Header', '//'], cpp: ['C++', '//'],
    cc: ['C++', '//'], cxx: ['C++', '//'], hpp: ['C++ Header', '//'], cs: ['C#', '//'],
    go: ['Go', '//'], rs: ['Rust', '//'], php: ['PHP', '//'], rb: ['Ruby', '#'],
    swift: ['Swift', '//'], kt: ['Kotlin', '//'], kts: ['Kotlin', '//'], sql: ['SQL', '--'],
    yml: ['YAML', '#'], yaml: ['YAML', '#'], toml: ['TOML', '#'], xml: ['XML', '<!--'],
    svg: ['SVG', '<!--'], sh: ['Shell', '#'], bash: ['Shell', '#'], zsh: ['Shell', '#'],
    env: ['Env', '#'], txt: ['Plain Text', ''], vue: ['Vue', '<!--'], svelte: ['Svelte', '<!--'],
    dart: ['Dart', '//'], lua: ['Lua', '--'], r: ['R', '#'], pl: ['Perl', '#'],
    ex: ['Elixir', '#'], erl: ['Erlang', '%'], hs: ['Haskell', '--'], scala: ['Scala', '//'],
    gradle: ['Gradle', '//'], dockerfile: ['Dockerfile', '#'], makefile: ['Makefile', '#']
  };
  var TEXT_EXT = {};
  Object.keys(LANGS).forEach(function (k) { TEXT_EXT[k] = true; });
  ['gitignore', 'npmrc', 'editorconfig', 'prettierrc', 'babelrc', 'lock', 'csv', 'ini', 'cfg', 'conf'].forEach(function (k) { TEXT_EXT[k] = true; });

  function extOf(path) {
    var name = String(path || '').split('/').pop().toLowerCase();
    if (name === 'dockerfile' || name === 'makefile') return name;
    var dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1) : (name.charAt(0) === '.' ? name.slice(1) : '');
  }
  function languageOf(path) {
    var e = extOf(path);
    var found = LANGS[e];
    return { id: e || 'text', label: found ? found[0] : (e ? e.toUpperCase() : 'Plain Text'), comment: found ? found[1] : '' };
  }
  function isTextPath(path) { return !!TEXT_EXT[extOf(path)]; }

  /* ---------------- Paths ---------------- */
  function normalizePath(path) {
    var clean = String(path || '').trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
    var parts = [];
    clean.split('/').forEach(function (part) {
      if (!part || part === '.') return;
      if (part === '..') throw new Error('Path cannot leave the project: ' + path);
      parts.push(part);
    });
    if (!parts.length) throw new Error('Enter a project path.');
    return parts.join('/');
  }
  function dirOf(path) { var i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i); }
  function resolvePath(baseDir, rel) {
    if (/^(https?:)?\/\//i.test(rel) || rel.charAt(0) === '#') return null;
    var stack = baseDir ? baseDir.split('/') : [];
    String(rel).split('?')[0].split('#')[0].split('/').forEach(function (part) {
      if (!part || part === '.') return;
      if (part === '..') stack.pop(); else stack.push(part);
    });
    return stack.join('/');
  }

  /* ---------------- Diagnostics (real, local, limited) ---------------- */
  function lineAt(text, index) { return text.slice(0, index).split('\n').length; }
  function diagnosticsFor(file) {
    if (!file || file.kind !== 'file') return [];
    var path = file.path, text = String(file.content || ''), ext = extOf(path), out = [];
    function add(line, message, severity) { out.push({ path: path, line: line || 1, message: message, severity: severity || 'error' }); }
    if (ext === 'json') {
      if (!text.trim()) { add(1, 'Empty JSON file'); return out; }
      try { JSON.parse(text); } catch (e) {
        var m = /position (\d+)/.exec(e.message);
        add(m ? lineAt(text, Number(m[1])) : 1, e.message);
      }
    } else if (ext === 'js' || ext === 'mjs' || ext === 'cjs') {
      /* Syntax-check only. Strip module syntax so import/export files
         are checked instead of false-flagged. Never executes the code. */
      var stripped = text
        .replace(/^\s*import[\s\S]*?from\s*['"][^'"]*['"];?\s*$/gm, '')
        .replace(/^\s*import\s*['"][^'"]*['"];?\s*$/gm, '')
        .replace(/^\s*export\s*\{[^}]*\};?\s*$/gm, '')
        .replace(/^(\s*)export\s+default\s+/gm, '$1void ')
        .replace(/^(\s*)export\s+(?=(const|let|var|function|class|async)\b)/gm, '$1');
      try { new Function(stripped); } catch (e) { add(1, 'Syntax: ' + e.message); }
    } else if (ext === 'css' || ext === 'scss' || ext === 'less') {
      var noComments = text.replace(/\/\*[\s\S]*?\*\//g, function (s) { return s.replace(/[^\n]/g, ' '); });
      if (text.indexOf('/*') > text.lastIndexOf('*/')) add(lineAt(text, text.lastIndexOf('/*')), 'Unclosed comment');
      var depth = 0, openLine = 1;
      for (var i = 0; i < noComments.length; i++) {
        if (noComments[i] === '{') { if (!depth) openLine = lineAt(noComments, i); depth++; }
        if (noComments[i] === '}') { depth--; if (depth < 0) { add(lineAt(noComments, i), 'Closing brace without opening brace'); depth = 0; } }
      }
      if (depth > 0) add(openLine, depth + ' unclosed block' + (depth > 1 ? 's' : ''));
    } else if (ext === 'html' || ext === 'htm') {
      var voidTags = { area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, source: 1, track: 1, wbr: 1 };
      var stack = [], tagRe = /<!--[\s\S]*?-->|<\/?([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g, match;
      while ((match = tagRe.exec(text))) {
        if (!match[1]) continue;
        var tag = match[1].toLowerCase(), closing = match[0].charAt(1) === '/', selfClose = match[3] === '/' || voidTags[tag];
        if (tag === 'script' || tag === 'style') {
          if (!closing && !selfClose) {
            var end = text.toLowerCase().indexOf('</' + tag, tagRe.lastIndex);
            if (end < 0) { add(lineAt(text, match.index), 'Unclosed <' + tag + '>'); break; }
            tagRe.lastIndex = end;
          }
          continue;
        }
        if (selfClose) continue;
        if (!closing) stack.push({ tag: tag, line: lineAt(text, match.index) });
        else if (stack.length && stack[stack.length - 1].tag === tag) stack.pop();
        else {
          var found = -1;
          for (var j = stack.length - 1; j >= 0; j--) if (stack[j].tag === tag) { found = j; break; }
          if (found < 0) add(lineAt(text, match.index), 'Closing </' + tag + '> without opening tag');
          else { add(stack[found].line, 'Unclosed <' + stack[found + 1].tag + '> before </' + tag + '>'); stack.length = found; }
        }
      }
      stack.slice(-5).forEach(function (item) { add(item.line, 'Unclosed <' + item.tag + '>'); });
    } else if (ext === 'py') {
      var seenTab = false, seenSpace = false;
      text.split('\n').forEach(function (line, idx) {
        if (/^\t/.test(line)) seenTab = true;
        if (/^ {2,}\S/.test(line)) seenSpace = true;
        if (seenTab && seenSpace) { add(idx + 1, 'Mixed tabs and spaces in indentation', 'warning'); seenTab = seenSpace = false; }
      });
    }
    return out;
  }
  function diagnostics(files) {
    var out = [];
    (files || []).forEach(function (f) { out = out.concat(diagnosticsFor(f)); });
    return out;
  }

  /* ---------------- Codebase index ---------------- */
  var SYMBOL_RES = [
    { kind: 'function', re: /(?:^|\n)\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g },
    { kind: 'class', re: /(?:^|\n)\s*(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/g },
    { kind: 'interface', re: /(?:^|\n)\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/g },
    { kind: 'type', re: /(?:^|\n)\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*[=<]/g },
    { kind: 'const', re: /(?:^|\n)\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g },
    { kind: 'function', re: /(?:^|\n)\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/g },
    { kind: 'class', re: /(?:^|\n)\s*class\s+([A-Za-z_]\w*)\s*[:(]/g },
    { kind: 'function', re: /(?:^|\n)\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/g },
    { kind: 'function', re: /(?:^|\n)\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/g }
  ];
  function indexProject(files) {
    var list = (files || []).filter(function (f) { return f.kind === 'file'; });
    var symbols = [], deps = {};
    list.forEach(function (file) {
      var text = String(file.content || '');
      SYMBOL_RES.forEach(function (spec) {
        spec.re.lastIndex = 0;
        var m;
        while ((m = spec.re.exec(text))) {
          symbols.push({ name: m[1], kind: spec.kind, path: file.path, line: lineAt(text, m.index) });
          if (symbols.length > 5000) break;
        }
      });
      var found = [], dm;
      var depRe = /(?:from\s+|require\(\s*|import\s+)['"]([^'"]+)['"]/g;
      while ((dm = depRe.exec(text))) found.push(dm[1]);
      var pyRe = /^\s*(?:from|import)\s+([\w.]+)/gm;
      while ((dm = pyRe.exec(text))) found.push(dm[1]);
      if (found.length) deps[file.path] = found;
    });
    return {
      files: list, symbols: symbols, deps: deps,
      search: function (query, limit) {
        var q = String(query || '').toLowerCase(); if (!q) return [];
        var hits = [];
        list.forEach(function (file) {
          String(file.content || '').split('\n').forEach(function (line, i) {
            if (line.toLowerCase().indexOf(q) >= 0) hits.push({ path: file.path, line: i + 1, text: line.trim().slice(0, 160) });
          });
        });
        return hits.slice(0, limit || 100);
      },
      findSymbol: function (name) {
        return symbols.filter(function (s) { return s.name === name; });
      },
      references: function (name) {
        var re = new RegExp('\\b' + String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
        var hits = [];
        list.forEach(function (file) {
          String(file.content || '').split('\n').forEach(function (line, i) {
            if (re.test(line)) hits.push({ path: file.path, line: i + 1, text: line.trim().slice(0, 160) });
          });
        });
        return hits.slice(0, 200);
      }
    };
  }
  /* Relevant context for an agent: tree always, active file first,
     then files whose path/symbols/content match task words. Budgeted. */
  function contextFor(files, task, activePath, budget) {
    budget = budget || 60000;
    var list = (files || []).filter(function (f) { return f.kind === 'file'; });
    var words = String(task || '').toLowerCase().split(/[^a-z0-9_]+/).filter(function (w) { return w.length > 2; });
    var scored = list.map(function (file) {
      var score = file.path === activePath ? 1000 : 0;
      var hay = (file.path + '\n' + String(file.content || '').slice(0, 4000)).toLowerCase();
      words.forEach(function (w) { if (hay.indexOf(w) >= 0) score += file.path.toLowerCase().indexOf(w) >= 0 ? 10 : 1; });
      if (/^(index\.html|readme\.md|package\.json)$/i.test(file.path)) score += 5;
      return { file: file, score: score };
    }).sort(function (a, b) { return b.score - a.score; });
    var used = 0, included = [];
    scored.forEach(function (item) {
      var size = String(item.file.content || '').length;
      if (used + size > budget && included.length) return;
      included.push(item.file); used += Math.min(size, budget);
    });
    var tree = (files || []).map(function (f) { return (f.kind === 'folder' ? '[dir] ' : '') + f.path; }).join('\n');
    var body = included.map(function (f) {
      return '--- FILE: ' + f.path + ' ---\n' + String(f.content || '').slice(0, budget);
    }).join('\n\n');
    return 'PROJECT FILES:\n' + tree + '\n\nFILE CONTENTS (' + included.length + ' of ' + list.length + '):\n' + body;
  }

  /* ---------------- Diff ---------------- */
  function diffLines(before, after) {
    var a = String(before || '').split('\n'), b = String(after || '').split('\n');
    if (a.length * b.length > 400000) { /* large: counts only, no fake hunks */
      return { added: Math.max(0, b.length - a.length), removed: Math.max(0, a.length - b.length), text: '(large file: line counts only)' };
    }
    var dp = [], i, j;
    for (i = 0; i <= a.length; i++) { dp.push(new Array(b.length + 1).fill(0)); }
    for (i = a.length - 1; i >= 0; i--) for (j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
    var lines = [], added = 0, removed = 0; i = 0; j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { lines.push('  ' + a[i]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { lines.push('- ' + a[i]); removed++; i++; }
      else { lines.push('+ ' + b[j]); added++; j++; }
    }
    while (i < a.length) { lines.push('- ' + a[i++]); removed++; }
    while (j < b.length) { lines.push('+ ' + b[j++]); added++; }
    /* Keep changed lines plus 2 lines of context. */
    var keep = {};
    lines.forEach(function (line, idx) {
      if (line.charAt(0) !== ' ') for (var k = idx - 2; k <= idx + 2; k++) if (lines[k] != null) keep[k] = true;
    });
    var out = [], skipped = false;
    lines.forEach(function (line, idx) {
      if (keep[idx]) { out.push(line); skipped = false; }
      else if (!skipped) { out.push('  ...'); skipped = true; }
    });
    return { added: added, removed: removed, text: out.join('\n') || '(no changes)' };
  }

  /* ---------------- Preview: inline local CSS/JS ---------------- */
  function buildPreview(files) {
    var list = (files || []).filter(function (f) { return f.kind === 'file'; });
    var entry = list.filter(function (f) { return f.path === 'index.html'; })[0] ||
      list.filter(function (f) { return /\.html?$/i.test(f.path); })[0];
    if (!entry) return null;
    var byPath = {}; list.forEach(function (f) { byPath[f.path] = f; });
    var dir = dirOf(entry.path), html = String(entry.content || '');
    html = html.replace(/<link[^>]+href=["']([^"']+)["'][^>]*>/gi, function (tag, href) {
      if (!/stylesheet/i.test(tag)) return tag;
      var target = byPath[resolvePath(dir, href)];
      return target ? '<style>\n' + String(target.content || '').replace(/<\/style/gi, '<\\/style') + '\n</style>' : tag;
    });
    html = html.replace(/<script([^>]*)\ssrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, function (tag, pre, src, post) {
      var target = byPath[resolvePath(dir, src)];
      if (!target) return tag;
      var type = /type=["']module["']/i.test(pre + post) ? ' type="module"' : '';
      return '<script' + type + '>\n' + String(target.content || '').replace(/<\/script/gi, '<\\/script') + '\n</script>';
    });
    return { path: entry.path, html: html };
  }

  /* ---------------- Provider adapter (OpenAI-compatible) ---------------- */
  var PROVIDER_KEY = 'cdx:provider';
  function getProvider(storage) {
    try {
      var raw = (storage || global.sessionStorage).getItem(PROVIDER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function setProvider(config, storage) {
    var store = storage || global.sessionStorage;
    if (!config) { store.removeItem(PROVIDER_KEY); return null; }
    var clean = {
      endpoint: String(config.endpoint || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      model: String(config.model || '').trim(),
      key: String(config.key || '').trim()
    };
    if (!clean.model || !clean.key) throw new Error('Model and API key are required.');
    store.setItem(PROVIDER_KEY, JSON.stringify(clean)); /* session only, never localStorage */
    return clean;
  }
  function parsePlan(text) {
    var raw = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    var start = raw.indexOf('{'), end = raw.lastIndexOf('}');
    if (start < 0 || end < start) return { summary: raw, edits: [] };
    try {
      var parsed = JSON.parse(raw.slice(start, end + 1));
      return { summary: String(parsed.summary || ''), edits: Array.isArray(parsed.edits) ? parsed.edits : [] };
    } catch (e) { return { summary: raw, edits: [] }; }
  }
  function validateEdits(edits, files) {
    var byPath = {};
    (files || []).forEach(function (f) { if (f.kind === 'file') byPath[f.path] = f; });
    return (edits || []).slice(0, 30).map(function (edit) {
      var path = normalizePath(edit.path);
      var action = ['create', 'update', 'delete'].indexOf(edit.action) >= 0 ? edit.action : 'update';
      var before = byPath[path] ? String(byPath[path].content || '') : '';
      if (action === 'create' && byPath[path]) action = 'update';
      if (action !== 'create' && !byPath[path]) throw new Error('Agent tried to ' + action + ' missing file: ' + path);
      var content = action === 'delete' ? '' : String(edit.content == null ? '' : edit.content);
      if (content.length > 500000) throw new Error('Agent edit too large: ' + path);
      var diff = diffLines(before, content);
      return { path: path, action: action, content: content, before: before, added: diff.added, removed: diff.removed, diff: diff.text };
    }).filter(function (edit) { return edit.action === 'delete' || edit.before !== edit.content; });
  }
  async function runAgent(options) {
    var provider = options.provider;
    if (!provider) throw new Error('No AI provider connected.');
    var system = 'You are CDX Agent, a software engineer working inside the user project. ' +
      'Reply with ONLY JSON: {"summary":"what you did or your answer","edits":[{"path":"src/app.js","action":"create|update|delete","content":"FULL new file content"}]}. ' +
      'Use edits only when code must change. For questions, edits must be []. Never invent files that are not needed. ' +
      'Paths are project-relative. Update means complete replacement content, never a patch.';
    var response = await (options.fetchImpl || global.fetch)(provider.endpoint + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + provider.key },
      signal: options.signal,
      body: JSON.stringify({
        model: provider.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: contextFor(options.files, options.task, options.activePath) + '\n\nTASK:\n' + options.task }
        ]
      })
    });
    if (!response.ok) {
      var detail = '';
      try { detail = (await response.text()).slice(0, 300); } catch (e) { /* ignore */ }
      throw new Error('Provider error ' + response.status + (detail ? ': ' + detail : ''));
    }
    var data = await response.json();
    var text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!text) throw new Error('Provider returned no message.');
    var plan = parsePlan(text);
    return { summary: plan.summary, edits: validateEdits(plan.edits, options.files),
      usage: data.usage || null, model: provider.model };
  }

  /* ---------------- Snapshots (local version history) ---------------- */
  function snapshotKey(projectId) { return 'cdx:snapshots:' + projectId; }
  function listSnapshots(projectId, storage) {
    try { return JSON.parse((storage || global.localStorage).getItem(snapshotKey(projectId)) || '[]'); }
    catch (e) { return []; }
  }
  function saveSnapshot(projectId, files, label, storage) {
    var store = storage || global.localStorage;
    var snap = {
      id: 'snap-' + Date.now().toString(36), label: label || 'Snapshot',
      at: new Date().toISOString(),
      files: (files || []).map(function (f) { return { path: f.path, kind: f.kind, content: f.content || '' }; })
    };
    var all = [snap].concat(listSnapshots(projectId, store)).slice(0, 10);
    var raw = JSON.stringify(all);
    if (raw.length > 4000000) throw new Error('Snapshot too large for browser storage (' + Math.round(raw.length / 1024) + ' KB).');
    store.setItem(snapshotKey(projectId), raw);
    return snap;
  }

  /* ---------------- GitHub: clone public repos (real API) ---------------- */
  async function githubClone(repo, branch, host, fetchImpl) {
    var doFetch = fetchImpl || global.fetch;
    var parts = String(repo || '').replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').split('/');
    if (parts.length < 2 || !parts[0] || !parts[1]) throw new Error('Use: github clone owner/repo [branch]');
    var owner = parts[0], name = parts[1];
    if (!branch) {
      var meta = await doFetch('https://api.github.com/repos/' + owner + '/' + name);
      if (!meta.ok) throw new Error('GitHub repo not found or private (' + meta.status + ').');
      branch = (await meta.json()).default_branch || 'main';
    }
    var treeRes = await doFetch('https://api.github.com/repos/' + owner + '/' + name +
      '/git/trees/' + encodeURIComponent(branch) + '?recursive=1');
    if (!treeRes.ok) throw new Error('GitHub tree failed (' + treeRes.status + ').');
    var tree = (await treeRes.json()).tree || [];
    var blobs = tree.filter(function (item) {
      return item.type === 'blob' && isTextPath(item.path) && item.size <= 200000;
    }).slice(0, 200);
    var existing = {};
    host.files().forEach(function (f) { existing[f.path] = true; });
    var created = 0, skipped = 0;
    for (var i = 0; i < blobs.length; i++) {
      var path = normalizePath(blobs[i].path);
      if (existing[path]) { skipped++; continue; }
      var raw = await doFetch('https://raw.githubusercontent.com/' + owner + '/' + name + '/' +
        encodeURIComponent(branch) + '/' + path.split('/').map(encodeURIComponent).join('/'));
      if (!raw.ok) { skipped++; continue; }
      await host.create(path, 'file');
      await host.save(path, await raw.text());
      created++;
    }
    return 'Cloned ' + owner + '/' + name + '@' + branch + ': ' + created + ' files created, ' + skipped + ' skipped (existing/binary/large).';
  }

  /* ---------------- Project terminal ----------------
     host: { files(), create(path,kind), save(path,content),
             remove(path), rename(from,to), duplicate(from,to),
             open(path), runJS(path), runTests(), projectId }     */
  function splitArgs(line) {
    var args = [], re = /"([^"]*)"|'([^']*)'|(\S+)/g, m;
    while ((m = re.exec(line))) args.push(m[1] != null ? m[1] : (m[2] != null ? m[2] : m[3]));
    return args;
  }
  async function terminal(line, host, session) {
    session = session || { cwd: '' };
    var raw = String(line || '').trim();
    if (!raw) return '';
    var redirect = /\s(>>?)\s*(\S+)\s*$/.exec(raw);
    var args = splitArgs(redirect ? raw.slice(0, redirect.index) : raw);
    var cmd = (args.shift() || '').toLowerCase();
    var files = host.files();
    var byPath = {}; files.forEach(function (f) { byPath[f.path] = f; });
    function resolve(p) {
      if (!p || p === '.') return session.cwd;
      if (p === '..') return dirOf(session.cwd);
      return normalizePath(p.charAt(0) === '/' ? p : (session.cwd ? session.cwd + '/' + p : p));
    }
    function needFile(p) {
      var file = byPath[resolve(p)];
      if (!file || file.kind !== 'file') throw new Error('No such file: ' + p);
      return file;
    }
    switch (cmd) {
      case 'help': return [
        'ls [dir] · tree · cd <dir> · pwd · cat <file> · head/tail [-n N] <file>',
        'grep [-i] <text> · find <text> · wc <file> · symbols [name] · deps · check',
        'touch <file> · mkdir <dir> · cp <a> <b> · mv <a> <b> · rm <path> · echo <text> > <file>',
        'open <file> · run <file.js> · test · snapshot [label] · snapshots · restore <id> · diff',
        'github clone owner/repo [branch] · clear'
      ].join('\n');
      case 'pwd': return '/' + session.cwd;
      case 'cd': {
        var target = resolve(args[0] || '');
        if (target && (!byPath[target] || byPath[target].kind !== 'folder') &&
            !files.some(function (f) { return f.path.indexOf(target + '/') === 0; })) {
          throw new Error('No such folder: ' + (args[0] || ''));
        }
        session.cwd = target; return '/' + target;
      }
      case 'ls': {
        var dir = resolve(args[0] || '');
        var names = {};
        files.forEach(function (f) {
          if (dir && f.path.indexOf(dir + '/') !== 0) return;
          var rest = dir ? f.path.slice(dir.length + 1) : f.path;
          var first = rest.split('/')[0];
          names[first] = rest.indexOf('/') >= 0 || f.kind === 'folder' ? first + '/' : first;
        });
        return Object.keys(names).sort().map(function (k) { return names[k]; }).join('  ') || '(empty)';
      }
      case 'tree': return files.map(function (f) { return f.path + (f.kind === 'folder' ? '/' : ''); }).sort().join('\n') || '(empty project)';
      case 'cat': return String(needFile(args[0]).content || '');
      case 'head': case 'tail': {
        var n = 20, rest = args.slice();
        if (rest[0] === '-n') { n = Number(rest[1]) || 20; rest = rest.slice(2); }
        var lines = String(needFile(rest[0]).content || '').split('\n');
        return (cmd === 'head' ? lines.slice(0, n) : lines.slice(-n)).join('\n');
      }
      case 'wc': {
        var f = needFile(args[0]), t = String(f.content || '');
        return t.split('\n').length + ' lines · ' + t.length + ' chars · ' + f.path;
      }
      case 'grep': {
        var insensitive = args[0] === '-i'; if (insensitive) args.shift();
        var q = args.join(' '); if (!q) throw new Error('Use: grep <text>');
        var hits = indexProject(files).search(insensitive ? q : q, 100);
        if (!insensitive) hits = hits.filter(function (h) { return h.text.indexOf(q) >= 0; });
        return hits.map(function (h) { return h.path + ':' + h.line + '  ' + h.text; }).join('\n') || 'No matches.';
      }
      case 'find': {
        var needle = args.join(' ').toLowerCase();
        return files.filter(function (f) { return f.path.toLowerCase().indexOf(needle) >= 0; })
          .map(function (f) { return f.path; }).join('\n') || 'No matches.';
      }
      case 'symbols': {
        var idx = indexProject(files);
        var syms = args[0] ? idx.symbols.filter(function (s) { return s.name.toLowerCase().indexOf(args[0].toLowerCase()) >= 0; }) : idx.symbols;
        return syms.slice(0, 100).map(function (s) { return s.kind + ' ' + s.name + '  ' + s.path + ':' + s.line; }).join('\n') || 'No symbols found.';
      }
      case 'deps': {
        var deps = indexProject(files).deps, keys = Object.keys(deps);
        return keys.length ? keys.map(function (k) { return k + ' -> ' + deps[k].join(', '); }).join('\n') : 'No imports found.';
      }
      case 'check': {
        var problems = diagnostics(files);
        return problems.length ? problems.map(function (p) {
          return p.path + ':' + p.line + '  ' + p.severity + '  ' + p.message;
        }).join('\n') : 'No problems found by local diagnostics.';
      }
      case 'touch': await host.create(resolve(args[0]), 'file'); return 'Created ' + resolve(args[0]);
      case 'mkdir': await host.create(resolve(args[0]), 'folder'); return 'Created ' + resolve(args[0]) + '/';
      case 'cp': await host.duplicate(resolve(args[0]), resolve(args[1])); return 'Copied to ' + resolve(args[1]);
      case 'mv': await host.rename(resolve(args[0]), resolve(args[1])); return 'Moved to ' + resolve(args[1]);
      case 'rm': {
        var victim = resolve(args[0]);
        if (!byPath[victim]) throw new Error('No such path: ' + args[0]);
        await host.remove(victim); return 'Deleted ' + victim;
      }
      case 'echo': {
        var text = args.join(' ');
        if (!redirect) return text;
        var dest = resolve(redirect[2]);
        var prev = byPath[dest] && redirect[1] === '>>' ? String(byPath[dest].content || '') : '';
        if (!byPath[dest]) await host.create(dest, 'file');
        await host.save(dest, prev + text + '\n');
        return 'Wrote ' + dest;
      }
      case 'open': host.open(needFile(args[0]).path); return 'Opened ' + args[0];
      case 'run': return host.runJS(needFile(args[0]).path);
      case 'test': return host.runTests();
      case 'snapshot': {
        var snap = saveSnapshot(host.projectId, files, args.join(' ') || 'Snapshot');
        return 'Snapshot ' + snap.id + ' saved (' + snap.files.length + ' entries).';
      }
      case 'snapshots': {
        var snaps = listSnapshots(host.projectId);
        return snaps.length ? snaps.map(function (s) { return s.id + '  ' + s.at + '  ' + s.label; }).join('\n') : 'No snapshots yet. Run: snapshot';
      }
      case 'diff': {
        var last = listSnapshots(host.projectId)[0];
        if (!last) return 'No snapshot to diff against. Run: snapshot';
        var oldMap = {}; last.files.forEach(function (f) { oldMap[f.path] = f; });
        var rows = [];
        files.filter(function (f) { return f.kind === 'file'; }).forEach(function (f) {
          if (!oldMap[f.path]) rows.push('A ' + f.path);
          else if (String(oldMap[f.path].content || '') !== String(f.content || '')) {
            var d = diffLines(oldMap[f.path].content, f.content);
            rows.push('M ' + f.path + '  +' + d.added + ' -' + d.removed);
          }
        });
        last.files.forEach(function (f) { if (f.kind === 'file' && !byPath[f.path]) rows.push('D ' + f.path); });
        return rows.join('\n') || 'No changes since ' + last.id + '.';
      }
      case 'restore': {
        var chosen = listSnapshots(host.projectId).filter(function (s) { return s.id === args[0]; })[0];
        if (!chosen) throw new Error('Snapshot not found. Run: snapshots');
        saveSnapshot(host.projectId, files, 'Before restore ' + chosen.id);
        for (var i = 0; i < chosen.files.length; i++) {
          var item = chosen.files[i];
          if (!byPath[item.path]) await host.create(item.path, item.kind);
          if (item.kind === 'file') await host.save(item.path, item.content || '');
        }
        return 'Restored ' + chosen.id + ' (current state snapshotted first; files added since were kept).';
      }
      case 'github':
        if (args[0] !== 'clone') throw new Error('Use: github clone owner/repo [branch]');
        return githubClone(args[1], args[2], host);
      case 'clear': return '\u0001CLEAR';
      default: throw new Error('Unknown command: ' + cmd + '. Type help.');
    }
  }


  /* ---------------- Syntax highlighting ----------------
     GitHub-style token classes. Pure string -> HTML, every token
     escaped. A fast tokenizer, not a parser: comments, strings,
     keywords, numbers, tags, attributes, properties, functions,
     types, colored per language family. */
  function escHtml(value) {
    return String(value).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function wordSet(words) {
    var set = {};
    words.split(' ').forEach(function (w) { set[w] = true; });
    return set;
  }
  var KEYWORDS = {
    code: wordSet('const let var function return if else for while do switch case break continue ' +
      'class extends super this new delete typeof instanceof in of import from export default ' +
      'async await yield try catch finally throw static get set public private protected readonly ' +
      'abstract interface enum namespace type implements void int float double char bool boolean ' +
      'string number any unknown never true false null undefined nil package func go defer chan ' +
      'map struct fn mut impl trait match pub use mod where unsafe ref move loop'),
    python: wordSet('def class return if elif else for while import from as pass lambda with try ' +
      'except finally raise yield global nonlocal True False None and or not in is async await ' +
      'break continue del assert self'),
    css: wordSet('important media keyframes supports hover focus active before after ' +
      'first-child last-child nth-child not root var calc rgb rgba hsl url'),
    shell: wordSet('if then else elif fi for while do done case esac function return local export ' +
      'echo cd ls mkdir rm cp mv cat grep source set unset shift exit')
  };

  function highlight(code, path) {
    var text = String(code == null ? '' : code);
    if (text.length > 200000) return escHtml(text);
    var ext = extOf(path || '');
    var family = ext === 'py' ? 'python'
      : (ext === 'css' || ext === 'scss' || ext === 'sass' || ext === 'less') ? 'css'
      : (ext === 'sh' || ext === 'bash' || ext === 'zsh') ? 'shell' : 'code';
    var keywords = KEYWORDS[family];
    var hashComment = ['py', 'sh', 'bash', 'zsh', 'yml', 'yaml', 'toml', 'rb', 'pl', 'r', 'dockerfile']
      .indexOf(ext) >= 0;
    var re = new RegExp(
      '(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/|<!--[\\s\\S]*?-->' + (hashComment ? '|#[^\\n]*' : '') + ')' +
      '|("(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\'|`(?:\\\\.|[^`\\\\])*`)' +
      '|(<\\/?[A-Za-z][\\w.-]*|\\/>|>)' +
      '|(\\b\\d[\\w.]*\\b)' +
      '|([A-Za-z_$][\\w$-]*)(?=\\s*\\()' +
      '|([A-Za-z_$][\\w$-]*)(?=\\s*:)' +
      '|([.#][A-Za-z_][\\w-]*)' +
      '|([A-Za-z_$][\\w$-]*)' +
      '|(\\s+)|(.)', 'g');
    var out = '';
    var match;
    while ((match = re.exec(text)) !== null) {
      var token = match[0];
      var cls = '';
      if (match[1]) cls = 'tok-com';
      else if (match[2]) {
        var rest = text.slice(re.lastIndex, re.lastIndex + 40);
        cls = (ext === 'json' && /^\s*:/.test(rest)) ? 'tok-prop' : 'tok-str';
      } else if (match[3]) {
        cls = ['html', 'xml', 'svg', 'jsx', 'tsx', 'vue', 'svelte'].indexOf(ext) >= 0 ? 'tok-tag' : '';
      } else if (match[4]) cls = 'tok-num';
      else if (match[5]) cls = keywords[match[5]] ? 'tok-kw' : 'tok-fn';
      else if (match[6]) cls = 'tok-prop';
      else if (match[7]) cls = family === 'css' ? 'tok-type' : '';
      else if (match[8]) {
        if (ext === 'html' && /^\s*=/.test(text.slice(re.lastIndex, re.lastIndex + 10))) cls = 'tok-attr';
        else if (keywords[match[8]]) cls = 'tok-kw';
        else if (/^[A-Z]/.test(match[8])) cls = 'tok-type';
      }
      out += cls ? '<span class="' + cls + '">' + escHtml(token) + '</span>' : escHtml(token);
      if (token === '') re.lastIndex++;
    }
    return out;
  }

  global.SuperioX.codeEngine = {
    languageOf: languageOf, extOf: extOf, isTextPath: isTextPath,
    normalizePath: normalizePath, resolvePath: resolvePath,
    diagnostics: diagnostics, diagnosticsFor: diagnosticsFor,
    indexProject: indexProject, contextFor: contextFor,
    diffLines: diffLines, buildPreview: buildPreview,
    getProvider: getProvider, setProvider: setProvider,
    parsePlan: parsePlan, validateEdits: validateEdits, runAgent: runAgent,
    listSnapshots: listSnapshots, saveSnapshot: saveSnapshot,
    githubClone: githubClone, terminal: terminal, highlight: highlight
  };
})(typeof window !== 'undefined' ? window : globalThis);
