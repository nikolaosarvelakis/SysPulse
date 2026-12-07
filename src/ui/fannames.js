// Friendly fan names, like MSI Center / Dragon Center shows them, plus groups.
(function () {
  // MSI boards with a Nuvoton NCT679x chip: fan header order as LibreHardwareMonitor reads it.
  // (Checked on the MSI MPG X570 Gaming Pro Carbon: header #1 = pump at 100%, #2 = CPU fan.)
  const MSI_NCT = ['Pump Fan', 'CPU Fan', 'System Fan 1', 'System Fan 2', 'System Fan 3', 'System Fan 4', null];

  function defaultName(key, raw, board) {
    const m = /\/lpc\/nct\d+d?\/\d+\/fan\/(\d+)$/i.exec(key || '');
    if (m && /micro-star|msi/i.test(board || '')) {
      const n = MSI_NCT[Number(m[1])];
      if (n !== undefined) return n; // null = header that doesn't exist on the board
    }
    if (/^gpu/i.test(key || '') || /gpu-/i.test(key || '')) return 'GPU ' + String(raw || 'Fan').replace(/^GPU\s*/i, '');
    return raw || 'Fan';
  }

  // settings.fanNames[key] = the name you typed (wins over the default)
  function name(key, raw, settings, board) {
    const own = settings && settings.fanNames && settings.fanNames[key];
    if (own) return own;
    return defaultName(key, raw, board) || raw;
  }

  // true for headers that don't exist on this board (MSI "Fan #7")
  function phantom(key, board) {
    const m = /\/lpc\/nct\d+d?\/\d+\/fan\/(\d+)$/i.exec(key || '');
    return !!(m && /micro-star|msi/i.test(board || '') && MSI_NCT[Number(m[1])] === null);
  }

  const GROUPS = ['CPU cooling', 'System fans', 'Graphics card', 'Other'];
  function group(displayName, source) {
    if (source === 'gpu') return 'Graphics card';
    if (/cpu|pump|aio|radiator/i.test(displayName)) return 'CPU cooling';
    if (/system|sys|case|chassis|front|top|rear|bottom/i.test(displayName)) return 'System fans';
    return 'Other';
  }

  // The header that reads the pump of an AIO liquid cooler.
  // settings.casePump: a header key, 'icue' (pump only on the Corsair hub, not readable) or empty = automatic.
  // Automatic = the "CPU Fan" header: AIO makers (Corsair, NZXT…) tell you to plug the pump's speed cable there.
  function pumpKey(settings, boardFans, board) {
    const s = settings || {};
    const legacy = Object.keys(s.fanKinds || {}).find((k) => s.fanKinds[k] === 'pump');
    const chosen = s.casePump ?? legacy ?? '';
    const cooler = s.cooler || (chosen ? 'aio' : '');
    if (cooler !== 'aio') return '';
    if (chosen === 'none') return ''; // you turned the pump off in Place fans
    if (chosen) return chosen;
    const cpu = (boardFans || []).find((f) => /cpu fan/i.test(name(f.key, f.name || f.raw, s, board)));
    return cpu ? cpu.key : 'icue';
  }

  const api = { name, defaultName, phantom, group, GROUPS, pumpKey };
  if (typeof window !== 'undefined') window.FanNames = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api; // also used by the main process
})();
