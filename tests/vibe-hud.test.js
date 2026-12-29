'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const VibeHUD = require(path.join(ROOT, 'sdk', 'vibe-hud.js'));
const PageOptometrist = require(path.join(ROOT, 'sdk', 'page-optometrist.js'));

function parseHexColor(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `Invalid 6-digit hex color: ${hex}`);
  const num = parseInt(hex.slice(1), 16);
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = parseHexColor(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractMarkedJson(htmlPath, startMarker, endMarker, constName) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const pattern = new RegExp(
    `\\/\\*\\s*${startMarker}\\s*\\*\\/\\s*const\\s+${constName}\\s*=\\s*(\\{[\\s\\S]*?\\});\\s*\\/\\*\\s*${endMarker}\\s*\\*\\/`
  );
  const match = html.match(pattern);
  assert.ok(match, `Could not find ${startMarker}..${endMarker} (${constName}) in ${path.basename(htmlPath)}`);
  return JSON.parse(match[1]);
}

// =========================================================================
// 一、VibeHUD v2.1 核心状态机与向后兼容回归测试（保留原 11 项核心覆盖）
// =========================================================================

test('01. UMD exports include full v2.1 API surface', () => {
  assert.equal(typeof VibeHUD.mount, 'function');
  assert.equal(typeof VibeHUD.createStore, 'function');
  assert.equal(typeof VibeHUD.formatAgentSpec, 'function');
  assert.equal(typeof VibeHUD.normalizeKnob, 'function');
  assert.equal(typeof VibeHUD.shouldMountByQuery, 'function');
});

test('02. normalizeKnob handles NaN, inverted bounds, bad step, tiny positive step, clamping, and float precision', () => {
  const defaults = VibeHUD.normalizeKnob({ key: 'x', min: NaN, max: undefined, step: 0, value: NaN });
  assert.equal(defaults.min, 0);
  assert.equal(defaults.max, 100);
  assert.equal(defaults.step, 1);
  assert.equal(defaults.value, 0);

  const swapped = VibeHUD.normalizeKnob({ key: 'y', min: 50, max: 10, step: -5, value: 999 });
  assert.equal(swapped.min, 10);
  assert.equal(swapped.max, 50);
  assert.equal(swapped.step, 1);
  assert.equal(swapped.value, 50);

  const lowClamped = VibeHUD.normalizeKnob({ key: 'z', min: 10, max: 50, step: 1, value: -20 });
  assert.equal(lowClamped.value, 10);

  const floatCleaned = VibeHUD.normalizeKnob({
    key: 'fallMult',
    min: 0.8,
    max: 2.4,
    step: 0.05,
    value: 1.6000000000000001,
    unit: 'x',
  });
  assert.equal(floatCleaned.value, 1.6);
  assert.equal(String(floatCleaned.value), '1.6');
  assert.equal(floatCleaned.unit, 'x');

  const tinyStep = VibeHUD.normalizeKnob({
    key: 'micro',
    min: 0,
    max: 1,
    step: 1e-12,
    value: 0.5,
  });
  assert.ok(tinyStep.step > 0, `Expected step > 0, got ${tinyStep.step}`);
  assert.equal(tinyStep.step, 1e-12);
  assert.equal(tinyStep.value, 0.5);

  const safeNull = VibeHUD.normalizeKnob(null);
  assert.equal(safeNull.min, 0);
  assert.equal(safeNull.max, 100);
  assert.equal(safeNull.step, 1);
  assert.equal(safeNull.value, 0);
});

test('03. createStore is fault-tolerant on empty, invalid, and unknown-preset configs', () => {
  for (const bad of [null, undefined, 42, 'bad', {}, { presets: [], knobs: [], toggles: [] }]) {
    const store = VibeHUD.createStore(bad);
    const st = store.getState();
    assert.equal(st.presetId, null);
    assert.equal(st.basePresetId, null);
    assert.equal(st.modified, false);
    assert.deepEqual(st.values, {});
    assert.deepEqual(st.toggles, {});
    assert.equal(st.ab.activeSlot, 'B');
    assert.equal(st.ab.hasSlotA, true);
  }

  const unknownPresetStore = VibeHUD.createStore({
    initialPreset: 'does-not-exist',
    presets: [
      { id: 'p1', label: '一号', values: { radius: 8, bg: '#111111' }, toggles: { soft: true } },
    ],
    knobs: [{ key: 'radius', min: 0, max: 20, step: 2, value: 4 }],
    toggles: [{ key: 'soft', value: false }],
  });
  const st = unknownPresetStore.getState();
  assert.equal(st.presetId, 'p1');
  assert.equal(st.values.radius, 8);
  assert.equal(st.values.bg, '#111111');
});

