import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Camera,
  Video,
  Mic,
  Type,
  BarChart2,
  Upload,
  SwitchCamera,
  Sparkles,
  Send,
  Loader2,
  Music,
  Search,
  Play,
  Pause,
  Square,
  RotateCcw,
  EyeOff,
  Scissors,
  Plus,
  Trash2,
  Image as ImageIcon,
  Wand2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import type { PostType, VoiceEffect } from '../types';
import { storageService } from '../services/storageService';
import { applyVoiceEffect, VOICE_EFFECT_OPTIONS } from '../utils/voiceEffects';
import { mediaContentService, type MusicSearchResult } from '../services/mediaContentService';
import { useBackHandler } from '../utils/navigationManager';

export interface MediaStudioPayload {
  type: PostType;
  mediaUrl?: string;
  videoUrl?: string;
  audioUrl?: string;
  audioDurationSeconds?: number;
  audioEffect?: VoiceEffect;
  title?: string;
  content: string;
  postBg?: string;
  textColor?: string;
  textFont?: string;
  filterCss?: string;
  trimStart?: number;
  trimEnd?: number;
  overlayText?: string;
  overlayImageUrl?: string;
  musicTrack?: string;
  musicPreviewUrl?: string;
  isSensitive?: boolean;
  pollQuestion?: string;
  pollOptions?: { id: string; text: string; votes: number }[];
  isOfficialStory?: boolean;
}

interface MediaStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  target: 'community' | 'story';
  initialMode?: PostType;
  communityName?: string;
  isAdmin?: boolean;
  defaultIsOfficial?: boolean;
  onPublish: (payload: MediaStudioPayload) => Promise<void> | void;
}

const IMAGE_FILTERS = [
  { id: 'none', label: 'Normal', css: 'none' },
  { id: 'bw', label: 'B&N', css: 'grayscale(100%) contrast(1.15)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(45%) contrast(1.05) brightness(0.95)' },
  { id: 'vibrant', label: 'Vibrante', css: 'saturate(1.75) contrast(1.08)' },
  { id: 'neon', label: 'Neón', css: 'saturate(1.9) hue-rotate(15deg) contrast(1.15)' },
  { id: 'warm', label: 'Cálido', css: 'sepia(25%) saturate(1.3) brightness(1.05)' },
  { id: 'cool', label: 'Frío', css: 'hue-rotate(185deg) saturate(1.15) brightness(1.02)' },
  { id: 'soft', label: 'Suave', css: 'brightness(1.08) contrast(0.92) saturate(1.15)' }
];

