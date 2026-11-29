/**
 * Original flat cartoon animal avatars (SVG strings) + hats + Pip the fox pilot.
 */
export interface AvatarDef { id: string; label: string; face: string; ear: string; inner: string; muzzle: string; nose: string; }

export const AVATARS: AvatarDef[] = [
  { id: 'fox', label: 'Fox', face: '#ff8a3d', ear: '#ff8a3d', inner: '#5a2d1a', muzzle: '#fff4e6', nose: '#3a2230' },
  { id: 'bear', label: 'Bear', face: '#b07b52', ear: '#b07b52', inner: '#e8b98f', muzzle: '#f3d6b8', nose: '#3a2230' },
  { id: 'panda', label: 'Panda', face: '#ffffff', ear: '#2f2a3a', inner: '#2f2a3a', muzzle: '#ffffff', nose: '#2f2a3a' },
  { id: 'frog', label: 'Frog', face: '#7bd96a', ear: '#7bd96a', inner: '#ffffff', muzzle: '#a8eb8f', nose: '#2f5a2a' },
  { id: 'bunny', label: 'Bunny', face: '#f4eef7', ear: '#f4eef7', inner: '#ff9ec7', muzzle: '#ffffff', nose: '#ff6fa8' },
  { id: 'penguin', label: 'Penguin', face: '#34405a', ear: '#34405a', inner: '#34405a', muzzle: '#ffffff', nose: '#ffb020' },
  { id: 'cat', label: 'Cat', face: '#a6a2b8', ear: '#a6a2b8', inner: '#ffb8d0', muzzle: '#f2f0f7', nose: '#ff7aa8' },
  { id: 'owl', label: 'Owl', face: '#8e6bd6', ear: '#8e6bd6', inner: '#5d43a0', muzzle: '#f6e7c8', nose: '#ffb020' },
];

const OUT = '#2a2140';

function ears(a: AvatarDef) {
  switch (a.id) {
    case 'fox':
    case 'cat':
      return `<path d="M18 40 L22 8 L44 26Z" fill="${a.ear}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/><path d="M82 40 L78 8 L56 26Z" fill="${a.ear}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>
              <path d="M24 32 L25 17 L36 26Z" fill="${a.inner}"/><path d="M76 32 L75 17 L64 26Z" fill="${a.inner}"/>`;
    case 'bunny':
      return `<ellipse cx="34" cy="18" rx="9" ry="22" fill="${a.ear}" stroke="${OUT}" stroke-width="4"/><ellipse cx="66" cy="18" rx="9" ry="22" fill="${a.ear}" stroke="${OUT}" stroke-width="4"/>
              <ellipse cx="34" cy="20" rx="4" ry="14" fill="${a.inner}"/><ellipse cx="66" cy="20" rx="4" ry="14" fill="${a.inner}"/>`;
    case 'frog':
      return `<circle cx="30" cy="28" r="15" fill="${a.face}" stroke="${OUT}" stroke-width="4"/><circle cx="70" cy="28" r="15" fill="${a.face}" stroke="${OUT}" stroke-width="4"/>`;
    case 'penguin':
      return '';
    case 'owl':
      return `<path d="M16 36 L24 12 L40 28Z" fill="${a.ear}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/><path d="M84 36 L76 12 L60 28Z" fill="${a.ear}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`;
    default:
      return `<circle cx="24" cy="26" r="12" fill="${a.ear}" stroke="${OUT}" stroke-width="4"/><circle cx="76" cy="26" r="12" fill="${a.ear}" stroke="${OUT}" stroke-width="4"/>
              <circle cx="24" cy="26" r="6" fill="${a.inner}"/><circle cx="76" cy="26" r="6" fill="${a.inner}"/>`;
  }
}

function face(a: AvatarDef) {
  const eyes = a.id === 'frog'
    ? `<circle cx="30" cy="28" r="6" fill="${OUT}"/><circle cx="70" cy="28" r="6" fill="${OUT}"/><circle cx="32" cy="26" r="2" fill="#fff"/><circle cx="72" cy="26" r="2" fill="#fff"/>`
    : a.id === 'owl'
      ? `<circle cx="37" cy="50" r="13" fill="${a.muzzle}" stroke="${OUT}" stroke-width="3"/><circle cx="63" cy="50" r="13" fill="${a.muzzle}" stroke="${OUT}" stroke-width="3"/><circle cx="37" cy="51" r="6" fill="${OUT}"/><circle cx="63" cy="51" r="6" fill="${OUT}"/><circle cx="39" cy="49" r="2" fill="#fff"/><circle cx="65" cy="49" r="2" fill="#fff"/>`
      : a.id === 'panda'
        ? `<ellipse cx="36" cy="50" rx="9" ry="11" fill="${OUT}" transform="rotate(-20 36 50)"/><ellipse cx="64" cy="50" rx="9" ry="11" fill="${OUT}" transform="rotate(20 64 50)"/><circle cx="37" cy="50" r="4" fill="#fff"/><circle cx="63" cy="50" r="4" fill="#fff"/>`
        : `<circle cx="37" cy="50" r="5.5" fill="${OUT}"/><circle cx="63" cy="50" r="5.5" fill="${OUT}"/><circle cx="39" cy="48" r="2" fill="#fff"/><circle cx="65" cy="48" r="2" fill="#fff"/>`;
  const penguinBelly = a.id === 'penguin' ? `<path d="M26 56 Q50 30 74 56 Q74 86 50 88 Q26 86 26 56Z" fill="#fff"/>` : '';
  const muzzle = a.id === 'owl' || a.id === 'penguin'
    ? `<path d="M44 62 L56 62 L50 72Z" fill="${a.nose}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`
    : a.id === 'frog'
      ? `<path d="M30 64 Q50 78 70 64" fill="none" stroke="${OUT}" stroke-width="4" stroke-linecap="round"/>`
      : `<ellipse cx="50" cy="66" rx="15" ry="11" fill="${a.muzzle}"/><ellipse cx="50" cy="61" rx="5" ry="3.5" fill="${a.nose}"/><path d="M44 69 Q50 74 56 69" fill="none" stroke="${OUT}" stroke-width="3" stroke-linecap="round"/>`;
  const cheeks = `<circle cx="27" cy="63" r="5" fill="#ff7a9c" opacity=".45"/><circle cx="73" cy="63" r="5" fill="#ff7a9c" opacity=".45"/>`;
  return `${penguinBelly}${eyes}${muzzle}${cheeks}`;
}