test('04. createStore rebuilds cleanly on selectPreset without leaking stale keys and preserves non-slider tokens on tweaks', () => {
  const store = VibeHUD.createStore({
    presets: [
      {
        id: 'dark',
        label: '暗黑剪辑室',
        values: { bg: '#111318', accent: '#e5a93c', radius: 10, onlyInDark: 123 },
        toggles: { hideDecor: false, softBorders: true },
      },
      {
        id: 'paper',
        label: '暖纸编辑',
        values: { bg: '#f5f2eb', accent: '#c04b2d', radius: 6 },
        toggles: { hideDecor: false, softBorders: false },
      },
    ],
    knobs: [
      { key: 'radius', label: '圆角', min: 0, max: 24, step: 2, value: 10, unit: 'px' },
      { key: 'fallMult', label: '倍率', min: 0.8, max: 2.4, step: 0.05, value: 1.6, unit: 'x' },
    ],
    toggles: [
      { key: 'hideDecor', label: '隐装饰', value: false },
      { key: 'softBorders', label: '弱边框', value: false },
    ],
  });

  let st = store.getState();
  assert.equal(st.presetId, 'dark');
  assert.equal(st.basePresetId, 'dark');
  assert.equal(st.modified, false);
  assert.equal(st.values.onlyInDark, 123);
  assert.equal(st.values.fallMult, 1.6);

  st = store.selectPreset('paper');
  assert.equal(st.presetId, 'paper');
  assert.equal(st.basePresetId, 'paper');
  assert.equal(st.modified, false);
  assert.equal('onlyInDark' in st.values, false);
  assert.equal(st.values.bg, '#f5f2eb');
  assert.equal(st.values.accent, '#c04b2d');
  assert.equal(st.values.radius, 6);
  assert.equal(st.values.fallMult, 1.6);

  st = store.setKnob('fallMult', 1.6000000000000001);
  assert.equal(st.presetId, null);
  assert.equal(st.basePresetId, 'paper');
  assert.equal(st.modified, true);
  assert.equal(st.values.fallMult, 1.6);
  assert.equal(st.values.bg, '#f5f2eb');
  assert.equal(st.values.accent, '#c04b2d');

  st = store.setToggle('softBorders', true);
  assert.equal(st.presetId, null);
  assert.equal(st.basePresetId, 'paper');
  assert.equal(st.modified, true);
  assert.equal(st.toggles.softBorders, true);
  assert.equal(st.values.bg, '#f5f2eb');
});

test('05. createStore A/B comparison, saveSlotA from both B and A, auto-exit A on write, and reset', () => {
  const store = VibeHUD.createStore({
    presets: [
      { id: 'mario', label: '马里奥脆', values: { gravity: 2400 }, toggles: { trail: true } },
      { id: 'hollow', label: '空洞稳', values: { gravity: 1600 }, toggles: { trail: false } },
    ],
    knobs: [{ key: 'gravity', min: 500, max: 3200, step: 50, value: 2400 }],
    toggles: [{ key: 'trail', value: true }],
  });

  assert.equal(store.getState().ab.activeSlot, 'B');
  assert.equal(store.getState().ab.slotALabel, '马里奥脆');

  store.selectPreset('hollow');
  store.setKnob('gravity', 1850);
  assert.equal(store.getState().values.gravity, 1850);

  let st = store.toggleAB();
  assert.equal(st.ab.activeSlot, 'A');
  assert.equal(st.presetId, 'mario');
  assert.equal(st.values.gravity, 2400);

  st = store.toggleAB();
  assert.equal(st.ab.activeSlot, 'B');
  assert.equal(st.values.gravity, 1850);
  assert.equal(st.modified, true);

  store.saveSlotA();
  assert.equal(store.getState().ab.slotALabel, '空洞稳（已微调）');
  store.setKnob('gravity', 2900);
  assert.equal(store.getState().values.gravity, 2900);
  assert.equal(store.toggleAB().values.gravity, 1850);

  st = store.saveSlotA();
  assert.equal(st.ab.activeSlot, 'B');
  assert.equal(st.values.gravity, 1850);
  assert.equal(st.ab.slotALabel, '空洞稳（已微调）');
  assert.equal(store.toggleAB().values.gravity, 1850);
  assert.equal(store.toggleAB().values.gravity, 1850);

  store.toggleAB();
  st = store.setKnob('gravity', 2750);
  assert.equal(st.ab.activeSlot, 'B');
  assert.equal(st.values.gravity, 2750);
  assert.equal(store.toggleAB().values.gravity, 1850);

  st = store.selectPreset('hollow');
  assert.equal(st.ab.activeSlot, 'B');
  assert.equal(st.presetId, 'hollow');

  store.toggleAB();
  assert.equal(store.getState().ab.activeSlot, 'A');
  st = store.reset();
  assert.equal(st.ab.activeSlot, 'B');
  assert.equal(st.presetId, 'mario');
  assert.equal(st.basePresetId, 'mario');
  assert.equal(st.modified, false);
  assert.equal(st.values.gravity, 2400);
  assert.equal(st.toggles.trail, true);
});

