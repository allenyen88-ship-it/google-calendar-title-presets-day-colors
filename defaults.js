(function () {
  function t(key, subs, fallback) {
    try {
      const m = chrome.i18n.getMessage(key, subs == null ? undefined : subs);
      if (m) return m;
    } catch (e) {
      // i18n unavailable
    }
    return fallback == null ? '' : fallback;
  }

  const FALLBACK_ITEMS = ['日班休假', '夜班休假', '機電保養', '診所-抽血', '診所-回診'];
  const items = t('defaultPresets', null, '').split('|').map((s) => s.trim()).filter(Boolean);

  globalThis.GCAL_TITLE_PRESET_DEFAULTS = {
    t: t,
    STORAGE_KEY: 'gcal_title_presets',
    DEFAULT_ITEMS: items.length ? items : FALLBACK_ITEMS,
    DAY_COLORS_KEY: 'gcal_day_colors',
    DEBUG_STATUS_KEY: 'gcal_day_debug',
    DEFAULT_DAY_PALETTE: [
      { hex: '#DBEAFE', name: t('colorBlue', null, '淡藍') },
      { hex: '#DCFCE7', name: t('colorGreen', null, '淡綠') },
      { hex: '#FEF3C7', name: t('colorYellow', null, '淡黃') },
      { hex: '#FFEDD5', name: t('colorOrange', null, '淡橘') },
      { hex: '#FCE7F3', name: t('colorPink', null, '淡粉') },
      { hex: '#EDE9FE', name: t('colorPurple', null, '淡紫') },
      { hex: '#CFFAFE', name: t('colorCyan', null, '淡青') },
      { hex: '#FEE2E2', name: t('colorRed', null, '淡紅') },
      { hex: '#F1F5F9', name: t('colorGray', null, '淡灰') },
      { hex: '#FEF9C3', name: t('colorCream', null, '奶油黃') }
    ]
  };
})();
