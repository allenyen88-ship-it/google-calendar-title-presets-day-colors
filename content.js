(function () {
  'use strict';

  const { STORAGE_KEY, DEFAULT_ITEMS, t } = globalThis.GCAL_TITLE_PRESET_DEFAULTS;
  let presets = DEFAULT_ITEMS.slice();
  let menuEl = null;
  let activeInput = null;
  let activeIndex = -1;
  let visibleItems = [];

  function normalize(list) {
    return Array.isArray(list) && list.length > 0 ? list.filter((s) => typeof s === 'string' && s.trim()) : null;
  }

  try {
    chrome.storage.sync.get([STORAGE_KEY], (res) => {
      const list = normalize(res && res[STORAGE_KEY]);
      if (list) presets = list;
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'sync' && changes[STORAGE_KEY]) {
        presets = normalize(changes[STORAGE_KEY].newValue) || DEFAULT_ITEMS.slice();
      }
    });
  } catch (e) {
    // storage unavailable: keep defaults
  }

  function isTitleInput(el) {
    if (!(el instanceof HTMLInputElement)) return false;
    if (el.disabled || el.readOnly) return false;
    if (el.type !== 'text' && el.type !== '') return false;
    const labels = [el.getAttribute('aria-label') || '', el.getAttribute('placeholder') || ''];
    return labels.some((t) => {
      t = t.trim();
      return /新增標題/.test(t) || /添加标题/.test(t) || /^Add title/i.test(t) || /^(Title|標題|标题)$/i.test(t);
    });
  }

  function isMenuVisible() {
    return !!menuEl && menuEl.isConnected && menuEl.style.display !== 'none';
  }

  function hideMenu() {
    if (menuEl) menuEl.style.display = 'none';
    activeIndex = -1;
  }

  function ensureMenu() {
    if (!menuEl) {
      menuEl = document.createElement('div');
      menuEl.className = 'gcal-title-preset-menu';
      menuEl.setAttribute('role', 'listbox');
      const stop = (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
      menuEl.addEventListener('mousedown', stop);
      menuEl.addEventListener('pointerdown', stop);
    }
    return menuEl;
  }

  function isDark(el) {
    const m = getComputedStyle(el).backgroundColor.match(/\d+(\.\d+)?/g);
    if (!m || m.length < 3) return false;
    if (m.length >= 4 && parseFloat(m[3]) === 0) return false;
    return (Number(m[0]) + Number(m[1]) + Number(m[2])) / 3 < 128;
  }

  function position() {
    if (!activeInput || !activeInput.isConnected) {
      hideMenu();
      return;
    }
    const menu = ensureMenu();
    let dialog = activeInput.closest('[role="dialog"]');
    if (dialog && getComputedStyle(dialog).position === 'static') dialog = null;
    const rect = activeInput.getBoundingClientRect();
    const width = Math.max(rect.width, 220) + 'px';
    if (dialog) {
      if (menu.parentNode !== dialog) dialog.appendChild(menu);
      const d = dialog.getBoundingClientRect();
      menu.style.position = 'absolute';
      menu.style.top = rect.bottom - d.top + dialog.scrollTop + 4 + 'px';
      menu.style.left = rect.left - d.left + dialog.scrollLeft + 'px';
    } else {
      if (menu.parentNode !== document.body) document.body.appendChild(menu);
      menu.style.position = 'fixed';
      menu.style.top = rect.bottom + 4 + 'px';
      menu.style.left = rect.left + 'px';
    }
    menu.style.width = width;
    menu.classList.toggle('is-dark', isDark(dialog || document.body));
  }

  function setActive(idx) {
    const nodes = menuEl.querySelectorAll('.gcal-title-preset-item');
    nodes.forEach((n, i) => n.classList.toggle('is-active', i === idx));
    activeIndex = idx;
    if (nodes[idx]) nodes[idx].scrollIntoView({ block: 'nearest' });
  }

  function applyPreset(input, text) {
    input.focus();
    input.select();
    let ok = false;
    try {
      ok = document.execCommand('insertText', false, text);
    } catch (e) {
      ok = false;
    }
    if (!ok || input.value !== text) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, text);
      input.setSelectionRange(text.length, text.length);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    hideMenu();
  }

  function showMenu(input) {
    activeInput = input;
    const query = input.value.trim();
    let items = presets;
    if (query !== '' && !presets.includes(query)) {
      const q = query.toLowerCase();
      items = presets.filter((p) => p.toLowerCase().includes(q));
    }
    if (items.length === 0) {
      hideMenu();
      return;
    }
    visibleItems = items;
    const menu = ensureMenu();
    menu.textContent = '';
    const header = document.createElement('div');
    header.className = 'gcal-title-preset-header';
    header.textContent = t('titleMenuHeader', null, '常用標題（可直接輸入其他內容）');
    menu.appendChild(header);
    items.forEach((text) => {
      const row = document.createElement('div');
      row.className = 'gcal-title-preset-item';
      row.setAttribute('role', 'option');
      row.textContent = text;
      row.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        applyPreset(input, text);
      });
      menu.appendChild(row);
    });
    menu.style.display = 'block';
    activeIndex = -1;
    position();
  }

  document.addEventListener('focusin', (e) => {
    if (isTitleInput(e.target)) showMenu(e.target);
  }, true);

  document.addEventListener('click', (e) => {
    if (isTitleInput(e.target)) showMenu(e.target);
  }, true);

  document.addEventListener('input', (e) => {
    if (e.target === activeInput && isTitleInput(e.target)) showMenu(e.target);
  }, true);

  document.addEventListener('keydown', (e) => {
    if (!isMenuVisible() || e.target !== activeInput) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const n = visibleItems.length;
      let next = activeIndex;
      if (e.key === 'ArrowDown') next = activeIndex < 0 ? 0 : (activeIndex + 1) % n;
      else next = activeIndex <= 0 ? n - 1 : activeIndex - 1;
      setActive(next);
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && visibleItems[activeIndex] !== undefined) {
        e.preventDefault();
        e.stopPropagation();
        applyPreset(activeInput, visibleItems[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      hideMenu();
    }
  }, true);

  document.addEventListener('focusout', (e) => {
    if (e.target === activeInput) hideMenu();
  }, true);

  const reposition = () => {
    if (!isMenuVisible()) return;
    if (activeInput && activeInput.isConnected) position();
    else hideMenu();
  };
  window.addEventListener('resize', reposition, true);
  window.addEventListener('scroll', reposition, true);
})();