test('06. createStore defends against prototype collision, prototype pollution, and circular values', () => {
  const pollutedPresetValues = JSON.parse(
    '{"__proto__":{"polluted":true},"constructor":"bad","prototype":"bad","toString":"custom-token","gravity":1200}'
  );
  const pollutedPresetToggles = JSON.parse(
    '{"__proto__":{"pollutedToggle":true},"constructor":true,"trail":false}'
  );

  const store = VibeHUD.createStore({
    presets: [
      {
        id: 'safe',
        label: '安全测试',
        values: pollutedPresetValues,
        toggles: pollutedPresetToggles,
      },
    ],
    knobs: [
      { key: '__proto__', min: 0, max: 10, value: 5 },
      { key: 'constructor', min: 0, max: 10, value: 5 },
      { key: 'gravity', min: 500, max: 3200, step: 50, value: 2400 },
    ],
    toggles: [
      { key: 'prototype', value: true },
      { key: 'trail', value: true },
    ],
  });

  let st = store.getState();
  assert.equal(({}).polluted, undefined);
  assert.equal(({}).pollutedToggle, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(st.values, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(st.values, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(st.values, 'prototype'), false);
  assert.equal(st.values.toString, 'custom-token');
  assert.equal(st.values.gravity, 1200);

  store.setKnob('__proto__', { hacked: 1 });
  store.setKnob('constructor', 'bad');
  store.setKnob('prototype', 'bad');
  store.setToggle('__proto__', true);
  store.setToggle('constructor', true);
  assert.equal(({}).hacked, undefined);

  st = store.setKnob('toString', 'not-a-knob-value');
  assert.equal(st.values.toString, 'not-a-knob-value');

  const cyclic = { name: 'loop' };
  cyclic.self = cyclic;
  st = store.setKnob('meta', cyclic);
  assert.equal(st.values.meta.name, 'loop');
  assert.equal(st.values.meta.self, '[Circular]');
});

test('07. shouldMountByQuery, SSR guard, and full headless handle API parity', () => {
  assert.equal(VibeHUD.shouldMountByQuery(undefined, ''), true);
  assert.equal(VibeHUD.shouldMountByQuery(false, ''), true);
  assert.equal(VibeHUD.shouldMountByQuery(null, '?vibe=0'), true);

  assert.equal(VibeHUD.shouldMountByQuery(true, '?vibe'), true);
  assert.equal(VibeHUD.shouldMountByQuery(true, '?vibe=1'), true);
  assert.equal(VibeHUD.shouldMountByQuery(true, '?vibe=true'), true);
  assert.equal(VibeHUD.shouldMountByQuery(true, '?foo=1&vibe=yes'), true);
  assert.equal(VibeHUD.shouldMountByQuery(true, '?vibe=0'), false);
  assert.equal(VibeHUD.shouldMountByQuery(true, '?vibe=false'), false);
  assert.equal(VibeHUD.shouldMountByQuery(true, '?vibe=FALSE'), false);
  assert.equal(VibeHUD.shouldMountByQuery(true, '?other=1'), false);
  assert.equal(VibeHUD.shouldMountByQuery(true, ''), false);

  assert.equal(VibeHUD.shouldMountByQuery('debug', '?debug'), true);
  assert.equal(VibeHUD.shouldMountByQuery('debug', '?debug=1'), true);
  assert.equal(VibeHUD.shouldMountByQuery('debug', '?debug=0'), false);
  assert.equal(VibeHUD.shouldMountByQuery('debug', '?debug=false'), false);
  assert.equal(VibeHUD.shouldMountByQuery('debug', '?vibe=1'), false);

  const events = [];
  const handle = VibeHUD.mount({
    presets: [
      { id: 'p1', label: 'P1', values: { x: 10 }, toggles: { t: true } },
      { id: 'p2', label: 'P2', values: { x: 18 }, toggles: { t: false } },
    ],
    knobs: [{ key: 'x', min: 0, max: 20, step: 1, value: 10 }],
    toggles: [{ key: 't', value: true }],
    onChange(st) {
      events.push(st);
    },
  });
  assert.equal(handle.mounted, false);
  assert.equal(events.length, 1);
  assert.equal(events[0].values.x, 10);

  handle.selectPreset('p2');
  assert.equal(events.at(-1).values.x, 18);
  handle.setKnob('x', 15);
  assert.equal(events.at(-1).values.x, 15);
  handle.setToggle('t', true);
  assert.equal(events.at(-1).toggles.t, true);

  handle.toggleAB();
  assert.equal(events.at(-1).ab.activeSlot, 'A');
  assert.equal(events.at(-1).values.x, 10);

  const countBeforeSave = events.length;
  const afterSave = handle.saveSlotA();
  assert.equal(events.length, countBeforeSave + 1);
  assert.equal(afterSave.ab.activeSlot, 'B');
  assert.equal(afterSave.values.x, 10);

  assert.equal(typeof handle.exportSpec(), 'string');
  assert.doesNotThrow(() => handle.destroy());

  let hiddenCalls = 0;
  const silentHandle = VibeHUD.mount({
    onlyWhenQuery: true,
    applyOnHidden: false,
    onChange() {
      hiddenCalls += 1;
    },
  });
  assert.equal(silentHandle.mounted, false);
  assert.equal(hiddenCalls, 0);
});

test('08. formatAgentSpec sanitizes fallback chains, circular JSON, and supports v2.1 formatSpec hook', () => {
  const circularExtra = { note: 'safe', fence: '```break```' };
  circularExtra.loop = circularExtra;

  const cfg = {
    target: 'MyApp\r\n```injected```',
    presets: [
      { id: 'mario', label: '马里奥脆' },
      { id: 'warm-paper', label: '暖纸`编辑感\n换行' },
      { id: 'fallback-id', label: '```\r\n  ' },
      { id: '```', label: '\n\r```' },
    ],
    getExtraSpec(st) {
      return st.ab && st.ab.activeSlot === 'B' ? circularExtra : null;
    },
  };

  const specExact = VibeHUD.formatAgentSpec(cfg, {
    presetId: 'mario',
    basePresetId: 'mario',
    modified: false,
    values: { gravity: 2400 },
    toggles: { flash: true },
    ab: { activeSlot: 'B' },
  });
  assert.ok(specExact.includes('基准气质包: 马里奥脆'));
  assert.equal((specExact.match(/```/g) || []).length, 2);

  const parsed1 = JSON.parse(specExact.match(/```json\n([\s\S]*?)\n```/)[1]);
  assert.equal(parsed1.preset, 'mario');
  assert.equal(parsed1.extra.loop, '[Circular]');
  assert.equal(parsed1.target.includes('\n'), false);

  const storeFallbackId = VibeHUD.createStore({ presets: cfg.presets, initialPreset: 'fallback-id' });
  assert.equal(storeFallbackId.getState().ab.slotALabel, 'fallback-id');

  const storeFallbackDefault = VibeHUD.createStore({ presets: cfg.presets, initialPreset: '```' });
  assert.equal(storeFallbackDefault.getState().ab.slotALabel, '默认');

  const specModified = VibeHUD.formatAgentSpec(cfg, {
    presetId: null,
    basePresetId: 'warm-paper',
    modified: true,
    values: { radius: 12, dangerous: '```evil```' },
    toggles: { softBorders: true },
    ab: { activeSlot: 'A' },
  });
  assert.ok(specModified.includes('基准气质包: 暖纸编辑感 换行（已微调）'));
  assert.equal((specModified.match(/```/g) || []).length, 2);

  // v2.1 formatSpec custom hook receives helpers and overrides default when non-empty
  let capturedHelpers = null;
  const customSpec = VibeHUD.formatAgentSpec(
    {
      target: 'CustomTarget',
      presets: [{ id: 'p1', label: '流派一' }],
      formatSpec(st, helpers) {
        capturedHelpers = helpers;
        return `CUSTOM:${helpers.baseLabel}:${helpers.sanitizeInline('a\nb`c')}:${helpers.safeJsonStringify({ k: st.values.k })}`;
      },
    },
    { presetId: 'p1', basePresetId: 'p1', modified: false, values: { k: 42 }, toggles: {} }
  );
  assert.ok(customSpec.startsWith('CUSTOM:流派一:a bc:'));
  assert.equal(typeof capturedHelpers.sanitizeInline, 'function');
  assert.equal(typeof capturedHelpers.safeJsonStringify, 'function');
  assert.equal(capturedHelpers.baseLabel, '流派一');

  // Empty string or thrown error in formatSpec cleanly falls back to default format
  const fallbackOnEmpty = VibeHUD.formatAgentSpec(
    { target: 'Fallback', formatSpec: () => '   ' },
    { presetId: null, basePresetId: null, modified: false, values: {}, toggles: {} }
  );
  assert.ok(fallbackOnEmpty.includes('[VibeHUD 锁定参数 · Fallback]'));

  const fallbackOnThrow = VibeHUD.formatAgentSpec(
    { target: 'ThrowSafe', formatSpec: () => { throw new Error('boom'); } },
    { presetId: null, basePresetId: null, modified: false, values: {}, toggles: {} }
  );
  assert.ok(fallbackOnThrow.includes('[VibeHUD 锁定参数 · ThrowSafe]'));
});

test('09. SDKs and demos strictly avoid innerHTML / outerHTML / insertAdjacentHTML and support CSP-safe adoptedStyleSheets', () => {
  const files = [
    path.join(ROOT, 'sdk', 'vibe-hud.js'),
    path.join(ROOT, 'sdk', 'page-optometrist.js'),
    path.join(ROOT, 'demos', 'ui-optometrist-playground.html'),
  ];
  for (const filePath of files) {
    const src = fs.readFileSync(filePath, 'utf8');
    assert.equal(/\binnerHTML\b/.test(src), false, `${path.basename(filePath)} must not use innerHTML`);
    assert.equal(/\bouterHTML\b/.test(src), false, `${path.basename(filePath)} must not use outerHTML`);
    assert.equal(/\binsertAdjacentHTML\b/.test(src), false, `${path.basename(filePath)} must not use insertAdjacentHTML`);
  }

  const hudSrc = fs.readFileSync(path.join(ROOT, 'sdk', 'vibe-hud.js'), 'utf8');
  assert.ok(hudSrc.includes('adoptedStyleSheets'), 'vibe-hud.js v2.1 should prefer adoptedStyleSheets');
  assert.ok(hudSrc.includes('onClose'), 'vibe-hud.js v2.1 should support config.onClose exit button');

  const optSrc = fs.readFileSync(path.join(ROOT, 'sdk', 'page-optometrist.js'), 'utf8');
  assert.ok(optSrc.includes('adoptedStyleSheets'), 'page-optometrist.js should prefer adoptedStyleSheets');
  assert.ok(optSrc.includes('@media (max-width: 980px)'), 'page-optometrist.js must preserve mobile single-column responsive rule');
});

// =========================================================================
// 二、PageOptometrist v3.0 单元测试（派生 Token / 改版指令单 / 探测 / SSR）
// =========================================================================

test('10. PageOptometrist exports API surface and computeDerivedTokens handles dark/light, softBorders, and flatSharp', () => {
  assert.equal(typeof PageOptometrist.mount, 'function');
  assert.equal(typeof PageOptometrist.computeDerivedTokens, 'function');
  assert.equal(typeof PageOptometrist.formatRefactorSpec, 'function');
  assert.equal(typeof PageOptometrist.detectCssVars, 'function');
  assert.ok(PageOptometrist.DEFAULT_SPEC && PageOptometrist.DEFAULT_SPEC.version === '3.0.0');

  const studio = PageOptometrist.DEFAULT_SPEC.presets.find((p) => p.id === 'studio-dark');
  const normal = PageOptometrist.computeDerivedTokens(studio.values, studio.toggles);
  assert.equal(normal.bg, '#111318');
  assert.equal(normal.accentSoft, 'rgba(229, 169, 60, 0.15)');
  assert.equal(normal.radius, '10px');
  assert.equal(normal.radiusSm, '6px');
  assert.ok(normal.shadow.includes('rgba(0, 0, 0, 0.24)'));
  assert.equal(normal.border, 'rgba(154, 163, 178, 0.16)');

  // softBorders reduces border alpha smoothly
  const soft = PageOptometrist.computeDerivedTokens(studio.values, { softBorders: true });
  assert.equal(soft.border, 'rgba(154, 163, 178, 0.072)');

  // flatSharp zeroes radius, radiusSm, and shadow
  const flat = PageOptometrist.computeDerivedTokens(studio.values, { flatSharp: true });
  assert.equal(flat.radius, '0px');
  assert.equal(flat.radiusSm, '0px');
  assert.equal(flat.shadow, 'none');
  assert.equal(flat.effectiveRadius, 0);
  assert.equal(flat.effectiveShadowStrength, 0);

  // Light theme uses warm/neutral light border rgb and lighter shadow alpha
  const warm = PageOptometrist.DEFAULT_SPEC.presets.find((p) => p.id === 'warm-paper');
  const warmDerived = PageOptometrist.computeDerivedTokens(warm.values, warm.toggles);
  assert.equal(warmDerived.isDark, false);
  assert.equal(warmDerived.accentSoft, 'rgba(192, 75, 45, 0.12)');
  assert.ok(warmDerived.border.startsWith('rgba(90, 86, 78,'));

  // Zero shadowStrength produces 'none'
  const terminal = PageOptometrist.DEFAULT_SPEC.presets.find((p) => p.id === 'terminal-green');
  const termDerived = PageOptometrist.computeDerivedTokens(terminal.values, terminal.toggles);
  assert.equal(termDerived.shadow, 'none');
});

test('11. PageOptometrist formatRefactorSpec includes diff, vetoed elements, 4 directives, full JSON, and fence safety', () => {
  const initial = {
    presetId: 'studio-dark',
    basePresetId: 'studio-dark',
    modified: false,
    values: Object.assign({}, PageOptometrist.DEFAULT_SPEC.presets[0].values),
    toggles: Object.assign({}, PageOptometrist.DEFAULT_SPEC.presets[0].toggles),
    ab: { activeSlot: 'B', slotALabel: '剪辑室暗金', hasSlotA: true },
  };

  const linear = PageOptometrist.DEFAULT_SPEC.presets.find((p) => p.id === 'linear-slate');
  const edited = {
    presetId: null,
    basePresetId: 'linear-slate',
    modified: true,
    values: Object.assign({}, linear.values, { density: 1.15, fontSize: 15.5, unsafeNote: '```escape```' }),
    toggles: { hideDecor: true, softBorders: true, flatSharp: true, singleColumn: true },
    ab: { activeSlot: 'B', slotALabel: '剪辑室暗金', hasSlotA: true },
  };

  const spec = PageOptometrist.formatRefactorSpec(
    { target: 'VibeCompiler\n```hack```', varMap: { bg: '--bg', accent: '--accent' } },
    edited,
    initial
  );

  assert.ok(spec.includes('[PageOptometrist 视觉改版指令单 · VibeCompiler hack]'));
  assert.ok(spec.includes('目标美学方向：Linear 冷灰极客（已微调）'));
  assert.ok(spec.includes('A/B 对比记录：已定格基准 A「剪辑室暗金」'));
  assert.ok(spec.includes('视觉流派切换：剪辑室暗金 -> Linear 冷灰极客（已微调）'));
  assert.ok(spec.includes('1x -> 1.15x'));
  assert.ok(spec.includes('14px -> 15.5px'));
  assert.ok(spec.includes('[hideDecor=true]'));
  assert.ok(spec.includes('[softBorders=true]'));
  assert.ok(spec.includes('[flatSharp=true]'));
  assert.ok(spec.includes('[singleColumn=true]'));
  assert.ok(spec.includes('### 给 Agent 的 4 条落地指令'));
  assert.ok(spec.includes('1. ') && spec.includes('2. ') && spec.includes('3. ') && spec.includes('4. '));

  // Must not break markdown code fence even with backticks in target
  assert.equal((spec.match(/```/g) || []).length, 2, 'Markdown code fence must appear exactly twice');
  const parsed = JSON.parse(spec.match(/```json\n([\s\S]*?)\n```/)[1]);
  assert.equal(parsed.basePreset, 'linear-slate');
  assert.equal(parsed.theme.bg, '#0c0e12');
  assert.equal(parsed.theme.shadow, 'none');
  assert.equal(parsed.layout.radius, '0px');
  assert.equal(parsed.layout.density, 1.15);
  assert.equal(parsed.toggles.flatSharp, true);
  assert.deepEqual(parsed.varMap, { bg: '--bg', accent: '--accent' });
});

test('12. PageOptometrist detectCssVars handles cross-origin errors and SSR mount() never throws', () => {
  // SSR default returns empty object
  assert.deepEqual(PageOptometrist.detectCssVars(), {});

  // Mock document with one cross-origin throwing sheet + one same-origin sheet
  const mockDoc = {
    styleSheets: [
      {
        get cssRules() {
          throw new Error('SecurityError: cross-origin');
        },
      },
      {
        cssRules: [
          {
            selectorText: ':root, [data-theme="dark"]',
            style: Object.assign(['--bg', '--surface', '--primary', '--radius'], { length: 4 }),
          },
        ],
      },
    ],
  };
  const vars = PageOptometrist.detectCssVars(mockDoc);
  assert.equal(vars.bg, '--bg');
  assert.equal(vars.surface, '--surface');
  assert.equal(vars.accent, '--primary');
  assert.equal(vars.radius, '--radius');

  // SSR mount works headlessly without throwing
  const seen = [];
  const handle = PageOptometrist.mount({
    target: 'SSRApp',
    initialPreset: 'warm-paper',
    onChange(st, derived) {
      seen.push({ st, derived });
    },
  });
  assert.equal(handle.mounted, false);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].derived.bg, '#f5f2eb');
  handle.setToggle('flatSharp', true);
  assert.equal(seen.at(-1).derived.radius, '0px');
  assert.equal(seen.at(-1).derived.shadow, 'none');
  const exported = handle.exportSpec();
  assert.ok(exported.includes('[PageOptometrist 视觉改版指令单 · SSRApp]'));
  assert.ok(exported.includes('[flatSharp=true]'));
  assert.doesNotThrow(() => handle.destroy());
});

// =========================================================================
// 三、4 套 packs/*.json v3.0.0 Schema 完整性、WCAG AA 与 100% 同步校验
// =========================================================================

test('13. Legacy knobs/ directory is removed and all 4 packs/*.json pass unified v3.0.0 schema + zero dead switch refs', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'knobs')), false, 'Old knobs/ directory must be deleted');

  const packFiles = [
    ['web-design.json', 'web-design'],
    ['layout-ia.json', 'layout-ia'],
    ['copy-tone.json', 'copy-tone'],
    ['game-feel.json', 'game-feel'],
  ];

  for (const [filename, expectedDomain] of packFiles) {
    const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', filename), 'utf8'));
    assert.equal(pack.version, '3.0.0', `${filename} version must be 3.0.0`);
    assert.equal(pack.domain, expectedDomain, `${filename} domain mismatch`);
    assert.ok(typeof pack.title === 'string' && pack.title.length > 0, `${filename} missing title`);
    assert.ok(typeof pack.description === 'string' && pack.description.length > 0, `${filename} missing description`);
    assert.ok(Array.isArray(pack.knobs) && pack.knobs.length >= 3, `${filename} missing knobs`);
    assert.ok(Array.isArray(pack.toggles) && pack.toggles.length >= 3, `${filename} missing toggles`);
    assert.ok(Array.isArray(pack.presets) && pack.presets.length >= 4, `${filename} missing presets`);
    assert.ok(pack.feelWordMap && Object.keys(pack.feelWordMap).length >= 4, `${filename} missing feelWordMap`);

    const toggleKeys = new Set(pack.toggles.map((t) => t.key));
    const knownValueKeys = new Set([
      ...pack.knobs.map((k) => k.key),
      ...Object.keys(pack.presets[0].values || {}),
    ]);

    Object.entries(pack.feelWordMap).forEach(([word, entry]) => {
      assert.ok(Array.isArray(entry.knobs) && entry.knobs.length > 0, `${filename} feelWordMap["${word}"] empty knobs`);
      assert.ok(typeof entry.direction === 'string' && entry.direction.length > 0);
      assert.ok(Array.isArray(entry.diagnosticSwitches));
      entry.knobs.forEach((k) => {
        assert.ok(knownValueKeys.has(k), `${filename} feelWordMap["${word}"] references unknown knob "${k}"`);
      });
      entry.diagnosticSwitches.forEach((sw) => {
        assert.ok(toggleKeys.has(sw), `${filename} feelWordMap["${word}"] references unknown toggle "${sw}"`);
      });
    });
  }
});

