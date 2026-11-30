import type { App } from '../app/app';
import { h, button, overlay, toast } from './dom';
import { grownUpGate } from './gate';
import { TIER_LABEL, TIER_AGES, type Tier } from '../learning/scoring';
import { music } from '../audio/music';
import { canInstall, installNow, isIos } from './installGuide';
import { checkForUpdates, versionLabel } from '../app/updates';

function toggle(label: string, value: boolean, onChange: (v: boolean) => void) {
  const b = h('button', { type: 'button', class: 'btn toggle', role: 'switch', 'aria-checked': String(value), 'aria-label': label });
  b.addEventListener('click', () => {
    value = !value;
    b.setAttribute('aria-checked', String(value));
    onChange(value);
  });
  return h('div', { class: 'setting' }, h('span', {}, label), b);
}

function slider(label: string, value: number, onChange: (v: number) => void) {
  const s = h('input', { type: 'range', min: 0, max: 100, value: Math.round(value * 100), 'aria-label': label }) as HTMLInputElement;
  s.addEventListener('input', () => onChange(Number(s.value) / 100));
  return h('div', { class: 'setting' }, h('span', {}, label), s);
}

function updateBtn() {
  const b = button('🔄 Check for updates', async () => {
    b.disabled = true;
    const r = await checkForUpdates();
    b.disabled = false;
    if (r === 'latest') toast('You have the newest version ✓');
    else if (r === 'offline') toast('No internet right now. Try again later!');
    else if (r === 'unsupported') toast('Updates are checked automatically.');
  }, { class: 'small', sound: 'tap', 'data-testid': 'check-updates' });
  return b;
}

export function openSettings(app: App, hooks: { onLeaveProfile: () => void }) {
  const p = app.profile!;
  const s = p.settings;
  const save = () => { app.applySettings(); void app.save(); };
  let close = () => {};

  const tierBtns = (['junior', 'explorer', 'ace'] as Tier[]).map((t) => {
    const b = button([TIER_LABEL[t], h('small', {}, ` ${TIER_AGES[t]}`)], () => {
      p.tier = t;
      tierBtns.forEach((x, i) => x.setAttribute('aria-pressed', String(['junior', 'explorer', 'ace'][i] === t)));
      save();
    }, { class: 'small', sound: 'tap' });
    b.setAttribute('aria-pressed', String(p.tier === t));
    return b;
  });

  const grown = h('div', { class: 'settings', style: 'display:none;border-top:3px dashed #c9c4cf;padding-top:14px' },
    h('h3', {}, '🔐 Grown-up zone'),
    button('💾 Back up progress (export)', async () => {
      const json = await app.store.exportAll();
      const blob = new Blob([json], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: `map-hoppers-backup-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.append(a);
      a.click();
      a.remove();
      toast('Backup saved');
    }, { class: 'small' }),
    button('📂 Restore from backup (import)', () => {
      const input = h('input', { type: 'file', accept: 'application/json,.json' }) as HTMLInputElement;
      input.addEventListener('change', async () => {
        const f = input.files?.[0];
        if (!f) return;
        try {
          const n = await app.store.importAll(await f.text());
          toast(`Restored ${n} player${n === 1 ? '' : 's'}`);
          close();
          app.profile = null;
          hooks.onLeaveProfile();
        } catch (e) {
          toast((e as Error).message || 'Could not read that file');
        }
      });
      input.click();
    }, { class: 'small' }),
    button(`↺ Reset ${p.name}'s progress`, async () => {
      if (!confirm(`Reset all of ${p.name}'s stars, stickers and coins?`)) return;
      p.levels = {}; p.srs = {}; p.coins = 0; p.milestones = []; p.unlocksSeen = ['w1'];
      p.stats = { answers: 0, correct: 0, levelsPlayed: 0, playMs: 0 };
      p.cosmetics = { owned: ['plane:red', 'decal:none', 'hat:none', 'trail:none'], equipped: { plane: 'plane:red', decal: 'decal:none', hat: 'hat:none', trail: 'trail:none' } };
      await app.save();
      toast('Progress reset');
      close();
      hooks.onLeaveProfile();
    }, { class: 'small coral' }),
    button(`🗑️ Delete ${p.name}`, async () => {
      if (!confirm(`Delete ${p.name}? This can't be undone.`)) return;
      await app.store.remove(p.id);
      app.profile = null;
      toast('Player deleted');
      close();
      hooks.onLeaveProfile();
    }, { class: 'small coral' }),
  );

  const panel = h('div', { class: 'panel settings', 'data-testid': 'settings-panel' },
    h('h2', {}, `⚙️ ${p.name}'s settings`),
    toggle('🗣️ Voice', s.voice, (v) => { s.voice = v; save(); }),
    slider('🎵 Music', s.musicVolume, (v) => { s.musicVolume = v; s.musicMuted = v === 0; save(); }),
    slider('🔊 Sounds', s.sfxVolume, (v) => { s.sfxVolume = v; s.sfxMuted = v === 0; save(); }),
    toggle('🔇 Mute music', s.musicMuted, (v) => { s.musicMuted = v; save(); if (v) music.stop(); else app.playMusic('menu'); }),
    toggle('🔇 Mute sounds', s.sfxMuted, (v) => { s.sfxMuted = v; save(); }),
    toggle('🐢 Reduce motion', s.reduceMotion, (v) => { s.reduceMotion = v; save(); }),
    h('div', {}, h('div', { style: 'font-weight:600;margin-bottom:6px' }, 'Difficulty'), h('div', { class: 'seg' }, ...tierBtns)),
    canInstall() ? button(isIos() ? '📲 How to add to Home Screen' : '📲 Install as an app', () => void installNow(), { class: 'small' }) : null,
    grown,
    h('div', { class: 'row center' },
      button('🔐 Grown-ups', async () => { if (await grownUpGate()) { grown.style.display = 'flex'; } }, { class: 'small', 'data-testid': 'grownups' }),
      button('Switch player', () => { close(); hooks.onLeaveProfile(); }, { class: 'small', sound: 'back' }),
      button('Done', () => close(), { class: 'go', sound: 'back' }),
    ),
    h('div', { class: 'row center' },
      h('p', { class: 'muted version-line', 'data-testid': 'version' }, `Map Hoppers ${versionLabel()}`),
      updateBtn(),
    ),
  );
  close = overlay(panel, { dismissable: true });
}