export const HATS: Record<string, { label: string; svg: string }> = {
  'hat:none': { label: 'No hat', svg: '' },
  'hat:cap': { label: 'Ball cap', svg: `<path d="M24 30 Q50 4 76 30Z" fill="#3a7bd5" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/><path d="M70 28 Q88 26 94 32 L72 32Z" fill="#3a7bd5" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>` },
  'hat:crown': { label: 'Crown', svg: `<path d="M28 30 L30 10 L40 22 L50 6 L60 22 L70 10 L72 30Z" fill="#ffcc33" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/><circle cx="50" cy="22" r="3" fill="#ff6b6b"/>` },
  'hat:party': { label: 'Party hat', svg: `<path d="M36 30 L50 0 L64 30Z" fill="#ff8fc7" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/><circle cx="50" cy="2" r="5" fill="#ffcc33" stroke="${OUT}" stroke-width="3"/>` },
  'hat:beanie': { label: 'Beanie', svg: `<path d="M24 32 Q24 6 50 6 Q76 6 76 32Z" fill="#7bd96a" stroke="${OUT}" stroke-width="4"/><rect x="22" y="26" width="56" height="9" rx="4" fill="#4f9d4a" stroke="${OUT}" stroke-width="3"/><circle cx="50" cy="5" r="6" fill="#fff" stroke="${OUT}" stroke-width="3"/>` },
  'hat:explorer': { label: 'Explorer hat', svg: `<ellipse cx="50" cy="30" rx="34" ry="7" fill="#d9b526" stroke="${OUT}" stroke-width="4"/><path d="M32 30 Q32 8 50 8 Q68 8 68 30Z" fill="#e8c84a" stroke="${OUT}" stroke-width="4"/><rect x="32" y="22" width="36" height="6" fill="#8a5a2b"/>` },
  'hat:propeller': { label: 'Propeller cap', svg: `<path d="M28 30 Q28 10 50 10 Q72 10 72 30Z" fill="#ff6b6b" stroke="${OUT}" stroke-width="4"/><rect x="48" y="0" width="4" height="10" fill="${OUT}"/><ellipse cx="50" cy="2" rx="16" ry="3.5" fill="#ffcc33" stroke="${OUT}" stroke-width="2.5"/>` },
};

export function avatarSvg(id: string, hat = 'hat:none') {
  const a = AVATARS.find((x) => x.id === id) ?? AVATARS[0];
  const hatSvg = HATS[hat]?.svg ?? '';
  return `<svg viewBox="0 -6 100 106" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${ears(a)}
    <circle cx="50" cy="56" r="34" fill="${a.face}" stroke="${OUT}" stroke-width="4"/>
    ${face(a)}
    ${hatSvg}
  </svg>`;
}

/** Pip: an original fox pilot with goggles and a scarf (flat SVG for speech bubbles). */
export function pipSvg(mood: 'happy' | 'cheer' | 'think' = 'happy') {
  const mouth = mood === 'cheer'
    ? `<path d="M40 70 Q50 84 60 70Z" fill="#7a2840" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`
    : mood === 'think'
      ? `<path d="M44 72 L56 70" stroke="${OUT}" stroke-width="3.5" stroke-linecap="round"/>`
      : `<path d="M42 70 Q50 77 58 70" fill="none" stroke="${OUT}" stroke-width="3.5" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 100 110" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M16 46 L20 10 L44 30Z" fill="#ff7a2e" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M84 46 L80 10 L56 30Z" fill="#ff7a2e" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M23 36 L24 20 L35 29Z" fill="#fff4e6"/><path d="M77 36 L76 20 L65 29Z" fill="#fff4e6"/>
    <path d="M14 58 Q14 24 50 24 Q86 24 86 58 Q86 86 50 90 Q14 86 14 58Z" fill="#ff7a2e" stroke="${OUT}" stroke-width="4"/>
    <path d="M24 64 Q50 50 76 64 Q72 88 50 90 Q28 88 24 64Z" fill="#fff4e6"/>
    <rect x="18" y="38" width="64" height="9" rx="4" fill="#6b4a2b" stroke="${OUT}" stroke-width="3"/>
    <circle cx="36" cy="44" r="11" fill="#bfeaf5" stroke="${OUT}" stroke-width="4"/>
    <circle cx="64" cy="44" r="11" fill="#bfeaf5" stroke="${OUT}" stroke-width="4"/>
    <circle cx="38" cy="46" r="4" fill="${OUT}"/><circle cx="62" cy="46" r="4" fill="${OUT}"/>
    <circle cx="35" cy="40" r="3" fill="#fff" opacity=".9"/><circle cx="61" cy="40" r="3" fill="#fff" opacity=".9"/>
    <ellipse cx="50" cy="62" rx="6" ry="4.5" fill="${OUT}"/>
    ${mouth}
    <path d="M22 90 Q50 100 78 90 L80 100 Q50 110 20 100Z" fill="#e8564a" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M70 98 L88 108 L74 108Z" fill="#e8564a" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
  </svg>`;
}