test('14. packs/web-design.json: 6 presets pass ALL 4 WCAG AA >= 4.5:1 pairs and 100% synced with PageOptometrist.DEFAULT_SPEC', () => {
  const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'web-design.json'), 'utf8'));

  assert.equal(pack.knobs.length, 6);
  assert.equal(pack.toggles.length, 4);
  assert.equal(pack.presets.length, 6);
  assert.deepEqual(
    pack.knobs.map((k) => k.key),
    ['density', 'radius', 'fontSize', 'borderAlpha', 'shadowStrength', 'splitRatio']
  );
  assert.deepEqual(
    pack.toggles.map((t) => t.key),
    ['hideDecor', 'softBorders', 'flatSharp', 'singleColumn']
  );
  assert.deepEqual(
    pack.presets.map((p) => p.id),
    ['studio-dark', 'linear-slate', 'warm-paper', 'swiss-contrast', 'terminal-green', 'midnight-soft']
  );

  // Verify required feelWordMap keys
  for (const requiredWord of ['太土', '呼吸感', '高级感', '专业工具感', '压抑/太挤', 'AI味/廉价渐变', '太花哨']) {
    assert.ok(pack.feelWordMap[requiredWord], `web-design.json missing feelWordMap["${requiredWord}"]`);
  }

  // Verify ALL 4 WCAG AA >= 4.5:1 pairs on EVERY preset
  pack.presets.forEach((p) => {
    const v = p.values;
    const pairs = [
      ['text/bg', v.text, v.bg],
      ['text/surface', v.text, v.surface],
      ['muted/surface', v.muted, v.surface],
      ['accentText/accent', v.accentText, v.accent],
    ];
    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg);
      assert.ok(
        ratio >= 4.5,
        `Preset ${p.id} ${label} (${fg} on ${bg}) contrast ${ratio.toFixed(2)} < 4.5`
      );
    }
    assert.equal(typeof v.isDark, 'boolean', `Preset ${p.id} missing boolean isDark`);
    assert.equal(typeof v.maxWidth, 'number', `Preset ${p.id} missing numeric maxWidth`);
  });

  // 100% sync check against PageOptometrist.DEFAULT_SPEC
  assert.deepEqual(PageOptometrist.DEFAULT_SPEC, pack);
});

