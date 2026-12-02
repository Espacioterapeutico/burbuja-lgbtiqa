import type { VoiceEffect } from '../types';

export interface VoiceEffectOption {
  id: VoiceEffect;
  label: string;
  emoji: string;
  description: string;
}

export const VOICE_EFFECT_OPTIONS: VoiceEffectOption[] = [
  { id: 'normal', label: 'Original', emoji: '🎙️', description: 'Tu voz natural' },
  { id: 'deep', label: 'Grave', emoji: '🕶️', description: 'Tono bajo y reservado' },
  { id: 'high', label: 'Aguda', emoji: '✨', description: 'Tono alto y ligero' },
  { id: 'robot', label: 'Robot', emoji: '🤖', description: 'Modulación futurista' },
  { id: 'radio', label: 'Radio', emoji: '📻', description: 'Efecto retro con eco' }
];

/**
 * Codifica un AudioBuffer mono a WAV ligero (16-bit PCM)
 */
function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const dataLength = samples.length * 2;
  const arrayBuffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

/**
 * Aplica distorsión de voz real usando Web Audio API OfflineAudioContext
 */
export async function applyVoiceEffect(inputBlob: Blob, effect: VoiceEffect): Promise<Blob> {
  if (effect === 'normal') {
    return inputBlob;
  }

  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return inputBlob;

  try {
    const arrayBuffer = await inputBlob.arrayBuffer();
    const tempCtx = new AudioCtx();
    const decoded = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
    await tempCtx.close();

    // Tasa de muestreo moderada (22050 Hz) para mantener archivos ligeros y rápidos
    const targetSampleRate = 22050;
    const playbackRate = effect === 'deep' ? 0.74 : effect === 'high' ? 1.36 : 1.0;
    const extraTailSeconds = effect === 'radio' ? 0.45 : 0.1;
    const outputLength = Math.ceil((decoded.duration / playbackRate + extraTailSeconds) * targetSampleRate);

    const offlineCtx = new OfflineAudioContext(1, Math.max(targetSampleRate, outputLength), targetSampleRate);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.playbackRate.value = playbackRate;

    if (effect === 'deep') {
      const lowpass = offlineCtx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 1800;

      const bassBoost = offlineCtx.createBiquadFilter();
      bassBoost.type = 'lowshelf';
      bassBoost.frequency.value = 220;
      bassBoost.gain.value = 6;

      source.connect(lowpass);
      lowpass.connect(bassBoost);
      bassBoost.connect(offlineCtx.destination);
    } else if (effect === 'high') {
      const highpass = offlineCtx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 280;

      source.connect(highpass);
      highpass.connect(offlineCtx.destination);
    } else if (effect === 'robot') {
      // Modulación en anillo (Ring Modulator) con oscilador a 65 Hz
      const ringGain = offlineCtx.createGain();
      ringGain.gain.value = 0;

      const osc = offlineCtx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 65;

      const oscGain = offlineCtx.createGain();
      oscGain.gain.value = 0.85;

      osc.connect(oscGain);
      oscGain.connect(ringGain.gain);

      const bandpass = offlineCtx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1100;
      bandpass.Q.value = 1.2;

      source.connect(ringGain);
      ringGain.connect(bandpass);
      bandpass.connect(offlineCtx.destination);

      osc.start(0);
    } else if (effect === 'radio') {
      const bandpass = offlineCtx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1350;
      bandpass.Q.value = 1.8;

      const delay = offlineCtx.createDelay();
      delay.delayTime.value = 0.16;

      const feedback = offlineCtx.createGain();
      feedback.gain.value = 0.35;

      const wetGain = offlineCtx.createGain();
      wetGain.gain.value = 0.45;

      source.connect(bandpass);
      bandpass.connect(offlineCtx.destination);
      bandpass.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wetGain);
      wetGain.connect(offlineCtx.destination);
    } else {
      source.connect(offlineCtx.destination);
    }

    source.start(0);
    const renderedBuffer = await offlineCtx.startRendering();
    return encodeAudioBufferToWav(renderedBuffer);
  } catch (err) {
    console.warn('[voiceEffects] Fallback a audio original:', err);
    return inputBlob;
  }
}
