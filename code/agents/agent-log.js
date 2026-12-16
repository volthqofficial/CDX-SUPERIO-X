/**
 * code/agents/agent-log.js — activity list used by Agents and the bottom panel.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;

  function timeLabel(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (_e) { return ''; }
  }

  function render(container, entries) {
    container.innerHTML = '';
    if (!entries || !entries.length) {
      container.appendChild(util.el('p', 'ws-empty', 'No activity yet.'));
      return;
    }
    const list = util.el('ol', 'ws-log');
    entries.forEach(function (entry) {
      const item = util.el('li', 'ws-log__item');
      item.appendChild(util.el('time', 'ws-log__time', timeLabel(entry.at)));
      item.appendChild(util.el('span', 'ws-log__msg', entry.message));
      list.appendChild(item);
    });
    container.appendChild(list);
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.agentLog = { render: render };
})(typeof window !== 'undefined' ? window : globalThis);
