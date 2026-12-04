/**
 * Comprime videos pesados en el navegador manteniendo buena calidad (máx 720p, ~1.5 Mbps)
 * para que clips de 20-45s grabados en teléfonos modernos suban rápido y ocupen poco espacio.
 */
export async function compressVideoFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<File> {
  // Si pesa <= 45 MB subir original directo para conservar 30/60fps fluidos y audio intacto
  if (file.size <= 45 * 1024 * 1024) {
    return file;
  }

  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return file;
  }

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.src = objectUrl;
    video.playsInline = true;
    video.muted = true;
    video.preload = 'auto';

    let finished = false;
    const cleanup = () => {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {}
      URL.revokeObjectURL(objectUrl);
    };

    const failFallback = () => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve(file);
    };

    video.onerror = failFallback;

    video.onloadedmetadata = async () => {
      try {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 25;
        const maxDuration = Math.min(duration, 45);

        const srcW = video.videoWidth || 720;
        const srcH = video.videoHeight || 1280;
        const maxDim = 720;
        const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
        const targetW = Math.max(2, Math.round((srcW * scale) / 2) * 2);
        const targetH = Math.max(2, Math.round((srcH * scale) / 2) * 2);

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return failFallback();

        const canvasStream = canvas.captureStream(30);
        const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

        // Intentar preservar pista de audio del video original si el navegador soporta captureStream en <video>
        try {
          const anyVideo = video as HTMLVideoElement & {
            captureStream?: () => MediaStream;
            mozCaptureStream?: () => MediaStream;
          };
          const mediaStream = anyVideo.captureStream?.() || anyVideo.mozCaptureStream?.();
          if (mediaStream) {
            mediaStream.getAudioTracks().forEach((t) => tracks.push(t));
          }
        } catch {}

        const combinedStream = new MediaStream(tracks);
        const mimeTypes = [
          'video/mp4',
          'video/webm;codecs=vp8,opus',
          'video/webm',
          'video/webm;codecs=vp9,opus',
        ];
        const mimeType = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) || '';

        const recorder = new MediaRecorder(combinedStream, {
          ...(mimeType ? { mimeType } : {}),
          videoBitsPerSecond: 2_500_000,
          audioBitsPerSecond: 128_000,
        });

        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        recorder.onstop = () => {
          if (finished) return;
          finished = true;
          cleanup();
          const outBlob = new Blob(chunks, { type: mimeType || 'video/webm' });
          // Solo usar el comprimido si realmente quedó más liviano y no vacío
          if (outBlob.size > 10_000 && outBlob.size < file.size) {
            const ext = (mimeType || '').includes('mp4') ? 'mp4' : 'webm';
            const baseName = file.name.replace(/\.[^.]+$/, '');
            const compressedFile = new File([outBlob], `${baseName}_compressed.${ext}`, {
              type: outBlob.type,
            });
            onProgress?.(100);
            resolve(compressedFile);
          } else {
            resolve(file);
          }
        };

        recorder.onerror = failFallback;

        let rafId = 0;
        const drawFrame = () => {
          if (finished || video.paused || video.ended) return;
          ctx.drawImage(video, 0, 0, targetW, targetH);
          const pct = Math.min(99, Math.round((video.currentTime / maxDuration) * 100));
          onProgress?.(pct);
          if (video.currentTime >= maxDuration) {
            video.pause();
            if (recorder.state !== 'inactive') recorder.stop();
            return;
          }
          rafId = requestAnimationFrame(drawFrame);
        };

        video.onended = () => {
          cancelAnimationFrame(rafId);
          if (recorder.state !== 'inactive') recorder.stop();
        };

        recorder.start(250);
        await video.play();
        drawFrame();
      } catch {
        failFallback();
      }
    };
  });
}
