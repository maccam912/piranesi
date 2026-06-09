/**
 * Atmosphere through the ears: ambient music, a synthesized surf bed that
 * swells with the tide (filtered noise — no asset needed), random echoing
 * drips on the lower levels, and distance-paced footsteps that turn into
 * wading splashes when you're in the water.
 */

import { Theme } from "./gen/types";

const BASE = "assets/audio/";

async function fetchBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer> {
  const res = await fetch(url);
  const data = await res.arrayBuffer();
  return ctx.decodeAudioData(data);
}

export interface HouseAudio {
  /** Call once, after a user gesture. */
  start(): Promise<void>;
  /** dt in seconds; theme is where the listener is; depth = water depth at feet (m). */
  update(dt: number, theme: Theme, depth: number, tidePhase: number): void;
  /** Notify that the player has accumulated stride distance; plays steps. */
  stride(meters: number, wading: boolean): void;
}

export function createAudio(): HouseAudio {
  let ctx: AudioContext | null = null;
  let surfGain: GainNode | null = null;
  let started = false;

  let footsteps: AudioBuffer[] = [];
  let wades: AudioBuffer[] = [];
  let drips: AudioBuffer[] = [];
  let strideTotal = 0;
  let dripTimer = 4;
  let surfTarget = 0;

  const play = (buf: AudioBuffer, vol: number, rate = 1, pan = 0) => {
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(g).connect(p).connect(ctx.destination);
    src.start();
  };

  return {
    async start() {
      if (started) return;
      started = true;
      ctx = new AudioContext();

      // ambient music, quiet and looping
      try {
        const music = await fetchBuffer(ctx, BASE + "ambient.ogg");
        const src = ctx.createBufferSource();
        src.buffer = music;
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = 0.16;
        src.connect(g).connect(ctx.destination);
        src.start();
      } catch { /* music is optional */ }

      // surf bed: looping noise -> lowpass -> slow swell LFO
      const len = ctx.sampleRate * 4;
      const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        // pinkish noise via leaky integrator
        last = last * 0.96 + (Math.random() * 2 - 1) * 0.04;
        ch[i] = last * 6;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      noise.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 320;
      lp.Q.value = 0.4;
      surfGain = ctx.createGain();
      surfGain.gain.value = 0;
      const swell = ctx.createOscillator();
      swell.frequency.value = 0.09;
      const swellGain = ctx.createGain();
      swellGain.gain.value = 0.4;
      const swellOffset = ctx.createConstantSource();
      swellOffset.offset.value = 0.7;
      const swellSum = ctx.createGain();
      swell.connect(swellGain).connect(swellSum.gain);
      swellOffset.connect(swellSum.gain);
      noise.connect(lp).connect(swellSum).connect(surfGain).connect(ctx.destination);
      noise.start(); swell.start(); swellOffset.start();

      footsteps = await Promise.all(
        ["footstep00", "footstep01", "footstep02", "footstep03", "footstep04"]
          .map((f) => fetchBuffer(ctx!, `${BASE}${f}.ogg`))
      );
      wades = await Promise.all(["wade1", "wade2"].map((f) => fetchBuffer(ctx!, `${BASE}${f}.ogg`)));
      drips = await Promise.all(["drip1", "drip2", "drip3", "drip4"].map((f) => fetchBuffer(ctx!, `${BASE}${f}.ogg`)));
    },

    update(dt: number, theme: Theme, depth: number, tidePhase: number) {
      if (!ctx || !surfGain) return;
      // surf loudest in the drowned halls, swelling with the tide
      const themeVol: Record<Theme, number> = { drowned: 0.5, statues: 0.14, aviary: 0.04, clouds: 0.02 };
      surfTarget = themeVol[theme] * (0.75 + 0.25 * Math.sin(tidePhase));
      const g = surfGain.gain;
      g.value += (surfTarget - g.value) * Math.min(1, dt * 2);

      // echoing drips below
      if (theme === "drowned" || theme === "statues") {
        dripTimer -= dt;
        if (dripTimer <= 0 && drips.length) {
          dripTimer = 1.5 + Math.random() * 7;
          play(drips[(Math.random() * drips.length) | 0],
            0.12 + Math.random() * 0.25,
            0.85 + Math.random() * 0.4,
            Math.random() * 1.6 - 0.8);
        }
      }
      void depth;
    },

    stride(meters: number, wading: boolean) {
      strideTotal += meters;
      if (strideTotal < 2.1) return;
      strideTotal = 0;
      if (wading && wades.length) {
        play(wades[(Math.random() * wades.length) | 0], 0.4, 0.9 + Math.random() * 0.25);
      } else if (footsteps.length) {
        play(footsteps[(Math.random() * footsteps.length) | 0], 0.22, 0.92 + Math.random() * 0.16);
      }
    },
  };
}
