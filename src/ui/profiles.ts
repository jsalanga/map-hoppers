import type { App } from '../app/app';
import { h, mount, button, svg, toast } from './dom';
import { AVATARS, avatarSvg, pipSvg } from '../gfx/avatars';
import { MAX_PROFILES, newProfile, type Profile } from '../storage/profiles';
import { tierForAge, TIER_LABEL, TIER_AGES, type Tier } from '../learning/scoring';

export async function showProfiles(app: App) {
  const profiles = await app.store.list();
  if (profiles.length === 0) return showCreate(app, true);

  const grid = h('div', { class: 'profile-grid' },
    ...profiles.map((p) => button([
      svg(avatarSvg(p.avatar, p.cosmetics.equipped.hat), 'avatar'),
      h('span', { class: 'name' }, p.name),
      h('span', { class: `tier-badge tier-${p.tier}` }, TIER_LABEL[p.tier]),
    ], () => enter(app, p), { class: 'profile-card', 'aria-label': `Play as ${p.name}` })),
    profiles.length < MAX_PROFILES
      ? button([h('span', { style: 'font-size:3rem' }, '＋'), h('span', { class: 'name' }, 'New player')], () => showCreate(app, false), { class: 'profile-card', 'data-testid': 'new-profile' })
      : null,
  );
  mount(h('div', { class: 'screen' },
    h('div', { class: 'panel', style: 'width:min(760px,100%)' },
      h('h1', { style: 'text-align:center' }, 'Who is playing?'),
      grid,
    ),
  ));
}

async function enter(app: App, p: Profile) {
  await app.selectProfile(p);
  const { showOverworld } = await import('../scenes/overworld');
  showOverworld(app);
}

function showCreate(app: App, first: boolean) {
  let name = '';
  let avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)].id;
  let age: number | null = null;
  let tier: Tier | null = null;

  const input = h('input', { class: 'text-input', type: 'text', maxLength: 14, placeholder: 'First name or nickname', autocomplete: 'off', autocapitalize: 'words', spellcheck: false, 'aria-label': 'Name', 'data-testid': 'name-input' }) as HTMLInputElement;
  input.addEventListener('input', () => { name = input.value; refresh(); });

  const avatarBtns = AVATARS.map((a) => button(svg(avatarSvg(a.id)), () => { avatar = a.id; refresh(); }, { 'aria-label': a.label, sound: 'tap' }));
  const ageBtns = Array.from({ length: 9 }, (_, i) => i + 5).map((n) => button(String(n), () => { age = n; tier = tierForAge(n); refresh(); }, { 'aria-label': `Age ${n}`, sound: 'tap', 'data-testid': `age-${n}` }));
  const tierBtns = (['junior', 'explorer', 'ace'] as Tier[]).map((t) => button([TIER_LABEL[t], h('small', { class: 'muted' }, ` ${TIER_AGES[t]}`)], () => { tier = t; refresh(); }, { class: 'small', sound: 'tap' }));
  const create = button('Let’s go! ✈️', async () => {
    const p = newProfile(name, avatar, tier!);
    await app.store.save(p);
    if (first) await app.createdFirstProfile();
    toast(`Welcome aboard, ${p.name}!`);
    await enter(app, p);
  }, { class: 'primary huge', 'data-testid': 'create-profile' });

  function refresh() {
    avatarBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(AVATARS[i].id === avatar)));
    ageBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i + 5 === age)));
    tierBtns.forEach((b, i) => b.setAttribute('aria-pressed', String((['junior', 'explorer', 'ace'] as Tier[])[i] === tier)));
    create.disabled = !(name.trim().length > 0 && tier);
  }
  refresh();

  mount(h('div', { class: 'screen' },
    h('div', { class: 'panel form' },
      h('div', { class: 'row' }, svg(pipSvg('happy'), 'pip-small'), h('h2', { style: 'margin:0' }, first ? 'Hi! I’m Pip. What’s your name?' : 'New player')),
      input,
      h('label', {}, 'Pick your buddy'),
      h('div', { class: 'avatar-pick' }, ...avatarBtns),
      h('label', {}, 'How old are you?'),
      h('div', { class: 'age-pick' }, ...ageBtns),
      h('div', { class: 'seg', 'aria-label': 'Difficulty' }, ...tierBtns),
      h('div', { class: 'row center' },
        first ? null : button('Back', () => showProfiles(app), { class: 'small', sound: 'back' }),
        create),
    ),
  ));
  const pip = document.querySelector('.pip-small') as HTMLElement;
  if (pip) pip.style.cssText = 'width:64px;height:70px';
}
