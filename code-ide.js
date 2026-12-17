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

    function fileBadge(path) {
      const ext = (path.split('.').pop() || '').toLowerCase();
      const label = (ext === 'tsx' || ext === 'jsx') ? '\u269B' : (ext.slice(0, 2).toUpperCase() || '\u00B7');
      return '<span class="cdx-ws__file-badge" aria-hidden="true">' + esc(label) + '</span>';
    }

    function languageLabel(path) {
      const ext = (path.split('.').pop() || '').toLowerCase();
      const names = { tsx: 'TypeScript React', jsx: 'JavaScript React', ts: 'TypeScript', js: 'JavaScript', css: 'CSS', html: 'HTML', json: 'JSON', md: 'Markdown', py: 'Python', svg: 'SVG' };
      return names[ext] || (ext ? ext.toUpperCase() : 'Plain Text');
    }

    function updateCursor(editor) {
      const target = state.host && state.host.querySelector('[data-role="cursor"]');
      if (!target || !editor) return;
      const before = editor.value.slice(0, editor.selectionStart || 0);
      const lines = before.split('\n');
      target.textContent = 'Ln ' + lines.length + ', Col ' + (lines[lines.length - 1].length + 1);
    }

    function visibleFiles() {
      const queryEl = state.host && state.host.querySelector('[data-role="file-search"]');
      const query = queryEl ? queryEl.value.trim().toLowerCase() : '';
      return state.files.filter((file) => {
        if (query && !file.path.toLowerCase().includes(query) &&
            !(file.kind === 'file' && file.content.toLowerCase().includes(query))) return false;
        const parts = file.path.split('/');
        for (let i = 1; i < parts.length; i++) {
          const parent = parts.slice(0, i).join('/');
          if (state.expanded.has(parent) === false && !query) return false;
        }
        return true;
      }).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }));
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
          icon(glyph) + '<span>' + esc(fileName(file.path)) + '</span></button>' +
          '<button type="button" class="cdx-ws__file-menu" data-action="file-menu" aria-label="Actions for ' + esc(file.path) + '">···</button></div>';
      }).join('') || '<p class="cdx-ws__empty">No files yet. Create a file to begin.</p>';
    }

    function renderTabs() {
      const target = state.host.querySelector('[data-role="tabs"]');
      if (!target) return;
      target.innerHTML = state.openPaths.map((path) =>
        '<div class="cdx-ws__tab' + (path === state.activePath ? ' is-active' : '') + '">' +
        '<button type="button" data-action="open-tab" data-path="' + esc(path) + '">' + fileBadge(path) + '<span>' + esc(fileName(path)) + '</span></button>' +
        '<button type="button" class="cdx-ws__tab-close" data-action="close-tab" data-path="' + esc(path) + '" aria-label="Close ' + esc(path) + '">\u00D7</button></div>'
      ).join('');
    }

    function renderEditor() {
      const file = activeFile();
      const target = state.host.querySelector('[data-role="editor-area"]');
      if (!target) return;
      if (!file) {
        target.innerHTML = '<div class="cdx-ws__welcome"><form class="cdx-ws__welcome-card" data-role="welcome-create-file">' +
          logoSvg('cdx-ws__welcome-logo') +
          '<h2>BUILD THE FUTURE</h2>' +
          '<p class="cdx-ws__welcome-copy">Choose a project file, create one, or connect an AI provider when your workspace backend is ready.</p>' +
          '<label class="cdx-ws__welcome-field"><span>FILE NAME</span>' +
          '<input name="file-name" type="text" placeholder="README.md" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
          '<p class="cdx-ws__welcome-help">Use a path like src/app.js. Visible in the project explorer.</p>' +
          '<div class="cdx-ws__welcome-actions">' +
          '<button type="button" class="cdx-ws__button" data-action="toggle-explorer">Explorer</button>' +
          '<button type="submit" class="cdx-ws__button cdx-ws__button--primary">Create a file</button>' +
          '</div></form></div>';
        return;
      }
      const lines = Math.max(1, file.content.split('\n').length);
      target.innerHTML = '<div class="cdx-ws__editor-head"><span class="cdx-ws__editor-path">' + esc(file.path) + '</span>' +
        '<span class="cdx-ws__save-state" data-role="save-state">Saved</span>' +
        '<button type="button" class="cdx-ws__icon-button" data-action="download-file" aria-label="Download ' + esc(file.path) + '">' + svgIcon('download') + '</button></div>' +
        '<div class="cdx-ws__editor-wrap"><pre class="cdx-ws__gutter" data-role="gutter" aria-hidden="true">' +
        Array.from({ length: lines }, (_, index) => index + 1).join('\n') + '</pre>' +
        '<textarea class="cdx-ws__editor" data-role="editor" aria-label="Editor for ' + esc(file.path) + '" spellcheck="false" autocapitalize="off" autocomplete="off">' +
        esc(file.content) + '</textarea></div>' +
        '<div class="cdx-ws__statusbar"><span class="cdx-ws__status-local"><i></i>Local</span>' +
        '<span data-role="cursor">Ln 1, Col 1</span><span>' + esc(languageLabel(file.path)) + '</span><span>UTF-8</span></div>';
      const editor = target.querySelector('[data-role="editor"]');
      editor.addEventListener('input', onEditorInput);
      editor.addEventListener('input', () => updateCursor(editor));
      editor.addEventListener('click', () => updateCursor(editor));
      editor.addEventListener('keyup', () => updateCursor(editor));
      editor.addEventListener('scroll', () => {
        target.querySelector('[data-role="gutter"]').scrollTop = editor.scrollTop;
      });
    }

    /* Explorer + filebar shell. CODE and HYBRID both use this layout;
       only the content under the filebar changes. */
    function renderLayout(contentHtml) {
      return '<div class="cdx-ws__ide-layout' + (state.explorerOpen ? ' is-explorer-open' : '') + '">' +
        (state.explorerOpen ? '<button type="button" class="cdx-ws__explorer-backdrop" data-action="toggle-explorer" aria-label="Close explorer"></button>' : '') +
        '<aside class="cdx-ws__explorer">' +
        '<div class="cdx-ws__explorer-head"><span>EXPLORER</span><button type="button" data-action="new-file" title="New file">\uFF0B</button>' +
        '<button type="button" data-action="new-folder" title="New folder">\u25B1</button><button type="button" data-action="import-file" title="Import a file">\u21E7</button></div>' +
        '<input class="cdx-ws__search" data-role="file-search" type="search" placeholder="Search files and content" aria-label="Search project files">' +
        '<div class="cdx-ws__file-list" data-role="explorer-list"></div>' +
        '<div class="cdx-ws__source-note">Source control \u00B7 Not connected</div></aside>' +
        '<section class="cdx-ws__work-area">' +
        '<div class="cdx-ws__filebar">' +
        '<button type="button" class="cdx-ws__explorer-toggle" data-action="toggle-explorer" aria-expanded="' + state.explorerOpen + '">' +
        svgIcon('folder') + '<span>Explorer</span>' + svgIcon('chevron') + '</button>' +
        '<div class="cdx-ws__tabs" data-role="tabs"></div>' +
        '<button type="button" class="cdx-ws__round-button cdx-ws__filebar-add" data-action="new-file" aria-label="New file">' + svgIcon('plus') + '</button></div>' +
        contentHtml +
        '</section></div>';
    }

    function render() {
      return renderLayout(
        '<div class="cdx-ws__split-wrap">' +
        '<div class="cdx-ws__editor-area" data-role="editor-area"></div></div>');
    }

    function afterRender() {
      renderExplorer();
      renderTabs();
      renderEditor();
      const editor = state.host.querySelector('[data-role="editor"]');
      if (editor) editor.addEventListener('keydown', onEditorKeydown);
      if (activeFile() && editor && state.mode === 'ide') editor.focus({ preventScroll: true });
    }

    async function persistEditor() {
      const editor = state.host && state.host.querySelector('[data-role="editor"]');
      const file = activeFile();
      if (!editor || !file) return;
      const content = editor.value;
      const stateLabel = state.host.querySelector('[data-role="save-state"]');
      if (stateLabel) stateLabel.textContent = 'Saving…';
      try {
        const saved = await service.saveFile(state.projectId, file.path, content);
        file.content = saved.content;
        file.updatedAt = saved.updatedAt;
        if (stateLabel) stateLabel.textContent = 'Saved';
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
      const gutter = state.host.querySelector('[data-role="gutter"]');
      if (gutter) gutter.textContent = Array.from({ length: Math.max(1, file.content.split('\n').length) }, (_, index) => index + 1).join('\n');
      const saveState = state.host.querySelector('[data-role="save-state"]');
      if (saveState) saveState.textContent = 'Unsaved';
      if (state.saveTimer) clearTimeout(state.saveTimer);
      state.saveTimer = setTimeout(() => { void persistEditor(); }, 350);
    }

    function onEditorKeydown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (state.saveTimer) clearTimeout(state.saveTimer);
        void persistEditor();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        const search = state.host.querySelector('[data-role="file-search"]');
        if (search) search.focus();
      }
    }

    function promptPath(title, initial) {
      const value = global.prompt(title, initial || '');
      return value == null ? '' : value.trim();
    }

    async function openFile(path) {
      const file = state.files.find((item) => item.path === path && item.kind === 'file');
      if (!file) return;
      if (state.saveTimer) {
        clearTimeout(state.saveTimer);
        await persistEditor();
      }
      if (!state.openPaths.includes(path)) state.openPaths.push(path);
      state.activePath = path;
      renderWorkspace();
    }

    async function createFile(kind, suppliedPath) {
      const path = suppliedPath || promptPath(kind === 'folder' ? 'Folder path' : 'File path', kind === 'folder' ? 'src' : 'README.md');
      if (!path) return;
      await service.createFile(state.projectId, path, kind);
      const parents = path.split('/');
      parents.pop();
      for (let i = 1; i <= parents.length; i++) state.expanded.add(parents.slice(0, i).join('/'));
      if (kind === 'file') {
        state.openPaths.push(path);
        state.activePath = path;
      }
      await refresh();
      if (kind === 'file') {
        const editor = state.host.querySelector('[data-role="editor"]');
        if (editor) editor.focus();
      }
    }

    async function importFile() {
      const input = state.host.querySelector('[data-role="import-file"]');
      input.value = '';
      input.accept = '.txt,.md,.js,.ts,.json,.css,.html,.py,.yml,.yaml,.toml,.svg';
      input.onchange = async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        if (file.size > 1024 * 1024) throw new Error('Files are limited to 1 MB.');
        const content = await file.text();
        const existing = state.files.find((item) => item.path === file.name);
        if (existing) await service.saveFile(state.projectId, file.name, content);
        else await service.createFile(state.projectId, file.name, 'file').then(() => service.saveFile(state.projectId, file.name, content));
        state.openPaths.push(file.name);
        state.activePath = file.name;
        await refresh();
      };
      input.click();
    }

    function downloadActiveFile() {
      const file = activeFile();
      if (!file) return;
      const url = URL.createObjectURL(new Blob([file.content], { type: 'text/plain;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName(file.path);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function handleAction(action, target, path) {
      if (action === 'new-file') await createFile('file');
      else if (action === 'new-folder') await createFile('folder');
      else if (action === 'import-file') await importFile();
      else if (action === 'open-file') await openFile(path);
      else if (action === 'toggle-folder') {
        if (state.expanded.has(path)) state.expanded.delete(path);
        else state.expanded.add(path);
        renderExplorer();
      } else if (action === 'open-tab') await openFile(path);
      else if (action === 'close-tab') {
        if (path === state.activePath && state.saveTimer) {
          clearTimeout(state.saveTimer);
          await persistEditor();
        }
        state.openPaths = state.openPaths.filter((item) => item !== path);
        if (state.activePath === path) state.activePath = state.openPaths[state.openPaths.length - 1] || null;
        renderWorkspace();
      } else if (action === 'file-menu') {
        const file = state.files.find((item) => item.path === path);
        const choice = global.prompt('Choose an action: rename, duplicate, or delete.', 'rename');
        if (!choice) return;
        if (choice.trim().toLowerCase() === 'rename') {
          const nextName = promptPath('Rename or move to a new project path', path);
          if (!nextName || nextName === path) return;
          await service.renameFile(state.projectId, path, nextName);
          state.openPaths = state.openPaths.map((item) => item === path || item.startsWith(path + '/') ? nextName + item.slice(path.length) : item);
          if (state.activePath === path) state.activePath = nextName;
          await refresh();
        } else if (choice.trim().toLowerCase() === 'duplicate') {
          const defaultName = file.kind === 'folder' ? path + '-copy' : path.replace(/(\.[^./]+)?$/, '-copy$1');
          const nextName = promptPath('Copy to project path', defaultName);
          if (!nextName) return;
          await service.duplicateFile(state.projectId, path, nextName);
          await refresh();
        } else if (choice.trim().toLowerCase() === 'delete' &&
            global.confirm('Delete ' + path + (file && file.kind === 'folder' ? ' and its contents' : '') + '?')) {
          await service.deleteFile(state.projectId, path);
          state.openPaths = state.openPaths.filter((item) => item !== path && !item.startsWith(path + '/'));
          if (state.activePath === path || state.activePath.startsWith(path + '/')) state.activePath = null;
          await refresh();
        }
      } else if (action === 'download-file') downloadActiveFile();
      else if (action === 'toggle-explorer') {
        state.explorerOpen = !state.explorerOpen;
        renderWorkspace();
      } else return false;
      return true;
    }

    function bindEvents(host) {
      host.addEventListener('input', (event) => {
        if (state.host && event.target.matches('[data-role="file-search"]')) renderExplorer();
      });
      host.addEventListener('submit', (event) => {
        if (!event.target.matches('[data-role="welcome-create-file"]')) return;
        event.preventDefault();
        const input = event.target.querySelector('[name="file-name"]');
        const path = input && input.value.trim() ? input.value.trim() : 'README.md';
        createFile('file', path).catch((error) => setMessage(error.message || 'Unable to create file.'));
      });
    }

    return {
      render, renderLayout, afterRender, handleAction, bindEvents,
      persistEditor, renderExplorer, renderTabs, renderEditor, openFile
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
