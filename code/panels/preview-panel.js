/**
 * code/panels/preview-panel.js
 * Renders the project's HTML with sibling CSS and JS inlined.
 * The frame is sandboxed so preview scripts cannot touch CDX.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let frame = null;
  let note = null;
  let projectId = null;

  function fs() { return global.SuperioX.fileService; }

  async function pickHtml(projectId) {
    const nodes = await fs().list(projectId);
    const files = nodes.filter(function (n) { return n.type === 'file'; });
    return files.find(function (n) { return n.path === 'src/index.html'; })
      || files.find(function (n) { return n.path === 'index.html'; })
      || files.find(function (n) { return /\.html?$/.test(n.path); })
      || null;
  }

  async function buildSrcdoc(projectId) {
    const htmlNode = await pickHtml(projectId);
    if (!htmlNode) return { html: '', missing: true };
    const dir = util.dirName(htmlNode.path);
    const nodes = await fs().list(projectId);
    const byPath = {};
    nodes.forEach(function (n) { byPath[n.path] = n; });
    const doc = new DOMParser().parseFromString(htmlNode.content, 'text/html');
    const links = Array.from(doc.querySelectorAll('link[rel="stylesheet"][href]'));
    for (let i = 0; i < links.length; i++) {
      const href = links[i].getAttribute('href');
      if (!href || /^(https?:|data:|\/\/)/.test(href)) continue;
      const path = util.normalizePath(util.joinPath(dir, href));
      const node = byPath[path];
      if (!node || node.type !== 'file') continue;
      const style = doc.createElement('style');
      style.textContent = node.content;
      links[i].replaceWith(style);
    }
    const scripts = Array.from(doc.querySelectorAll('script[src]'));
    for (let i = 0; i < scripts.length; i++) {
      const src = scripts[i].getAttribute('src');
      if (!src || /^(https?:|data:|\/\/)/.test(src)) {
        scripts[i].remove();
        continue;
      }
      const path = util.normalizePath(util.joinPath(dir, src));
      const node = byPath[path];
      const inline = doc.createElement('script');
      inline.textContent = node && node.type === 'file' ? node.content : '';
      scripts[i].replaceWith(inline);
    }
    return { html: '<!DOCTYPE html>\n' + doc.documentElement.outerHTML, path: htmlNode.path, missing: false };
  }

  async function refresh() {
    if (!frame || !projectId) return;
    try {
      const built = await buildSrcdoc(projectId);
      if (built.missing) {
        frame.removeAttribute('srcdoc');
        if (note) note.textContent = 'No HTML file to preview.';
        return;
      }
      frame.srcdoc = built.html;
      if (note) note.textContent = 'Preview of ' + built.path + '. Updates when you save. Scripts stay inside the frame.';
    } catch (err) {
      if (note) note.textContent = err.message || 'Preview failed.';
    }
  }

  function mount(container) {
    container.innerHTML = '';
    container.classList.add('ws-preview');
    note = util.el('p', 'ws-preview__note', 'Open Preview after saving an HTML file.');
    frame = document.createElement('iframe');
    frame.className = 'ws-preview__frame';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('title', 'Project preview');
    frame.referrerPolicy = 'no-referrer';
    container.appendChild(note);
    container.appendChild(frame);
  }

  function setProject(id) { projectId = id; }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.previewPanel = { mount: mount, refresh: refresh, setProject: setProject };
})(typeof window !== 'undefined' ? window : globalThis);
