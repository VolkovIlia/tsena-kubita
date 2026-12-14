/** Original procedural score. No recordings, external assets or third-party composition. */
export class LabAudio {
  private context: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private voices = new Map<OscillatorNode, GainNode>();
  private nextBeat = 0;
  private beat = 0;
  private musicOn = false;
  private musicVolume = 0.18;
  private effectsVolume = 0.24;
  private visible = true;
  private effectsOn = false;

  async unlock(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext();
      this.musicGain = this.context.createGain();
      this.effectsGain = this.context.createGain();
      const compressor = this.context.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.ratio.value = 6;
      this.musicGain.connect(compressor);
      this.effectsGain.connect(compressor);
      compressor.connect(this.context.destination);
      this.applyVolumes();
    }
    await this.context.resume();
  }

  setMusic(enabled: boolean) {
    this.musicOn = enabled;
    this.reschedule();
  }

  setEffects(enabled: boolean) { this.effectsOn = enabled; if (!enabled) this.stopVoices(this.effectsGain); }
  setVolumes(music: number, effects: number) {
    this.musicVolume = Math.max(0, Math.min(0.5, music));
    this.effectsVolume = Math.max(0, Math.min(0.5, effects));
    this.applyVolumes();
  }

  setVisible(visible: boolean) { this.visible = visible; this.reschedule(); }

  private applyVolumes() {
    if (!this.context) return;
    this.musicGain?.gain.setTargetAtTime(this.musicVolume, this.context.currentTime, 0.12);
    this.effectsGain?.gain.setTargetAtTime(this.effectsVolume, this.context.currentTime, 0.08);
  }

  private tone(midi: number, when: number, duration: number, level: number, output: GainNode) {
    const ctx = this.context;
    if (!ctx) return;
    const voice = ctx.createOscillator();
    const envelope = ctx.createGain();
    voice.type = "triangle";
    voice.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    envelope.gain.setValueAtTime(0, when);
    envelope.gain.linearRampToValueAtTime(level, when + 0.035);
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    voice.connect(envelope);
    envelope.connect(output);
    this.voices.set(voice, output);
    voice.onended = () => { this.voices.delete(voice); voice.disconnect(); envelope.disconnect(); };
    voice.start(when);
    voice.stop(when + duration + 0.03);
  }

  private reschedule() {
    clearInterval(this.timer);
    this.timer = undefined;
    if (!this.context) return;
    if (!this.visible) {
      this.stopVoices();
      return;
    }
    if (!this.musicOn) { this.stopVoices(this.musicGain); return; }
    this.nextBeat = this.context.currentTime + 0.05;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 150);
  }

  private schedule() {
    if (!this.context || !this.musicGain) return;
    // Dorian-flavoured original 32-beat motif: rests leave space for reading.
    const melody = [62, 69, 65, null, 64, 69, 72, null, 67, 74, 69, null, 65, 64, 62, null,
      62, 65, 69, null, 72, 69, 67, null, 64, 67, 69, null, 65, 64, 62, null];
    while (this.nextBeat < this.context.currentTime + 0.3) {
      const note = melody[this.beat % melody.length];
      if (note !== null) this.tone(note, this.nextBeat, 1.65, 0.19, this.musicGain);
      if (this.beat % 8 === 0) {
        const bass = [38, 41, 43, 36][Math.floor(this.beat / 8) % 4];
        this.tone(bass, this.nextBeat, 3.6, 0.11, this.musicGain);
        this.tone(bass + 19, this.nextBeat + 0.04, 3.4, 0.055, this.musicGain);
      }
      this.beat += 1;
      this.nextBeat += 60 / 76;
    }
  }

  discovery() {
    if (!this.context || !this.effectsGain || !this.effectsOn || !this.visible) return;
    [74, 81, 86].forEach((note, i) => this.tone(note, this.context!.currentTime + i * 0.12, 0.8, 0.14, this.effectsGain!));
  }

  private stopVoices(output?: GainNode | null) {
    for (const [voice, bus] of this.voices) {
      if (output && bus !== output) continue;
      try { voice.stop(); } catch { /* already stopped */ }
      this.voices.delete(voice);
    }
  }

  destroy() {
    clearInterval(this.timer);
    this.stopVoices();
    void this.context?.close();
    this.context = null;
  }
}
