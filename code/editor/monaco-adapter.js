/**
 * code/editor/monaco-adapter.js
 * Loads Monaco from the CDN and keeps one editor (plus an optional split).
 * If Monaco cannot load, the UI shows that failure. It does not fake an editor.
 */
(function (global) {
  'use strict';

  const CDN = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs';
  let loadPromise = null;
  let primary = null;
  let secondary = null;
  let ready = false;
  let failReason = '';

  function colors() {
    const cs = getComputedStyle(document.documentElement);
    const pick = function (name, fallback) {
      const v = (cs.getPropertyValue(name) || '').trim();
      return v || fallback;
    };
    const bg = pick('--bg', '#000000');
    const dark = !bg || bg === '#000' || bg === '#000000' || bg.toLowerCase() === '#0a0a0a' || bg.toLowerCase() === '#0b0f14';
    return {
      dark: dark,
      bg: dark ? '#000000' : pick('--bg', '#ffffff'),
      fg: pick('--fg', dark ? '#f5f5f7' : '#0a0a0a'),
      muted: pick('--bg-muted', dark ? '#141416' : '#f4f4f5'),
      line: pick('--border', dark ? '#2a2a30' : '#e4e4e7'),
      subtle: pick('--fg-subtle', '#6d6d76')
    };
  }

  function defineThemes(monaco) {
    const c = colors();
    monaco.editor.defineTheme('cdx-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#000000',
        'editor.foreground': c.fg,
        'editorLineNumber.foreground': '#5a5a64',
        'editorLineNumber.activeForeground': c.fg,
        'editor.selectionBackground': '#1d4e89',
        'editor.inactiveSelectionBackground': '#1a1a1e',
        'editorCursor.foreground': c.fg,
        'editorWidget.background': '#141416',
        'editorWidget.border': '#2a2a30',
        'editor.lineHighlightBackground': '#0c0c0e',
        'minimap.background': '#000000',
        'editorGutter.background': '#000000'
      }
    });
    monaco.editor.defineTheme('cdx-light', {
      base: 'vs',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': c.bg,
        'editor.foreground': c.fg,
        'editorLineNumber.foreground': '#a1a1aa',
        'editorLineNumber.activeForeground': c.fg,
        'editor.lineHighlightBackground': '#f6f6f7',
        'editorGutter.background': c.bg
      }
    });
  }

  function themeName() {
    return colors().dark ? 'cdx-dark' : 'cdx-light';
  }

  function load() {
    if (ready && global.monaco) return Promise.resolve(global.monaco);
    if (loadPromise) return loadPromise;
    loadPromise = new Promise(function (resolve, reject) {
      global.MonacoEnvironment = {
        getWorkerUrl: function () {
          const src = 'self.MonacoEnvironment={baseUrl:"' + CDN.replace(/\/vs$/, '/') + '"};importScripts("' + CDN + '/base/worker/workerMain.js");';
          return 'data:text/javascript;charset=utf-8,' + encodeURIComponent(src);
        }
      };
      const finish = function () {
        const req = global.require;
        if (typeof req !== 'function') {
          failReason = 'Monaco loader did not start.';
          reject(new Error(failReason));
          return;
        }
        req.config({ paths: { vs: CDN } });
        req(['vs/editor/editor.main'], function () {
          ready = true;
          defineThemes(global.monaco);
          resolve(global.monaco);
        }, function (err) {
          failReason = 'Monaco failed to load.';
          reject(err || new Error(failReason));
        });
      };
      if (global.require && global.require.config) { finish(); return; }
      const script = document.createElement('script');
      script.src = CDN + '/loader.js';
      script.async = true;
      script.onload = finish;
      script.onerror = function () {
        failReason = 'Could not download the code editor.';
        loadPromise = null;
        reject(new Error(failReason));
      };
      document.head.appendChild(script);
    });
    return loadPromise;
  }

  function prefs() {
    const p = global.SuperioX.wsPrefs ? global.SuperioX.wsPrefs.get() : {};
    return {
      fontSize: p.fontSize || 13,
      tabSize: p.tabSize || 2,
      wordWrap: p.wordWrap || 'off',
      minimap: p.minimap !== false && window.innerWidth >= 860
    };
  }

  function options(readOnly) {
    const p = prefs();
    return {
      theme: themeName(),
      readOnly: !!readOnly,
      automaticLayout: true,
      fontSize: p.fontSize,
      tabSize: p.tabSize,
      wordWrap: window.innerWidth < 860 ? 'on' : p.wordWrap,
      minimap: { enabled: p.minimap && !readOnly },
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      renderLineHighlight: 'line',
      padding: { top: 10, bottom: 10 },
      fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace',
      fontLigatures: false,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      roundedSelection: false,
      overviewRulerLanes: 0,
      hideCursorInOverviewRuler: true,
      scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
      fixedOverflowWidgets: true,
      tabFocusMode: false,
      ariaLabel: 'Code editor'
    };
  }

  function applyPrefs() {
    const p = prefs();
    [primary, secondary].forEach(function (ed) {
      if (!ed) return;
      ed.updateOptions({
        fontSize: p.fontSize,
        tabSize: p.tabSize,
        wordWrap: window.innerWidth < 860 ? 'on' : p.wordWrap,
        minimap: { enabled: p.minimap }
      });
    });
    if (global.monaco) global.monaco.editor.setTheme(themeName());
  }

  async function mount(dom, extra) {
    const monaco = await load();
    defineThemes(monaco);
    if (primary) {
      primary.dispose();
      primary = null;
    }
    primary = monaco.editor.create(dom, Object.assign(options(false), extra || {}));
    return primary;
  }

  async function mountSplit(dom) {
    const monaco = await load();
    if (secondary) {
      secondary.dispose();
      secondary = null;
    }
    secondary = monaco.editor.create(dom, options(false));
    return secondary;
  }

  function uriFor(projectId, path) {
    return global.monaco.Uri.parse('inmemory://cdx/' + encodeURIComponent(projectId) + '/' + path.split('/').map(encodeURIComponent).join('/'));
  }

  function modelFor(projectId, path, value, language) {
    const monaco = global.monaco;
    const uri = uriFor(projectId, path);
    let model = monaco.editor.getModel(uri);
    if (!model) model = monaco.editor.createModel(value == null ? '' : value, language || 'plaintext', uri);
    else if (language) monaco.editor.setModelLanguage(model, language);
    return model;
  }

  function disposeModel(projectId, path) {
    if (!global.monaco) return;
    const model = global.monaco.editor.getModel(uriFor(projectId, path));
    if (model) model.dispose();
  }

  function layout() {
    if (primary) primary.layout();
    if (secondary) secondary.layout();
  }

  function markers() {
    if (!global.monaco || !primary) return [];
    const model = primary.getModel();
    if (!model) return [];
    return global.monaco.editor.getModelMarkers({ resource: model.uri });
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.monacoAdapter = {
    load: load,
    mount: mount,
    mountSplit: mountSplit,
    modelFor: modelFor,
    disposeModel: disposeModel,
    applyPrefs: applyPrefs,
    layout: layout,
    markers: markers,
    themeName: themeName,
    failReason: function () { return failReason; },
    primary: function () { return primary; },
    secondary: function () { return secondary; },
    disposeSplit: function () {
      if (secondary) { secondary.dispose(); secondary = null; }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