const BG_PRESETS = [
  { id: 'pride', label: 'Pride 🏳️‍🌈', bg: 'linear-gradient(135deg, #e11d48 0%, #f97316 20%, #eab308 40%, #10b981 60%, #3b82f6 80%, #9333ea 100%)' },
  { id: 'trans', label: 'Trans 🏳️‍⚧️', bg: 'linear-gradient(135deg, #38bdf8 0%, #f472b6 50%, #f8fafc 100%)' },
  { id: 'bi', label: 'Bi 💜', bg: 'linear-gradient(135deg, #db2777 0%, #9333ea 50%, #2563eb 100%)' },
  { id: 'pan', label: 'Pan 💛', bg: 'linear-gradient(135deg, #ec4899 0%, #facc15 50%, #06b6d4 100%)' },
  { id: 'lesbian', label: 'Lesbiana 🧡', bg: 'linear-gradient(135deg, #ea580c 0%, #fb923c 35%, #f8fafc 60%, #ec4899 100%)' },
  { id: 'nb', label: 'No Binario 🖤', bg: 'linear-gradient(135deg, #facc15 0%, #f8fafc 35%, #9333ea 70%, #0f172a 100%)' },
  { id: 'bubble', label: 'Burbuja 🫧', bg: 'linear-gradient(135deg, #be185d 0%, #7e22ce 50%, #0e7490 100%)' },
  { id: 'midnight', label: 'Noche', bg: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #312e81 100%)' },
  { id: 'emerald', label: 'Esmeralda', bg: 'linear-gradient(135deg, #065f46 0%, #0d9488 100%)' },
  { id: 'solid-black', label: 'Negro', bg: '#09090b' },
  { id: 'solid-pink', label: 'Fucsia', bg: '#db2777' },
  { id: 'solid-white', label: 'Blanco', bg: '#f8fafc' }
];

const TEXT_COLORS = ['#ffffff', '#0f172a', '#fde047', '#f472b6', '#38bdf8', '#34d399', '#fb923c'];

const FONT_PRESETS = [
  { id: 'font-sans font-extrabold', label: 'Moderna' },
  { id: 'font-serif font-bold italic', label: 'Editorial' },
  { id: 'font-mono font-bold', label: 'Retro' },
  { id: 'font-black tracking-wide uppercase', label: 'Impacto' }
];

const PRIDE_STICKERS = ['🏳️‍🌈', '🏳️‍⚧️', '🫧', '💖', '✨', '🔥', '🫂', '🌈', '👑', '⚡'];

interface BlurStroke {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  r: number; // normalized radius
}

interface PlacedSticker {
  id: string;
  emoji: string;
  x: number; // 0..1
  y: number; // 0..1
}

export const MediaStudioModal: React.FC<MediaStudioModalProps> = ({
  isOpen,
  onClose,
  target,
  initialMode = 'image',
  communityName,
  isAdmin = false,
  defaultIsOfficial = false,
  onPublish
}) => {
  const [mode, setMode] = useState<PostType>(initialMode);
  const [caption, setCaption] = useState('');
  const [isSensitive, setIsSensitive] = useState(false);
  const [isOfficialStory, setIsOfficialStory] = useState(defaultIsOfficial);
  const [isPublishing, setIsPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // --- CAMERA / LIVE CAPTURE STATE ---
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [videoRecordSeconds, setVideoRecordSeconds] = useState(0);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const videoTimerRef = useRef<any>(null);

  // --- PHOTO EDITOR STATE ---
  const [rawImageUrl, setRawImageUrl] = useState<string | null>(null);
  const [selectedFilter, setSelectedFilter] = useState(IMAGE_FILTERS[0]);
  const [photoOverlayText, setPhotoOverlayText] = useState('');
  const [photoTextColor, setPhotoTextColor] = useState('#ffffff');
  const [photoTextPos, setPhotoTextPos] = useState({ x: 0.5, y: 0.8 });
  const [stickers, setStickers] = useState<PlacedSticker[]>([]);
  const [isBlurBrushActive, setIsBlurBrushActive] = useState(false);
  const [blurStrokes, setBlurStrokes] = useState<BlurStroke[]>([]);
  const [isDrawingBlur, setIsDrawingBlur] = useState(false);
  const photoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // --- VIDEO EDITOR STATE ---
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(30);
  const [videoOverlayText, setVideoOverlayText] = useState('');
  const [videoOverlayImageFile, setVideoOverlayImageFile] = useState<File | null>(null);
  const [videoOverlayImagePreview, setVideoOverlayImagePreview] = useState<string | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const videoOverlayImgInputRef = useRef<HTMLInputElement | null>(null);

  // --- MUSIC STATE (Video / Photo) ---
  const [showMusicPanel, setShowMusicPanel] = useState(false);
  const [musicQuery, setMusicQuery] = useState('');
  const [musicResults, setMusicResults] = useState<MusicSearchResult[]>([]);
  const [isSearchingMusic, setIsSearchingMusic] = useState(false);
  const [selectedMusicTrack, setSelectedMusicTrack] = useState<string>('');
  const [selectedMusicUrl, setSelectedMusicUrl] = useState<string>('');
  const [localMusicFile, setLocalMusicFile] = useState<File | null>(null);
  const [playingPreviewUrl, setPlayingPreviewUrl] = useState<string | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const localMusicInputRef = useRef<HTMLInputElement | null>(null);

  // --- AUDIO RECORDER + VOICE DISTORTION STATE ---
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [audioRecordSeconds, setAudioRecordSeconds] = useState(0);
  const [rawAudioBlob, setRawAudioBlob] = useState<Blob | null>(null);
  const [processedAudioBlob, setProcessedAudioBlob] = useState<Blob | null>(null);
  const [processedAudioUrl, setProcessedAudioUrl] = useState<string | null>(null);
  const [selectedVoiceEffect, setSelectedVoiceEffect] = useState<VoiceEffect>('normal');
  const [isProcessingVoice, setIsProcessingVoice] = useState(false);
  const [audioBg, setAudioBg] = useState(BG_PRESETS[6].bg);
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioTimerRef = useRef<any>(null);

  // --- TEXT POST STATE ---
  const [textBody, setTextBody] = useState('');
  const [textBg, setTextBg] = useState(BG_PRESETS[0].bg);
  const [textColor, setTextColor] = useState('#ffffff');
  const [textFont, setTextFont] = useState(FONT_PRESETS[0].id);

  // --- POLL POST STATE ---
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollBg, setPollBg] = useState(BG_PRESETS[6].bg);

  // Back button handler
  useBackHandler('media-studio-modal', isOpen, () => {
    stopAllStreams();
    onClose();
  }, 35);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setIsOfficialStory(defaultIsOfficial);
      setErrorMsg(null);
    } else {
      stopAllStreams();
    }
  }, [isOpen, initialMode, defaultIsOfficial]);

  const stopAllStreams = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach(t => t.stop());
      cameraStreamRef.current = null;
    }
    setIsCameraOpen(false);
    setIsRecordingVideo(false);
    if (videoTimerRef.current) clearInterval(videoTimerRef.current);
    if (audioTimerRef.current) clearInterval(audioTimerRef.current);
    if (musicAudioRef.current) {
      musicAudioRef.current.pause();
      setPlayingPreviewUrl(null);
    }
  };

  // --- LIVE CAMERA ---
  const startCamera = async (desiredFacing: 'user' | 'environment' = facingMode) => {
    setErrorMsg(null);
    stopAllStreams();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: desiredFacing },
        audio: mode === 'video'
      });
      cameraStreamRef.current = stream;
      setFacingMode(desiredFacing);
      setIsCameraOpen(true);
      setTimeout(() => {
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          cameraVideoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setErrorMsg('No pudimos acceder a la cámara. Revisa los permisos o sube un archivo de tu galería.');
    }
  };

  const handleCapturePhotoFromCamera = () => {
    const videoEl = cameraVideoRef.current;
    if (!videoEl) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth || 720;
    canvas.height = videoEl.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/webp', 0.9);
    stopAllStreams();
    loadImageIntoEditor(dataUrl);
  };

  const handleStartVideoRecording = () => {
    if (!cameraStreamRef.current) return;
    videoChunksRef.current = [];
    setVideoRecordSeconds(0);
    try {
      const recorder = new MediaRecorder(cameraStreamRef.current);
      videoRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) videoChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(videoChunksRef.current, { type: 'video/webm' });
        const file = new File([blob], `burbuja-video-${Date.now()}.webm`, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setVideoFile(file);
        setVideoPreviewUrl(url);
        stopAllStreams();
      };
      recorder.start();
      setIsRecordingVideo(true);
      videoTimerRef.current = setInterval(() => {
        setVideoRecordSeconds(prev => {
          if (prev >= 44) {
            recorder.stop();
            clearInterval(videoTimerRef.current);
            return 45;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setErrorMsg('Tu navegador no soporta grabación directa de video. Puedes subir un video desde tu galería.');
    }
  };

  const handleStopVideoRecording = () => {
    if (videoRecorderRef.current && isRecordingVideo) {
      videoRecorderRef.current.stop();
      clearInterval(videoTimerRef.current);
      setIsRecordingVideo(false);
    }
  };

  // --- PHOTO CANVAS EDITOR ---
  const loadImageIntoEditor = (src: string) => {
    setRawImageUrl(src);
    setBlurStrokes([]);
    setStickers([]);
    setPhotoOverlayText('');
    setSelectedFilter(IMAGE_FILTERS[0]);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImageRef.current = img;
      renderPhotoCanvas();
    };
    img.src = src;
  };

  const handleSelectPhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === 'string') {
        loadImageIntoEditor(ev.target.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const renderPhotoCanvas = () => {
    const canvas = photoCanvasRef.current;
    const img = loadedImageRef.current;
    if (!canvas || !img) return;

    const maxDim = 900;
    let w = img.naturalWidth || 720;
    let h = img.naturalHeight || 900;
    if (w > maxDim || h > maxDim) {
      if (w > h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.filter = selectedFilter.css;
    ctx.drawImage(img, 0, 0, w, h);
    ctx.restore();

    // Pincel de privacidad (pixelado/blur sobre zonas marcadas)
    if (blurStrokes.length > 0) {
      blurStrokes.forEach((stroke) => {
        const cx = stroke.x * w;
        const cy = stroke.y * h;
        const radius = stroke.r * Math.min(w, h);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.filter = 'blur(16px)';
        ctx.drawImage(img, 0, 0, w, h);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
        ctx.restore();
      });
    }

    // Stickers colocados
    stickers.forEach((st) => {
      ctx.save();
      const fontSize = Math.round(Math.min(w, h) * 0.12);
      ctx.font = `${fontSize}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.emoji, st.x * w, st.y * h);
      ctx.restore();
    });

    // Texto superpuesto
    if (photoOverlayText.trim()) {
      ctx.save();
      const fontSize = Math.max(24, Math.round(w * 0.065));
      ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tx = photoTextPos.x * w;
      const ty = photoTextPos.y * h;
      const lines = photoOverlayText.trim().split('\n');
      const lineHeight = fontSize * 1.25;
      lines.forEach((line, idx) => {
        const ly = ty + (idx - (lines.length - 1) / 2) * lineHeight;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        const metrics = ctx.measureText(line);
        const padX = 16;
        const padY = 8;
        ctx.beginPath();
        ctx.roundRect(tx - metrics.width / 2 - padX, ly - fontSize / 2 - padY / 2, metrics.width + padX * 2, fontSize + padY, 14);
        ctx.fill();
        ctx.fillStyle = photoTextColor;
        ctx.fillText(line, tx, ly);
      });
      ctx.restore();
    }
  };

  useEffect(() => {
    if (rawImageUrl && loadedImageRef.current) {
      renderPhotoCanvas();
    }
  }, [rawImageUrl, selectedFilter, photoOverlayText, photoTextColor, photoTextPos, stickers, blurStrokes]);

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = photoCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    if (isBlurBrushActive) {
      setBlurStrokes(prev => [...prev, { x: nx, y: ny, r: 0.08 }]);
    } else if (photoOverlayText.trim()) {
      setPhotoTextPos({ x: nx, y: ny });
    }
  };

  // --- VIDEO HANDLERS ---
  const handleSelectVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg('El video supera los 25 MB. Elige un clip corto (máx. 45 seg).');
      return;
    }
    setErrorMsg(null);
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleSelectVideoOverlayImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoOverlayImageFile(file);
    setVideoOverlayImagePreview(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleVideoTimeUpdate = () => {
    const v = videoPreviewRef.current;
    if (!v) return;
    if (v.currentTime < trimStart || v.currentTime >= trimEnd) {
      v.currentTime = trimStart;
    }
  };

  // --- MUSIC SEARCH & LOCAL UPLOAD ---
  const handleSearchMusic = async () => {
    if (!musicQuery.trim()) return;
    setIsSearchingMusic(true);
    const results = await mediaContentService.searchMusicPreviews(musicQuery);
    setMusicResults(results);
    setIsSearchingMusic(false);
  };

  const handleTogglePreviewSong = (url: string) => {
    if (!musicAudioRef.current) {
      musicAudioRef.current = new Audio();
    }
    if (playingPreviewUrl === url) {
      musicAudioRef.current.pause();
      setPlayingPreviewUrl(null);
    } else {
      musicAudioRef.current.src = url;
      musicAudioRef.current.play().catch(() => {});
      setPlayingPreviewUrl(url);
      musicAudioRef.current.onended = () => setPlayingPreviewUrl(null);
    }
  };

  const handleSelectLocalMusic = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalMusicFile(file);
    setSelectedMusicTrack(file.name.replace(/\.[^.]+$/, ''));
    setSelectedMusicUrl(URL.createObjectURL(file));
    setShowMusicPanel(false);
    e.target.value = '';
  };

  // --- AUDIO RECORDER + VOICE DISTORTION ---
  const handleStartAudioRecording = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      audioRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setRawAudioBlob(blob);
        setSelectedVoiceEffect('normal');
        setProcessedAudioBlob(blob);
        setProcessedAudioUrl(URL.createObjectURL(blob));
      };

      recorder.start();
      setIsRecordingAudio(true);
      setAudioRecordSeconds(0);
      audioTimerRef.current = setInterval(() => {
        setAudioRecordSeconds(prev => {
          if (prev >= 119) {
            recorder.stop();
            clearInterval(audioTimerRef.current);
            setIsRecordingAudio(false);
            return 120;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setErrorMsg('No pudimos acceder al micrófono. Revisa los permisos del navegador.');
    }
  };

  const handleStopAudioRecording = () => {
    if (audioRecorderRef.current && isRecordingAudio) {
      audioRecorderRef.current.stop();
      clearInterval(audioTimerRef.current);
      setIsRecordingAudio(false);
    }
  };

  const handleSelectVoiceEffect = async (effect: VoiceEffect) => {
    setSelectedVoiceEffect(effect);
    if (!rawAudioBlob) return;
    setIsProcessingVoice(true);
    try {
      const processed = await applyVoiceEffect(rawAudioBlob, effect);
      setProcessedAudioBlob(processed);
      setProcessedAudioUrl(URL.createObjectURL(processed));
    } finally {
      setIsProcessingVoice(false);
    }
  };

  // --- PUBLISH ---
  const handleFinalPublish = async () => {
    setErrorMsg(null);
    setIsPublishing(true);

    try {
      const folder = target === 'story' ? 'stories' : 'communities';

      // Subir música local si el usuario subió un MP3 propio
      let finalMusicUrl = selectedMusicUrl || undefined;
      if (localMusicFile) {
        const musicRes = await storageService.uploadMedia(localMusicFile, 'audio');
        finalMusicUrl = musicRes.url;
      }

      if (mode === 'image') {
        if (!rawImageUrl || !photoCanvasRef.current) {
          setErrorMsg('Elige una foto de tu galería o toma una con la cámara.');
          setIsPublishing(false);
          return;
        }
        const blob: Blob = await new Promise((resolve, reject) => {
          photoCanvasRef.current?.toBlob(
            b => (b ? resolve(b) : reject(new Error('Error procesando imagen'))),
            'image/webp',
            0.84
          );
        });
        const bakedFile = new File([blob], `burbuja-photo-${Date.now()}.webp`, { type: 'image/webp' });
        const upload = await storageService.uploadMedia(bakedFile, folder);

        await onPublish({
          type: 'image',
          mediaUrl: upload.url,
          content: caption.trim() || 'Compartiendo un momento en Burbuja 🫧',
          musicTrack: selectedMusicTrack || undefined,
          musicPreviewUrl: finalMusicUrl,
          isSensitive,
          isOfficialStory
        });
      } else if (mode === 'video') {
        if (!videoFile) {
          setErrorMsg('Selecciona o graba un video primero.');
          setIsPublishing(false);
          return;
        }
        const upload = await storageService.uploadMedia(videoFile, 'videos');
        let overlayImgUrl: string | undefined;
        if (videoOverlayImageFile) {
          const ovUp = await storageService.uploadMedia(videoOverlayImageFile, folder);
          overlayImgUrl = ovUp.url;
        }

        await onPublish({
          type: 'video',
          videoUrl: upload.url,
          mediaUrl: upload.url,
          content: caption.trim() || 'Nuevo video en Burbuja 🎬',
          filterCss: selectedFilter.css !== 'none' ? selectedFilter.css : undefined,
          trimStart,
          trimEnd,
          overlayText: videoOverlayText.trim() || undefined,
          overlayImageUrl: overlayImgUrl,
          musicTrack: selectedMusicTrack || undefined,
          musicPreviewUrl: finalMusicUrl,
          isSensitive,
          isOfficialStory
        });
      } else if (mode === 'audio') {
        if (!processedAudioBlob) {
          setErrorMsg('Graba un audio primero.');
          setIsPublishing(false);
          return;
        }
        const ext = processedAudioBlob.type.includes('wav') ? 'wav' : 'webm';
        const audioFile = new File([processedAudioBlob], `burbuja-voice-${Date.now()}.${ext}`, {
          type: processedAudioBlob.type || 'audio/wav'
        });
        const upload = await storageService.uploadMedia(audioFile, 'audio');

        await onPublish({
          type: 'audio',
          audioUrl: upload.url,
          audioDurationSeconds: Math.max(1, audioRecordSeconds),
          audioEffect: selectedVoiceEffect,
          content: caption.trim() || 'Nota de voz en Burbuja 🎙️',
          postBg: audioBg,
          isOfficialStory
        });
      } else if (mode === 'text') {
        if (!textBody.trim()) {
          setErrorMsg('Escribe un mensaje para publicar.');
          setIsPublishing(false);
          return;
        }
        await onPublish({
          type: 'text',
          content: textBody.trim(),
          postBg: textBg,
          textColor,
          textFont,
          isOfficialStory
        });
      } else if (mode === 'poll') {
        const cleanOpts = pollOptions.map(o => o.trim()).filter(Boolean);
        if (!pollQuestion.trim() || cleanOpts.length < 2) {
          setErrorMsg('Escribe una pregunta y al menos 2 opciones.');
          setIsPublishing(false);
          return;
        }
        await onPublish({
          type: 'poll',
          title: pollQuestion.trim(),
          content: pollQuestion.trim(),
          pollQuestion: pollQuestion.trim(),
          pollOptions: cleanOpts.map((text, idx) => ({ id: `opt-${idx}`, text, votes: 0 })),
          postBg: pollBg
        });
      }

      confetti({
        particleCount: 32,
        spread: 70,
        origin: { y: 0.7 },
        colors: ['#ec4899', '#a855f7', '#06b6d4', '#eab308']
      });
      stopAllStreams();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo publicar el contenido.');
    } finally {
      setIsPublishing(false);
    }
  };

  if (!isOpen) return null;

  const modes: { id: PostType; label: string; icon: React.ReactNode }[] = [
    { id: 'image', label: 'Foto', icon: <Camera className="w-4 h-4" /> },
    { id: 'video', label: 'Video', icon: <Video className="w-4 h-4" /> },
    { id: 'audio', label: 'Audio', icon: <Mic className="w-4 h-4" /> },
    { id: 'text', label: 'Texto', icon: <Type className="w-4 h-4" /> },
    ...(target === 'community' ? [{ id: 'poll' as PostType, label: 'Encuesta', icon: <BarChart2 className="w-4 h-4" /> }] : [])
  ];

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/95 backdrop-blur-xl animate-in fade-in duration-200 p-0 sm:p-4">
      <div className="relative w-full max-w-md h-full sm:h-[90vh] sm:max-h-[780px] sm:rounded-3xl bg-slate-950 border border-slate-800 flex flex-col overflow-hidden shadow-2xl">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between bg-slate-900/80 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-pink-500 via-purple-500 to-cyan-500 flex items-center justify-center shadow">
              <Sparkles className="w-3.5 h-3.5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white truncate">
                {target === 'story' ? 'Crear Historia (24h)' : `Publicar en ${communityName || 'Comunidad'}`}
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                Estudio Burbuja • Publicación verificada con tu PIN
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopAllStreams();
              onClose();
            }}
            className="p-2 rounded-full bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de Burbujas (Modos) */}
        <div className="px-3 py-2.5 bg-slate-900/50 border-b border-slate-800/60 flex items-center justify-around gap-1.5 shrink-0 overflow-x-auto no-scrollbar">
          {modes.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  stopAllStreams();
                  setMode(m.id);
                  setErrorMsg(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer shrink-0 border ${
                  active
                    ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white border-pink-400/60 shadow-lg shadow-pink-900/30'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Área Principal Scrollable */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs font-medium">
              ⚠️ {errorMsg}
            </div>
          )}

          {/* ==================== MODO CÁMARA EN VIVO ==================== */}
          {isCameraOpen && (mode === 'image' || mode === 'video') && (
            <div className="relative aspect-[3/4] w-full rounded-2xl overflow-hidden bg-black border border-slate-700">
              <video
                ref={cameraVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
              />

              {isRecordingVideo && (
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-rose-600 text-white text-xs font-black flex items-center gap-1.5 animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-white" />
                  <span>00:{String(videoRecordSeconds).padStart(2, '0')} / 00:45</span>
                </div>
              )}

              <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-5">
                <button
                  type="button"
                  onClick={() => startCamera(facingMode === 'user' ? 'environment' : 'user')}
                  className="p-3 rounded-full bg-black/60 text-white border border-white/20 backdrop-blur-md cursor-pointer"
                  title="Cambiar cámara"
                >
                  <SwitchCamera className="w-5 h-5" />
                </button>

                {mode === 'image' ? (
                  <button
                    type="button"
                    onClick={handleCapturePhotoFromCamera}
                    className="w-16 h-16 rounded-full bg-white border-4 border-pink-500 shadow-2xl active:scale-90 transition-transform cursor-pointer"
                    title="Tomar foto"
                  />
                ) : isRecordingVideo ? (
                  <button
                    type="button"
                    onClick={handleStopVideoRecording}
                    className="w-16 h-16 rounded-full bg-rose-600 border-4 border-white flex items-center justify-center shadow-2xl active:scale-90 transition-transform cursor-pointer"
                    title="Detener grabación"
                  >
                    <Square className="w-6 h-6 text-white fill-white" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartVideoRecording}
                    className="w-16 h-16 rounded-full bg-rose-500 border-4 border-white shadow-2xl active:scale-90 transition-transform cursor-pointer"
                    title="Grabar video"
                  />
                )}

                <button
                  type="button"
                  onClick={stopAllStreams}
                  className="p-3 rounded-full bg-black/60 text-white border border-white/20 backdrop-blur-md cursor-pointer"
                  title="Cancelar cámara"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          )}

          {/* ==================== 1. MODO FOTO ==================== */}
          {mode === 'image' && !isCameraOpen && (
            <div className="space-y-3">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleSelectPhotoFile}
              />

              {!rawImageUrl ? (
                <div className="aspect-[4/5] w-full rounded-2xl border-2 border-dashed border-slate-700 bg-slate-900/60 flex flex-col items-center justify-center gap-4 p-6 text-center">
                  <div className="w-16 h-16 rounded-full bg-pink-500/15 border border-pink-500/40 flex items-center justify-center">
                    <Camera className="w-8 h-8 text-pink-400" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Agrega una foto a tu Burbuja</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Aplica filtros, añade texto, stickers LGBTIQA+ o difumina zonas privadas
                    </p>
                  </div>
                  <div className="flex gap-2.5 w-full max-w-xs">
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-cyan-400" />
                      Galería
                    </button>
                    <button
                      type="button"
                      onClick={() => startCamera('environment')}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      Cámara
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Canvas Interactivo */}
                  <div className="relative rounded-2xl overflow-hidden bg-black border border-slate-800 flex items-center justify-center">
                    <canvas
                      ref={photoCanvasRef}
                      onPointerDown={(e) => {
                        setIsDrawingBlur(true);
                        handleCanvasPointer(e);
                      }}
                      onPointerMove={(e) => {
                        if (isDrawingBlur && isBlurBrushActive) handleCanvasPointer(e);
                      }}
                      onPointerUp={() => setIsDrawingBlur(false)}
                      onPointerLeave={() => setIsDrawingBlur(false)}
                      className="max-h-[340px] w-auto max-w-full object-contain touch-none cursor-crosshair"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setRawImageUrl(null);
                        setBlurStrokes([]);
                        setStickers([]);
                      }}
                      className="absolute top-2.5 right-2.5 p-1.5 rounded-full bg-black/70 text-white hover:bg-rose-600 transition-colors cursor-pointer"
                      title="Cambiar foto"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {isBlurBrushActive && (
                      <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-cyan-600/90 text-white text-[10px] font-bold">
                        🖌️ Desliza el dedo para difuminar
                      </div>
                    )}
                  </div>

                  {/* Barra de Herramientas de Foto */}
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    <button
                      type="button"
                      onClick={() => setIsBlurBrushActive(prev => !prev)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border shrink-0 cursor-pointer ${
                        isBlurBrushActive
                          ? 'bg-cyan-600 text-white border-cyan-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700'
                      }`}
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      Pincel Blur
                    </button>

                    {blurStrokes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setBlurStrokes(prev => prev.slice(0, -3))}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-900 text-slate-300 border border-slate-700 flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Deshacer Blur
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowMusicPanel(prev => !prev)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border shrink-0 cursor-pointer ${
                        selectedMusicTrack
                          ? 'bg-pink-600/20 text-pink-300 border-pink-500/50'
                          : 'bg-slate-900 text-slate-300 border-slate-700'
                      }`}
                    >
                      <Music className="w-3.5 h-3.5" />
                      {selectedMusicTrack ? selectedMusicTrack.slice(0, 16) : 'Música'}
                    </button>
                  </div>

                  {/* Filtros básicos */}
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Filtros</p>
                    <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                      {IMAGE_FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSelectedFilter(f)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 border transition-all cursor-pointer ${
                            selectedFilter.id === f.id
                              ? 'bg-pink-600 text-white border-pink-400'
                              : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Texto sobre la foto */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Texto sobre la foto (toca la foto para moverlo)
                      </p>
                      <div className="flex gap-1">
                        {TEXT_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setPhotoTextColor(c)}
                            className={`w-4 h-4 rounded-full border cursor-pointer ${photoTextColor === c ? 'scale-125 border-pink-400' : 'border-slate-600'}`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={photoOverlayText}
                      onChange={(e) => setPhotoOverlayText(e.target.value)}
                      placeholder="Escribe texto para colocar encima..."
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-pink-500"
                    />
                  </div>

                  {/* Stickers LGBTIQA+ */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Stickers</p>
                      {stickers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setStickers([])}
                          className="text-[10px] text-rose-400 hover:underline cursor-pointer"
                        >
                          Quitar stickers
                        </button>
                      )}
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                      {PRIDE_STICKERS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() =>
                            setStickers(prev => [
                              ...prev,
                              {
                                id: `st-${Date.now()}-${Math.random()}`,
                                emoji: em,
                                x: 0.2 + Math.random() * 0.6,
                                y: 0.2 + Math.random() * 0.5
                              }
                            ])
                          }
                          className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 hover:border-pink-500 flex items-center justify-center text-lg shrink-0 active:scale-90 transition-transform cursor-pointer"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ==================== 2. MODO VIDEO ==================== */}
          {mode === 'video' && !isCameraOpen && (
            <div className="space-y-3">
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={handleSelectVideoFile}
              />
              <input
                ref={videoOverlayImgInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleSelectVideoOverlayImage}
              />

              {!videoPreviewUrl ? (
                <div className="aspect-[4/5] w-full rounded-2xl border-2 border-dashed border-slate-700 bg-slate-900/60 flex flex-col items-center justify-center gap-4 p-6 text-center">
                  <div className="w-16 h-16 rounded-full bg-purple-500/15 border border-purple-500/40 flex items-center justify-center">
                    <Video className="w-8 h-8 text-purple-400" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Sube o graba un video corto</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Recorta duración, aplica filtros, superpón imágenes/texto y agrega música (máx. 25 MB)
                    </p>
                  </div>
                  <div className="flex gap-2.5 w-full max-w-xs">
                    <button
                      type="button"
                      onClick={() => videoInputRef.current?.click()}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-700 cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-cyan-400" />
                      Galería
                    </button>
                    <button
                      type="button"
                      onClick={() => startCamera('environment')}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                      Grabar
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Reproductor con filtros y overlays en vivo */}
                  <div className="relative rounded-2xl overflow-hidden bg-black border border-slate-800 flex items-center justify-center max-h-[320px]">
                    <video
                      ref={videoPreviewRef}
                      src={videoPreviewUrl}
                      style={{ filter: selectedFilter.css }}
                      onLoadedMetadata={(e) => {
                        const dur = Math.floor(e.currentTarget.duration || 15);
                        setVideoDuration(dur);
                        setTrimStart(0);
                        setTrimEnd(Math.min(dur, 45));
                      }}
                      onTimeUpdate={handleVideoTimeUpdate}
                      controls
                      playsInline
                      loop
                      className="max-h-[320px] w-full object-contain"
                    />

                    {/* Imagen superpuesta sobre el video */}
                    {videoOverlayImagePreview && (
                      <div className="absolute top-3 left-3 w-20 h-20 rounded-xl overflow-hidden border-2 border-white shadow-xl pointer-events-none">
                        <img src={videoOverlayImagePreview} alt="Overlay" className="w-full h-full object-cover" />
                      </div>
                    )}

                    {/* Texto superpuesto sobre el video */}
                    {videoOverlayText.trim() && (
                      <div className="absolute bottom-12 inset-x-4 text-center pointer-events-none">
                        <span className="inline-block px-3 py-1 rounded-xl bg-black/65 text-white font-bold text-xs backdrop-blur-sm">
                          {videoOverlayText}
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setVideoFile(null);
                        setVideoPreviewUrl(null);
                        setVideoOverlayImageFile(null);
                        setVideoOverlayImagePreview(null);
                      }}
                      className="absolute top-2.5 right-2.5 p-1.5 rounded-full bg-black/70 text-white hover:bg-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Recorte de Video (Trim Inicio / Fin) */}
                  {videoDuration > 1 && (
                    <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                        <span className="flex items-center gap-1.5">
                          <Scissors className="w-3.5 h-3.5 text-pink-400" />
                          Recortar Video
                        </span>
                        <span className="font-mono text-pink-300">
                          {trimStart}s → {trimEnd}s ({Math.max(1, trimEnd - trimStart)}s)
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] text-slate-400">Inicio ({trimStart}s)</label>
                          <input
                            type="range"
                            min={0}
                            max={Math.max(0, trimEnd - 1)}
                            value={trimStart}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setTrimStart(val);
                              if (videoPreviewRef.current) videoPreviewRef.current.currentTime = val;
                            }}
                            className="w-full accent-pink-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-400">Fin ({trimEnd}s)</label>
                          <input
                            type="range"
                            min={Math.min(videoDuration, trimStart + 1)}
                            max={videoDuration}
                            value={trimEnd}
                            onChange={(e) => setTrimEnd(Number(e.target.value))}
                            className="w-full accent-purple-500"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Filtros de Video */}
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    {IMAGE_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFilter(f)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 border cursor-pointer ${
                          selectedFilter.id === f.id
                            ? 'bg-purple-600 text-white border-purple-400'
                            : 'bg-slate-900 text-slate-300 border-slate-800'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {/* Superponer Imagen y Música */}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => videoOverlayImgInputRef.current?.click()}
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 hover:border-pink-500/50 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                      {videoOverlayImagePreview ? 'Cambiar imagen' : 'Imagen encima'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMusicPanel(prev => !prev)}
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 hover:border-pink-500/50 cursor-pointer"
                    >
                      <Music className="w-3.5 h-3.5 text-pink-400" />
                      {selectedMusicTrack ? selectedMusicTrack.slice(0, 14) : 'Agregar música'}
                    </button>
                  </div>

                  <input
                    type="text"
                    value={videoOverlayText}
                    onChange={(e) => setVideoOverlayText(e.target.value)}
                    placeholder="Texto flotante sobre el video (opcional)..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                  />
                </>
              )}
            </div>
          )}

          {/* ==================== PANEL DE MÚSICA (Previews 30s + Local) ==================== */}
          {showMusicPanel && (mode === 'image' || mode === 'video') && (
            <div className="p-3 rounded-2xl bg-slate-900 border border-pink-500/30 space-y-2.5 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-pink-300 flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5" />
                  Música (Previews 30s o desde tu móvil)
                </span>
                <button
                  type="button"
                  onClick={() => setShowMusicPanel(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={musicQuery}
                  onChange={(e) => setMusicQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearchMusic()}
                  placeholder="Buscar canción o artista (ej. Lady Gaga)..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-pink-500"
                />
                <button
                  type="button"
                  onClick={handleSearchMusic}
                  disabled={isSearchingMusic}
                  className="px-3 py-2 rounded-xl bg-pink-600 text-white text-xs font-bold cursor-pointer"
                >
                  {isSearchingMusic ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                </button>
              </div>

              <input
                ref={localMusicInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleSelectLocalMusic}
              />
              <button
                type="button"
                onClick={() => localMusicInputRef.current?.click()}
                className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-cyan-400" />
                Subir canción / audio desde mi teléfono
              </button>

              {musicResults.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1.5 custom-scrollbar">
                  {musicResults.map((track) => {
                    const isPlaying = playingPreviewUrl === track.previewUrl;
                    return (
                      <div
                        key={track.trackId}
                        className="flex items-center gap-2 p-1.5 rounded-xl bg-slate-950 border border-slate-800"
                      >
                        <button
                          type="button"
                          onClick={() => handleTogglePreviewSong(track.previewUrl)}
                          className="p-2 rounded-lg bg-pink-600/20 text-pink-400 shrink-0 cursor-pointer"
                        >
                          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <div className="min-w-0 flex-1 text-left">
                          <p className="text-[11px] font-bold text-white truncate">{track.trackName}</p>
                          <p className="text-[10px] text-slate-400 truncate">{track.artistName}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMusicTrack(`${track.trackName} - ${track.artistName}`);
                            setSelectedMusicUrl(track.previewUrl);
                            setLocalMusicFile(null);
                            setShowMusicPanel(false);
                            if (musicAudioRef.current) musicAudioRef.current.pause();
                            setPlayingPreviewUrl(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-pink-600 text-white text-[10px] font-bold shrink-0 cursor-pointer"
                        >
                          Usar
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedMusicTrack && (
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-pink-950/50 border border-pink-500/30 text-[11px] text-pink-200">
                  <span className="truncate">🎵 {selectedMusicTrack}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMusicTrack('');
                      setSelectedMusicUrl('');
                      setLocalMusicFile(null);
                    }}
                    className="text-rose-400 font-bold ml-2 cursor-pointer"
                  >
                    Quitar
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ==================== 3. MODO AUDIO + DISTORSIÓN DE VOZ ==================== */}
          {mode === 'audio' && (
            <div className="space-y-3">
              {/* Tarjeta visual del audio */}
              <div
                className="rounded-2xl p-6 flex flex-col items-center justify-center gap-4 border border-white/15 shadow-xl min-h-[220px]"
                style={{ background: audioBg }}
              >
                <div
                  className={`w-20 h-20 rounded-full flex items-center justify-center border-2 border-white/40 backdrop-blur-md shadow-2xl ${
                    isRecordingAudio ? 'bg-rose-600 animate-pulse scale-110' : 'bg-black/30'
                  }`}
                >
                  <Mic className="w-9 h-9 text-white" />
                </div>

                <div className="text-center">
                  <p className="text-lg font-black text-white font-mono">
                    00:{String(audioRecordSeconds).padStart(2, '0')}
                  </p>
                  <p className="text-xs text-white/80">
                    {isRecordingAudio
                      ? 'Grabando tu voz... toca detener al terminar'
                      : rawAudioBlob
                      ? 'Audio grabado • Elige una distorsión abajo'
                      : 'Toca grabar para crear tu nota de voz'}
                  </p>
                </div>

                <div className="flex gap-2.5">
                  {!isRecordingAudio ? (
                    <button
                      type="button"
                      onClick={handleStartAudioRecording}
                      className="px-5 py-2.5 rounded-full bg-white text-slate-950 font-black text-xs shadow-lg active:scale-95 transition-transform flex items-center gap-1.5 cursor-pointer"
                    >
                      <Mic className="w-4 h-4 text-rose-600" />
                      {rawAudioBlob ? 'Grabar de nuevo' : 'Grabar Audio'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopAudioRecording}
                      className="px-5 py-2.5 rounded-full bg-rose-600 text-white font-black text-xs shadow-lg active:scale-95 transition-transform flex items-center gap-1.5 cursor-pointer"
                    >
                      <Square className="w-4 h-4 fill-white" />
                      Detener
                    </button>
                  )}
                </div>
              </div>

              {/* Selector de Distorsión de Voz */}
              {rawAudioBlob && (
                <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Wand2 className="w-4 h-4 text-pink-400" />
                      Distorsión de Voz
                    </span>
                    {isProcessingVoice && (
                      <span className="text-[10px] text-cyan-400 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> Procesando...
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-5 gap-1.5">
                    {VOICE_EFFECT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectVoiceEffect(opt.id)}
                        className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                          selectedVoiceEffect === opt.id
                            ? 'bg-pink-600 text-white border-pink-400 shadow'
                            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-base">{opt.emoji}</div>
                        <div className="text-[10px] font-bold mt-0.5 truncate">{opt.label}</div>
                      </button>
                    ))}
                  </div>

                  {processedAudioUrl && (
                    <audio
                      key={processedAudioUrl}
                      src={processedAudioUrl}
                      controls
                      className="w-full h-9 mt-1"
                    />
                  )}
                </div>
              )}

              {/* Fondo de la tarjeta de audio */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Fondo de burbuja</p>
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {BG_PRESETS.slice(0, 9).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setAudioBg(preset.bg)}
                      className={`w-8 h-8 rounded-full shrink-0 border-2 cursor-pointer ${
                        audioBg === preset.bg ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ background: preset.bg }}
                      title={preset.label}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==================== 4. MODO TEXTO ==================== */}
          {mode === 'text' && (
            <div className="space-y-3">
              {/* Vista previa en vivo */}
              <div
                className="aspect-[4/5] max-h-[310px] w-full rounded-2xl p-6 flex items-center justify-center text-center border border-white/15 shadow-xl transition-all"
                style={{ background: textBg }}
              >
                <textarea
                  value={textBody}
                  onChange={(e) => setTextBody(e.target.value)}
                  placeholder="Escribe algo increíble para tu Burbuja..."
                  maxLength={320}
                  rows={5}
                  className={`w-full bg-transparent text-center text-xl resize-none focus:outline-none placeholder-white/60 ${textFont}`}
                  style={{ color: textColor }}
                />
              </div>

              {/* Color de Fondo */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Color / Bandera de Fondo
                </p>
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {BG_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setTextBg(preset.bg)}
                      className={`w-8 h-8 rounded-full shrink-0 border-2 cursor-pointer ${
                        textBg === preset.bg ? 'border-white scale-110 shadow-lg' : 'border-slate-700'
                      }`}
                      style={{ background: preset.bg }}
                      title={preset.label}
                    />
                  ))}
                </div>
              </div>

              {/* Color de Letra + Tipografía */}
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Letra</p>
                  <div className="flex gap-1.5">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setTextColor(c)}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                          textColor === c ? 'border-pink-400 scale-110' : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {FONT_PRESETS.map((fp) => (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => setTextFont(fp.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs border cursor-pointer shrink-0 ${
                      textFont === fp.id
                        ? 'bg-pink-600 text-white border-pink-400 font-bold'
                        : 'bg-slate-900 text-slate-300 border-slate-800'
                    }`}
                  >
                    {fp.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ==================== 5. MODO ENCUESTA (SOLO COMUNIDADES) ==================== */}
          {mode === 'poll' && target === 'community' && (
            <div className="space-y-3">
              <div className="rounded-2xl p-5 border border-white/15 space-y-3" style={{ background: pollBg }}>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/40 text-white text-[10px] font-bold">
                  <BarChart2 className="w-3 h-3 text-pink-300" /> Encuesta de Comunidad
                </span>
                <input
                  type="text"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="¿Cuál es tu pregunta para la comunidad?"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/20 text-white text-sm font-bold placeholder-white/60 focus:outline-none"
                />
                <div className="space-y-2">
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex gap-1.5">
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const next = [...pollOptions];
                          next[idx] = e.target.value;
                          setPollOptions(next);
                        }}
                        placeholder={`Opción ${idx + 1}`}
                        className="flex-1 px-3 py-2 rounded-xl bg-white/15 border border-white/20 text-white text-xs placeholder-white/60 focus:outline-none"
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setPollOptions(prev => prev.filter((_, i) => i !== idx))}
                          className="p-2 rounded-xl bg-black/40 text-rose-300 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions(prev => [...prev, ''])}
                      className="w-full py-2 rounded-xl bg-black/30 border border-dashed border-white/30 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Añadir opción
                    </button>
                  )}
                </div>
              </div>

              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {BG_PRESETS.slice(0, 8).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setPollBg(preset.bg)}
                    className={`w-7 h-7 rounded-full shrink-0 border-2 cursor-pointer ${
                      pollBg === preset.bg ? 'border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ background: preset.bg }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* ==================== OPCIONES COMUNES ==================== */}
          {mode !== 'text' && mode !== 'poll' && (
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Descripción / Pie de publicación
              </label>
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Agrega un mensaje o #hashtag..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-pink-500"
              />
            </div>
          )}

          {/* Switch de Contenido Sensible (Foto / Video) */}
          {(mode === 'image' || mode === 'video') && (
            <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-900 border border-slate-800 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <EyeOff className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-white">Contenido sensible</p>
                  <p className="text-[10px] text-slate-400">Se muestra difuminado hasta que el usuario toque para verlo</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={isSensitive}
                onChange={(e) => setIsSensitive(e.target.checked)}
                className="w-4 h-4 accent-pink-500 rounded"
              />
            </label>
          )}

          {/* Historia Oficial (Solo Admin en modo Story) */}
          {target === 'story' && isAdmin && (
            <label className="flex items-center justify-between p-3 rounded-2xl bg-pink-950/30 border border-pink-500/30 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-pink-300">📢 Publicar como Historia Oficial</p>
                <p className="text-[10px] text-slate-400">Visible para toda la plataforma Burbuja LGBTIQA+</p>
              </div>
              <input
                type="checkbox"
                checked={isOfficialStory}
                onChange={(e) => setIsOfficialStory(e.target.checked)}
                className="w-4 h-4 accent-pink-500 rounded"
              />
            </label>
          )}
        </div>

        {/* Footer: Botón Publicar */}
        <div className="p-3.5 border-t border-slate-800 bg-slate-900/90 shrink-0">
          <button
            type="button"
            disabled={isPublishing || isCameraOpen || isRecordingAudio}
            onClick={handleFinalPublish}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-cyan-600 hover:opacity-95 disabled:opacity-50 text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-pink-900/30 active:scale-[0.99] transition-all cursor-pointer"
          >
            {isPublishing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Subiendo a la Burbuja...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>{target === 'story' ? 'Publicar en mi Historia (24h)' : 'Publicar en la Comunidad'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
