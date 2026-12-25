/**
 * CDX CODE - CODE mode (ide).
 * Owns: explorer, file tabs, editor, file actions, saving.
 * HYBRID reuses renderLayout() + the editor from here. Do not duplicate.
 * Load after code-workspace.js, before code-shell.js.
 */
(function(global) {
  'use strict';

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.codeModes = global.SuperioX.codeModes || {};

  global.SuperioX.codeModes.ide = function(ctx) {
    const state = ctx.state;
    const service = ctx.service;
    const esc = ctx.esc;
    const fileName = ctx.fileName;
    const icon = ctx.icon;
    const logoSvg = ctx.logoSvg;
    const svgIcon = ctx.svgIcon;
    const setMessage = ctx.setMessage;
    const activeFile = ctx.activeFile;
    const renderWorkspace = ctx.renderWorkspace;
    const refresh = ctx.refresh;
    const engine = ctx.engine;
    let completion = null;

    function motionOn() {
      return !!(global.SuperioMotion && typeof global.SuperioMotion.enabled === 'function' && global.SuperioMotion.enabled());
    }
    function sheetWait() {
      if (global.SuperioMotion && typeof global.SuperioMotion.durationMs === 'function') {
        return global.SuperioMotion.durationMs('--cdx-duration-sheet', 480) + 40;
      }
      return 520;
    }
    function closeSheetThen(apply) {
      const backdrop = state.host && state.host.querySelector('.cdx-ws__sheet-backdrop');
      if (!backdrop || !motionOn()) {
        apply();
        return;
      }
      if (global.SuperioMotion && typeof global.SuperioMotion.sheetLeave === 'function') {
        global.SuperioMotion.sheetLeave(backdrop, apply);
      } else {
        backdrop.classList.add('is-leaving');
        backdrop.classList.remove('is-in');
        global.setTimeout(apply, sheetWait());
      }
    }
    function armExplorerOpen() {
      if (!state.host || global.innerWidth > 760) return;
      const layout = state.host.querySelector('.cdx-ws__ide-layout');
      if (!layout || !state.explorerOpen) return;
      layout.classList.remove('is-explorer-leaving');
      if (!motionOn()) {
        layout.classList.add('is-explorer-open');
        return;
      }
      layout.classList.remove('is-explorer-open');
      void layout.offsetWidth;
      const paint = global.SuperioMotion && global.SuperioMotion.afterPaint
        ? global.SuperioMotion.afterPaint
        : function (fn) { requestAnimationFrame(function () { requestAnimationFrame(fn); }); };
      paint(function () { layout.classList.add('is-explorer-open'); });
    }

    /* File-type logo beside every file name, explorer and tabs.
       Global.css gets the blue CSS badge, app.js the yellow JS, etc. */
    const FILE_LOGOS = {
      js: ['JS', '#f7df1e', '#111'], mjs: ['JS', '#f7df1e', '#111'], cjs: ['JS', '#f7df1e', '#111'],
      ts: ['TS', '#3178c6', '#fff'],
      jsx: ['\u269B', '#20232a', '#61dafb'], tsx: ['\u269B', '#20232a', '#61dafb'],
      css: ['CSS', '#1572b6', '#fff'], scss: ['S', '#cd6799', '#fff'], sass: ['S', '#cd6799', '#fff'],
      less: ['{ }', '#1d365d', '#fff'],
      html: ['</>', '#e34f26', '#fff'], htm: ['</>', '#e34f26', '#fff'],
      json: ['{}', '#f5c518', '#111'], jsonc: ['{}', '#f5c518', '#111'],
      py: ['PY', '#3776ab', '#ffd343'],
      md: ['M\u2193', '#083fa1', '#fff'], markdown: ['M\u2193', '#083fa1', '#fff'],
      svg: ['SVG', '#ffb13b', '#111'], xml: ['</>', '#f16529', '#fff'],
      java: ['\u2615', '#ed8b00', '#fff'], c: ['C', '#659ad2', '#fff'], h: ['H', '#659ad2', '#fff'],
      cpp: ['C++', '#00599c', '#fff'], cc: ['C++', '#00599c', '#fff'], hpp: ['C++', '#00599c', '#fff'],
      cs: ['C#', '#68217a', '#fff'], go: ['GO', '#00add8', '#fff'], rs: ['RS', '#dea584', '#111'],
      php: ['php', '#777bb4', '#fff'], rb: ['RB', '#cc342d', '#fff'],
      swift: ['SW', '#f05138', '#fff'], kt: ['KT', '#7f52ff', '#fff'], kts: ['KT', '#7f52ff', '#fff'],
      sql: ['SQL', '#336791', '#fff'], yml: ['YML', '#cb171e', '#fff'], yaml: ['YML', '#cb171e', '#fff'],
      toml: ['T', '#9c4221', '#fff'], sh: ['>_', '#4eaa25', '#fff'], bash: ['>_', '#4eaa25', '#fff'],
      zsh: ['>_', '#4eaa25', '#fff'], vue: ['V', '#41b883', '#fff'], svelte: ['S', '#ff3e00', '#fff'],
      dart: ['D', '#0175c2', '#fff'], lua: ['Lua', '#2c2d72', '#fff'], env: ['ENV', '#ecd53f', '#111'],
      txt: ['TXT', '#6b7280', '#fff'], csv: ['CSV', '#217346', '#fff'],
      png: ['IMG', '#a855f7', '#fff'], jpg: ['IMG', '#a855f7', '#fff'], jpeg: ['IMG', '#a855f7', '#fff'],
      gif: ['IMG', '#a855f7', '#fff'], webp: ['IMG', '#a855f7', '#fff'],
      dockerfile: ['\uD83D\uDC33', '#2496ed', '#fff'], gitignore: ['git', '#f05032', '#fff']
    };

    function fileBadge(path) {
      const name = fileName(path).toLowerCase();
      const ext = name === 'dockerfile' ? 'dockerfile'
        : name === '.gitignore' ? 'gitignore'
        : (name.split('.').pop() || '').toLowerCase();
      const logo = FILE_LOGOS[ext] ||
        [(ext.slice(0, 2).toUpperCase() || '\u00B7'), 'rgba(255,255,255,.08)', 'var(--ws-text-3)'];
      const small = logo[0].length > 2 ? 'font-size:8px;letter-spacing:0;' : '';
      return '<span class="cdx-ws__file-badge" aria-hidden="true" style="background:' + logo[1] +
        ';color:' + logo[2] + ';border-color:transparent;' + small + '">' + esc(logo[0]) + '</span>';
    }

    function languageLabel(path) {
      return engine.languageOf(path).label;
    }

    function updateCursor(editor) {
      const target = state.host && state.host.querySelector('[data-role="cursor"]');
      if (!target || !editor) return;
      const pos = editor.selectionStart || 0;
      const value = editor.value;
      let line = 1;
      for (let i = 0; i < pos; i++) if (value.charCodeAt(i) === 10) line++;
      const col = pos - value.lastIndexOf('\n', pos - 1);
      target.textContent = 'Ln ' + line + ', Col ' + col;
    }

    /* Unlimited lines. The old "999 limit" was the fixed 38-46px gutter
       clipping 4-digit numbers, not a cap. Gutter width now follows the
       digit count, and it is only rebuilt when the line count changes
       (rebuilding "1..5000" on every keystroke made large files lag). */
    /* Word wrap is ON by default: the whole line is always visible,
       no horizontal scrolling to read code on a phone. The gutter
       gets blank rows under a wrapped line so numbers stay aligned
       with the first visual row of each logical line. */
    let measureCtx = null;
    let measureFont = '';
    const rowCache = new Map();
    function textWidth(text, font) {
      try {
        if (!measureCtx && typeof document !== 'undefined') {
          const canvas = document.createElement('canvas');
          measureCtx = canvas.getContext && canvas.getContext('2d');
        }
        if (measureCtx) {
          if (measureFont !== font) { measureCtx.font = font; measureFont = font; }
          return measureCtx.measureText(text).width;
        }
      } catch (error) { /* fall through to estimate */ }
      const size = parseFloat(font) || 13;
      return text.length * size * 0.6;
    }
    function editorMetrics(editor) {
      let font = '13px ui-monospace, Menlo, monospace';
      let padLeft = 6, padRight = 16;
      try {
        const style = global.getComputedStyle(editor);
        if (style.font) font = style.font;
        padLeft = parseFloat(style.paddingLeft) || padLeft;
        padRight = parseFloat(style.paddingRight) || padRight;
      } catch (error) { /* keep defaults */ }
      return { font, avail: editor.clientWidth - padLeft - padRight };
    }
    function visualRows(line, avail, font) {
      if (!line) return 1;
      const expanded = line.replace(/\t/g, '  ');
      if (textWidth(expanded, font) <= avail) return 1;
      let rows = 1;
      let rowWidth = 0;
      const tokens = expanded.match(/[^ \-\/]+[\-\/]?| +/g) || [];
      for (const token of tokens) {
        const tokenWidth = textWidth(token, font);
        if (/^ +$/.test(token)) {
          if (rowWidth + tokenWidth > avail) { rows++; rowWidth = 0; }
          else rowWidth += tokenWidth;
        } else if (tokenWidth <= avail) {
          if (rowWidth + tokenWidth > avail) { rows++; rowWidth = tokenWidth; }
          else rowWidth += tokenWidth;
        } else {
          for (const ch of token) {
            const chWidth = textWidth(ch, font);
            if (rowWidth + chWidth > avail) { rows++; rowWidth = chWidth; }
            else rowWidth += chWidth;
          }
        }
      }
      return rows;
    }
    function cachedRows(line, avail, font) {
      const key = Math.round(avail) + '|' + font + '|' + line;
      let rows = rowCache.get(key);
      if (rows == null) {
        if (rowCache.size > 6000) rowCache.clear();
        rows = visualRows(line, avail, font);
        rowCache.set(key, rows);
      }
      return rows;
    }
    function gutterText(editor, lineCount) {
      const numbers = [];
      const wrapOn = state.wrapLines !== false;
      if (!wrapOn || !editor || !editor.clientWidth) {
        for (let i = 0; i < lineCount; i++) numbers.push(String(i + 1));
        return numbers.join('\n');
      }
      const metrics = editorMetrics(editor);
      if (metrics.avail < 40) {
        for (let i = 0; i < lineCount; i++) numbers.push(String(i + 1));
        return numbers.join('\n');
      }
      const lines = editor.value.split('\n');
      for (let i = 0; i < lineCount; i++) {
        numbers.push(String(i + 1));
        const rows = cachedRows(lines[i] || '', metrics.avail, metrics.font);
        for (let r = 1; r < rows; r++) numbers.push('');
      }
      return numbers.join('\n');
    }
    function visualRowOffset(editor, lineNumber) {
      /* Visual rows before a 1-based logical line, for scroll jumps. */
      if (state.wrapLines === false || !editor || !editor.clientWidth) {
        return Math.max(0, lineNumber - 1);
      }
      const metrics = editorMetrics(editor);
      if (metrics.avail < 40) return Math.max(0, lineNumber - 1);
      const lines = editor.value.split('\n');
      let offset = 0;
      for (let i = 0; i < Math.min(lineNumber - 1, lines.length); i++) {
        offset += cachedRows(lines[i] || '', metrics.avail, metrics.font);
      }
      return offset;
    }
    function syncGutter(editor, lineCount) {
      const gutter = state.host && state.host.querySelector('[data-role="gutter"]');
      if (!gutter) return;
      gutter.dataset.lines = String(lineCount);
      const inner = gutter.querySelector('[data-role="gutter-inner"]');
      const text = gutterText(editor, lineCount);
      if (inner && inner.textContent !== text) inner.textContent = text;
      const wrap = gutter.parentElement;
      if (wrap && wrap.style && wrap.style.setProperty) {
        wrap.style.setProperty('--gutter-digits', String(String(lineCount).length));
      }
      if (editor) syncEditorLayers(editor);
    }

    /* Highlight and gutter follow the textarea by transform, synced
       every animation frame while scrolling. A single scroll-event
       sync lags iOS momentum scrolling and the code ghosts into
       double layers, unreadable until the scroll stops. */
    function syncEditorLayers(editor) {
      if (!state.host || !editor) return;
      const code = state.host.querySelector('[data-role="highlight"] code');
      if (code) {
        code.style.transform = 'translate3d(' + (-editor.scrollLeft) + 'px,' +
          (-editor.scrollTop) + 'px,0)';
      }
      const gutterInner = state.host.querySelector('[data-role="gutter-inner"]');
      if (gutterInner) {
        gutterInner.style.transform = 'translate3d(0,' + (-editor.scrollTop) + 'px,0)';
      }
    }
    let layerSyncing = false;
    function startLayerSync(editor) {
      if (layerSyncing || !editor) return;
      layerSyncing = true;
      let lastTop = -1;
      let lastLeft = -1;
      let stable = 0;
      const step = () => {
        syncEditorLayers(editor);
        if (editor.scrollTop === lastTop && editor.scrollLeft === lastLeft) {
          stable++;
          if (stable >= 2) { layerSyncing = false; return; }
        } else {
          stable = 0;
          lastTop = editor.scrollTop;
          lastLeft = editor.scrollLeft;
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }

    /* No editor clearance machinery: in CODE mode the code runs
       full-screen behind the floating text bar, and the scroll
       content's bottom padding (code-ide.css, sized from
       --cdx-composer-h) is what lets the last line scroll clear
       of the bar. Shrinking the editor viewport was the old
       behaviour and it is exactly what blocked the code. */

    const searchCache = new WeakMap();
    function searchable(file) {
      const cached = searchCache.get(file);
      if (cached && cached.content === file.content) return cached.lower;
      const lower = String(file.content || '').toLowerCase();
      searchCache.set(file, { content: file.content, lower });
      return lower;
    }

    function visibleFiles() {
      const queryEl = state.host && state.host.querySelector('[data-role="file-search"]');
      const query = queryEl ? queryEl.value.trim().toLowerCase() : '';
      return state.files.filter((file) => {
        if (query && !file.path.toLowerCase().includes(query) &&
            !(file.kind === 'file' && searchable(file).includes(query))) return false;
        const parts = file.path.split('/');
        for (let i = 1; i < parts.length; i++) {
          const parent = parts.slice(0, i).join('/');
          if (state.expanded.has(parent) === false && !query) return false;
        }
        return true;
      }).sort((a, b) => {
        const dirA = a.path.split('/').slice(0, -1).join('/');
        const dirB = b.path.split('/').slice(0, -1).join('/');
        if (dirA === dirB && a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
        return a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' });
      });
    }

    function renderExplorer() {
      const target = state.host.querySelector('[data-role="explorer-list"]');
      if (!target) return;
      const files = visibleFiles();
      target.innerHTML = files.map((file) => {
        const depth = file.path.split('/').length - 1;
        const isFolder = file.kind === 'folder';
        const glyph = isFolder ? (state.expanded.has(file.path) ? '▾' : '▸') : '·';
        return '<div class="cdx-ws__file-row' + (file.path === state.activePath ? ' is-active' : '') + '" ' +
          'style="--depth:' + depth + '" data-path="' + esc(file.path) + '" data-kind="' + esc(file.kind) + '">' +
          '<button type="button" class="cdx-ws__file-open" data-action="' + (isFolder ? 'toggle-folder' : 'open-file') + '" ' +
          'aria-label="' + (isFolder ? 'Toggle folder ' : 'Open ') + esc(file.path) + '">' +
          (isFolder ? icon(glyph) : fileBadge(file.path)) +
          '<span>' + esc(fileName(file.path)) + '</span></button>' +
          '<button type="button" class="cdx-ws__file-menu" data-action="file-menu" aria-label="Actions for ' + esc(file.path) + '">···</button></div>';
      }).join('') || '<p class="cdx-ws__empty">No files yet. Create a file to begin.</p>';
    }

    function renderTabs() {
      const target = state.host.querySelector('[data-role="tabs"]');
      if (!target) return;
      target.innerHTML = state.openPaths.map((path) =>
        '<div class="cdx-ws__tab' + (path === state.activePath ? ' is-active' : '') + '">' +
        '<button type="button" data-action="open-tab" data-path="' + esc(path) + '">' + fileBadge(path) + '<span>' + esc(fileName(path)) + (state.dirtyPaths.has(path) ? ' \u25CF' : '') + '</span></button>' +
        '<button type="button" class="cdx-ws__tab-close" data-action="close-tab" data-path="' + esc(path) + '" aria-label="Close ' + esc(path) + '">\u00D7</button></div>'
      ).join('');
    }

    function problemLabel() {
      const count = engine.diagnostics(state.files).length;
      return count ? '\u25CF ' + count + ' problem' + (count === 1 ? '' : 's') : '\u2713 No problems';
    }

    function highlighted(file) {
      return engine.highlight ? engine.highlight(file.content, file.path) : esc(file.content);
    }

    let highlightQueued = false;
    function syncHighlight(editor) {
      const file = activeFile();
      const layer = state.host && state.host.querySelector('[data-role="highlight"] code');
      if (!file || !layer || !engine.highlight) return;
      const paint = () => {
        highlightQueued = false;
        layer.innerHTML = engine.highlight(editor.value, file.path) + ' ';
        syncEditorLayers(editor);
      };
      if (editor.value.length > 50000) {
        if (!highlightQueued) { highlightQueued = true; requestAnimationFrame(paint); }
      } else paint();
    }

    /* Paste must appear instantly, in the same mode. Insert it
       ourselves, repaint the highlight layer, and scroll the pasted
       block into view. No CODE -> HYBRID switch needed. */
    function onEditorPaste(event) {
      const editor = event.target;
      const text = event.clipboardData && event.clipboardData.getData('text');
      if (!text) return;
      event.preventDefault();
      const start = editor.selectionStart || 0;
      const end = editor.selectionEnd || 0;
      const startLine = editor.value.slice(0, start).split('\n').length;
      editRange(editor, start, end, text);
      syncHighlight(editor);
      if (text.includes('\n') || text.length > 200) {
        const lineHeight = parseFloat(global.getComputedStyle(editor).lineHeight) || 21;
        editor.scrollTop = Math.max(0, (visualRowOffset(editor, startLine) - 2) * lineHeight);
        editor.scrollLeft = 0;
      }
      /* Scroll event may not fire if scrollTop did not change, and iOS
         may adjust it after paste. Sync now and again next frame so
         the complete pasted text is visible in this same section. */
      syncEditorLayers(editor);
      requestAnimationFrame(() => syncEditorLayers(editor));
      setMessage('Pasted ' + text.split('\n').length + ' line(s).');
    }

    function renderEditor() {
      const file = activeFile();
      const target = state.host.querySelector('[data-role="editor-area"]');
      if (!target) return;
      /* Remove a strip docked by a previous file so closing
         every tab never leaves stale info above the text bar. */
      const docked = state.host.querySelector('.cdx-ws__command > .cdx-ws__statusbar');
      if (docked) docked.remove();
      if (!file) {
        const projectFiles = state.files.filter((item) => item.kind === 'file');
        if (projectFiles.length && state.welcomeDismissed) {
          target.innerHTML = '<div class="cdx-ws__welcome"><div class="cdx-ws__welcome-actions" style="justify-content:center">' +
            '<button type="button" class="cdx-ws__button" data-action="welcome-show">Show project files</button>' +
            '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="new-file">Create file</button>' +
            '</div></div>';
          return;
        }
        if (projectFiles.length) {
          /* Files exist but none is open (all tabs closed): reopen, never
             ask to create again. Same card, same design. */
          target.innerHTML = '<div class="cdx-ws__welcome"><div class="cdx-ws__welcome-card">' +
            logoSvg('cdx-ws__welcome-logo') +
            '<h2>BUILD THE FUTURE</h2>' +
            '<p class="cdx-ws__welcome-copy">Open a project file to keep building.</p>' +
            '<div class="cdx-ws__welcome-actions" style="justify-content:center">' +
            projectFiles.slice(0, 6).map((item) =>
              '<button type="button" class="cdx-ws__button" data-action="open-file" data-path="' + esc(item.path) + '">' +
              esc(fileName(item.path)) + '</button>').join('') +
            '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="toggle-explorer">Explorer</button>' +
            '</div>' +
            '<div class="cdx-ws__welcome-actions" style="justify-content:center;margin-top:10px">' +
            '<button type="button" class="cdx-ws__button" data-action="new-file">Create file</button>' +
            '<button type="button" class="cdx-ws__button" data-action="welcome-restore">' +
            (state.lastClosedPath ? 'Restore last' : 'Restore') + '</button>' +
            '<button type="button" class="cdx-ws__button" data-action="welcome-ignore">Ignore</button>' +
            '</div></div></div>';
          return;
        }
        target.innerHTML = '<div class="cdx-ws__welcome"><form class="cdx-ws__welcome-card" data-role="welcome-create-file">' +
          logoSvg('cdx-ws__welcome-logo') +
          '<h2>BUILD THE FUTURE</h2>' +
          '<p class="cdx-ws__welcome-copy">Choose a project file, create one, or connect an AI provider when your workspace backend is ready.</p>' +
          '<label class="cdx-ws__welcome-field"><span>FILE NAME</span>' +
          '<input name="file-name" type="text" placeholder="README.md" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
          '<p class="cdx-ws__welcome-help">Use a path like src/app.js. Visible in the project explorer.</p>' +
          '<div class="cdx-ws__welcome-actions">' +
          '<button type="button" class="cdx-ws__button" data-action="toggle-explorer">Explorer</button>' +
          '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="welcome-create">Create a file</button>' +
          '</div></form></div>';
        return;
      }
      const lines = Math.max(1, file.content.split('\n').length);
      const digits = String(lines).length;
      target.innerHTML = '<div class="cdx-ws__editor-head"><span class="cdx-ws__editor-path">' + esc(file.path) + '</span>' +
        '<span class="cdx-ws__save-state" data-role="save-state">Saved</span>' +
        '<button type="button" class="cdx-ws__wrap-toggle' + (state.wrapLines === false ? '' : ' is-on') +
        '" data-action="toggle-wrap" aria-pressed="' + (state.wrapLines !== false) +
        '" aria-label="Toggle word wrap">Wrap</button>' +
        '<button type="button" class="cdx-ws__icon-button" data-action="download-file" aria-label="Download ' + esc(file.path) + '">' + svgIcon('download') + '</button></div>' +
        '<div class="cdx-ws__editor-wrap' + (state.wrapLines === false ? ' is-nowrap' : '') +
        '" style="--gutter-digits:' + digits + '"><pre class="cdx-ws__gutter" data-role="gutter" data-lines="' + lines + '" aria-hidden="true"><span data-role="gutter-inner">' +
        Array.from({ length: lines }, (_, index) => index + 1).join('\n') + '</span></pre>' +
        '<div class="cdx-ws__code-stack">' +
        '<pre class="cdx-ws__highlight" data-role="highlight" aria-hidden="true"><code>' +
        highlighted(file) + ' </code></pre>' +
        '<textarea class="cdx-ws__editor" data-role="editor" wrap="' +
        (state.wrapLines === false ? 'off' : 'soft') +
        '" aria-label="Editor for ' + esc(file.path) + '" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off">' +
        esc(file.content) + '</textarea></div></div>' +
        '<div class="cdx-ws__statusbar"><span class="cdx-ws__status-local"><i></i>Local</span>' +
        '<span data-role="cursor">Ln 1, Col 1</span><span>' + esc(languageLabel(file.path)) + '</span><span>UTF-8</span>' +
        '<span data-action="toggle-panel" data-panel="problems" role="button" tabindex="0" style="margin-left:auto;cursor:pointer" aria-label="Open problems">' +
        problemLabel() + '</span></div>';
      /* CODE only: dock the status strip right above the text
         bar, inside the composer footer. Anchored to the bar
         itself, not a measured offset, so it is always visible
         at the lowest point and never floats mid-code or hides
         behind the bar. HYBRID keeps its strip in the pane. */
      if (target.classList.contains('is-code-mode')) {
        const strip = target.querySelector('.cdx-ws__statusbar');
        const command = state.host.querySelector('.cdx-ws__command');
        const card = command && command.querySelector('.cdx-ws__command-card');
        if (strip && command && card) command.insertBefore(strip, card);
      }
      const editor = target.querySelector('[data-role="editor"]');
      editor.addEventListener('input', onEditorInput);
      editor.addEventListener('input', () => updateCursor(editor));
      editor.addEventListener('paste', onEditorPaste);
      editor.addEventListener('click', () => updateCursor(editor));
      editor.addEventListener('keyup', () => updateCursor(editor));
      editor.addEventListener('scroll', () => {
        syncEditorLayers(editor);
        startLayerSync(editor);
        if (state.activePath) {
          state.editorScroll[state.activePath] = { top: editor.scrollTop, left: editor.scrollLeft };
        }
      }, { passive: true });
      editor.addEventListener('touchmove', () => startLayerSync(editor), { passive: true });
      const savedScroll = state.editorScroll[file.path];
      if (savedScroll && !state.pendingLine) {
        editor.scrollTop = savedScroll.top;
        editor.scrollLeft = savedScroll.left;
      }
      syncGutter(editor, lines);
      syncEditorLayers(editor);
      if (typeof ResizeObserver !== 'undefined') {
        if (state.wrapObserver) state.wrapObserver.disconnect();
        state.wrapObserver = new ResizeObserver(() => {
          let count = 1;
          for (let i = 0; i < editor.value.length; i++) {
            if (editor.value.charCodeAt(i) === 10) count++;
          }
          syncGutter(editor, count);
          syncEditorLayers(editor);
        });
        state.wrapObserver.observe(editor);
      }
    }

    /* Explorer + filebar shell. CODE and HYBRID both use this layout;
       only the content under the filebar changes. */
    function renderLayout(contentHtml) {
      return '<div class="cdx-ws__ide-layout' + (state.explorerOpen && !state.explorerAnim ? ' is-explorer-open' : '') + '">' +
        '<button type="button" class="cdx-ws__explorer-backdrop" data-action="toggle-explorer" aria-label="Close explorer"></button>' +
        '<aside class="cdx-ws__explorer">' +
        '<div class="cdx-ws__explorer-head">' +
        '<button type="button" class="cdx-ws__explorer-close" data-action="toggle-explorer" aria-label="Close explorer">' + svgIcon('back') + '</button>' +
        '<span>EXPLORER</span>' +
        '<button type="button" data-action="new-file" title="New file" aria-label="New file">' + svgIcon('filePlus') + '</button>' +
        '<button type="button" data-action="new-folder" title="New folder" aria-label="New folder">' + svgIcon('folderPlus') + '</button>' +
        '<button type="button" data-action="import-file" title="Import a file" aria-label="Import a file">' + svgIcon('upload') + '</button></div>' +
        '<input class="cdx-ws__search" data-role="file-search" type="search" placeholder="Search files and content" aria-label="Search project files">' +
        '<div class="cdx-ws__file-list" data-role="explorer-list"></div>' +
        '<div class="cdx-ws__source-note">Source control \u00B7 Terminal: snapshot / diff</div></aside>' +
        '<section class="cdx-ws__work-area">' +
        '<div class="cdx-ws__filebar">' +
        '<button type="button" class="cdx-ws__explorer-toggle" data-action="toggle-explorer" aria-expanded="' + state.explorerOpen + '">' +
        svgIcon('folder') + '<span>Explorer</span>' + svgIcon('chevron') + '</button>' +
        '<div class="cdx-ws__tabs" data-role="tabs"></div>' +
        '<button type="button" class="cdx-ws__round-button cdx-ws__filebar-add" data-action="new-file" aria-label="New file">' + svgIcon('plus') + '</button></div>' +
        contentHtml +
        '</section></div>';
    }

    /* Glass sheets, rendered by the workspace so they work in CODE,
       HYBRID and AGENTS (the AGENTS + uses the same create sheet). */
    function renderOverlays() {
      let html = '';
      if (state.createKind) {
        const folder = state.createKind === 'folder';
        html += '<div class="cdx-ws__sheet-backdrop" data-action="close-create">' +
          '<form class="cdx-ws__sheet" data-role="create-sheet">' +
          '<h3>' + (folder ? 'New folder' : 'New file') + '</h3>' +
          '<p>Use a path like ' + (folder ? 'src/components' : 'src/app.js') + '.</p>' +
          (state.createError ? '<p class="cdx-ws__sheet-error" role="alert">' + esc(state.createError) + '</p>' : '') +
          '<input name="create-path" type="text" value="' + esc(state.createPrefill || '') + '" placeholder="' + (folder ? 'src' : 'README.md') + '" ' +
          'autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Path">' +
          '<div class="cdx-ws__sheet-actions">' +
          '<button type="button" class="cdx-ws__button" data-action="close-create">Cancel</button>' +
          '<button type="button" class="cdx-ws__button cdx-ws__button--primary" data-action="create-confirm">Create</button>' +
          '</div></form></div>';
      }
      if (state.fileMenuPath) {
        const menuFile = state.files.find((item) => item.path === state.fileMenuPath);
        const isFolder = menuFile && menuFile.kind === 'folder';
        html += '<div class="cdx-ws__sheet-backdrop" data-action="close-file-menu">' +
          '<div class="cdx-ws__sheet" role="menu">' +
          '<h3>' + esc(fileName(state.fileMenuPath)) + '</h3><p>' + esc(state.fileMenuPath) + '</p>' +
          '<div class="cdx-ws__sheet-menu">' +
          (isFolder
            ? '<button type="button" data-action="file-new-inside">New file inside</button>' +
              '<button type="button" data-action="folder-new-inside">New folder inside</button>'
            : '<button type="button" data-action="file-open-menu">Open</button>' +
              '<button type="button" data-action="file-download-menu">Download</button>') +
          '<button type="button" data-action="file-rename">Rename / move</button>' +
          '<button type="button" data-action="file-duplicate">Duplicate</button>' +
          '<button type="button" class="is-danger" data-action="file-delete">Delete</button>' +
          '<button type="button" data-action="close-file-menu">Cancel</button>' +
          '</div></div></div>';
      }
      if (state.fileAction) {
        /* In-app sheet instead of native prompt()/confirm(), which
           iPhone webviews block: those buttons looked dead. */
        const act = state.fileAction;
        const titles = { rename: 'Rename / move', duplicate: 'Duplicate', delete: 'Delete' };
        const confirms = { rename: 'Rename', duplicate: 'Duplicate', delete: 'Delete' };
        html += '<div class="cdx-ws__sheet-backdrop" data-action="close-file-action">' +
          '<form class="cdx-ws__sheet" data-role="file-action-sheet">' +
          '<h3>' + titles[act.type] + '</h3>' +
          '<p>' + (act.type === 'delete'
            ? 'Delete ' + esc(act.path) + (act.isFolder ? ' and its contents' : '') + '? This cannot be undone here.'
            : esc(act.path)) + '</p>' +
          (act.error ? '<p class="cdx-ws__sheet-error" role="alert">' + esc(act.error) + '</p>' : '') +
          (act.type === 'delete' ? ''
            : '<input name="file-action-path" type="text" value="' + esc(act.value || '') + '" ' +
              'autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="New path">') +
          '<div class="cdx-ws__sheet-actions">' +
          '<button type="button" class="cdx-ws__button" data-action="close-file-action">Cancel</button>' +
          '<button type="button" class="cdx-ws__button ' +
          (act.type === 'delete' ? 'cdx-ws__button--danger' : 'cdx-ws__button--primary') +
          '" data-action="file-action-confirm">' + confirms[act.type] + '</button>' +
          '</div></form></div>';
      }
      return html;
    }

    function render() {
      return renderLayout(
        '<div class="cdx-ws__split-wrap">' +
        '<div class="cdx-ws__editor-area is-code-mode" data-role="editor-area"></div></div>');
    }

    function afterRender() {
      renderExplorer();
      renderTabs();
      renderEditor();
      if (state.explorerAnim) {
        state.explorerAnim = false;
        armExplorerOpen();
      }
      const editor = state.host.querySelector('[data-role="editor"]');
      if (editor) editor.addEventListener('keydown', onEditorKeydown);
      if (editor && state.pendingLine) {
        const line = state.pendingLine;
        state.pendingLine = null;
        const lines = editor.value.split('\n');
        let start = 0;
        for (let i = 0; i < Math.min(line - 1, lines.length); i++) start += lines[i].length + 1;
        editor.focus({ preventScroll: true });
        editor.setSelectionRange(start, start + (lines[line - 1] || '').length);
        const lineHeight = parseFloat(global.getComputedStyle(editor).lineHeight) || 21;
        editor.scrollTop = Math.max(0, (visualRowOffset(editor, line) - 2) * lineHeight);
        updateCursor(editor);
      } else if (editor && state.focusEditor) {
        state.focusEditor = false;
        editor.focus({ preventScroll: true });
      }
    }

    async function persistEditor() {
      const editor = state.host && state.host.querySelector('[data-role="editor"]');
      const file = activeFile();
      if (!editor || !file) return;
      const path = file.path;
      const content = editor.value;
      const stateLabel = state.host.querySelector('[data-role="save-state"]');
      if (stateLabel) stateLabel.textContent = 'Saving\u2026';
      try {
        const saved = await service.saveFile(state.projectId, path, content);
        /* Only adopt the saved copy if nothing newer was typed meanwhile.
           Otherwise keep the newer text and save again. */
        const current = state.files.find((item) => item.path === path);
        if (current && current.content === content) {
          current.content = saved.content;
          current.updatedAt = saved.updatedAt;
          state.dirtyPaths.delete(path);
          if (stateLabel) stateLabel.textContent = 'Saved';
          renderTabs();
        } else if (current) {
          if (state.saveTimer) clearTimeout(state.saveTimer);
          state.saveTimer = setTimeout(() => { void persistEditor(); }, 350);
        }
        if (state.bottomPanel === 'preview') ctx.renderPreview();
      } catch (error) {
        if (stateLabel) stateLabel.textContent = 'Save failed';
        setMessage(error.message || 'Unable to save file.');
      }
    }

    function onEditorInput(event) {
      const file = activeFile();
      if (!file) return;
      file.content = event.target.value;
      if (!state.dirtyPaths.has(file.path)) { state.dirtyPaths.add(file.path); renderTabs(); }
      let lineCount = 1;
      for (let i = 0; i < file.content.length; i++) {
        if (file.content.charCodeAt(i) === 10) lineCount++;
      }
      syncGutter(event.target, lineCount);
      syncHighlight(event.target);
      const saveState = state.host.querySelector('[data-role="save-state"]');
      if (saveState) saveState.textContent = 'Unsaved';
      if (state.saveTimer) clearTimeout(state.saveTimer);
      state.saveTimer = setTimeout(() => { void persistEditor(); }, 350);
    }

    function editRange(editor, start, end, text, selStart, selEnd) {
      editor.setRangeText(text, start, end, 'end');
      editor.setSelectionRange(selStart == null ? start + text.length : selStart,
        selEnd == null ? start + text.length : selEnd);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      updateCursor(editor);
    }

    function wordAt(editor, pos) {
      const value = editor.value;
      let start = pos, end = pos;
      while (start > 0 && /[\w$]/.test(value[start - 1])) start--;
      while (end < value.length && /[\w$]/.test(value[end])) end++;
      return { word: value.slice(start, end), start, end };
    }

    function lineBounds(editor, pos) {
      const start = editor.value.lastIndexOf('\n', pos - 1) + 1;
      let end = editor.value.indexOf('\n', pos);
      if (end < 0) end = editor.value.length;
      return { start, end };
    }

    async function renameSymbol(editor) {
      const found = wordAt(editor, editor.selectionStart || 0);
      if (!found.word) { setMessage('Place the cursor on a symbol first.'); return; }
      const next = global.prompt('Rename "' + found.word + '" everywhere in this project', found.word);
      if (!next || next === found.word || !/^[A-Za-z_$][\w$]*$/.test(next)) return;
      const re = new RegExp('\\b' + found.word.replace(/\$/g, '\\$') + '\\b', 'g');
      const targets = state.files.filter((f) => f.kind === 'file' && re.test(f.content || ''));
      re.lastIndex = 0;
      if (!global.confirm('Rename in ' + targets.length + ' file(s)?')) return;
      if (state.dirtyPaths.size) await persistEditor();
      for (const file of targets) {
        const updated = String(file.content || '').replace(re, next);
        re.lastIndex = 0;
        await service.saveFile(state.projectId, file.path, updated);
        file.content = updated;
      }
      await refresh();
      setMessage('Renamed ' + found.word + ' to ' + next + ' in ' + targets.length + ' file(s).');
    }

    function onEditorKeydown(event) {
      const editor = event.target;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key;
      const start = editor.selectionStart || 0;
      const end = editor.selectionEnd || 0;
      const value = editor.value;

      if (mod && key.toLowerCase() === 's') {
        event.preventDefault();
        if (state.saveTimer) clearTimeout(state.saveTimer);
        void persistEditor();
        return;
      }
      if (mod && event.shiftKey && key.toLowerCase() === 'f') {
        event.preventDefault();
        state.explorerOpen = true;
        renderWorkspace();
        const search = state.host.querySelector('[data-role="file-search"]');
        if (search) search.focus();
        return;
      }
      if (mod && key.toLowerCase() === 'f') {
        event.preventDefault();
        const query = global.prompt('Find in this file', wordAt(editor, start).word || '');
        if (!query) return;
        let index = value.indexOf(query, end);
        if (index < 0) index = value.indexOf(query);
        if (index < 0) { setMessage('Not found: ' + query); return; }
        editor.focus();
        editor.setSelectionRange(index, index + query.length);
        updateCursor(editor);
        return;
      }
      if (mod && key.toLowerCase() === 'h') {
        event.preventDefault();
        const query = global.prompt('Replace in this file: find', wordAt(editor, start).word || '');
        if (!query) return;
        const replacement = global.prompt('Replace "' + query + '" with', '');
        if (replacement == null) return;
        const count = value.split(query).length - 1;
        if (!count) { setMessage('Not found: ' + query); return; }
        if (!global.confirm('Replace ' + count + ' occurrence(s)?')) return;
        editRange(editor, 0, value.length, value.split(query).join(replacement), start, start);
        setMessage('Replaced ' + count + ' occurrence(s).');
        return;
      }
      if (mod && key === '/') {
        event.preventDefault();
        const file = activeFile();
        const marker = file ? engine.languageOf(file.path).comment : '//';
        if (!marker) { setMessage('No line comment for this language.'); return; }
        const first = lineBounds(editor, start);
        const last = lineBounds(editor, Math.max(start, end - 1));
        const block = value.slice(first.start, last.end);
        const lines = block.split('\n');
        const commented = lines.every((line) => !line.trim() || line.trimStart().startsWith(marker));
        const updated = lines.map((line) => {
          if (!line.trim()) return line;
          if (commented) return line.replace(new RegExp('^(\\s*)' + marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ?'), '$1');
          return line.replace(/^(\s*)/, '$1' + marker + ' ');
        }).join('\n');
        editRange(editor, first.start, last.end, updated, first.start, first.start + updated.length);
        return;
      }
      if (mod && key.toLowerCase() === 'd' && !event.shiftKey) {
        event.preventDefault();
        const bounds = lineBounds(editor, start);
        const line = value.slice(bounds.start, bounds.end);
        editRange(editor, bounds.end, bounds.end, '\n' + line, start + line.length + 1, end + line.length + 1);
        return;
      }
      if (event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
        event.preventDefault();
        const bounds = lineBounds(editor, start);
        const line = value.slice(bounds.start, bounds.end);
        if (key === 'ArrowUp' && bounds.start > 0) {
          const prev = lineBounds(editor, bounds.start - 2);
          const prevLine = value.slice(prev.start, prev.end);
          editRange(editor, prev.start, bounds.end, line + '\n' + prevLine,
            start - prevLine.length - 1, end - prevLine.length - 1);
        } else if (key === 'ArrowDown' && bounds.end < value.length) {
          const next = lineBounds(editor, bounds.end + 1);
          const nextLine = value.slice(next.start, next.end);
          editRange(editor, bounds.start, next.end, nextLine + '\n' + line,
            start + nextLine.length + 1, end + nextLine.length + 1);
        }
        return;
      }
      if (key === 'F12' && event.shiftKey) {
        event.preventDefault();
        const found = wordAt(editor, start);
        const refs = engine.indexProject(state.files).references(found.word);
        state.terminalLines = ['References to ' + found.word + ' (' + refs.length + ')']
          .concat(refs.map((r) => r.path + ':' + r.line + '  ' + r.text));
        state.bottomPanel = 'terminal';
        renderWorkspace();
        return;
      }
      if (key === 'F12') {
        event.preventDefault();
        const found = wordAt(editor, start);
        const defs = engine.indexProject(state.files).findSymbol(found.word);
        if (!defs.length) { setMessage('No definition found for ' + found.word + '.'); return; }
        if (!state.openPaths.includes(defs[0].path)) state.openPaths.push(defs[0].path);
        state.activePath = defs[0].path;
        state.pendingLine = defs[0].line;
        renderWorkspace();
        if (defs.length > 1) setMessage(defs.length + ' definitions; opened the first.');
        return;
      }
      if (key === 'F6' && event.shiftKey) {
        event.preventDefault();
        renameSymbol(editor).catch((error) => setMessage(error.message));
        return;
      }
      if (mod && key === ' ') {
        event.preventDefault();
        const found = wordAt(editor, start);
        if (!completion || completion.start !== found.start) {
          const index = engine.indexProject(state.files);
          const names = [...new Set(index.symbols.map((item) => item.name))]
            .filter((name) => name.toLowerCase().startsWith(found.word.toLowerCase()) && name !== found.word);
          completion = { start: found.start, options: names.slice(0, 30), index: -1 };
        }
        if (!completion.options.length) { setMessage('No completions from project symbols.'); return; }
        completion.index = (completion.index + 1) % completion.options.length;
        const choice = completion.options[completion.index];
        editRange(editor, completion.start, wordAt(editor, editor.selectionStart || 0).end, choice);
        setMessage(choice + '  (' + (completion.index + 1) + '/' + completion.options.length + ', Ctrl+Space for next)');
        return;
      }
      completion = null;

      if (key === 'Tab') {
        event.preventDefault();
        if (start === end && !event.shiftKey) {
          editRange(editor, start, end, '  ');
          return;
        }
        const first = lineBounds(editor, start);
        const last = lineBounds(editor, Math.max(start, end - 1));
        const block = value.slice(first.start, last.end);
        const updated = event.shiftKey
          ? block.split('\n').map((line) => line.replace(/^ {1,2}|^\t/, '')).join('\n')
          : block.split('\n').map((line) => '  ' + line).join('\n');
        editRange(editor, first.start, last.end, updated, first.start, first.start + updated.length);
        return;
      }
      if (key === 'Enter' && start === end) {
        const bounds = lineBounds(editor, start);
        const line = value.slice(bounds.start, start);
        const indent = (/^\s*/.exec(line) || [''])[0];
        const opens = /[{[(]\s*$/.test(line);
        const closesNext = /^\s*[}\])]/.test(value.slice(start, bounds.end));
        if (indent || opens) {
          event.preventDefault();
          const insert = '\n' + indent + (opens ? '  ' : '') + (opens && closesNext ? '\n' + indent : '');
          editRange(editor, start, end, insert, start + 1 + indent.length + (opens ? 2 : 0),
            start + 1 + indent.length + (opens ? 2 : 0));
        }
        return;
      }
      const pairs = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
      if (pairs[key] && start === end) {
        const nextChar = value[start] || '';
        if (key === nextChar && (key === '"' || key === "'" || key === '`')) {
          event.preventDefault();
          editor.setSelectionRange(start + 1, start + 1);
          return;
        }
        if (!/[\w$]/.test(nextChar)) {
          event.preventDefault();
          editRange(editor, start, end, key + pairs[key], start + 1, start + 1);
        }
        return;
      }
      if ([')', ']', '}'].includes(key) && start === end && value[start] === key) {
        event.preventDefault();
        editor.setSelectionRange(start + 1, start + 1);
      }
    }

    function promptPath(title, initial) {
      const value = global.prompt(title, initial || '');
      return value == null ? '' : value.trim();
    }

    async function openFile(path) {
      const file = state.files.find((item) => item.path === path && item.kind === 'file');
      if (!file) return;
      if (state.saveTimer || state.dirtyPaths.size) {
        clearTimeout(state.saveTimer);
        await persistEditor();
      }
      if (!state.openPaths.includes(path)) state.openPaths.push(path);
      state.activePath = path;
      state.welcomeDismissed = false;
      state.explorerOpen = global.innerWidth > 760 ? state.explorerOpen : false;
      state.focusEditor = global.innerWidth > 760;
      renderWorkspace();
    }

    async function createFile(kind, suppliedPath) {
      const supplied = suppliedPath || promptPath(kind === 'folder' ? 'Folder path' : 'File path', kind === 'folder' ? 'src' : 'README.md');
      if (!supplied) return;
      const path = engine.normalizePath(supplied);
      await service.createFile(state.projectId, path, kind);
      const parents = path.split('/');
      parents.pop();
      for (let i = 1; i <= parents.length; i++) state.expanded.add(parents.slice(0, i).join('/'));
      if (kind === 'file') {
        if (!state.openPaths.includes(path)) state.openPaths.push(path);
        state.activePath = path;
      }
      await refresh();
      if (kind === 'file') {
        const editor = state.host.querySelector('[data-role="editor"]');
        if (editor) editor.focus({ preventScroll: true });
      }
    }

    async function importFile() {
      const input = state.host.querySelector('[data-role="import-file"]');
      if (!input) { setMessage('Import is not available right now.'); return; }
      input.value = '';
      input.multiple = true;
      input.accept = '.txt,.md,.js,.ts,.tsx,.jsx,.json,.css,.html,.py,.yml,.yaml,.toml,.svg,.java,.c,.cpp,.h,.cs,.go,.rs,.php,.rb,.swift,.kt,.sql,.xml,.sh';
      input.onchange = async () => {
        const picked = Array.from(input.files || []);
        if (!picked.length) return;
        let imported = 0, skipped = 0, lastPath = null;
        for (const file of picked) {
          try {
            if (file.size > 5 * 1024 * 1024) throw new Error(file.name + ' is over 5 MB.');
            const path = engine.normalizePath(file.webkitRelativePath || file.name);
            const existing = state.files.find((item) => item.path === path);
            if (existing && !global.confirm(path + ' already exists. Replace it?')) { skipped++; continue; }
            const content = await file.text();
            if (!existing) await service.createFile(state.projectId, path, 'file');
            await service.saveFile(state.projectId, path, content);
            imported++;
            lastPath = path;
          } catch (error) {
            skipped++;
            setMessage(error.message || 'Unable to import ' + file.name + '.');
          }
        }
        if (lastPath) {
          if (!state.openPaths.includes(lastPath)) state.openPaths.push(lastPath);
          state.activePath = lastPath;
          state.explorerOpen = false;
        }
        await refresh();
        setMessage('Imported ' + imported + ' file(s)' + (skipped ? ', skipped ' + skipped : '') + '.');
      };
      input.click();
    }

    function downloadActiveFile(path) {
      const file = path
        ? state.files.find((item) => item.path === path && item.kind === 'file')
        : activeFile();
      if (!file) return;
      const url = URL.createObjectURL(new Blob([file.content], { type: 'text/plain;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName(file.path);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function submitCreateSheet() {
      const kind = state.createKind || 'file';
      const input = state.host.querySelector('[name="create-path"]');
      const path = input && input.value.trim()
        ? input.value.trim() : (kind === 'folder' ? 'src' : 'README.md');
      try {
        await createFile(kind, path);
        state.createKind = null;
        state.createError = '';
        state.explorerOpen = false;
        renderWorkspace();
      } catch (error) {
        /* Keep the sheet open and say why, inside the sheet. */
        state.createError = error.message || 'Unable to create ' + kind + '.';
        renderWorkspace();
        const again = state.host.querySelector('[name="create-path"]');
        if (again) { again.value = path; again.focus(); }
      }
    }

    async function submitWelcomeCreate() {
      const input = state.host.querySelector('[name="file-name"]');
      const path = input && input.value.trim() ? input.value.trim() : 'README.md';
      try {
        await createFile('file', path);
      } catch (error) {
        setMessage(error.message || 'Unable to create file.');
      }
    }

    async function submitFileAction() {
      const act = state.fileAction;
      if (!act) return;
      const input = state.host.querySelector('[name="file-action-path"]');
      const supplied = input ? input.value.trim() : '';
      try {
        if (act.type === 'delete') {
          await service.deleteFile(state.projectId, act.path);
          state.openPaths = state.openPaths.filter((item) =>
            item !== act.path && !item.startsWith(act.path + '/'));
          if (state.activePath && (state.activePath === act.path ||
              state.activePath.startsWith(act.path + '/'))) {
            state.activePath = state.openPaths[state.openPaths.length - 1] || null;
          }
          if (state.lastClosedPath === act.path) state.lastClosedPath = null;
          state.fileAction = null;
          await refresh();
          setMessage('Deleted ' + act.path + '.');
          return;
        }
        if (!supplied) throw new Error('Enter a project path.');
        const nextName = engine.normalizePath(supplied);
        if (act.type === 'rename') {
          if (nextName === act.path) { state.fileAction = null; renderWorkspace(); return; }
          await service.renameFile(state.projectId, act.path, nextName);
          state.openPaths = state.openPaths.map((item) =>
            item === act.path || item.startsWith(act.path + '/')
              ? nextName + item.slice(act.path.length) : item);
          if (state.activePath === act.path ||
              (state.activePath || '').startsWith(act.path + '/')) {
            state.activePath = nextName + state.activePath.slice(act.path.length);
          }
          if (state.lastClosedPath === act.path) state.lastClosedPath = nextName;
          state.fileAction = null;
          await refresh();
          setMessage('Renamed to ' + nextName + '.');
        } else {
          await service.duplicateFile(state.projectId, act.path, nextName);
          state.fileAction = null;
          await refresh();
          setMessage('Duplicated to ' + nextName + '.');
        }
      } catch (error) {
        act.error = error.message || 'Unable to ' + act.type + ' ' + act.path + '.';
        act.value = supplied;
        renderWorkspace();
        const again = state.host.querySelector('[name="file-action-path"]');
        if (again) { again.value = supplied; again.focus(); }
      }
    }

    async function handleAction(action, target, path) {
      if (action === 'create-confirm') {
        if (state.mode === 'agents') { state.mode = 'ide'; state.enterMode = true; }
        await submitCreateSheet();
        return true;
      } else if (action === 'welcome-create') {
        await submitWelcomeCreate();
        return true;
      } else if (action === 'welcome-ignore') {
        state.welcomeDismissed = true;
        renderWorkspace();
      } else if (action === 'welcome-show') {
        state.welcomeDismissed = false;
        renderWorkspace();
      } else if (action === 'welcome-restore') {
        state.welcomeDismissed = false;
        const filePaths = new Set(state.files.filter((f) => f.kind === 'file').map((f) => f.path));
        if (state.lastClosedPath && filePaths.has(state.lastClosedPath)) {
          const restorePath = state.lastClosedPath;
          state.lastClosedPath = null;
          await openFile(restorePath);
          setMessage('Restored ' + restorePath + '.');
        } else {
          let saved = null;
          try { saved = JSON.parse(global.localStorage.getItem('cdx:session:' + state.projectId) || 'null'); }
          catch (error) { saved = null; }
          const savedOpen = saved ? (saved.openPaths || []).filter((item) => filePaths.has(item)) : [];
          if (savedOpen.length) {
            state.openPaths = savedOpen;
            state.activePath = filePaths.has(saved.activePath)
              ? saved.activePath : savedOpen[savedOpen.length - 1];
            renderWorkspace();
            setMessage('Restored your last session.');
          } else if (filePaths.size) {
            await openFile(state.files.find((f) => f.kind === 'file').path);
          }
        }
      } else if (action === 'new-file' || action === 'new-folder') {
        state.createKind = action === 'new-folder' ? 'folder' : 'file';
        state.createError = '';
        state.createPrefill = '';
        state.fileMenuPath = null;
        state.explorerOpen = false;
        renderWorkspace();
        const input = state.host.querySelector('[name="create-path"]');
        if (input) input.focus();
      } else if (action === 'close-create') {
        closeSheetThen(function () {
          state.createKind = null;
          renderWorkspace();
        });
      } else if (action === 'close-file-menu') {
        closeSheetThen(function () {
          state.fileMenuPath = null;
          renderWorkspace();
        });
      }
      else if (action === 'import-file') await importFile();
      else if (action === 'open-file') await openFile(path);
      else if (action === 'toggle-folder') {
        if (state.expanded.has(path)) state.expanded.delete(path);
        else state.expanded.add(path);
        renderExplorer();
      } else if (action === 'open-tab') await openFile(path);
      else if (action === 'close-tab') {
        if (path === state.activePath && (state.saveTimer || state.dirtyPaths.has(path))) {
          clearTimeout(state.saveTimer);
          await persistEditor();
        }
        state.openPaths = state.openPaths.filter((item) => item !== path);
        state.lastClosedPath = path;
        if (state.activePath === path) state.activePath = state.openPaths[state.openPaths.length - 1] || null;
        renderWorkspace();
      } else if (action === 'file-menu') {
        state.fileMenuPath = path;
        renderWorkspace();
      } else if (action === 'file-open-menu') {
        const menuPath = state.fileMenuPath;
        state.fileMenuPath = null;
        if (menuPath) await openFile(menuPath);
      } else if (action === 'file-download-menu') {
        const menuPath = state.fileMenuPath;
        state.fileMenuPath = null;
        renderWorkspace();
        if (menuPath) downloadActiveFile(menuPath);
      } else if (action === 'file-new-inside' || action === 'folder-new-inside') {
        const menuPath = state.fileMenuPath;
        state.fileMenuPath = null;
        state.createKind = action === 'folder-new-inside' ? 'folder' : 'file';
        state.createError = '';
        state.createPrefill = menuPath ? menuPath + '/' : '';
        state.explorerOpen = false;
        renderWorkspace();
        const input = state.host.querySelector('[name="create-path"]');
        if (input) input.focus();
      } else if (action === 'file-rename' || action === 'file-duplicate' || action === 'file-delete') {
        const menuPath = state.fileMenuPath;
        const file = state.files.find((item) => item.path === menuPath);
        if (!menuPath || !file) { state.fileMenuPath = null; renderWorkspace(); return true; }
        const type = action === 'file-rename' ? 'rename'
          : action === 'file-duplicate' ? 'duplicate' : 'delete';
        state.fileAction = {
          type, path: menuPath, isFolder: file.kind === 'folder', error: '',
          value: type === 'rename' ? menuPath
            : type === 'duplicate'
              ? (file.kind === 'folder' ? menuPath + '-copy'
                : menuPath.replace(/(\.[^./]+)?$/, '-copy$1'))
              : ''
        };
        state.fileMenuPath = null;
        renderWorkspace();
        const input = state.host.querySelector('[name="file-action-path"]');
        if (input) { input.focus(); if (input.select) input.select(); }
      } else if (action === 'close-file-action') {
        closeSheetThen(function () {
          state.fileAction = null;
          renderWorkspace();
        });
      } else if (action === 'file-action-confirm') {
        await submitFileAction();
      } else if (action === 'toggle-wrap') {
        const editor = state.host.querySelector('[data-role="editor"]');
        if (editor && state.activePath) {
          state.editorScroll[state.activePath] = { top: editor.scrollTop, left: 0 };
        }
        state.wrapLines = state.wrapLines === false ? true : false;
        renderWorkspace();
        setMessage(state.wrapLines === false
          ? 'Word wrap off. Scroll sideways for long lines.'
          : 'Word wrap on. Whole lines visible.');
      } else if (action === 'download-file') downloadActiveFile();
      else if (action === 'toggle-explorer') {
        if (state.explorerOpen && global.innerWidth <= 760) {
          const layout = state.host.querySelector('.cdx-ws__ide-layout');
          const sheet = state.host.querySelector('.cdx-ws__explorer');
          if (layout && sheet && !layout.classList.contains('is-explorer-leaving')) {
            layout.classList.add('is-explorer-leaving');
            layout.classList.remove('is-explorer-open');
            sheet.classList.add('is-closing');
            const backdrop = state.host.querySelector('.cdx-ws__explorer-backdrop');
            if (backdrop) backdrop.classList.add('is-closing');
            global.setTimeout(() => {
              state.explorerOpen = false;
              renderWorkspace();
            }, sheetWait());
            return true;
          }
        }
        state.explorerOpen = !state.explorerOpen;
        state.explorerAnim = !!(state.explorerOpen && global.innerWidth <= 760 && motionOn());
        renderWorkspace();
      } else return false;
      return true;
    }

    function bindEvents(host) {
      host.addEventListener('input', (event) => {
        if (state.host && event.target.matches('[data-role="file-search"]')) renderExplorer();
      });
      host.addEventListener('submit', (event) => {
        if (event.target.matches('[data-role="file-action-sheet"]')) {
          event.preventDefault();
          void submitFileAction();
          return;
        }
        if (event.target.matches('[data-role="create-sheet"]')) {
          event.preventDefault();
          if (state.mode === 'agents') { state.mode = 'ide'; state.enterMode = true; }
          void submitCreateSheet();
          return;
        }
        if (!event.target.matches('[data-role="welcome-create-file"]')) return;
        event.preventDefault();
        void submitWelcomeCreate();
      });
    }

    return {
      render, renderLayout, renderOverlays, afterRender, handleAction, bindEvents,
      persistEditor, renderExplorer, renderTabs, renderEditor, openFile
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
