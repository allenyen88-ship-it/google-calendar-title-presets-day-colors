(function () {
  'use strict';

  const { STORAGE_KEY, DEFAULT_ITEMS, DAY_COLORS_KEY, DEFAULT_DAY_PALETTE, DEBUG_STATUS_KEY, t } = globalThis.GCAL_TITLE_PRESET_DEFAULTS;

  // ---------- i18n initialization ----------
  document.title = t('popupTitle', null, document.title);
  try {
    if (chrome.i18n && chrome.i18n.getUILanguage) {
      document.documentElement.lang = chrome.i18n.getUILanguage();
    }
  } catch (e) {
    // i18n unavailable
  }
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n, null, el.textContent);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder, null, el.placeholder);
  });

  // ---------- Tabs ----------
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.getElementById('tab-titles').hidden = btn.dataset.tab !== 'titles';
      document.getElementById('tab-colors').hidden = btn.dataset.tab !== 'colors';
    });
  });

  // ---------- Titles ----------
  const listEl = document.getElementById('list');
  const inputEl = document.getElementById('newItem');
  const statusEl = document.getElementById('status');
  let items = DEFAULT_ITEMS.slice();
  let timer = null;

  function save() {
    chrome.storage.sync.set({ [STORAGE_KEY]: items }, () => {
      statusEl.textContent = t('savedStatus', null, '已儲存');
      clearTimeout(timer);
      timer = setTimeout(() => (statusEl.textContent = ''), 1500);
    });
    render();
  }

  function render() {
    listEl.textContent = '';
    items.forEach((text, i) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = text;
      li.appendChild(name);
      const mk = (label, title, fn, disabled) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.title = title;
        b.disabled = !!disabled;
        b.addEventListener('click', fn);
        li.appendChild(b);
      };
      mk('↑', t('moveUpTitle', null, '上移'), () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; save(); }, i === 0);
      mk('↓', t('moveDownTitle', null, '下移'), () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; save(); }, i === items.length - 1);
      mk('×', t('deleteTitle', null, '刪除'), () => { items.splice(i, 1); save(); });
      listEl.appendChild(li);
    });
  }

  function add() {
    const v = inputEl.value.trim();
    if (!v || items.includes(v)) { inputEl.value = ''; return; }
    items.push(v);
    inputEl.value = '';
    save();
  }

  document.getElementById('addBtn').addEventListener('click', add);
  inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  document.getElementById('resetBtn').addEventListener('click', () => {
    items = DEFAULT_ITEMS.slice();
    save();
  });

  chrome.storage.sync.get([STORAGE_KEY], (res) => {
    const list = res && res[STORAGE_KEY];
    if (Array.isArray(list) && list.length > 0) items = list;
    render();
  });

  // ---------- Day colors ----------
  const dateEl = document.getElementById('colorDate');
  const colorEl = document.getElementById('customColor');
  const colorListEl = document.getElementById('colorList');
  const emptyEl = document.getElementById('colorEmpty');
  const badgeEl = document.getElementById('colorBadge');
  const colorStatusEl = document.getElementById('colorStatus');
  const clearAllBtn = document.getElementById('clearAllBtn');
  const swatchesEl = document.getElementById('quickSwatches');
  let dayColors = {};
  let colorTimer = null;
  let confirmTimer = null;
  let confirming = false;

  const pad = (n) => String(n).padStart(2, '0');
  const today = new Date();
  dateEl.value = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());

  function saveColors() {
    chrome.storage.local.set({ [DAY_COLORS_KEY]: dayColors }, () => {
      colorStatusEl.textContent = t('savedStatus', null, '已儲存');
      clearTimeout(colorTimer);
      colorTimer = setTimeout(() => (colorStatusEl.textContent = ''), 1500);
    });
    renderColors();
  }

  function renderColors() {
    const dates = Object.keys(dayColors).sort().reverse();
    colorListEl.textContent = '';
    emptyEl.hidden = dates.length > 0;
    badgeEl.hidden = dates.length === 0;
    badgeEl.textContent = String(dates.length);
    clearAllBtn.disabled = dates.length === 0;
    dates.forEach((d) => {
      const li = document.createElement('li');
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.value = dayColors[d];
      picker.addEventListener('change', () => {
        dayColors[d] = picker.value;
        saveColors();
      });
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = d;
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = t('deleteTitle', null, '刪除');
      del.addEventListener('click', () => {
        delete dayColors[d];
        saveColors();
      });
      li.appendChild(picker);
      li.appendChild(name);
      li.appendChild(del);
      colorListEl.appendChild(li);
    });
  }

  function applyColor(hex) {
    if (!dateEl.value) return;
    dayColors[dateEl.value] = hex;
    saveColors();
  }

  DEFAULT_DAY_PALETTE.forEach((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = p.name;
    b.style.backgroundColor = p.hex;
    b.addEventListener('click', () => {
      colorEl.value = p.hex.toLowerCase();
      applyColor(p.hex);
    });
    swatchesEl.appendChild(b);
  });

  document.getElementById('colorBtn').addEventListener('click', () => applyColor(colorEl.value));

  clearAllBtn.addEventListener('click', () => {
    if (!confirming) {
      confirming = true;
      clearAllBtn.textContent = t('confirmClearAllBtn', null, '確定全部清除？');
      clearAllBtn.classList.add('danger');
      clearTimeout(confirmTimer);
      confirmTimer = setTimeout(resetConfirm, 3000);
      return;
    }
    resetConfirm();
    dayColors = {};
    saveColors();
  });

  function resetConfirm() {
    confirming = false;
    clearTimeout(confirmTimer);
    clearAllBtn.textContent = t('clearAllBtn', null, '全部清除');
    clearAllBtn.classList.remove('danger');
  }

  chrome.storage.local.get([DAY_COLORS_KEY, DEBUG_STATUS_KEY], (res) => {
    const v = res && res[DAY_COLORS_KEY];
    dayColors = v && typeof v === 'object' ? v : {};
    renderColors();
    renderDebug(res && res[DEBUG_STATUS_KEY]);
  });

  const debugEl = document.getElementById('debugInfo');
  function renderDebug(d) {
    debugEl.className = 'debug-info';
    if (!d) {
      debugEl.textContent = t('debugPrompt', null, '提示：請先開啟或重新整理（F5）Google 日曆分頁');
    } else if (d.count > 0) {
      debugEl.classList.add('ok');
      debugEl.textContent = t(
        'debugConnected',
        [String(d.count), d.first, d.last],
        '已連線日曆：偵測到 ' + d.count + ' 個日期格（' + d.first + ' ~ ' + d.last + '）'
      );
    } else {
      debugEl.classList.add('warn');
      debugEl.textContent = t(
        'debugNone',
        [String(d.h2Count), String(d.dkCount), String(d.gcCount), String(d.passA)],
        '尚未偵測到日期格（h2=' + d.h2Count + ', dk=' + d.dkCount + ', gc=' + d.gcCount + ', passA=' + d.passA + '）'
      );
    }
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[DEBUG_STATUS_KEY]) renderDebug(changes[DEBUG_STATUS_KEY].newValue);
  });
})();
