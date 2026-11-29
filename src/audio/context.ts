/**
 * Shared AudioContext with iOS unlock/resume handling.
 * iOS needs the context created/resumed inside a user gesture, and it gets
 * suspended ("interrupted") by calls, Siri, or backgrounding.
 */
let ctx: AudioContext | null = null;
export const buses: { master?: GainNode; sfx?: GainNode; music?: GainNode } = {};
const volumes = { sfx: 0.8, music: 0.5, sfxMuted: false, musicMuted: false };

export function audio(): AudioContext | null {
  return ctx;
}

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
    buses.master = ctx.createGain();
    buses.master.connect(ctx.destination);
    buses.sfx = ctx.createGain();
    buses.music = ctx.createGain();
    buses.sfx.connect(buses.master);
    buses.music.connect(buses.master);
    applyVolumes();
    // play a silent buffer: the classic iOS unlock
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
    const resume = () => {
      if (ctx && ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (document.hidden) ctx.suspend().catch(() => {});
      else resume();
    });
    // iOS "interrupted" state after calls etc. — retry on the next touch
    window.addEventListener('pointerdown', resume, { passive: true });
    ctx.addEventListener?.('statechange', () => {
      if (ctx && (ctx.state as string) === 'interrupted') setTimeout(resume, 400);
    });
  } else if (ctx.state !== 'running') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export function setVolumes(v: Partial<typeof volumes>) {
  Object.assign(volumes, v);
  applyVolumes();
}
export function getVolumes() {
  return { ...volumes };
}

function applyVolumes() {
  if (!ctx || !buses.sfx || !buses.music) return;
  const t = ctx.currentTime;
  buses.sfx.gain.setTargetAtTime(volumes.sfxMuted ? 0 : volumes.sfx, t, 0.02);
  buses.music.gain.setTargetAtTime(volumes.musicMuted ? 0 : volumes.music * 0.5, t, 0.05);
}
