/**
 * code/filesystem/file-index.js — search file names and file text.
 */
(function (global) {
  'use strict';

  const fs = function () { return global.SuperioX.fileService; };

  function lineStarts(text) {
    const starts = [0];
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
    return starts;
  }

  async function search(projectId, query, limit) {
    const q = String(query || '').trim();
    if (!q) return [];
    const max = limit || 80;
    const nodes = await fs().list(projectId);
    const needle = q.toLowerCase();
    const results = [];
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const nameHit = node.path.toLowerCase().indexOf(needle) !== -1;
      if (nameHit) {
        results.push({
          path: node.path,
          type: node.type,
          kind: 'name',
          line: 1,
          preview: node.path
        });
      }
      if (node.type !== 'file' || !node.content) continue;
      const text = node.content;
      const lower = text.toLowerCase();
      const starts = lineStarts(text);
      let from = 0;
      let guard = 0;
      while (results.length < max && guard < 40) {
        const at = lower.indexOf(needle, from);
        if (at === -1) break;
        guard += 1;
        let line = 1;
        for (let s = 0; s < starts.length; s++) {
          if (starts[s] <= at) line = s + 1;
          else break;
        }
        const lineStart = starts[line - 1] || 0;
        const lineEnd = text.indexOf('\n', lineStart);
        const preview = text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd).trim().slice(0, 180);
        results.push({
          path: node.path,
          type: 'file',
          kind: 'text',
          line: line,
          column: at - lineStart + 1,
          preview: preview
        });
        from = at + Math.max(needle.length, 1);
      }
      if (results.length >= max) break;
    }
    return results.slice(0, max);
  }

  async function replaceAll(projectId, query, replacement) {
    const q = String(query || '');
    if (!q) return { files: 0, count: 0 };
    const nodes = await fs().list(projectId);
    let files = 0;
    let count = 0;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.type !== 'file' || !node.content || node.content.indexOf(q) === -1) continue;
      const parts = node.content.split(q);
      const n = parts.length - 1;
      if (!n) continue;
      count += n;
      files += 1;
      await fs().writeFile(projectId, node.path, parts.join(String(replacement == null ? '' : replacement)));
    }
    return { files: files, count: count };
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.fileIndex = { search: search, replaceAll: replaceAll };
})(typeof window !== 'undefined' ? window : globalThis);
