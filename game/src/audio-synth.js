// Zero-dependency WebAudio procedural sound effects and upbeat coastal
// arcade synth soundtrack for Suncrest Kart GP.

export function createAudioSynth() {
  let ctx = null;
  let masterGain = null;
  let engineOsc = null;
  let engineGain = null;
  let driftNoise = null;
  let driftGain = null;
  let musicTimer = null;
  let muted = false;
  let beatStep = 0;

  function ensureContext() {
    if (muted) return false;
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return true;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.24;
      masterGain.connect(ctx.destination);

      // Continuous kart engine oscillator
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 68;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 380;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(masterGain);
      engineOsc.start();

      // Drift tire squeal oscillator
      driftNoise = ctx.createOscillator();
      driftNoise.type = 'triangle';
      driftNoise.frequency.value = 540;
      driftGain = ctx.createGain();
      driftGain.gain.value = 0.0;
      driftNoise.connect(driftGain);
      driftGain.connect(masterGain);
      driftNoise.start();
      return true;
    } catch {
      return false;
    }
  }

  function playTone(freq, duration, type = 'triangle', volume = 0.25, slideTo = null) {
    if (!ensureContext() || !ctx || !masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function startMusic() {
    if (!ensureContext() || musicTimer !== null) return;
    const melody = [523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 587.33];
    const bass = [130.81, 130.81, 146.83, 164.81, 174.61, 174.61, 196.0, 146.83];
    musicTimer = window.setInterval(() => {
      if (muted || !ctx || ctx.state !== 'running') return;
      const m = melody[beatStep % melody.length];
      const b = bass[beatStep % bass.length];
      playTone(m, 0.14, 'triangle', 0.08);
      if (beatStep % 2 === 0) playTone(b, 0.18, 'square', 0.05);
      beatStep = (beatStep + 1) % 32;
    }, 185);
  }

  function stopMusic() {
    if (musicTimer !== null) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
  }

  return {
    get muted() {
      return muted;
    },
    unlock() {
      ensureContext();
    },
    toggleMute() {
      muted = !muted;
      if (masterGain && ctx) {
        masterGain.gain.setValueAtTime(muted ? 0 : 0.24, ctx.currentTime);
      }
      if (muted) stopMusic();
      return muted;
    },
    startMusic,
    stopMusic,
    updateEngine(speedRatio, drifting, boosting) {
      if (!ctx || !engineOsc || !engineGain || muted) return;
      const now = ctx.currentTime;
      const targetFreq = 64 + speedRatio * 145 + (boosting ? 55 : 0);
      engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.05);
      engineGain.gain.setTargetAtTime(0.11 + speedRatio * 0.11, now, 0.06);
      if (driftGain && driftNoise) {
        driftNoise.frequency.setTargetAtTime(520 + speedRatio * 240, now, 0.05);
        driftGain.gain.setTargetAtTime(drifting ? 0.055 : 0, now, 0.04);
      }
    },
    stopEngine() {
      if (!ctx || !engineGain || !driftGain) return;
      const now = ctx.currentTime;
      engineGain.gain.setTargetAtTime(0, now, 0.08);
      driftGain.gain.setTargetAtTime(0, now, 0.05);
    },
    playCountdownBeep(isGo) {
      playTone(isGo ? 880 : 440, isGo ? 0.38 : 0.18, 'square', 0.22, isGo ? 1175 : null);
    },
    playDriftHop() {
      playTone(220, 0.09, 'triangle', 0.18, 360);
    },
    playDriftTier(tier) {
      playTone(tier >= 2 ? 740 : 540, 0.14, 'sine', 0.2, tier >= 2 ? 1020 : 680);
    },
    playBoost(tier) {
      playTone(260, 0.36, 'sawtooth', 0.22, tier >= 2 ? 840 : 620);
    },
    playOverdrive() {
      playTone(320, 0.48, 'sawtooth', 0.26, 1180);
    },
    playItemPickup() {
      playTone(587, 0.12, 'triangle', 0.22, 880);
    },
    playItemReady() {
      playTone(880, 0.18, 'sine', 0.22, 1318);
    },
    playItemLaunch(kind) {
      playTone(kind === 'seeker' ? 680 : 280, 0.22, 'square', 0.2, kind === 'seeker' ? 320 : 140);
    },
    playShieldActivate() {
      playTone(420, 0.28, 'sine', 0.22, 920);
    },
    playShieldBlock() {
      playTone(960, 0.22, 'triangle', 0.25, 420);
    },
    playSpinHit() {
      playTone(520, 0.42, 'sawtooth', 0.26, 110);
    },
    playShortcut() {
      playTone(659, 0.12, 'triangle', 0.22, 988);
      setTimeout(() => playTone(988, 0.2, 'triangle', 0.22, 1318), 90);
    },
    playBump() {
      playTone(130, 0.09, 'square', 0.14, 70);
    },
    playLapChime(isFinal) {
      playTone(isFinal ? 784 : 587, 0.16, 'triangle', 0.24, isFinal ? 1175 : 880);
    },
    playFinishFanfare(won) {
      const notes = won ? [523, 659, 784, 1046] : [440, 523, 659];
      notes.forEach((n, idx) => {
        setTimeout(() => playTone(n, 0.24, 'triangle', 0.26), idx * 110);
      });
    },
  };
}
