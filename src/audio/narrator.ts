/**
 * Narrator: every spoken line goes through this interface so recorded clips can
 * replace text-to-speech later without touching game code.
 */
export interface VoiceLine {
  /** stable id usable for mapping to recorded clips, e.g. "prompt.find" */
  id: string;
  /** the exact text spoken and captioned */
  text: string;
  /** optional values the line was built from (e.g. { name: "Oregon" }) */
  params?: Record<string, string>;
}

export interface Narrator {
  enabled: boolean;
  speak(line: VoiceLine, opts?: { interrupt?: boolean; caption?: boolean }): Promise<void>;
  stop(): void;
}

type CaptionSink = (text: string | null) => void;

/** speechSynthesis-backed narrator with captions. */
export class TtsNarrator implements Narrator {
  enabled = true;
  private voice: SpeechSynthesisVoice | null = null;
  private captionTimer = 0;

  constructor(private caption: CaptionSink) {
    if (typeof speechSynthesis === 'undefined') return;
    const choose = () => (this.voice = pickVoice(speechSynthesis.getVoices()));
    choose();
    speechSynthesis.addEventListener?.('voiceschanged', choose);
  }

  speak(line: VoiceLine, opts: { interrupt?: boolean; caption?: boolean } = {}): Promise<void> {
    if (opts.caption !== false) this.showCaption(line.text);
    if (!this.enabled || typeof speechSynthesis === 'undefined') return Promise.resolve();
    if (opts.interrupt !== false) speechSynthesis.cancel();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(line.text);
      if (this.voice) u.voice = this.voice;
      u.lang = this.voice?.lang ?? 'en-US';
      u.rate = 0.95;
      u.pitch = 1.1;
      const done = () => resolve();
      u.onend = done;
      u.onerror = done;
      // Safari sometimes never fires onend; don't hang the game.
      setTimeout(done, 1500 + line.text.length * 90);
      speechSynthesis.speak(u);
    });
  }

  stop() {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    this.showCaption(null);
  }

  private showCaption(text: string | null) {
    clearTimeout(this.captionTimer);
    this.caption(text);
    if (text) this.captionTimer = window.setTimeout(() => this.caption(null), 1800 + text.length * 70);
  }
}

const PREFERRED = ['Samantha', 'Karen', 'Daniel', 'Moira', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Alex'];
export function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const en = voices.filter((v) => /^en[-_]/i.test(v.lang));
  for (const name of PREFERRED) {
    const v = en.find((x) => x.name.includes(name));
    if (v) return v;
  }
  return en.find((v) => /en[-_]US/i.test(v.lang)) ?? en[0] ?? null;
}

/** Common lines. Keeping them here gives recorded audio a single list to cover. */
export const lines = {
  find: (name: string): VoiceLine => ({ id: 'prompt.find', text: `Find ${name}!`, params: { name } }),
  findShape: (): VoiceLine => ({ id: 'prompt.findShape', text: 'Which state has this shape?' }),
  thatsX: (name: string): VoiceLine => ({ id: 'feedback.thatsX', text: `That's ${name}!`, params: { name } }),
  hmmX: (name: string): VoiceLine => ({ id: 'feedback.hmmX', text: `Hmm, this is ${name}!`, params: { name } }),
  thisIs: (name: string): VoiceLine => ({ id: 'feedback.thisIs', text: `This is ${name}.`, params: { name } }),
  name: (name: string): VoiceLine => ({ id: 'state.name', text: name, params: { name } }),
  great: (): VoiceLine => ({ id: 'cheer', text: pickCheer() }),
  whichState: (): VoiceLine => ({ id: 'prompt.nameIt', text: 'Which state is this?' }),
  deliver: (item: string, name: string): VoiceLine => ({ id: 'prompt.deliver', text: `Deliver the ${item} to ${name}!`, params: { item, name } }),
  place: (name: string): VoiceLine => ({ id: 'prompt.place', text: `Put ${name} in its spot!`, params: { name } }),
  meet: (name: string, fact: string): VoiceLine => ({ id: 'meet.intro', text: `This is ${name}! ${fact}`, params: { name, fact } }),
  say: (id: string, text: string): VoiceLine => ({ id, text }),
};

const CHEERS = ['Great job!', 'You got it!', 'Awesome!', 'Nice one!', 'Super!', 'Way to go!'];
function pickCheer() {
  return CHEERS[Math.floor(Math.random() * CHEERS.length)];
}