test('15. packs/layout-ia.json & packs/copy-tone.json are 100% synced with demos/ui-optometrist-playground.html', () => {
  const demoPath = path.join(ROOT, 'demos', 'ui-optometrist-playground.html');

  const layoutPack = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'layout-ia.json'), 'utf8'));
  const layoutDemo = extractMarkedJson(demoPath, 'VIBE_LAYOUT_SPEC_START', 'VIBE_LAYOUT_SPEC_END', 'LAYOUT_IA_SPEC');
  assert.equal(layoutPack.knobs.length, 4);
  assert.equal(layoutPack.toggles.length, 4);
  assert.equal(layoutPack.presets.length, 4);
  assert.deepEqual(layoutPack.knobs.map((k) => k.key), ['maxWidth', 'sidebarRatio', 'sectionGap', 'cardColumns']);
  assert.deepEqual(layoutPack.toggles.map((t) => t.key), ['stickySide', 'collapseSecondary', 'singleFlow', 'compactHeader']);
  assert.deepEqual(layoutPack.presets.map((p) => p.id), ['single-focus', 'golden-split', 'wide-workbench', 'dense-cockpit']);
  assert.deepEqual(layoutDemo.knobs, layoutPack.knobs);
  assert.deepEqual(layoutDemo.toggles, layoutPack.toggles);
  assert.deepEqual(layoutDemo.presets, layoutPack.presets);

  const copyPack = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'copy-tone.json'), 'utf8'));
  const copyDemo = extractMarkedJson(demoPath, 'VIBE_COPY_SPEC_START', 'VIBE_COPY_SPEC_END', 'COPY_TONE_SPEC');
  assert.equal(copyPack.knobs.length, 3);
  assert.equal(copyPack.toggles.length, 3);
  assert.equal(copyPack.presets.length, 4);
  assert.deepEqual(copyPack.knobs.map((k) => k.key), ['brevity', 'directness', 'warmth']);
  assert.deepEqual(copyPack.toggles.map((t) => t.key), ['noExclamation', 'noJargon', 'actionFirst']);
  assert.deepEqual(copyPack.presets.map((p) => p.id), ['pro-restrained', 'sharp-blunt', 'warm-guided', 'geek-minimal']);

  copyPack.presets.forEach((p) => {
    assert.ok(p.values && p.values.samples, `Preset ${p.id} missing values.samples`);
    for (const key of ['emptyState', 'primaryCta', 'secondaryCta', 'errorMsg', 'toastSaved']) {
      assert.ok(
        typeof p.values.samples[key] === 'string' && p.values.samples[key].trim().length > 0,
        `Preset ${p.id} missing non-empty sample "${key}"`
      );
    }
  });

  assert.deepEqual(copyDemo.knobs, copyPack.knobs);
  assert.deepEqual(copyDemo.toggles, copyPack.toggles);
  assert.deepEqual(copyDemo.presets, copyPack.presets);
});

