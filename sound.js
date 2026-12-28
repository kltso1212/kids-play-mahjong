/**
 * sound.js — Lightweight Web Audio API mahjong tile sound synthesizer (zero external files).
 */
(function (root) {
  'use strict';

  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (!ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTileClick(pitch = 1.0) {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;

    // Short resonant wood/ivory knock
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(160 * pitch, now + 0.048);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.07);

    // Subtle crisp clack overtone
    const click = audio.createOscillator();
    const cGain = audio.createGain();
    click.type = 'sine';
    click.frequency.setValueAtTime(1450 * pitch, now);
    click.frequency.exponentialRampToValueAtTime(680 * pitch, now + 0.02);

    cGain.gain.setValueAtTime(0.07, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

    click.connect(cGain);
    cGain.connect(audio.destination);
    click.start(now);
    click.stop(now + 0.03);
  }

  function playSlide() {
    playTileClick(1.18);
  }

  function playFlip() {
    playTileClick(0.9);
  }

  function playEmptyFill() {
    const audio = ensureContext();
    if (!audio) return;
    playTileClick(1.05);
    const now = audio.currentTime + 0.045;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.setValueAtTime(783.99, now + 0.07);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  function playPlayerFinish() {
    const audio = ensureContext();
    if (!audio) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = audio.currentTime + idx * 0.075;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    });
  }

  function playDrawReveal() {
    const audio = ensureContext();
    if (!audio) return;
    playTileClick(1.3);
    const t = audio.currentTime + 0.05;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.14);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  function setMuted(val) {
    muted = Boolean(val);
  }

  function isMuted() {
    return muted;
  }

  root.MahjongSound = {
    playTileClick,
    playSlide,
    playFlip,
    playEmptyFill,
    playPlayerFinish,
    playDrawReveal,
    setMuted,
    isMuted,
  };
})(typeof window !== 'undefined' ? window : globalThis);
