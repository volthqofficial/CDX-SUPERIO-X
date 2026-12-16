/**
 * code/agents/agent-card.js — one agent row.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;

  function statusLabel(status) {
    switch (status) {
      case 'thinking': return 'Thinking';
      case 'running': return 'Running';
      case 'waiting': return 'Waiting for approval';
      case 'completed': return 'Completed';
      case 'failed': return 'Failed';
      case 'cancelled': return 'Cancelled';
      default: return 'Idle';
    }
  }

  function render(agent, tasks) {
    const card = util.el('article', 'ws-agent');
    card.dataset.agentId = agent.id;
    const top = util.el('div', 'ws-agent__top');
    const mark = util.el('span', 'ws-agent__mark', (agent.name || '?').slice(0, 1));
    const copy = util.el('div', 'ws-agent__copy');
    copy.appendChild(util.el('h3', 'ws-agent__name', agent.name));
    copy.appendChild(util.el('p', 'ws-agent__desc', agent.description));
    const badge = util.el('span', 'ws-agent__status', statusLabel(agent.status));
    top.appendChild(mark);
    top.appendChild(copy);
    top.appendChild(badge);
    card.appendChild(top);
    const related = (tasks || []).filter(function (t) { return t.agentId === agent.id; }).slice(0, 2);
    if (!related.length) {
      card.appendChild(util.el('p', 'ws-agent__task', 'No saved instruction.'));
    } else {
      related.forEach(function (task) {
        const line = util.el('p', 'ws-agent__task');
        line.textContent = task.instruction;
        card.appendChild(line);
      });
    }
    return card;
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.agentCard = { render: render, statusLabel: statusLabel };
})(typeof window !== 'undefined' ? window : globalThis);
