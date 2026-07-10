type AudioLayers = {
  master: GainNode;
  wind: GainNode;
  water: GainNode;
};

export class HouseAudio {
  private context: AudioContext | null = null;
  private layers: AudioLayers | null = null;
  private enabled = true;
  private started = false;
  private nextStep = 0;
  private dripTimer: number | null = null;

  async start(): Promise<void> {
    if (this.started) {
      if (this.context?.state === "suspended") await this.context.resume();
      return;
    }

    const AudioContextClass = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    const context = new AudioContextClass();
    const master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);

    const wind = context.createGain();
    wind.gain.value = 0.13;
    wind.connect(master);

    const water = context.createGain();
    water.gain.value = 0.16;
    water.connect(master);

    this.context = context;
    this.layers = { master, wind, water };
    this.createWind(context, wind);
    this.createWater(context, water);
    this.createHouseTone(context, master);
    this.scheduleDrip();
    master.gain.linearRampToValueAtTime(0.72, context.currentTime + 3.5);
    this.started = true;
  }

  private noiseBuffer(context: AudioContext, seconds: number, brown = false): AudioBuffer {
    const size = Math.floor(context.sampleRate * seconds);
    const buffer = context.createBuffer(2, size, context.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      let last = 0;
      for (let index = 0; index < size; index += 1) {
        const white = Math.random() * 2 - 1;
        if (brown) {
          last = (last + 0.018 * white) / 1.018;
          data[index] = last * 3.2;
        } else {
          data[index] = white;
        }
      }
    }
    return buffer;
  }

  private createWind(context: AudioContext, output: AudioNode): void {
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer(context, 5);
    source.loop = true;
    const bandpass = context.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.value = 310;
    bandpass.Q.value = 0.45;
    const motion = context.createOscillator();
    const motionDepth = context.createGain();
    motion.frequency.value = 0.071;
    motionDepth.gain.value = 150;
    motion.connect(motionDepth).connect(bandpass.frequency);
    source.connect(bandpass).connect(output);
    source.start();
    motion.start();
  }

  private createWater(context: AudioContext, output: AudioNode): void {
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer(context, 7, true);
    source.loop = true;
    const lowpass = context.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 430;
    lowpass.Q.value = 0.7;
    source.connect(lowpass).connect(output);
    source.start();
  }

  private createHouseTone(context: AudioContext, output: AudioNode): void {
    const drone = context.createGain();
    drone.gain.value = 0.018;
    drone.connect(output);
    [43.65, 65.41, 98].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = index === 0 ? "sine" : "triangle";
      oscillator.frequency.value = frequency;
      oscillator.detune.value = index * 3.5;
      gain.gain.value = 1 / (index + 1.4);
      oscillator.connect(gain).connect(drone);
      oscillator.start();
    });
  }

  private scheduleDrip(): void {
    if (!this.context || !this.layers) return;
    this.dripTimer = window.setTimeout(() => {
      this.playDrip();
      this.scheduleDrip();
    }, 2600 + Math.random() * 6800);
  }

  private playDrip(): void {
    if (!this.context || !this.layers || !this.enabled) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(680 + Math.random() * 520, now);
    oscillator.frequency.exponentialRampToValueAtTime(240, now + 0.16);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    pan.pan.value = Math.random() * 1.8 - 0.9;
    oscillator.connect(gain).connect(pan).connect(this.layers.master);
    oscillator.start(now);
    oscillator.stop(now + 0.4);
  }

  footstep(speed: number): void {
    if (!this.context || !this.layers || !this.enabled || speed < 0.015) return;
    const nowMs = performance.now();
    if (nowMs < this.nextStep) return;
    this.nextStep = nowMs + Math.max(300, 500 - speed * 2400);

    const now = this.context.currentTime;
    const source = this.context.createBufferSource();
    source.buffer = this.noiseBuffer(this.context, 0.09);
    const filter = this.context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 220 + Math.random() * 90;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    source.connect(filter).connect(gain).connect(this.layers.master);
    source.start();
  }

  setTide(amount: number): void {
    if (!this.context || !this.layers) return;
    const now = this.context.currentTime;
    this.layers.water.gain.setTargetAtTime(0.1 + amount * 0.16, now, 0.8);
    this.layers.wind.gain.setTargetAtTime(0.16 - amount * 0.06, now, 1.2);
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.context && this.layers) {
      const target = this.enabled ? 0.72 : 0;
      this.layers.master.gain.setTargetAtTime(target, this.context.currentTime, 0.08);
    }
    return this.enabled;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  dispose(): void {
    if (this.dripTimer !== null) window.clearTimeout(this.dripTimer);
    void this.context?.close();
  }
}
