/**
 * code/workspace/ai-command-bar.js
 * Collects an instruction and stores it with the project.
 * It does not call a model. The note under the field says so.
 */
(function (global) {
  'use strict';

  const util = global.SuperioX.wsUtil;
  let root = null;
  let field = null;
  let agentId = 'auto';
  let attachments = [];
  let useSelection = true;
  let useFile = true;

  function store() { return global.SuperioX.wsStore; }

  function selectedAgentName(agents) {
    if (agentId === 'auto') return 'AUTO';
    const found = (agents || []).find(function (a) { return a.id === agentId; });
    return found ? found.name : 'AUTO';
  }

  async function send() {
    const project = store().get().project;
    const text = field.value.trim();
    if (!project || !text) return;
    const state = store().get();
    const agents = await global.SuperioX.agentStore.listAgents(project.id);
    const context = { mode: state.mode };
    if (useFile && state.activePath) context.file = state.activePath;
    if (useSelection && state.selectionText) context.selection = state.selectionText.slice(0, 4000);
    const task = await global.SuperioX.agentStore.saveInstruction(project.id, {
      agentId: agentId === 'auto' ? null : agentId,
      agentName: selectedAgentName(agents),
      instruction: text,
      thinking: global.SuperioX.wsPrefs.get().thinking,
      attachments: attachments.map(function (item) { return { name: item.name, path: item.path || null }; }),
      context: context
    });
    field.value = '';
    attachments = [];
    paintChips();
    global.SuperioX.wsNotify.push('Instruction saved. Nothing was sent to a model.', 'info');
    global.SuperioX.outputPanel.push('Saved instruction · ' + task.agentName);
    global.SuperioX.wsBus.emit('agents:refresh');
  }

  function paintChips() {
    const host = root.querySelector('[data-role="chips"]');
    host.innerHTML = '';
    const state = store().get();
    if (useFile && state.activePath) host.appendChild(chip(util.baseName(state.activePath), function () { useFile = false; paintChips(); }));
    if (useSelection && state.selectionText) host.appendChild(chip('Selection', function () { useSelection = false; paintChips(); }));
    attachments.forEach(function (item, index) {
      host.appendChild(chip(item.name, function () {
        attachments.splice(index, 1);
        paintChips();
      }));
    });
  }

  function chip(label, onRemove) {
    const el = util.el('button', 'ws-chip', label);
    el.type = 'button';
    el.title = 'Remove context';
    el.addEventListener('click', onRemove);
    return el;
  }

  async function attachProjectFile() {
    const project = store().get().project;
    if (!project) return;
    const nodes = await global.SuperioX.fileService.list(project.id);
    const files = nodes.filter(function (n) { return n.type === 'file'; });
    const name = window.prompt('File path to attach\n' + files.slice(0, 12).map(function (f) { return f.path; }).join('\n'), files[0] ? files[0].path : '');
    if (!name) return;
    const path = util.normalizePath(name);
    const node = await global.SuperioX.fileService.read(project.id, path);
    if (!node || node.type !== 'file') {
      global.SuperioX.wsNotify.push('That file is not in the project.', 'warn');
      return;
    }
    attachments.push({ name: util.baseName(path), path: path });
    paintChips();
  }

  function attachDevice() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'text/plain,text/markdown,application/json,text/html,text/css,image/png,image/jpeg,image/webp';
    input.addEventListener('change', function () {
      const file = input.files && input.files[0];
      if (!file) return;
      if (file.size > 1.5 * 1024 * 1024) {
        global.SuperioX.wsNotify.push('Attachments are limited to 1.5 MB on this device.', 'warn');
        return;
      }
      attachments.push({ name: file.name });
      paintChips();
      global.SuperioX.wsNotify.push(file.type.indexOf('text') === 0 || file.type === 'application/json'
        ? 'File noted as context. It stays on this device.'
        : 'File noted. Binary files are not uploaded.', 'info');
    });
    input.click();
  }

  function dictate() {
    const Rec = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!Rec) {
      global.SuperioX.wsNotify.push('Voice input is not available in this browser.', 'warn');
      return;
    }
    const rec = new Rec();
    rec.lang = navigator.language || 'en-US';
    rec.onresult = function (event) {
      const said = event.results[0] && event.results[0][0] ? event.results[0][0].transcript : '';
      if (said) field.value = (field.value ? field.value + ' ' : '') + said;
    };
    rec.onerror = function () {
      global.SuperioX.wsNotify.push('Voice input stopped.', 'warn');
    };
    rec.start();
  }

  function mount(container) {
    root = util.el('form', 'ws-ai');
    root.setAttribute('aria-label', 'AI command bar');
    const chips = util.el('div', 'ws-ai__chips');
    chips.dataset.role = 'chips';
    const row = util.el('div', 'ws-ai__row');
    const plus = util.el('button', 'ws-icon-btn');
    plus.type = 'button';
    plus.innerHTML = util.icon('plus');
    plus.setAttribute('aria-label', 'Add context');
    plus.addEventListener('click', function () {
      const menu = global.SuperioX.CodeMenu;
      if (!menu) return;
      menu.open({
        anchor: plus,
        items: [
          { id: 'project', label: 'Attach project file' },
          { id: 'device', label: 'Attach from this device' }
        ],
        onSelect: function (id) { if (id === 'project') attachProjectFile(); else attachDevice(); }
      });
    });
    field = document.createElement('textarea');
    field.className = 'ws-ai__input';
    field.rows = 1;
    field.placeholder = 'MAKE THE FUTURE YOURS';
    field.setAttribute('aria-label', 'Instruction');
    field.addEventListener('input', function () {
      field.style.height = 'auto';
      field.style.height = Math.min(field.scrollHeight, 96) + 'px';
    });
    field.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        send();
      }
    });
    const thinking = document.createElement('select');
    thinking.className = 'ws-ai__select';
    thinking.setAttribute('aria-label', 'Thinking power');
    ['low', 'medium', 'high'].forEach(function (level) {
      const opt = document.createElement('option');
      opt.value = level;
      opt.textContent = level === 'low' ? 'Think' : level.charAt(0).toUpperCase() + level.slice(1);
      thinking.appendChild(opt);
    });
    thinking.value = global.SuperioX.wsPrefs.get().thinking || 'medium';
    thinking.addEventListener('change', function () {
      global.SuperioX.wsPrefs.set({ thinking: thinking.value });
    });
    const agent = document.createElement('select');
    agent.className = 'ws-ai__select';
    agent.setAttribute('aria-label', 'Agent');
    agent.dataset.role = 'agent';
    const mic = util.el('button', 'ws-icon-btn');
    mic.type = 'button';
    mic.innerHTML = util.icon('mic', 16);
    mic.setAttribute('aria-label', 'Dictate');
    mic.addEventListener('click', dictate);
    const sendBtn = util.el('button', 'ws-send');
    sendBtn.type = 'submit';
    sendBtn.innerHTML = util.icon('send', 16);
    sendBtn.setAttribute('aria-label', 'Save instruction');
    row.appendChild(plus);
    row.appendChild(field);
    row.appendChild(agent);
    row.appendChild(thinking);
    row.appendChild(mic);
    row.appendChild(sendBtn);
    const note = util.el('p', 'ws-ai__note', 'No model provider is connected. Sending saves the instruction on this device and does not run it.');
    root.appendChild(chips);
    root.appendChild(row);
    root.appendChild(note);
    root.addEventListener('submit', function (e) { e.preventDefault(); send(); });
    container.appendChild(root);
    global.SuperioX.wsStore.subscribe(function () { paintChips(); });
  }

  async function fillAgents() {
    const project = store().get().project;
    const select = root && root.querySelector('[data-role="agent"]');
    if (!project || !select) return;
    const agents = await global.SuperioX.agentStore.ensureAgents(project.id);
    const current = agentId;
    select.innerHTML = '';
    const auto = document.createElement('option');
    auto.value = 'auto';
    auto.textContent = 'AUTO';
    select.appendChild(auto);
    agents.forEach(function (item) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.name;
      select.appendChild(opt);
    });
    select.value = current;
    select.onchange = function () { agentId = select.value; };
  }

  global.SuperioX = global.SuperioX || {};
  global.SuperioX.wsCommand = { mount: mount, fillAgents: fillAgents };
})(typeof window !== 'undefined' ? window : globalThis);