test('16. packs/game-feel.json v3.0.0 keeps floaty coyote/buffer intact and 100% synced with demos/game-feel-playground.html', () => {
  const jsonSpec = JSON.parse(fs.readFileSync(path.join(ROOT, 'packs', 'game-feel.json'), 'utf8'));
  const demoSpec = extractMarkedJson(
    path.join(ROOT, 'demos', 'game-feel-playground.html'),
    'VIBE_HUD_SPEC_START',
    'VIBE_HUD_SPEC_END',
    'HUD_SPEC'
  );

  assert.equal(jsonSpec.version, '3.0.0');
  assert.equal(jsonSpec.knobs.length, 6);
  assert.equal(jsonSpec.toggles.length, 4);
  assert.equal(jsonSpec.presets.length, 4);

  const floaty = jsonSpec.presets.find((p) => p.id === 'floaty');
  assert.equal(floaty.toggles.coyoteBuffer, false);
  assert.equal(floaty.values.coyoteMs, 90);
  assert.equal(floaty.values.jumpBufferMs, 100);

  const store = VibeHUD.createStore({
    presets: jsonSpec.presets,
    knobs: jsonSpec.knobs,
    toggles: jsonSpec.toggles,
    initialPreset: 'floaty',
  });
  const afterToggleOn = store.setToggle('coyoteBuffer', true);
  assert.equal(afterToggleOn.toggles.coyoteBuffer, true);
  assert.equal(afterToggleOn.values.coyoteMs, 90);
  assert.equal(afterToggleOn.values.jumpBufferMs, 100);

  assert.deepEqual(demoSpec.knobs, jsonSpec.knobs);
  assert.deepEqual(demoSpec.toggles, jsonSpec.toggles);
  assert.deepEqual(demoSpec.presets, jsonSpec.presets);
});

