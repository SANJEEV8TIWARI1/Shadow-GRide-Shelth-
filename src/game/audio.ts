/**
 * Procedural Foley & Tactical Audio Engine (Web Audio API, zero external assets).
 * Uses filtered noise bursts, low-end heel thuds, metallic transients, and stereo panning
 * so footsteps, decoys, smoke canisters, and radio chatter feel physically grounded.
 */
class SoundFX {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  unlock(): void {
    this.getContext();
  }

  playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.05
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    outNode: AudioNode,
    centerFreq: number,
    q: number,
    duration: number,
    gainVal: number
  ): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(outNode);
    src.start(now, Math.random() * 0.25, duration);
  }

  // Concrete boot tap: subtle heel thud + gritty sole scuff noise
  footstep(sprint: boolean): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startF = (sprint ? 118 : 88) + Math.random() * 14;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.06);
    gain.gain.setValueAtTime(sprint ? 0.065 : 0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.068);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.072);

    this.playFilteredNoise(
      ctx,
      ctx.destination,
      (sprint ? 1600 : 1200) + Math.random() * 350,
      1.6,
      sprint ? 0.055 : 0.04,
      sprint ? 0.048 : 0.022
    );
  }

  private ensureListenerOrientation(ctx: AudioContext): void {
    const listener = ctx.listener;
    if (!listener) return;
    const now = ctx.currentTime;
    // Screen-aligned top-down orientation: +X is right ear, -Z is ahead/up, +Y is out of screen
    if (listener.positionX && listener.forwardZ && listener.upY) {
      listener.positionX.setValueAtTime(0, now);
      listener.positionY.setValueAtTime(0, now);
      listener.positionZ.setValueAtTime(0, now);
      listener.forwardX.setValueAtTime(0, now);
      listener.forwardY.setValueAtTime(0, now);
      listener.forwardZ.setValueAtTime(-1, now);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    } else if (typeof listener.setOrientation === 'function') {
      listener.setPosition?.(0, 0, 0);
      listener.setOrientation(0, 0, -1, 0, 1, 0);
    }
  }

  /**
   * 3D directional & occluded boot footsteps for patrolling, suspicious, searching, or chasing guards.
   * dx/dy are guard offset relative to player in grid cells.
   * Uses HRTF PannerNode (+ air absorption & wall-occlusion low-pass filter) with StereoPannerNode fallback.
   */
  guardFootstep3D(
    dx: number,
    dy: number,
    options: {
      mode?: 'patrol' | 'return' | 'suspicious' | 'search' | 'chase';
      intensity?: number;
      foot?: 'left' | 'right';
      occluded?: boolean;
    } = {}
  ): void {
    const mode = options.mode ?? 'search';
    const intensity = Math.max(0.25, Math.min(1, options.intensity ?? 0.8));
    const foot = options.foot ?? 'left';
    const occluded = Boolean(options.occluded);

    // Audible hearing radius scales slightly with guard urgency (calm patrol is quieter/closer)
    const maxRange =
      mode === 'chase'
        ? 18
        : mode === 'search'
        ? 15.5
        : mode === 'suspicious'
        ? 13.5
        : 11.5;

    const dist = Math.hypot(dx, dy);
    if (dist > maxRange) return;

    const ctx = this.getContext();
    if (!ctx) return;

    const normalizedDist = Math.min(1, dist / maxRange);
    const distanceGain = Math.pow(Math.max(0, 1 - normalizedDist), 1.45);
    const occlusionAtten = occluded ? 0.52 : 1.0;
    const baseLevel =
      mode === 'chase'
        ? 0.088
        : mode === 'search'
        ? 0.068
        : mode === 'suspicious'
        ? 0.052
        : 0.036;

    const masterVol = baseLevel * (0.6 + 0.4 * intensity) * distanceGain * occlusionAtten;
    if (masterVol < 0.0018) return;

    const now = ctx.currentTime;
    this.ensureListenerOrientation(ctx);

    // Low-pass filter simulates both air absorption over distance and concrete wall muffling
    const wallFilter = ctx.createBiquadFilter();
    wallFilter.type = 'lowpass';
    const openCutoff = Math.max(1050, 3900 - normalizedDist * 2400);
    const cutoff = occluded ? Math.min(620, openCutoff * 0.28) : openCutoff;
    wallFilter.frequency.setValueAtTime(cutoff, now);
    wallFilter.Q.setValueAtTime(occluded ? 0.5 : 0.75, now);

    // Slight stereo/vertical offset between left & right boot for natural human pacing
    const footOffset = foot === 'left' ? -0.14 : 0.14;
    let spatialNode: AudioNode;

    if (typeof ctx.createPanner === 'function') {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'linear';
      panner.refDistance = 1;
      panner.maxDistance = maxRange;
      panner.rolloffFactor = 0; // We apply our tuned custom falloff curve via masterVol
      const px = dx + footOffset;
      const pz = dy;
      if (panner.positionX) {
        panner.positionX.setValueAtTime(px, now);
        panner.positionY.setValueAtTime(-0.15, now);
        panner.positionZ.setValueAtTime(pz, now);
      } else if (typeof panner.setPosition === 'function') {
        panner.setPosition(px, -0.15, pz);
      }
      wallFilter.connect(panner);
      panner.connect(ctx.destination);
      spatialNode = panner;
    } else if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      const pan = Math.max(-1, Math.min(1, (dx + footOffset) / 6.8));
      panner.pan.setValueAtTime(pan, now);
      wallFilter.connect(panner);
      panner.connect(ctx.destination);
      spatialNode = panner;
    } else {
      wallFilter.connect(ctx.destination);
      spatialNode = wallFilter;
    }

    // Subtle pitch offset per boot (left heel slightly heavier, right toe slightly brighter)
    const footPitchShift = foot === 'left' ? -4 : 5;
    const modePitch =
      mode === 'chase' ? 102 : mode === 'search' ? 86 : mode === 'suspicious' ? 80 : 72;

    // 1. Low concrete heel impact
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = 'triangle';
    const thudDur = mode === 'chase' ? 0.068 : mode === 'patrol' || mode === 'return' ? 0.078 : 0.092;
    thudOsc.frequency.setValueAtTime(modePitch + footPitchShift + Math.random() * 8, now);
    thudOsc.frequency.exponentialRampToValueAtTime(36, now + thudDur);
    thudGain.gain.setValueAtTime(masterVol, now);
    thudGain.gain.exponentialRampToValueAtTime(0.0007, now + thudDur + 0.012);
    thudOsc.connect(thudGain);
    thudGain.connect(wallFilter);
    thudOsc.start(now);
    thudOsc.stop(now + thudDur + 0.018);

    // 2. Concrete grit sole scuff for sharp directional localization
    const gritSrc = ctx.createBufferSource();
    gritSrc.buffer = this.getNoiseBuffer(ctx);
    const gritBand = ctx.createBiquadFilter();
    gritBand.type = 'bandpass';
    const gritCenter =
      (mode === 'chase' ? 1550 : mode === 'search' ? 1200 : mode === 'suspicious' ? 1080 : 940) +
      footPitchShift * 14 +
      Math.random() * 240;
    gritBand.frequency.setValueAtTime(gritCenter, now);
    gritBand.Q.setValueAtTime(mode === 'chase' ? 1.4 : 1.9, now);

    const gritDur = mode === 'chase' ? 0.06 : mode === 'patrol' || mode === 'return' ? 0.042 : 0.056;
    const gritVol = masterVol * (mode === 'patrol' || mode === 'return' ? 0.5 : 0.72);
    const gritGain = ctx.createGain();
    gritGain.gain.setValueAtTime(gritVol, now);
    gritGain.gain.exponentialRampToValueAtTime(0.0006, now + gritDur);

    gritSrc.connect(gritBand);
    gritBand.connect(gritGain);
    gritGain.connect(wallFilter);
    gritSrc.start(now, Math.random() * 0.25, gritDur);

    // Cleanup per-step spatial nodes once tail ends to prevent mobile memory growth
    thudOsc.onended = () => {
      try {
        thudOsc.disconnect();
        thudGain.disconnect();
        gritSrc.disconnect();
        gritBand.disconnect();
        gritGain.disconnect();
        wallFilter.disconnect();
        if (spatialNode !== wallFilter) spatialNode.disconnect();
      } catch {
        // Already disconnected
      }
    };
  }

  /**
   * Backward-compatible helper delegating to 3D positional guard footsteps.
   */
  guardSearchStep(dx: number, dy: number): void {
    this.guardFootstep3D(dx, dy, { mode: 'search', intensity: 0.85, foot: 'left' });
  }

  decoyThrow(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playFilteredNoise(ctx, ctx.destination, 2200, 2.2, 0.06, 0.025);
  }

  // Realistic metallic lure bouncing on concrete
  decoy(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(1480, 0.055, 'triangle', 0.042);
    setTimeout(() => this.playTone(1920, 0.045, 'sine', 0.028), 18);
    setTimeout(() => this.playTone(1240, 0.06, 'triangle', 0.028), 95);
    this.playFilteredNoise(ctx, ctx.destination, 2800, 3.0, 0.06, 0.032);
  }

  // Pressurized smoke canister pop + sustained filtered hiss
  smoke(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(130, 0.06, 'triangle', 0.05);
    this.playFilteredNoise(ctx, ctx.destination, 1150, 0.9, 0.42, 0.11);
  }

  // Tactical hardware latch & drive confirmation tone
  intelPickup(count: number): void {
    const base = 440 + count * 65;
    this.playTone(base, 0.075, 'triangle', 0.055);
    setTimeout(() => this.playTone(base * 1.5, 0.11, 'sine', 0.05), 68);
  }

  suspicious(): void {
    this.playTone(290, 0.12, 'triangle', 0.045);
    setTimeout(() => this.playTone(345, 0.12, 'triangle', 0.04), 85);
  }

  alertChase(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playTone(220, 0.14, 'sawtooth', 0.052);
    setTimeout(() => this.playTone(311, 0.18, 'sawtooth', 0.048), 80);
    this.playFilteredNoise(ctx, ctx.destination, 900, 1.5, 0.12, 0.03);
  }

  // Muffled walkie-talkie squelch chirp
  radioChirp(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playFilteredNoise(ctx, ctx.destination, 1850, 3.5, 0.055, 0.035);
    setTimeout(() => this.playTone(1420, 0.045, 'square', 0.018), 30);
    setTimeout(() => this.playFilteredNoise(ctx, ctx.destination, 2100, 4.0, 0.04, 0.024), 80);
  }

  escaped(): void {
    this.playTone(392.0, 0.12, 'triangle', 0.06);
    setTimeout(() => this.playTone(493.88, 0.13, 'triangle', 0.06), 115);
    setTimeout(() => this.playTone(587.33, 0.24, 'sine', 0.065), 230);
  }

  caught(): void {
    this.playTone(165, 0.18, 'sawtooth', 0.065);
    setTimeout(() => this.playTone(110, 0.3, 'sawtooth', 0.06), 130);
  }

  chaosAlert(isHazard = false): void {
    if (isHazard) {
      this.playTone(520, 0.08, 'square', 0.034);
      setTimeout(() => this.playTone(380, 0.11, 'square', 0.03), 75);
    } else {
      const ctx = this.getContext();
      if (ctx) this.playFilteredNoise(ctx, ctx.destination, 650, 1.2, 0.18, 0.045);
      this.playTone(190, 0.14, 'triangle', 0.042);
    }
  }
}

export const soundFX = new SoundFX();
