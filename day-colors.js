(function () {
  'use strict';

  const { DAY_COLORS_KEY, DEFAULT_DAY_PALETTE, DEBUG_STATUS_KEY, t } = globalThis.GCAL_TITLE_PRESET_DEFAULTS;
  let dayColors = {};
  let visibleCells = [];
  let lastCellCount = -1;
  let fab = null;
  let fabDot = null;
  let popover = null;
  let hoveredDateStr = null;
  let hoveredRect = null;
  let popoverDate = null;
  let rafPending = false;
  let obsTimer = null;
  let lastLazyScan = 0;

  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  // ---------- Storage ----------
  function loadColors(obj) {
    dayColors = obj && typeof obj === 'object' ? obj : {};
  }

  try {
    chrome.storage.local.get([DAY_COLORS_KEY], (res) => {
      loadColors(res && res[DAY_COLORS_KEY]);
      applyColors();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[DAY_COLORS_KEY]) {
        loadColors(changes[DAY_COLORS_KEY].newValue);
        applyColors();
        refreshFabDot();
      }
    });
  } catch (e) {
    // storage unavailable
  }

  function setDayColor(dateStr, hex) {
    if (hex) dayColors[dateStr] = hex;
    else delete dayColors[dateStr];
    try {
      chrome.storage.local.set({ [DAY_COLORS_KEY]: dayColors });
    } catch (e) {
      // ignore
    }
    applyColors();
    refreshFabDot();
  }

  // ---------- Date parsing ----------
  function validYMD(y, m, d) {
    return y >= 1970 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
  }

  function parseDateString(raw) {
    if (!raw) return null;
    raw = String(raw).trim();
    let m = raw.match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
    if (m && validYMD(+m[1], +m[2], +m[3])) return fmt(m[1], m[2], m[3]);
    if (/^\d+$/.test(raw)) {
      const v = parseInt(raw, 10);
      const day = v & 31;
      const month = (v >> 5) & 15;
      const year = (v >> 9) + 1970;
      if (validYMD(year, month, day)) return fmt(year, month, day);
    }
    m = raw.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
    if (m && validYMD(+m[1], +m[2], +m[3])) return fmt(m[1], m[2], m[3]);
    m = raw.match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (m && validYMD(+m[1], +m[2], +m[3])) return fmt(m[1], m[2], m[3]);
    m = raw.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/);
    if (m) {
      const mi = MONTHS.findIndex((n) => n.startsWith(m[1].toLowerCase().slice(0, 3)));
      if (mi >= 0 && validYMD(+m[3], mi + 1, +m[2])) return fmt(m[3], mi + 1, m[2]);
    }
    m = raw.match(/(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/);
    if (m) {
      const mi = MONTHS.findIndex((n) => n.startsWith(m[2].toLowerCase().slice(0, 3)));
      if (mi >= 0 && validYMD(+m[3], mi + 1, +m[1])) return fmt(m[3], mi + 1, m[1]);
    }
    return null;
  }

  function isEventish(el) {
    return !!(el.closest && el.closest('[data-eventchip], [data-eventid]'));
  }

  function ownDate(el) {
    if (!el || !el.getAttribute) return null;
    return (
      parseDateString(el.getAttribute('data-datekey')) ||
      parseDateString(el.getAttribute('data-date')) ||
      (isEventish(el) ? null : parseDateString(el.getAttribute('aria-label')))
    );
  }

  function extractDateFromEl(el) {
    if (!el) return null;
    const own = ownDate(el);
    if (own) return own;
    const found = new Set();
    el.querySelectorAll('[data-datekey], [data-date], h2, [aria-label]').forEach((d) => {
      if (isEventish(d)) return;
      const s = ownDate(d);
      if (s) found.add(s);
    });
    return found.size === 1 ? Array.from(found)[0] : null;
  }

  function getDisplayedYearMonth() {
    let m = location.pathname.match(/\/month\/(\d{4})\/(\d{1,2})/i);
    if (m) return { year: +m[1], month: +m[2] };
    const texts = [document.title];
    document.querySelectorAll('[role="banner"] h1, [role="banner"] [role="heading"], [role="banner"] span, header h1, h1').forEach((e) => {
      texts.push(e.textContent || '');
    });
    for (const txt of texts) {
      m = txt.match(/(\d{4})\s*年\s*(\d{1,2})\s*月/);
      if (m) return { year: +m[1], month: +m[2] };
      m = txt.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})/i);
      if (m) return { year: +m[2], month: MONTHS.indexOf(m[1].toLowerCase()) + 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }

  // ---------- Cell discovery ----------
  function inExcluded(el) {
    return !!(el.closest('[role="dialog"]') || el.closest('[role="columnheader"]'));
  }

  function findMainGrid() {
    let best = null;
    let bestArea = 0;
    document.querySelectorAll('[role="grid"]').forEach((g) => {
      if (g.closest('[role="dialog"], [role="complementary"], [role="navigation"]')) return;
      const r = g.getBoundingClientRect();
      if (r.width < 400 || r.height < 250) return;
      const a = r.width * r.height;
      if (a > bestArea) {
        bestArea = a;
        best = g;
      }
    });
    return best || document.querySelector('[role="main"]') || document.body;
  }

  function dateAddDays(dateStr, delta) {
    const p = dateStr.split('-').map(Number);
    const d = new Date(p[0], p[1] - 1, p[2] + delta);
    return fmt(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  const EXCL = '[role="dialog"], [role="columnheader"], [role="banner"], header, [data-eventchip], [data-eventid]';

  function parseDayHeadingText(text) {
    text = (text || '').trim();
    if (!text || text.length > 40) return null;
    let m = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
    if (m) return { month: +m[1], day: +m[2] };
    m = text.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})\b/i);
    if (m) {
      const mi = MONTHS.findIndex((n) => n.startsWith(m[1].toLowerCase()));
      if (mi >= 0) return { month: mi + 1, day: +m[2] };
    }
    m = text.match(/^(?:週[日一二三四五六]|星期[日一二三四五六天]|(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*\.?)?\s*(\d{1,2})(?:\s|$|\(|（)/i);
    if (m) {
      const d = +m[1];
      if (d >= 1 && d <= 31) return { month: null, day: d };
    }
    return null;
  }

  function findSingleColAncestor(el, grid, gridWidth, otherHeads) {
    let best = null;
    let p = el.parentElement;
    while (p && p !== grid && p !== document.body && p !== document.documentElement) {
      const r = p.getBoundingClientRect();
      if (r.width > gridWidth * 0.25) break;
      if (otherHeads.some((h) => p.contains(h))) break;
      if (r.width >= 40) best = p;
      p = p.parentElement;
    }
    return best;
  }

  function findWeekBgColumns(weekEl, weekRect, colCount) {
    const result = [];
    const queue = [{ el: weekEl, depth: 0 }];
    while (queue.length) {
      const { el, depth } = queue.shift();
      if (el.matches && el.matches('[data-eventchip], [data-eventid]')) continue;
      const kids = el.children;
      if (kids.length === colCount) {
        const ok = Array.from(kids).every((k) => {
          const r = k.getBoundingClientRect();
          return r.width >= 40 && r.height >= weekRect.height * 0.6 && r.height <= weekRect.height + 12;
        });
        if (ok) {
          result.push(el);
          continue;
        }
      }
      if (depth < 5) Array.from(kids).forEach((k) => queue.push({ el: k, depth: depth + 1 }));
    }
    return result;
  }

  let lastDebugKey = '';
  function writeDebug(info) {
    const key = [info.count, info.first, info.last, info.h2Count, info.dkCount, info.gcCount, info.passA].join('|');
    if (key === lastDebugKey) return;
    lastDebugKey = key;
    try {
      chrome.storage.local.set({ [DEBUG_STATUS_KEY]: Object.assign({ ts: Date.now() }, info) });
    } catch (e) {
      // ignore
    }
  }

  function collectVisibleCells() {
    const grid = findMainGrid();
    const gridRect = grid.getBoundingClientRect();
    const gridWidth = gridRect.width || window.innerWidth;
    const map = new Map();
    const add = (dateStr, el) => {
      let entry = map.get(dateStr);
      if (!entry) {
        entry = { dateStr, elements: new Set(), primaryEl: null };
        map.set(dateStr, entry);
      }
      entry.elements.add(el);
    };

    // Pass A: universal day-heading discovery
    let heads = [];
    grid.querySelectorAll('h2, h3, [role="heading"]').forEach((el) => {
      if (el.closest(EXCL)) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.top < 40) return;
      const hd = parseDayHeadingText(el.textContent);
      if (!hd) return;
      heads.push({ el, hd, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, pref: el.tagName === 'H2' || el.tagName === 'H3' ? 1 : 0 });
    });
    heads.sort((a, b) => b.pref - a.pref);
    const kept = [];
    heads.forEach((h) => {
      if (!kept.some((k) => Math.abs(k.cx - h.cx) < 35 && Math.abs(k.cy - h.cy) < 35)) kept.push(h);
    });
    heads = kept.sort((a, b) => a.cy - b.cy);
    const rowsH = [];
    heads.forEach((h) => {
      const last = rowsH[rowsH.length - 1];
      if (last && Math.abs(last[0].cy - h.cy) < 35) last.push(h);
      else rowsH.push([h]);
    });
    const weekRows = rowsH
      .map((r) => r.sort((a, b) => a.cx - b.cx))
      .filter((r) => r.length === 7 && r[6].cx - r[0].cx >= 300);

    const slots = [];
    weekRows.forEach((row) => {
      const rowEls = new Set(row.map((h) => h.el));
      const others = heads.filter((h) => !rowEls.has(h.el)).map((h) => h.el);
      let weekEl = row[0].el;
      while (weekEl && !row.every((h) => weekEl.contains(h.el))) weekEl = weekEl.parentElement;
      if (weekEl) {
        for (;;) {
          const p = weekEl.parentElement;
          if (!p || p === document.body || p === document.documentElement) break;
          if (p.getBoundingClientRect().height > gridRect.height * 0.6) break;
          if (others.some((o) => p.contains(o))) break;
          weekEl = p;
        }
        if (weekEl.getBoundingClientRect().height > gridRect.height * 0.6 && weekRows.length > 1) weekEl = null;
      }
      const bgs = weekEl ? findWeekBgColumns(weekEl, weekEl.getBoundingClientRect(), 7) : [];
      row.forEach((h) => {
        const els = [];
        const col = findSingleColAncestor(h.el, grid, gridWidth, others);
        if (col) els.push(col);
        const gc = h.el.closest('[role="gridcell"]');
        if (gc && gc.getBoundingClientRect().width <= gridWidth * 0.25 && !els.includes(gc)) els.push(gc);
        bgs.forEach((bg) => {
          const kid = Array.from(bg.children).find((k) => {
            const r = k.getBoundingClientRect();
            return h.cx >= r.left && h.cx <= r.right;
          });
          if (kid && !els.includes(kid)) els.push(kid);
        });
        let dateStr = null;
        const probe = els.concat([h.el]);
        for (const el of probe) {
          dateStr = extractDateFromEl(el);
          if (dateStr) break;
        }
        slots.push({ els, dateStr, heading: h.hd });
      });
    });

    if (slots.length && slots.some((s) => !s.dateStr)) {
      const known = slots.findIndex((s) => s.dateStr);
      if (known >= 0) {
        slots.forEach((s, i) => {
          if (!s.dateStr) s.dateStr = dateAddDays(slots[known].dateStr, i - known);
        });
      } else {
        const dm = getDisplayedYearMonth();
        let idx = slots.findIndex((s, i) => i < 7 && s.heading.day === 1 && s.heading.month === dm.month);
        if (idx < 0) idx = slots.findIndex((s, i) => i < 7 && s.heading.day === 1);
        if (idx < 0) idx = slots.findIndex((s) => s.heading.day === 1);
        if (idx >= 0) {
          let y = dm.year;
          const hm = slots[idx].heading.month || dm.month;
          if (hm < dm.month) y += 1;
          else if (hm > dm.month) y -= 1;
          const base = fmt(y, hm, 1);
          slots.forEach((s, i) => {
            if (!s.dateStr) s.dateStr = dateAddDays(base, i - idx);
          });
        }
      }
    }
    slots.forEach((s) => {
      if (s.dateStr) s.els.forEach((el) => add(s.dateStr, el));
    });

    // Pass B: direct data-datekey / data-date
    grid.querySelectorAll('[data-datekey], [data-date]').forEach((el) => {
      if (inExcluded(el) || isEventish(el)) return;
      const role = el.getAttribute('role');
      if (role === 'row' || role === 'columnheader') return;
      const d = parseDateString(el.getAttribute('data-datekey')) || parseDateString(el.getAttribute('data-date'));
      if (!d) return;
      let target = el;
      let r = el.getBoundingClientRect();
      if (r.width < 45 || r.height < 48) {
        const col = findSingleColAncestor(el, grid, gridWidth, []);
        target = col;
        r = col ? col.getBoundingClientRect() : null;
      }
      if (target && r && r.width >= 45 && r.height >= 48) add(d, target);
    });

    const out = [];
    map.forEach((entry) => {
      let best = null;
      let bestArea = 0;
      entry.elements.forEach((el) => {
        const r = el.getBoundingClientRect();
        const a = r.width * r.height;
        if (a > bestArea) {
          bestArea = a;
          best = el;
        }
      });
      entry.primaryEl = best;
      if (best) out.push(entry);
    });
    const dates = out.map((e) => e.dateStr).sort();
    writeDebug({
      count: out.length,
      first: dates[0] || '',
      last: dates[dates.length - 1] || '',
      gridTag: grid.tagName,
      h2Count: grid.querySelectorAll('h2').length,
      dkCount: grid.querySelectorAll('[data-datekey]').length,
      gcCount: grid.querySelectorAll('[role="gridcell"]').length,
      passA: slots.length
    });
    if (out.length !== lastCellCount) {
      lastCellCount = out.length;
      console.debug('[GCal Day Colors] detected cells:', out.length);
    }
    return out;
  }

  // ---------- Color helpers ----------
  function isHexDark(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return false;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b < 140;
  }

  function isPageDark() {
    const probe = (el) => {
      const m = getComputedStyle(el).backgroundColor.match(/\d+(\.\d+)?/g);
      if (!m || m.length < 3) return null;
      if (m.length >= 4 && parseFloat(m[3]) === 0) return null;
      return (Number(m[0]) + Number(m[1]) + Number(m[2])) / 3 < 128;
    };
    const a = probe(document.body);
    if (a !== null) return a;
    const b = probe(document.documentElement);
    return b === null ? false : b;
  }

  function clearStyle(el) {
    el.classList.remove('gcal-day-colored', 'gcal-day-colored-dark-bg', 'gcal-day-colored-light-bg');
    el.style.removeProperty('--gcal-day-bg');
  }

  function applyColors() {
    visibleCells = collectVisibleCells();
    const dark = isPageDark();
    const keep = new Set();
    visibleCells.forEach((entry) => {
      const color = dayColors[entry.dateStr];
      if (!color) return;
      const colorDark = isHexDark(color);
      entry.elements.forEach((el) => {
        keep.add(el);
        el.classList.add('gcal-day-colored');
        el.style.setProperty('--gcal-day-bg', color);
        el.classList.toggle('gcal-day-colored-dark-bg', colorDark && !dark);
        el.classList.toggle('gcal-day-colored-light-bg', !colorDark && dark);
      });
    });
    document.querySelectorAll('.gcal-day-colored').forEach((el) => {
      if (!keep.has(el)) clearStyle(el);
    });
  }

  // ---------- Floating button ----------
  function ensureFab() {
    if (fab) return fab;
    fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'gcal-day-color-fab';
    fab.title = t('fabTooltip', null, '設定此日格位顏色');
    fab.style.display = 'none';
    fabDot = document.createElement('span');
    fabDot.className = 'gcal-day-color-fab-dot';
    fab.appendChild(fabDot);
    const stop = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    fab.addEventListener('mousedown', stop);
    fab.addEventListener('pointerdown', stop);
    fab.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (popoverOpen() && popoverDate === hoveredDateStr) {
        closePopover();
      } else if (hoveredDateStr) {
        openPopover(hoveredDateStr, hoveredRect);
      }
    });
    document.body.appendChild(fab);
    return fab;
  }

  function refreshFabDot() {
    if (!fabDot) return;
    const c = hoveredDateStr && dayColors[hoveredDateStr];
    fabDot.style.backgroundColor = c || '';
    fabDot.classList.toggle('is-empty', !c);
  }

  function hideFab() {
    if (fab) fab.style.display = 'none';
    hoveredDateStr = null;
    hoveredRect = null;
  }

  function popoverOpen() {
    return !!popover && popover.style.display !== 'none';
  }

  function onMouseMove(e) {
    if (rafPending) return;
    rafPending = true;
    const x = e.clientX;
    const y = e.clientY;
    const target = e.target;
    requestAnimationFrame(() => {
      rafPending = false;
      if (popoverOpen()) return;
      if (target && target.closest && target.closest('.gcal-day-color-fab')) return;
      if (!target || !target.closest || target.closest('[role="dialog"], [role="menu"], [role="listbox"]')) {
        hideFab();
        return;
      }
      if (visibleCells.length === 0 && Date.now() - lastLazyScan > 300) {
        lastLazyScan = Date.now();
        applyColors();
      }
      let hit = null;
      for (const cell of visibleCells) {
        if (!cell.primaryEl || !cell.primaryEl.isConnected) continue;
        const r = cell.primaryEl.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          hit = { cell, rect: r };
          break;
        }
      }
      if (!hit) {
        hideFab();
        return;
      }
      const f = ensureFab();
      hoveredDateStr = hit.cell.dateStr;
      hoveredRect = hit.rect;
      f.style.left = Math.round(hit.rect.right - 28) + 'px';
      f.style.top = Math.round(hit.rect.top + 4) + 'px';
      f.style.display = 'flex';
      refreshFabDot();
    });
  }

  // ---------- Popover ----------
  function ensurePopover() {
    if (popover) return popover;
    popover = document.createElement('div');
    popover.className = 'gcal-day-color-popover';
    popover.style.display = 'none';
    ['mousedown', 'pointerdown', 'click'].forEach((ev) => {
      popover.addEventListener(ev, (e) => e.stopPropagation());
    });
    document.body.appendChild(popover);
    return popover;
  }

  function closePopover() {
    if (popover) popover.style.display = 'none';
    popoverDate = null;
  }

  function openPopover(dateStr, rect) {
    const pop = ensurePopover();
    popoverDate = dateStr;
    const current = dayColors[dateStr] || '';
    pop.textContent = '';
    pop.classList.toggle('is-dark', isPageDark());

    const head = document.createElement('div');
    head.className = 'gcal-day-color-head';
    const title = document.createElement('span');
    title.textContent = t('popoverTitle', [dateStr], dateStr + ' 格位顏色');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'gcal-day-color-close';
    close.textContent = '×';
    close.addEventListener('click', closePopover);
    head.appendChild(title);
    head.appendChild(close);
    pop.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'gcal-day-color-swatches';
    DEFAULT_DAY_PALETTE.forEach((p) => {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'gcal-day-color-swatch';
      sw.title = p.name;
      sw.style.backgroundColor = p.hex;
      if (current.toLowerCase() === p.hex.toLowerCase()) sw.classList.add('is-active');
      sw.addEventListener('click', () => {
        setDayColor(dateStr, p.hex);
        closePopover();
      });
      grid.appendChild(sw);
    });
    pop.appendChild(grid);

    const row = document.createElement('div');
    row.className = 'gcal-day-color-custom';
    const label = document.createElement('span');
    label.textContent = t('customColorLabel', null, '自訂顏色');
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = /^#[0-9a-f]{6}$/i.test(current) ? current : '#DBEAFE';
    picker.addEventListener('input', () => setDayColor(dateStr, picker.value));
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'gcal-day-color-btn';
    apply.textContent = t('applyBtn', null, '套用');
    apply.addEventListener('click', () => {
      setDayColor(dateStr, picker.value);
      closePopover();
    });
    row.appendChild(label);
    row.appendChild(picker);
    row.appendChild(apply);
    pop.appendChild(row);

    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'gcal-day-color-btn gcal-day-color-clear';
    clear.textContent = t('clearColorBtn', null, '清除顏色');
    clear.disabled = !current;
    clear.addEventListener('click', () => {
      setDayColor(dateStr, null);
      closePopover();
    });
    pop.appendChild(clear);

    pop.style.display = 'block';
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    const r = rect || { right: 100, top: 100, bottom: 130 };
    let left = r.right - pw;
    let top = r.top + 32;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - ph - 8));
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  document.addEventListener('mousedown', (e) => {
    if (!popoverOpen()) return;
    const tgt = e.target;
    if (tgt && tgt.closest && (tgt.closest('.gcal-day-color-popover') || tgt.closest('.gcal-day-color-fab'))) return;
    closePopover();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popoverOpen()) {
      e.preventDefault();
      e.stopPropagation();
      closePopover();
    }
  }, true);

  window.addEventListener('resize', () => {
    closePopover();
    hideFab();
    scheduleApply();
  });
  window.addEventListener('scroll', () => {
    if (!popoverOpen()) hideFab();
  }, true);
  document.addEventListener('mousemove', onMouseMove, true);
  window.addEventListener('popstate', () => scheduleApply());
  window.addEventListener('hashchange', () => scheduleApply());

  // ---------- Observer ----------
  function isOurs(node) {
    if (!node) return false;
    const el = node.nodeType === 1 ? node : node.parentElement;
    return !!(el && el.closest && (el.closest('.gcal-day-color-fab') || el.closest('.gcal-day-color-popover') || el.closest('.gcal-title-preset-menu')));
  }

  function scheduleApply() {
    clearTimeout(obsTimer);
    obsTimer = setTimeout(applyColors, 80);
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (isOurs(m.target)) continue;
      const nodes = Array.from(m.addedNodes).concat(Array.from(m.removedNodes));
      if (nodes.length && nodes.every(isOurs)) continue;
      scheduleApply();
      return;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  applyColors();
  setTimeout(applyColors, 300);
  setTimeout(applyColors, 1000);
  setTimeout(applyColors, 2500);
})();