test('17. Audit regressions: formatRefactorSpec diffLines fence safety, data-vibe-auto onClose, .ia-body fr layout, and rewriteCopy order', () => {
  // 1) formatRefactorSpec diffLines must sanitize malicious backticks & newlines in custom knob/toggle keys & values
  const customKnobs = [
    { key: 'evil```\nkey', label: '恶意```旋钮\n标签', min: 0, max: 10, step: 1, value: 1, unit: 'px```' },
  ];
  const customToggles = [
    { key: 'bad```\ntog', label: '开关```测试\n名', value: false },
  ];
  const initState = {
    presetId: 'studio-dark',
    basePresetId: 'studio-dark',
    modified: false,
    values: { 'evil```\nkey': 'old```\nval' },
    toggles: { 'bad```\ntog': false },
    ab: { activeSlot: 'B', slotALabel: 'A```\nSlot', hasSlotA: true },
  };
  const nextState = {
    presetId: null,
    basePresetId: 'studio-dark',
    modified: true,
    values: { 'evil```\nkey': 'new```\nval' },
    toggles: { 'bad```\ntog': true },
    ab: { activeSlot: 'B', slotALabel: 'A```\nSlot', hasSlotA: true },
  };
  const spec = PageOptometrist.formatRefactorSpec(
    { target: 'Test', knobs: customKnobs, toggles: customToggles },
    nextState,
    initState
  );
  assert.equal((spec.match(/```/g) || []).length, 2, 'Custom keys/values with triple backticks must not break markdown fence');
  assert.ok(spec.includes('恶意旋钮 标签 (evil key)：old valpx -> new valpx'));
  assert.ok(spec.includes('开关测试 名 (bad tog)：关 -> 开'));

  // 2) data-vibe-auto default onClose enables exit button on 1-line embed
  const optSrc = fs.readFileSync(path.join(ROOT, 'sdk', 'page-optometrist.js'), 'utf8');
  assert.match(optSrc, /const\s+autoOpts\s*=\s*\{[\s\S]*?onClose\s*:/, 'data-vibe-auto should provide default onClose');

  // 3) .ia-body uses fr units instead of 100% + gap overflow, and rewriteCopy trims brevity before actionFirst
  const demoHtml = fs.readFileSync(path.join(ROOT, 'demos', 'ui-optometrist-playground.html'), 'utf8');
  assert.ok(demoHtml.includes('--ia-main-fr') && demoHtml.includes('--ia-side-fr'), '.ia-body must use fr custom properties');
  assert.equal(demoHtml.includes('calc(100% - var(--ia-side-ratio'), false, '.ia-body must not use calc(100% - %) which overflows with gap');

  const brevityIdx = demoHtml.indexOf('Number(values.brevity) >= 5');
  const actionFirstIdx = demoHtml.indexOf('if (toggles.actionFirst)');
  assert.ok(brevityIdx > 0 && actionFirstIdx > 0, 'rewriteCopy must include both brevity and actionFirst branches');
  assert.ok(brevityIdx < actionFirstIdx, 'brevity >= 5 trimming must run before actionFirst builds emptyState');
});
