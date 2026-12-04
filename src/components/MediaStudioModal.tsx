import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  ArrowLeft,
  ArrowRight,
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
  Wand2,
  Smile,
  SlidersHorizontal,
  Crop
} from 'lucide-react';
import confetti from 'canvas-confetti';
import type { PostType, VoiceEffect } from '../types';
import { storageService } from '../services/storageService';
import { applyVoiceEffect, VOICE_EFFECT_OPTIONS } from '../utils/voiceEffects';
import { mediaContentService, type MusicSearchResult } from '../services/mediaContentService';
import { compressVideoFile } from '../utils/videoCompressor';
import { useBackHandler } from '../utils/navigationManager';
import { TextBubbleFrame } from './TextBubbleFrame';
import { ImageCropModal } from './ImageCropModal';
import { appendAudioFragment, formatSeconds } from '../utils/audioFragment';

export interface MediaStudioPayload {
  type: PostType;
  mediaUrl?: string;
  mediaUrls?: string[];
  videoUrl?: string;
  audioUrl?: string;
  audioDurationSeconds?: number;
  audioEffect?: VoiceEffect;
  title?: string;
  content: string;
  postBg?: string;
  textColor?: string;
  textFont?: string;
  textFrame?: 'bubble' | 'none';
  filterCss?: string;
  trimStart?: number;
  trimEnd?: number;
  overlayText?: string;
  overlayImageUrl?: string;
  musicTrack?: string;
  musicPreviewUrl?: string;
  isSensitive?: boolean;
  allowRepost?: boolean;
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
  { id: 'vibrant', label: 'Vibrante', css: 'saturate(1.75) contrast(1.08)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(45%) contrast(1.05) brightness(0.95)' },
  { id: 'bw', label: 'B&N', css: 'grayscale(100%) contrast(1.15)' },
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
  x: number;
  y: number;
  r: number;
}

interface PlacedSticker {
  id: string;
  emoji: string;
  x: number;
  y: number;
}

type ActiveToolDrawer = 'none' | 'text' | 'stickers' | 'music' | 'trim' | 'filters';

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
  const [step, setStep] = useState<'edit' | 'details'>('edit');
  const [mode, setMode] = useState<PostType>(initialMode);
  const [activeTool, setActiveTool] = useState<ActiveToolDrawer>('none');
  const [postTitle, setPostTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [isSensitive, setIsSensitive] = useState(false);
  const [allowRepost, setAllowRepost] = useState(true);
  const [isOfficialStory, setIsOfficialStory] = useState(defaultIsOfficial);
  const [isPublishing, setIsPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Swipe filter feedback pill
  const [filterIndex, setFilterIndex] = useState(0);
  const [filterBadgeText, setFilterBadgeText] = useState<string | null>(null);
  const swipeStartXRef = useRef<number | null>(null);
  const filterBadgeTimerRef = useRef<any>(null);
  const selectedFilter = IMAGE_FILTERS[filterIndex] || IMAGE_FILTERS[0];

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

  // --- PHOTO EDITOR STATE (Soporte de 1 hasta 10 imágenes en carrusel) ---
  const [photoSlides, setPhotoSlides] = useState<{ id: string; rawSrc: string; bakedDataUrl?: string; filterIndex: number }[]>([]);
  const [activePhotoSlideIdx, setActivePhotoSlideIdx] = useState(0);
  const [rawImageUrl, setRawImageUrl] = useState<string | null>(null);
  const [bakedPreviewDataUrl, setBakedPreviewDataUrl] = useState<string | null>(null);
  const [photoOverlayText, setPhotoOverlayText] = useState('');
  const [photoTextColor, setPhotoTextColor] = useState('#ffffff');
  const [photoTextPos, setPhotoTextPos] = useState({ x: 0.5, y: 0.78 });
  const [stickers, setStickers] = useState<PlacedSticker[]>([]);
  const [isBlurBrushActive, setIsBlurBrushActive] = useState(false);
  const [isPhotoCropOpen, setIsPhotoCropOpen] = useState(false);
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
  const [isCompressingVideo, setIsCompressingVideo] = useState(false);
  const [videoCompressPct, setVideoCompressPct] = useState(0);

  // Burbuja emergente que explota al deslizar para cambiar de modo (Foto / Video / Audio / Texto / Encuesta)
  const [modeBubblePop, setModeBubblePop] = useState<{ label: string; key: number } | null>(null);
  const modeSwipeStartXRef = useRef<number | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const videoOverlayImgInputRef = useRef<HTMLInputElement | null>(null);

  // --- MUSIC STATE ---
  const [musicQuery, setMusicQuery] = useState('');
  const [musicResults, setMusicResults] = useState<MusicSearchResult[]>([]);
  const [isSearchingMusic, setIsSearchingMusic] = useState(false);
  const [selectedMusicTrack, setSelectedMusicTrack] = useState<string>('');
  const [selectedMusicUrl, setSelectedMusicUrl] = useState<string>('');
  const [localMusicFile, setLocalMusicFile] = useState<File | null>(null);
  const [playingPreviewUrl, setPlayingPreviewUrl] = useState<string | null>(null);
  const [musicDuration, setMusicDuration] = useState<number>(30);
  const [musicStart, setMusicStart] = useState<number>(0);
  const [musicClipLength, setMusicClipLength] = useState<number>(30); // 0 = completa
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
  const [textFrame, setTextFrame] = useState<'bubble' | 'none'>('bubble');

  // --- POLL POST STATE ---
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollBg, setPollBg] = useState(BG_PRESETS[6].bg);

  // Back button handler
  useBackHandler('media-studio-modal', isOpen, () => {
    if (step === 'details') {
      setStep('edit');
      return;
    }
    if (activeTool !== 'none') {
      setActiveTool('none');
      return;
    }
    stopAllStreams();
    onClose();
  }, 35);

  useEffect(() => {
    if (isOpen) {
      setStep('edit');
      setMode(initialMode);
      setActiveTool('none');
      setAllowRepost(true);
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

  // --- SWIPE HORIZONTAL PARA CAMBIAR FILTROS (ESTILO TIKTOK / IG) ---
  const changeFilterByDelta = (delta: number) => {
    setFilterIndex(prev => {
      const next = (prev + delta + IMAGE_FILTERS.length) % IMAGE_FILTERS.length;
      const f = IMAGE_FILTERS[next];
      setFilterBadgeText(`${f.label} (${next + 1}/${IMAGE_FILTERS.length})`);
      if (filterBadgeTimerRef.current) clearTimeout(filterBadgeTimerRef.current);
      filterBadgeTimerRef.current = setTimeout(() => setFilterBadgeText(null), 1600);
      return next;
    });
  };

  const handleSwipeStart = (clientX: number) => {
    if (isBlurBrushActive || activeTool === 'text' || activeTool === 'stickers') return;
    swipeStartXRef.current = clientX;
  };

  const handleSwipeEnd = (clientX: number) => {
    if (isBlurBrushActive || activeTool === 'text' || activeTool === 'stickers' || swipeStartXRef.current === null) return;
    const dx = clientX - swipeStartXRef.current;
    swipeStartXRef.current = null;
    if (Math.abs(dx) > 45) {
      changeFilterByDelta(dx < 0 ? 1 : -1);
    }
  };

  // --- LIVE CAMERA ---
  const startCamera = async (desiredFacing: 'user' | 'environment' = facingMode) => {
    setErrorMsg(null);
    stopAllStreams();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: desiredFacing,
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        },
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
      setErrorMsg('No pudimos acceder a la cámara. Revisa los permisos o elige de tu galería.');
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
    const dataUrl = canvas.toDataURL('image/webp', 0.95);
    stopAllStreams();
    if (photoSlides.length < 10) {
      const newEntry = {
        id: `slide-cam-${Date.now()}`,
        rawSrc: dataUrl,
        filterIndex: 0
      };
      const nextIdx = photoSlides.length;
      setPhotoSlides(prev => [...prev, newEntry]);
      setActivePhotoSlideIdx(nextIdx);
    }
    loadImageIntoEditor(dataUrl, true, 0);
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
      setErrorMsg('Tu navegador no soporta grabación directa de video. Sube uno de tu galería.');
    }
  };

  const handleStopVideoRecording = () => {
    if (videoRecorderRef.current && isRecordingVideo) {
      videoRecorderRef.current.stop();
      clearInterval(videoTimerRef.current);
      setIsRecordingVideo(false);
    }
  };

  // --- PHOTO CANVAS EDITOR (Carrusel de 1 a 10 imágenes) ---
  const loadImageIntoEditor = (src: string, resetOverlays = true, targetFilterIdx = 0) => {
    setRawImageUrl(src);
    if (resetOverlays) {
      setBlurStrokes([]);
      setStickers([]);
      setPhotoOverlayText('');
    }
    setFilterIndex(targetFilterIdx);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImageRef.current = img;
      renderPhotoCanvas();
    };
    img.src = src;
  };

  // Guarda el canvas horneado del slide actual antes de cambiar a otro slide
  const snapshotCurrentSlide = () => {
    if (!photoCanvasRef.current || photoSlides.length === 0) return null;
    try {
      const dataUrl = photoCanvasRef.current.toDataURL('image/webp', 0.92);
      setPhotoSlides(prev =>
        prev.map((s, idx) => (idx === activePhotoSlideIdx ? { ...s, bakedDataUrl: dataUrl, filterIndex } : s))
      );
      return dataUrl;
    } catch {
      return null;
    }
  };

  const handleSwitchPhotoSlide = (nextIdx: number) => {
    if (nextIdx === activePhotoSlideIdx || nextIdx < 0 || nextIdx >= photoSlides.length) return;
    snapshotCurrentSlide();
    const target = photoSlides[nextIdx];
    setActivePhotoSlideIdx(nextIdx);
    loadImageIntoEditor(target.bakedDataUrl || target.rawSrc, true, target.filterIndex);
  };

  const handleRemovePhotoSlide = (idxToRemove: number) => {
    setPhotoSlides(prev => {
      const next = prev.filter((_, i) => i !== idxToRemove);
      if (next.length === 0) {
        setRawImageUrl(null);
        setActivePhotoSlideIdx(0);
        setActiveTool('none');
        setIsBlurBrushActive(false);
      } else {
        const newIdx = Math.min(idxToRemove, next.length - 1);
        setActivePhotoSlideIdx(newIdx);
        loadImageIntoEditor(next[newIdx].bakedDataUrl || next[newIdx].rawSrc, true, next[newIdx].filterIndex);
      }
      return next;
    });
  };

  const handleSelectPhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remaining = Math.max(0, 10 - photoSlides.length);
    if (remaining === 0) {
      setErrorMsg('Máximo 10 imágenes por publicación.');
      e.target.value = '';
      return;
    }

    const toAdd = files.slice(0, remaining);
    if (files.length > remaining) {
      setErrorMsg(`Se agregaron ${remaining} fotos (límite máximo: 10 imágenes por carrete).`);
    } else {
      setErrorMsg(null);
    }

    if (photoSlides.length > 0) {
      snapshotCurrentSlide();
    }

    const readFileAsDataUrl = (file: File) =>
      new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve((ev.target?.result as string) || '');
        reader.readAsDataURL(file);
      });

    const dataUrls = (await Promise.all(toAdd.map(readFileAsDataUrl))).filter(Boolean);
    if (dataUrls.length === 0) return;

    const newEntries = dataUrls.map((src, i) => ({
      id: `slide-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      rawSrc: src,
      filterIndex: 0
    }));

    const startIdx = photoSlides.length;
    setPhotoSlides(prev => [...prev, ...newEntries]);
    setActivePhotoSlideIdx(startIdx);
    loadImageIntoEditor(newEntries[0].rawSrc, true, 0);
    e.target.value = '';
  };

  const renderPhotoCanvas = () => {
    const canvas = photoCanvasRef.current;
    const img = loadedImageRef.current;
    if (!canvas || !img) return;

    const maxDim = 1440;
    let w = img.naturalWidth || 720;
    let h = img.naturalHeight || 960;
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

    // Pincel de privacidad (blur)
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

    // Stickers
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
        ctx.fillStyle = 'rgba(0,0,0,0.58)';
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
    if (step === 'edit' && rawImageUrl && loadedImageRef.current) {
      renderPhotoCanvas();
    }
  }, [step, rawImageUrl, filterIndex, photoOverlayText, photoTextColor, photoTextPos, stickers, blurStrokes]);

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = photoCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    if (isBlurBrushActive) {
      setBlurStrokes(prev => [...prev, { x: nx, y: ny, r: 0.08 }]);
    } else if (photoOverlayText.trim() && activeTool === 'text') {
      setPhotoTextPos({ x: nx, y: ny });
    }
  };

  // --- VIDEO HANDLERS ---
  const handleSelectVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 150 * 1024 * 1024) {
      setErrorMsg('El video supera los 150 MB. Elige un clip más corto (máx. 45 seg).');
      return;
    }

    setErrorMsg(null);
    let finalFile = file;

    // Subir directo sin re-codificar hasta 45 MB para conservar fluidez 30/60fps y audio original en móviles
    if (file.size > 45 * 1024 * 1024) {
      setIsCompressingVideo(true);
      setVideoCompressPct(5);
      try {
        finalFile = await compressVideoFile(file, (pct) => setVideoCompressPct(pct));
      } finally {
        setIsCompressingVideo(false);
        setVideoCompressPct(0);
      }
    }

    setVideoFile(finalFile);
    setVideoPreviewUrl(URL.createObjectURL(finalFile));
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

  // --- MUSIC SEARCH, LIVE PREVIEW & FRAGMENT SELECTOR ---
  const effectiveMusicEnd =
    musicClipLength > 0 && musicDuration > 0
      ? Math.min(musicDuration, musicStart + musicClipLength)
      : musicDuration > 0
      ? musicDuration
      : undefined;

  const playMusicFragment = (url: string, startSec: number, endSec?: number) => {
    if (!musicAudioRef.current) musicAudioRef.current = new Audio();
    const audio = musicAudioRef.current;

    const applyRangeAndPlay = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setMusicDuration(Math.floor(audio.duration));
      }
      const safeStart = Math.max(0, startSec);
      try {
        audio.currentTime = safeStart;
      } catch {
        // ignore if metadata not ready yet
      }
      audio.ontimeupdate = () => {
        if (endSec && endSec > safeStart && audio.currentTime >= endSec) {
          audio.currentTime = safeStart;
        }
      };
      audio.onended = () => {
        if (url === selectedMusicUrl) {
          audio.currentTime = safeStart;
          audio.play().catch(() => setPlayingPreviewUrl(null));
        } else {
          setPlayingPreviewUrl(null);
        }
      };
      audio.play().then(() => setPlayingPreviewUrl(url)).catch(() => {});
    };

    if (audio.src !== url) {
      audio.src = url;
      audio.onloadedmetadata = () => {
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? Math.floor(audio.duration) : 30;
        setMusicDuration(dur);
        const boundedEnd = endSec ? Math.min(dur, endSec) : dur;
        try {
          audio.currentTime = Math.min(startSec, Math.max(0, dur - 1));
        } catch {
          // ignore
        }
        audio.ontimeupdate = () => {
          if (boundedEnd > startSec && audio.currentTime >= boundedEnd) {
            audio.currentTime = startSec;
          }
        };
      };
      applyRangeAndPlay();
    } else {
      applyRangeAndPlay();
    }
  };

  const handleSearchMusic = async () => {
    if (!musicQuery.trim()) return;
    setIsSearchingMusic(true);
    const results = await mediaContentService.searchMusicPreviews(musicQuery);
    setMusicResults(results);
    setIsSearchingMusic(false);
  };

  const handleTogglePreviewSong = (url: string) => {
    if (!musicAudioRef.current) musicAudioRef.current = new Audio();
    if (playingPreviewUrl === url) {
      musicAudioRef.current.pause();
      setPlayingPreviewUrl(null);
    } else {
      if (url === selectedMusicUrl) {
        playMusicFragment(url, musicStart, effectiveMusicEnd);
      } else {
        musicAudioRef.current.ontimeupdate = null;
        musicAudioRef.current.src = url;
        musicAudioRef.current.play().catch(() => {});
        setPlayingPreviewUrl(url);
        musicAudioRef.current.onended = () => setPlayingPreviewUrl(null);
      }
    }
  };

  const handleSelectTrackForPost = (trackName: string, url: string, file: File | null = null) => {
    setLocalMusicFile(file);
    setSelectedMusicTrack(trackName);
    setSelectedMusicUrl(url);
    setMusicStart(0);
    setMusicClipLength(30);
    setMusicDuration(30);
    // Reproducir de inmediato al elegir la canción para escuchar el fragmento en vivo
    playMusicFragment(url, 0, 30);
  };

  const handleSelectLocalMusic = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    const cleanName = file.name.replace(/\.[^.]+$/, '');
    handleSelectTrackForPost(cleanName, objUrl, file);
    e.target.value = '';
  };

  const handleRemoveSelectedMusic = () => {
    if (musicAudioRef.current) {
      musicAudioRef.current.pause();
      musicAudioRef.current.ontimeupdate = null;
    }
    setPlayingPreviewUrl(null);
    setSelectedMusicTrack('');
    setSelectedMusicUrl('');
    setLocalMusicFile(null);
    setMusicStart(0);
    setMusicDuration(30);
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
      setErrorMsg('No pudimos acceder al micrófono. Revisa los permisos.');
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

  // Verificar si ya hay contenido listo para avanzar al paso "Siguiente"
  const canProceedToDetails = (() => {
    if (isCameraOpen || isRecordingAudio) return false;
    if (mode === 'image') return !!rawImageUrl;
    if (mode === 'video') return !!videoFile;
    if (mode === 'audio') return !!processedAudioBlob;
    if (mode === 'text') return textBody.trim().length > 0;
    if (mode === 'poll') return pollQuestion.trim().length > 0 && pollOptions.filter(o => o.trim()).length >= 2;
    return false;
  })();

  // Pasar del Paso 1 (Edición) al Paso 2 (Título, Descripción y Publicar)
  const handleGoToDetails = () => {
    setErrorMsg(null);
    setActiveTool('none');
    if (mode === 'image' && photoCanvasRef.current) {
      const snap = snapshotCurrentSlide();
      if (snap) setBakedPreviewDataUrl(snap);
    }
    setStep('details');
  };

  // --- PUBLISH ---
  const handleFinalPublish = async () => {
    setErrorMsg(null);
    setIsPublishing(true);

    try {
      const folder = target === 'story' ? 'stories' : 'communities';

      let finalMusicUrl = selectedMusicUrl || undefined;
      if (localMusicFile) {
        const musicRes = await storageService.uploadMedia(localMusicFile, 'audio');
        finalMusicUrl = musicRes.url;
      }
      if (finalMusicUrl) {
        const endSec =
          musicClipLength > 0 && musicDuration > 0
            ? Math.min(musicDuration, musicStart + musicClipLength)
            : undefined;
        finalMusicUrl = appendAudioFragment(finalMusicUrl, musicStart, endSec);
      }

      if (mode === 'image') {
        const slidesToUpload = photoSlides.length > 0
          ? photoSlides.map((s, idx) =>
              idx === activePhotoSlideIdx && bakedPreviewDataUrl
                ? { ...s, bakedDataUrl: bakedPreviewDataUrl }
                : s
            )
          : bakedPreviewDataUrl
          ? [{ id: 'single', rawSrc: bakedPreviewDataUrl, bakedDataUrl: bakedPreviewDataUrl, filterIndex: 0 }]
          : [];

        if (slidesToUpload.length === 0) {
          setErrorMsg('Elige o toma al menos una foto primero.');
          setIsPublishing(false);
          return;
        }

        const uploadedUrls: string[] = [];
        for (let i = 0; i < slidesToUpload.length; i++) {
          const slide = slidesToUpload[i];
          const srcToUpload = slide.bakedDataUrl || slide.rawSrc;
          const resp = await fetch(srcToUpload);
          const blob = await resp.blob();
          const bakedFile = new File([blob], `burbuja-photo-${Date.now()}-${i}.webp`, { type: blob.type || 'image/webp' });
          const upload = await storageService.uploadMedia(bakedFile, folder);
          uploadedUrls.push(upload.url);
        }

        await onPublish({
          type: 'image',
          mediaUrl: uploadedUrls[0],
          mediaUrls: uploadedUrls.length > 1 ? uploadedUrls : undefined,
          title: postTitle.trim() || undefined,
          content: caption.trim() || 'Compartiendo un momento en Burbuja 🫧',
          musicTrack: selectedMusicTrack || undefined,
          musicPreviewUrl: finalMusicUrl,
          isSensitive,
          allowRepost,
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
          title: postTitle.trim() || undefined,
          content: caption.trim() || 'Nuevo video en Burbuja 🎬',
          filterCss: selectedFilter.css !== 'none' ? selectedFilter.css : undefined,
          trimStart,
          trimEnd,
          overlayText: videoOverlayText.trim() || undefined,
          overlayImageUrl: overlayImgUrl,
          musicTrack: selectedMusicTrack || undefined,
          musicPreviewUrl: finalMusicUrl,
          isSensitive,
          allowRepost,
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
          title: postTitle.trim() || undefined,
          content: caption.trim() || 'Nota de voz en Burbuja 🎙️',
          postBg: audioBg,
          allowRepost,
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
          title: postTitle.trim() || undefined,
          content: textBody.trim(),
          postBg: textBg,
          textColor,
          textFont,
          textFrame,
          allowRepost,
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
          content: caption.trim() || pollQuestion.trim(),
          pollQuestion: pollQuestion.trim(),
          pollOptions: cleanOpts.map((text, idx) => ({ id: `opt-${idx}`, text, votes: 0 })),
          postBg: pollBg,
          allowRepost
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
    { id: 'image', label: 'Foto', icon: <Camera className="w-3.5 h-3.5" /> },
    { id: 'video', label: 'Video', icon: <Video className="w-3.5 h-3.5" /> },
    { id: 'audio', label: 'Audio', icon: <Mic className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'Texto', icon: <Type className="w-3.5 h-3.5" /> },
    ...(target === 'community' ? [{ id: 'poll' as PostType, label: 'Encuesta', icon: <BarChart2 className="w-3.5 h-3.5" /> }] : [])
  ];

  return (
    <div className="studio-dark-canvas fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 dark:bg-black/90 backdrop-blur-md animate-in fade-in duration-200 sm:p-4">
      <div
        className="studio-shell relative w-full max-w-md h-[100dvh] sm:h-[90vh] sm:max-h-[780px] sm:rounded-3xl bg-white dark:bg-slate-950 text-slate-900 dark:text-white border-0 sm:border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl"
      >
        {/* ==================== HEADER SIEMPRE VISIBLE (CON SIGUIENTE / PUBLICAR) ==================== */}
        <div
          className="studio-header px-3.5 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 z-30"
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (step === 'details') {
                  setStep('edit');
                } else {
                  stopAllStreams();
                  onClose();
                }
              }}
              className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-white transition-colors cursor-pointer shrink-0"
              title={step === 'details' ? 'Volver a editar' : 'Cerrar'}
            >
              {step === 'details' ? <ArrowLeft className="w-4 h-4" /> : <X className="w-4 h-4" />}
            </button>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate text-slate-900 dark:text-white">
                {step === 'details'
                  ? 'Detalles y Publicar'
                  : target === 'story'
                  ? 'Nueva Historia (24h)'
                  : communityName || 'Nueva Publicación'}
              </h3>
              <p className="text-[10px] truncate text-slate-500 dark:text-slate-400">
                {step === 'details'
                  ? 'Paso 2 de 2 • Agrega título y descripción'
                  : 'Paso 1 de 2 • Edita tu contenido'}
              </p>
            </div>
          </div>

          {/* Botón Primario en Header (NUNCA se pierde en móvil) */}
          {step === 'edit' ? (
            <button
              type="button"
              disabled={!canProceedToDetails}
              onClick={handleGoToDetails}
              className="keep-white px-4 py-2 rounded-full bg-gradient-to-r from-pink-600 to-purple-600 disabled:opacity-40 text-white text-xs font-black flex items-center gap-1 shadow-lg active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <span>Siguiente</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={isPublishing}
              onClick={handleFinalPublish}
              className="keep-white px-4 py-2 rounded-full bg-gradient-to-r from-pink-600 via-purple-600 to-cyan-600 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 shadow-lg active:scale-95 transition-all cursor-pointer shrink-0"
            >
              {isPublishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{isPublishing ? 'Subiendo...' : 'Publicar'}</span>
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="mx-3 mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/90 border border-rose-200 dark:border-rose-500/50 text-rose-700 dark:text-rose-200 text-xs font-bold shrink-0">
            ⚠️ {errorMsg}
          </div>
        )}

        {/* ==================== PASO 1: ESTUDIO DE EDICIÓN ==================== */}
        {step === 'edit' && (() => {
          const hasLoadedMedia =
            (mode === 'image' && !!rawImageUrl) ||
            (mode === 'video' && !!videoPreviewUrl) ||
            (mode === 'audio' && !!processedAudioUrl) ||
            isCameraOpen;

          const triggerModeSwitch = (targetMode: PostType) => {
            const meta = modes.find((m) => m.id === targetMode);
            stopAllStreams();
            setMode(targetMode);
            setActiveTool('none');
            setErrorMsg(null);
            if (meta) {
              setModeBubblePop({ label: meta.label, key: Date.now() });
              window.setTimeout(() => {
                setModeBubblePop((curr) => (curr && curr.label === meta.label ? null : curr));
              }, 950);
            }
          };

          const handleModeTouchStart = (clientX: number) => {
            if (hasLoadedMedia) return;
            modeSwipeStartXRef.current = clientX;
          };

          const handleModeTouchEnd = (clientX: number) => {
            if (hasLoadedMedia || modeSwipeStartXRef.current === null) return;
            const dx = clientX - modeSwipeStartXRef.current;
            modeSwipeStartXRef.current = null;
            if (Math.abs(dx) < 42) return;
            const currentIdx = modes.findIndex((m) => m.id === mode);
            if (currentIdx === -1) return;
            const nextIdx = dx < 0
              ? (currentIdx + 1) % modes.length
              : (currentIdx - 1 + modes.length) % modes.length;
            triggerModeSwitch(modes[nextIdx].id);
          };

          return (
          <div
            className="studio-surface flex-1 relative flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950"
            onTouchStart={(e) => handleModeTouchStart(e.touches[0].clientX)}
            onTouchEnd={(e) => handleModeTouchEnd(e.changedTouches[0].clientX)}
          >
            {/* Burbuja iridiscente que explota al deslizar entre modos */}
            {modeBubblePop && (
              <div
                key={modeBubblePop.key}
                className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center"
              >
                <div
                  className="animate-bubble-mode-pop px-7 py-5 rounded-full border-2 border-sky-300/90 shadow-2xl flex flex-col items-center justify-center gap-1"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 25%, rgba(255,255,255,0.95) 0%, rgba(186,230,253,0.9) 45%, rgba(192,132,252,0.85) 85%, rgba(236,72,153,0.85) 100%)',
                    boxShadow: '0 12px 40px rgba(56, 189, 248, 0.45), inset 0 2px 12px rgba(255,255,255,0.9)',
                  }}
                >
                  <span className="text-2xl leading-none">🫧</span>
                  <span className="text-sm font-black tracking-wide text-slate-900">
                    {modeBubblePop.label}
                  </span>
                </div>
              </div>
            )}

            {/* Overlay de compresión automática de video */}
            {isCompressingVideo && (
              <div className="absolute inset-0 z-40 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center gap-3 p-6 text-center">
                <Loader2 className="w-10 h-10 text-purple-600 animate-spin" />
                <p className="text-sm font-black text-slate-900 dark:text-white">
                  Optimizando y comprimiendo video... {videoCompressPct}%
                </p>
                <div className="w-56 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-500 transition-all duration-200"
                    style={{ width: `${Math.max(8, videoCompressPct)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Manteniendo buena calidad con menor peso para subir más rápido.
                </p>
              </div>
            )}

            {/* Indicador sutil inferior para deslizar entre modos (solo cuando no hay archivo cargado) */}
            {!hasLoadedMedia && (
              <div className="absolute bottom-3 inset-x-0 z-30 flex flex-col items-center gap-1.5 pointer-events-auto">
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm backdrop-blur-md">
                  {modes.map((m) => {
                    const active = mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => triggerModeSwitch(m.id)}
                        className={`transition-all rounded-full cursor-pointer ${
                          active
                            ? 'px-2.5 py-0.5 text-[10px] font-black keep-white bg-gradient-to-r from-pink-500 to-purple-600 text-white'
                            : 'w-2 h-2 bg-slate-300 dark:bg-slate-600 hover:bg-purple-400'
                        }`}
                        title={m.label}
                      >
                        {active ? m.label : ''}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                  ← Desliza para cambiar de modo →
                </span>
              </div>
            )}

            {/* Inputs ocultos */}
            <input ref={photoInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleSelectPhotoFile} />
            <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={handleSelectVideoFile} />
            <input ref={videoOverlayImgInputRef} type="file" accept="image/*" className="hidden" onChange={handleSelectVideoOverlayImage} />
            <input ref={localMusicInputRef} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" className="hidden" onChange={handleSelectLocalMusic} />

            {/* CÁMARA EN VIVO (FOTO O VIDEO) */}
            {isCameraOpen && (mode === 'image' || mode === 'video') && (
              <div className="relative flex-1 w-full bg-black overflow-hidden">
                <video
                  ref={cameraVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
                />
                {isRecordingVideo && (
                  <div className="absolute top-4 left-4 px-3 py-1 rounded-full bg-rose-600 text-xs font-black flex items-center gap-1.5 animate-pulse" style={{ color: '#ffffff' }}>
                    <span className="w-2 h-2 rounded-full bg-white" />
                    <span>00:{String(videoRecordSeconds).padStart(2, '0')} / 00:45</span>
                  </div>
                )}
                <div className="absolute bottom-6 inset-x-0 flex items-center justify-center gap-6">
                  <button
                    type="button"
                    onClick={() => startCamera(facingMode === 'user' ? 'environment' : 'user')}
                    className="p-3.5 rounded-full bg-black/60 border border-white/25 backdrop-blur-md cursor-pointer"
                    style={{ color: '#ffffff' }}
                  >
                    <SwitchCamera className="w-5 h-5" />
                  </button>
                  {mode === 'image' ? (
                    <button
                      type="button"
                      onClick={handleCapturePhotoFromCamera}
                      className="w-18 h-18 rounded-full bg-white border-4 border-pink-500 shadow-2xl active:scale-90 transition-transform cursor-pointer"
                    />
                  ) : isRecordingVideo ? (
                    <button
                      type="button"
                      onClick={handleStopVideoRecording}
                      className="w-18 h-18 rounded-full bg-rose-600 border-4 border-white flex items-center justify-center shadow-2xl active:scale-90 transition-transform cursor-pointer"
                    >
                      <Square className="w-6 h-6 fill-white" style={{ color: '#ffffff' }} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartVideoRecording}
                      className="w-18 h-18 rounded-full bg-rose-500 border-4 border-white shadow-2xl active:scale-90 transition-transform cursor-pointer"
                    />
                  )}
                  <button
                    type="button"
                    onClick={stopAllStreams}
                    className="p-3.5 rounded-full bg-black/60 border border-white/25 backdrop-blur-md cursor-pointer"
                    style={{ color: '#ffffff' }}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            )}

            {/* 1. EDITOR DE FOTO ESTILO IG/TIKTOK (SWIPE PARA FILTROS + BARRA LATERAL) */}
            {mode === 'image' && !isCameraOpen && (
              !rawImageUrl ? (
                <div className="studio-surface flex-1 flex flex-col items-center justify-center gap-5 p-6 text-center bg-slate-50 dark:bg-slate-950">
                  <div className="w-20 h-20 rounded-full bg-pink-100 dark:bg-pink-500/15 border border-pink-300 dark:border-pink-500/40 flex items-center justify-center">
                    <Camera className="w-9 h-9 text-pink-500 dark:text-pink-400" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-black text-slate-900 dark:text-white">Sube 1 o hasta 10 fotos</p>
                    <p className="text-xs max-w-xs text-slate-500 dark:text-slate-400">
                      Crea una foto o un carrusel (máx. 10), desliza para cambiar filtros, añade texto, stickers o difumina zonas privadas.
                    </p>
                  </div>
                  <div className="flex gap-3 w-full max-w-xs">
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="flex-1 py-3 px-4 rounded-2xl bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-black flex items-center justify-center gap-2 border border-slate-200 dark:border-slate-700 shadow-sm cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                      <span>Galería</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startCamera('environment')}
                      className="keep-white flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-pink-600 to-purple-600 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Cámara</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className="relative flex-1 w-full bg-black flex items-center justify-center overflow-hidden select-none"
                  onTouchStart={(e) => handleSwipeStart(e.touches[0].clientX)}
                  onTouchEnd={(e) => handleSwipeEnd(e.changedTouches[0].clientX)}
                  onMouseDown={(e) => handleSwipeStart(e.clientX)}
                  onMouseUp={(e) => handleSwipeEnd(e.clientX)}
                >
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
                    className={`max-h-full max-w-full w-auto h-auto object-contain ${isBlurBrushActive ? 'touch-none cursor-crosshair' : ''}`}
                  />

                  {/* Insignia flotante de filtro al deslizar */}
                  {filterBadgeText && (
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-full bg-black/75 backdrop-blur-md border border-white/20 text-xs font-black animate-in fade-in zoom-in-95 pointer-events-none" style={{ color: '#ffffff' }}>
                      ✨ {filterBadgeText}
                    </div>
                  )}

                  {/* Hint superior de Swipe de Filtros */}
                  {!filterBadgeText && !isBlurBrushActive && (
                    <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[10px] font-bold pointer-events-none" style={{ color: '#e2e8f0' }}>
                      ↔ Desliza para filtros • {selectedFilter.label}
                    </div>
                  )}

                  {isBlurBrushActive && (
                    <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-full bg-cyan-600 text-[10px] font-black" style={{ color: '#ffffff' }}>
                        🖌️ Desliza para difuminar
                      </span>
                      {blurStrokes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setBlurStrokes(prev => prev.slice(0, -3))}
                          className="p-1.5 rounded-full bg-black/70 border border-white/20 cursor-pointer"
                          style={{ color: '#ffffff' }}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {selectedMusicTrack && selectedMusicUrl && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePreviewSong(selectedMusicUrl);
                      }}
                      className="absolute bottom-16 left-3 z-20 max-w-[68%] px-3 py-1.5 rounded-full bg-black/75 hover:bg-black/90 backdrop-blur-md border border-pink-400/50 text-[11px] font-bold flex items-center gap-1.5 truncate cursor-pointer active:scale-95 transition-transform"
                      style={{ color: '#fbcfe8' }}
                      title="Tocar para reproducir o pausar música"
                    >
                      {playingPreviewUrl === selectedMusicUrl ? (
                        <Pause className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                      )}
                      <span className="truncate">{selectedMusicTrack}</span>
                      <span className="text-[9px] text-pink-200/80 shrink-0">
                        {formatSeconds(musicStart)}–{formatSeconds(effectiveMusicEnd || musicDuration)}
                      </span>
                    </button>
                  )}

                  {/* BARRA LATERAL DERECHA FLOTANTE (ESTILO TIKTOK / IG) */}
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTool('none');
                        setIsBlurBrushActive(false);
                        setIsPhotoCropOpen(true);
                      }}
                      className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                    >
                      <div className="p-2.5 rounded-full bg-black/60 border border-white/20 backdrop-blur-md shadow-lg" style={{ color: '#ffffff' }}>
                        <Crop className="w-4 h-4" />
                      </div>
                      <span className="text-[9px] font-bold drop-shadow" style={{ color: '#ffffff' }}>Recortar</span>
                    </button>
                    {[
                      { id: 'text' as ActiveToolDrawer, label: 'Texto', icon: <Type className="w-4 h-4" /> },
                      { id: 'filters' as ActiveToolDrawer, label: 'Filtros', icon: <SlidersHorizontal className="w-4 h-4" /> },
                      { id: 'stickers' as ActiveToolDrawer, label: 'Stickers', icon: <Smile className="w-4 h-4" /> },
                      { id: 'music' as ActiveToolDrawer, label: 'Música', icon: <Music className="w-4 h-4" /> }
                    ].map(tool => (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => {
                          setIsBlurBrushActive(false);
                          setActiveTool(prev => (prev === tool.id ? 'none' : tool.id));
                        }}
                        className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                      >
                        <div
                          className={`p-2.5 rounded-full backdrop-blur-md border shadow-lg ${
                            activeTool === tool.id
                              ? 'bg-pink-600 border-pink-300'
                              : 'bg-black/60 border-white/20'
                          }`}
                          style={{ color: '#ffffff' }}
                        >
                          {tool.icon}
                        </div>
                        <span className="text-[9px] font-bold drop-shadow" style={{ color: '#ffffff' }}>
                          {tool.label}
                        </span>
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => {
                        setActiveTool('none');
                        setIsBlurBrushActive(prev => !prev);
                      }}
                      className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                    >
                      <div
                        className={`p-2.5 rounded-full backdrop-blur-md border shadow-lg ${
                          isBlurBrushActive ? 'bg-cyan-600 border-cyan-300' : 'bg-black/60 border-white/20'
                        }`}
                        style={{ color: '#ffffff' }}
                      >
                        <EyeOff className="w-4 h-4" />
                      </div>
                      <span className="text-[9px] font-bold drop-shadow" style={{ color: '#ffffff' }}>Blur</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemovePhotoSlide(activePhotoSlideIdx)}
                      className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                    >
                      <div className="p-2.5 rounded-full bg-rose-950/80 border border-rose-500/40 backdrop-blur-md shadow-lg" style={{ color: '#fda4af' }}>
                        <Trash2 className="w-4 h-4" />
                      </div>
                      <span className="text-[9px] font-bold drop-shadow" style={{ color: '#fda4af' }}>Quitar</span>
                    </button>
                  </div>

                  {/* TIRA INFERIOR DEL CARRUSEL (1 a 10 FOTOS) */}
                  <div className="absolute bottom-2.5 inset-x-3 z-20 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 px-2 rounded-2xl bg-black/70 backdrop-blur-md border border-white/15">
                    {photoSlides.map((slide, idx) => (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => handleSwitchPhotoSlide(idx)}
                        className={`relative w-10 h-10 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                          idx === activePhotoSlideIdx ? 'border-pink-400 scale-105 shadow-lg' : 'border-white/20 opacity-75'
                        }`}
                      >
                        <img src={slide.bakedDataUrl || slide.rawSrc} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                        <span className="absolute bottom-0 right-0 px-1 text-[8px] font-black bg-black/75" style={{ color: '#ffffff' }}>
                          {idx + 1}
                        </span>
                      </button>
                    ))}
                    {photoSlides.length < 10 && (
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="h-10 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-dashed border-white/40 flex items-center gap-1 text-[10px] font-black shrink-0 cursor-pointer"
                        style={{ color: '#ffffff' }}
                        title="Agregar más fotos (máx 10)"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{photoSlides.length}/10</span>
                      </button>
                    )}
                  </div>
                </div>
              )
            )}

            {/* 2. EDITOR DE VIDEO ESTILO TIKTOK / IG (SWIPE PARA FILTROS + BARRA LATERAL) */}
            {mode === 'video' && !isCameraOpen && (
              !videoPreviewUrl ? (
                <div className="studio-surface flex-1 flex flex-col items-center justify-center gap-5 p-6 text-center bg-slate-50 dark:bg-slate-950">
                  <div className="w-20 h-20 rounded-full bg-purple-100 dark:bg-purple-500/15 border border-purple-300 dark:border-purple-500/40 flex items-center justify-center">
                    <Video className="w-9 h-9 text-purple-600 dark:text-purple-400" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base font-black text-slate-900 dark:text-white">Sube o graba un video</p>
                    <p className="text-xs max-w-xs text-slate-500 dark:text-slate-400">
                      Desliza para filtros, recorta duración, añade texto, imagen encima y música (compresión automática).
                    </p>
                  </div>
                  <div className="flex gap-3 w-full max-w-xs">
                    <button
                      type="button"
                      onClick={() => videoInputRef.current?.click()}
                      className="flex-1 py-3 px-4 rounded-2xl bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-black flex items-center justify-center gap-2 border border-slate-200 dark:border-slate-700 shadow-sm cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                      <span>Galería</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startCamera('environment')}
                      className="keep-white flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-pink-600 to-purple-600 text-white text-xs font-black flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                      <span>Grabar</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className="relative flex-1 w-full bg-black flex items-center justify-center overflow-hidden select-none"
                  onTouchStart={(e) => handleSwipeStart(e.touches[0].clientX)}
                  onTouchEnd={(e) => handleSwipeEnd(e.changedTouches[0].clientX)}
                  onMouseDown={(e) => handleSwipeStart(e.clientX)}
                  onMouseUp={(e) => handleSwipeEnd(e.clientX)}
                >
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
                    autoPlay
                    playsInline
                    loop
                    controls
                    className="max-h-full w-full object-contain"
                  />

                  {filterBadgeText && (
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-full bg-black/75 backdrop-blur-md border border-white/20 text-xs font-black pointer-events-none" style={{ color: '#ffffff' }}>
                      ✨ {filterBadgeText}
                    </div>
                  )}

                  {!filterBadgeText && (
                    <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[10px] font-bold pointer-events-none" style={{ color: '#e2e8f0' }}>
                      ↔ Desliza para filtros • {selectedFilter.label}
                    </div>
                  )}

                  {videoOverlayImagePreview && (
                    <div className="absolute top-12 left-3 w-20 h-20 rounded-xl overflow-hidden border-2 border-white shadow-xl pointer-events-none z-10">
                      <img src={videoOverlayImagePreview} alt="Overlay" className="w-full h-full object-cover" />
                    </div>
                  )}

                  {videoOverlayText.trim() && (
                    <div className="absolute bottom-16 inset-x-12 text-center pointer-events-none z-10">
                      <span className="inline-block px-3.5 py-1.5 rounded-xl bg-black/65 font-bold text-xs backdrop-blur-sm border border-white/15" style={{ color: '#ffffff' }}>
                        {videoOverlayText}
                      </span>
                    </div>
                  )}

                  {selectedMusicTrack && selectedMusicUrl && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePreviewSong(selectedMusicUrl);
                      }}
                      className="absolute bottom-3 left-3 z-20 max-w-[68%] px-3 py-1.5 rounded-full bg-black/75 hover:bg-black/90 backdrop-blur-md border border-pink-400/50 text-[11px] font-bold flex items-center gap-1.5 truncate cursor-pointer active:scale-95 transition-transform"
                      style={{ color: '#fbcfe8' }}
                      title="Tocar para reproducir o pausar música"
                    >
                      {playingPreviewUrl === selectedMusicUrl ? (
                        <Pause className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                      )}
                      <span className="truncate">{selectedMusicTrack}</span>
                      <span className="text-[9px] text-pink-200/80 shrink-0">
                        {formatSeconds(musicStart)}–{formatSeconds(effectiveMusicEnd || musicDuration)}
                      </span>
                    </button>
                  )}

                  {/* BARRA LATERAL DERECHA FLOTANTE PARA VIDEO */}
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2.5">
                    {[
                      { id: 'trim' as ActiveToolDrawer, label: 'Cortar', icon: <Scissors className="w-4 h-4" /> },
                      { id: 'filters' as ActiveToolDrawer, label: 'Filtros', icon: <SlidersHorizontal className="w-4 h-4" /> },
                      { id: 'text' as ActiveToolDrawer, label: 'Texto', icon: <Type className="w-4 h-4" /> },
                      { id: 'music' as ActiveToolDrawer, label: 'Música', icon: <Music className="w-4 h-4" /> }
                    ].map(tool => (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => setActiveTool(prev => (prev === tool.id ? 'none' : tool.id))}
                        className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                      >
                        <div
                          className={`p-2.5 rounded-full backdrop-blur-md border shadow-lg ${
                            activeTool === tool.id ? 'bg-purple-600 border-purple-300' : 'bg-black/60 border-white/20'
                          }`}
                          style={{ color: '#ffffff' }}
                        >
                          {tool.icon}
                        </div>
                        <span className="text-[9px] font-bold drop-shadow" style={{ color: '#ffffff' }}>{tool.label}</span>
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => videoOverlayImgInputRef.current?.click()}
                      className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                    >
                      <div className="p-2.5 rounded-full bg-black/60 border border-white/20 backdrop-blur-md shadow-lg" style={{ color: '#ffffff' }}>
                        <ImageIcon className="w-4 h-4" />
                      </div>
                      <span className="text-[9px] font-bold drop-shadow" style={{ color: '#ffffff' }}>Imagen</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setVideoFile(null);
                        setVideoPreviewUrl(null);
                        setVideoOverlayImageFile(null);
                        setVideoOverlayImagePreview(null);
                        setActiveTool('none');
                      }}
                      className="flex flex-col items-center gap-0.5 cursor-pointer active:scale-90 transition-transform"
                    >
                      <div className="p-2.5 rounded-full bg-rose-950/80 border border-rose-500/40 backdrop-blur-md shadow-lg" style={{ color: '#fda4af' }}>
                        <Trash2 className="w-4 h-4" />
                      </div>
                      <span className="text-[9px] font-bold drop-shadow" style={{ color: '#fda4af' }}>Quitar</span>
                    </button>
                  </div>
                </div>
              )
            )}

            {/* 3. EDITOR DE AUDIO + DISTORSIÓN DE VOZ */}
            {mode === 'audio' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-950">
                <div
                  className="rounded-3xl p-6 flex flex-col items-center justify-center gap-4 border border-white/15 shadow-xl min-h-[220px]"
                  style={{ background: audioBg }}
                >
                  <div className={`w-20 h-20 rounded-full flex items-center justify-center border-2 border-white/40 backdrop-blur-md ${isRecordingAudio ? 'bg-rose-600 animate-pulse scale-110' : 'bg-black/30'}`}>
                    <Mic className="w-9 h-9" style={{ color: '#ffffff' }} />
                  </div>
                  <div className="text-center">
                    <p className="text-xl font-black font-mono" style={{ color: '#ffffff' }}>
                      00:{String(audioRecordSeconds).padStart(2, '0')}
                    </p>
                    <p className="text-xs" style={{ color: '#f1f5f9' }}>
                      {isRecordingAudio ? 'Grabando... toca detener al terminar' : rawAudioBlob ? 'Elige un efecto de voz abajo y dale a Siguiente' : 'Toca grabar para crear tu audio'}
                    </p>
                  </div>
                  {!isRecordingAudio ? (
                    <button
                      type="button"
                      onClick={handleStartAudioRecording}
                      className="px-5 py-2.5 rounded-full bg-white font-black text-xs shadow-lg active:scale-95 flex items-center gap-1.5 cursor-pointer"
                      style={{ color: '#0f172a' }}
                    >
                      <Mic className="w-4 h-4 text-rose-600" />
                      {rawAudioBlob ? 'Grabar de nuevo' : 'Grabar Audio'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopAudioRecording}
                      className="px-5 py-2.5 rounded-full bg-rose-600 font-black text-xs shadow-lg active:scale-95 flex items-center gap-1.5 cursor-pointer"
                      style={{ color: '#ffffff' }}
                    >
                      <Square className="w-4 h-4 fill-white" />
                      Detener
                    </button>
                  )}
                </div>

                {rawAudioBlob && (
                  <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold flex items-center gap-1.5" style={{ color: '#ffffff' }}>
                        <Wand2 className="w-4 h-4 text-pink-400" /> Distorsión de Voz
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
                          className={`p-2 rounded-xl border text-center cursor-pointer ${
                            selectedVoiceEffect === opt.id ? 'bg-pink-600 border-pink-400' : 'bg-slate-950 border-slate-800'
                          }`}
                          style={{ color: '#ffffff' }}
                        >
                          <div className="text-base">{opt.emoji}</div>
                          <div className="text-[10px] font-bold mt-0.5 truncate">{opt.label}</div>
                        </button>
                      ))}
                    </div>
                    {processedAudioUrl && <audio key={processedAudioUrl} src={processedAudioUrl} controls className="w-full h-9 mt-1" />}
                  </div>
                )}

                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: '#94a3b8' }}>Fondo de burbuja</p>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {BG_PRESETS.slice(0, 9).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setAudioBg(preset.bg)}
                        className={`w-8 h-8 rounded-full shrink-0 border-2 cursor-pointer ${audioBg === preset.bg ? 'border-white scale-110' : 'border-transparent'}`}
                        style={{ background: preset.bg }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 4. EDITOR DE TEXTO CON MARCO DE BURBUJA */}
            {mode === 'text' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950">
                <div
                  className="aspect-[4/5] max-h-[340px] w-full rounded-3xl p-5 flex items-center justify-center text-center border border-white/15 shadow-xl overflow-hidden"
                  style={{ background: textBg }}
                >
                  <TextBubbleFrame isShortText={textBody.length <= 85} frame={textFrame}>
                    <textarea
                      value={textBody}
                      onChange={(e) => setTextBody(e.target.value)}
                      placeholder="Escribe tu mensaje dentro de la burbuja..."
                      maxLength={320}
                      rows={textBody.length <= 85 ? 4 : 6}
                      className={`w-full text-center text-lg resize-none focus:outline-none ${textFont}`}
                      style={{ backgroundColor: 'transparent', color: textColor, border: 'none' }}
                    />
                  </TextBubbleFrame>
                </div>

                {/* Toggle Marco Burbuja vs Sin marco */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTextFrame('bubble')}
                    className={`flex-1 py-2 rounded-xl text-xs font-black border cursor-pointer ${
                      textFrame === 'bubble' ? 'bg-sky-500/30 border-sky-400' : 'bg-slate-900 border-slate-800'
                    }`}
                    style={{ color: '#ffffff' }}
                  >
                    🫧 Marco Burbuja
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextFrame('none')}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      textFrame === 'none' ? 'bg-pink-600/40 border-pink-400' : 'bg-slate-900 border-slate-800'
                    }`}
                    style={{ color: '#ffffff' }}
                  >
                    ✨ Sin marco
                  </button>
                </div>

                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: '#94a3b8' }}>Color / Bandera de Fondo</p>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {BG_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setTextBg(preset.bg)}
                        className={`w-8 h-8 rounded-full shrink-0 border-2 cursor-pointer ${textBg === preset.bg ? 'border-white scale-110' : 'border-slate-700'}`}
                        style={{ background: preset.bg }}
                        title={preset.label}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: '#94a3b8' }}>Color de Letra</p>
                    <div className="flex gap-1.5">
                      {TEXT_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setTextColor(c)}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer ${textColor === c ? 'border-pink-400 scale-110' : 'border-slate-700'}`}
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
                      className={`px-3 py-1.5 rounded-xl text-xs border cursor-pointer shrink-0 ${textFont === fp.id ? 'bg-pink-600 border-pink-400 font-bold' : 'bg-slate-900 border-slate-800'}`}
                      style={{ color: '#ffffff' }}
                    >
                      {fp.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 5. EDITOR DE ENCUESTA */}
            {mode === 'poll' && target === 'community' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950">
                <div className="rounded-3xl p-5 border border-white/15 space-y-3" style={{ background: pollBg }}>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/40 text-[10px] font-bold" style={{ color: '#ffffff' }}>
                    <BarChart2 className="w-3 h-3 text-pink-300" /> Encuesta de Comunidad
                  </span>
                  <input
                    type="text"
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder="¿Cuál es tu pregunta?"
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm font-bold focus:outline-none"
                    style={{ backgroundColor: 'rgba(15,23,42,0.75)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.25)' }}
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
                          className="flex-1 px-3 py-2 rounded-xl text-xs focus:outline-none"
                          style={{ backgroundColor: 'rgba(15,23,42,0.65)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.2)' }}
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
                        className="w-full py-2 rounded-xl bg-black/30 border border-dashed border-white/35 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                        style={{ color: '#ffffff' }}
                      >
                        <Plus className="w-3.5 h-3.5" /> Añadir opción
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 overflow-x-auto no-scrollbar">
                  {BG_PRESETS.slice(0, 8).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setPollBg(preset.bg)}
                      className={`w-7 h-7 rounded-full shrink-0 border-2 cursor-pointer ${pollBg === preset.bg ? 'border-white scale-110' : 'border-transparent'}`}
                      style={{ background: preset.bg }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* ==================== PANEL INFERIOR DESPLEGABLE DE HERRAMIENTAS ==================== */}
            {activeTool !== 'none' && (mode === 'image' || mode === 'video') && (
              <div
                className="p-3.5 border-t border-slate-800 space-y-2.5 shrink-0 z-30 animate-in slide-in-from-bottom-4 duration-150"
                style={{ backgroundColor: '#0f172a' }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider" style={{ color: '#f472b6' }}>
                    {activeTool === 'filters' && 'Filtros (o desliza ↔ sobre la pantalla)'}
                    {activeTool === 'text' && 'Texto sobre el contenido'}
                    {activeTool === 'stickers' && 'Stickers LGBTIQA+'}
                    {activeTool === 'music' && 'Música (Previews 30s o desde tu móvil)'}
                    {activeTool === 'trim' && `Recortar Video (${trimStart}s → ${trimEnd}s)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTool('none')}
                    className="px-2.5 py-1 rounded-full bg-slate-800 text-[11px] font-bold cursor-pointer"
                    style={{ color: '#ffffff' }}
                  >
                    Listo
                  </button>
                </div>

                {activeTool === 'filters' && (
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {IMAGE_FILTERS.map((f, idx) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFilterIndex(idx)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 border cursor-pointer ${
                          filterIndex === idx ? 'bg-pink-600 border-pink-400' : 'bg-slate-950 border-slate-800'
                        }`}
                        style={{ color: '#ffffff' }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}

                {activeTool === 'text' && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={mode === 'image' ? photoOverlayText : videoOverlayText}
                      onChange={(e) => (mode === 'image' ? setPhotoOverlayText(e.target.value) : setVideoOverlayText(e.target.value))}
                      placeholder={mode === 'image' ? 'Escribe texto (toca la foto para moverlo)...' : 'Texto flotante sobre el video...'}
                      className="w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none"
                      style={{ backgroundColor: '#020617', color: '#ffffff', border: '1px solid #334155' }}
                    />
                    {mode === 'image' && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold" style={{ color: '#94a3b8' }}>Color:</span>
                        {TEXT_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setPhotoTextColor(c)}
                            className={`w-5 h-5 rounded-full border-2 cursor-pointer ${photoTextColor === c ? 'border-pink-400 scale-125' : 'border-slate-600'}`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeTool === 'stickers' && mode === 'image' && (
                  <div className="space-y-2">
                    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                      {PRIDE_STICKERS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() =>
                            setStickers(prev => [
                              ...prev,
                              { id: `st-${Date.now()}-${Math.random()}`, emoji: em, x: 0.25 + Math.random() * 0.5, y: 0.25 + Math.random() * 0.45 }
                            ])
                          }
                          className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-700 flex items-center justify-center text-xl shrink-0 active:scale-90 cursor-pointer"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                    {stickers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setStickers([])}
                        className="text-[11px] font-bold text-rose-400 cursor-pointer"
                      >
                        Quitar todos los stickers
                      </button>
                    )}
                  </div>
                )}

                {activeTool === 'trim' && mode === 'video' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold" style={{ color: '#cbd5e1' }}>Inicio ({trimStart}s)</label>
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
                      <label className="text-[10px] font-bold" style={{ color: '#cbd5e1' }}>Fin ({trimEnd}s)</label>
                      <input
                        type="range"
                        min={Math.min(videoDuration, trimStart + 1)}
                        max={Math.max(1, videoDuration)}
                        value={trimEnd}
                        onChange={(e) => setTrimEnd(Number(e.target.value))}
                        className="w-full accent-purple-500"
                      />
                    </div>
                  </div>
                )}

                {activeTool === 'music' && (
                  <div className="space-y-2.5">
                    {/* Tarjeta de canción seleccionada + Selector de fragmento en vivo */}
                    {selectedMusicUrl && selectedMusicTrack && (
                      <div className="p-2.5 rounded-2xl bg-slate-950 border border-pink-500/40 space-y-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleTogglePreviewSong(selectedMusicUrl)}
                            className="p-2 rounded-xl bg-pink-600 text-white shrink-0 cursor-pointer active:scale-95"
                            title={playingPreviewUrl === selectedMusicUrl ? 'Pausar' : 'Escuchar fragmento'}
                          >
                            {playingPreviewUrl === selectedMusicUrl ? (
                              <Pause className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-black truncate" style={{ color: '#ffffff' }}>
                              🎵 {selectedMusicTrack}
                            </p>
                            <p className="text-[10px] font-bold text-pink-300">
                              Fragmento: {formatSeconds(musicStart)} → {formatSeconds(effectiveMusicEnd || musicDuration)} (Total {formatSeconds(musicDuration)})
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleRemoveSelectedMusic}
                            className="p-1.5 rounded-lg bg-rose-950/80 text-rose-300 hover:bg-rose-900 cursor-pointer shrink-0"
                            title="Quitar canción"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Slider para elegir el segundo exacto de inicio */}
                        {musicDuration > 5 && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-bold" style={{ color: '#cbd5e1' }}>
                              <span>Elige el inicio del fragmento</span>
                              <span className="text-pink-400">{formatSeconds(musicStart)}</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={Math.max(0, musicDuration - Math.min(musicDuration, musicClipLength > 0 ? Math.min(musicClipLength, 5) : 5))}
                              step={1}
                              value={musicStart}
                              onChange={(e) => {
                                const nextStart = Number(e.target.value);
                                setMusicStart(nextStart);
                                const nextEnd =
                                  musicClipLength > 0 ? Math.min(musicDuration, nextStart + musicClipLength) : musicDuration;
                                playMusicFragment(selectedMusicUrl, nextStart, nextEnd);
                              }}
                              className="w-full accent-pink-500"
                            />
                          </div>
                        )}

                        {/* Duración del fragmento */}
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold shrink-0" style={{ color: '#94a3b8' }}>Duración:</span>
                          {[
                            { val: 15, label: '15s' },
                            { val: 30, label: '30s' },
                            { val: 45, label: '45s' },
                            { val: 0, label: 'Completa' }
                          ].map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => {
                                setMusicClipLength(opt.val);
                                const nextEnd = opt.val > 0 ? Math.min(musicDuration, musicStart + opt.val) : musicDuration;
                                playMusicFragment(selectedMusicUrl, musicStart, nextEnd);
                              }}
                              className={`flex-1 py-1 rounded-lg text-[10px] font-black border cursor-pointer ${
                                musicClipLength === opt.val
                                  ? 'bg-pink-600 border-pink-400 text-white'
                                  : 'bg-slate-900 border-slate-800 text-slate-300'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={musicQuery}
                        onChange={(e) => setMusicQuery(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSearchMusic()}
                        placeholder="Buscar canción o artista..."
                        className="flex-1 px-3 py-2 rounded-xl text-xs focus:outline-none"
                        style={{ backgroundColor: '#020617', color: '#ffffff', border: '1px solid #334155' }}
                      />
                      <button
                        type="button"
                        onClick={handleSearchMusic}
                        disabled={isSearchingMusic}
                        className="px-3.5 py-2 rounded-xl bg-pink-600 text-xs font-bold cursor-pointer"
                        style={{ color: '#ffffff' }}
                      >
                        {isSearchingMusic ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => localMusicInputRef.current?.click()}
                      className="w-full py-2 rounded-xl bg-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{ color: '#ffffff' }}
                    >
                      <Upload className="w-3.5 h-3.5 text-cyan-400" />
                      Subir audio/canción desde mi móvil
                    </button>
                    {musicResults.length > 0 && (
                      <div className="max-h-32 overflow-y-auto space-y-1.5">
                        {musicResults.map((track) => (
                          <div key={track.trackId} className="flex items-center gap-2 p-1.5 rounded-xl bg-slate-950 border border-slate-800">
                            <button
                              type="button"
                              onClick={() => handleTogglePreviewSong(track.previewUrl)}
                              className="p-1.5 rounded-lg bg-pink-600/25 text-pink-300 shrink-0 cursor-pointer"
                            >
                              {playingPreviewUrl === track.previewUrl ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                            </button>
                            <div className="min-w-0 flex-1 text-left">
                              <p className="text-[11px] font-bold truncate" style={{ color: '#ffffff' }}>{track.trackName}</p>
                              <p className="text-[10px] truncate" style={{ color: '#94a3b8' }}>{track.artistName}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                handleSelectTrackForPost(`${track.trackName} - ${track.artistName}`, track.previewUrl, null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-pink-600 text-[10px] font-bold shrink-0 cursor-pointer"
                              style={{ color: '#ffffff' }}
                            >
                              Usar
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          );
        })()}

        {/* ==================== PASO 2: DETALLES (TÍTULO, DESCRIPCIÓN Y PUBLICAR) ==================== */}
        {step === 'details' && (
          <div className="studio-surface flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50 dark:bg-slate-950">
            {/* Resumen con Miniatura + Título */}
            <div className="flex gap-3 items-start p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="w-20 h-24 rounded-xl overflow-hidden bg-slate-100 dark:bg-black border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                {mode === 'image' && bakedPreviewDataUrl ? (
                  <img src={bakedPreviewDataUrl} alt="Preview" className="w-full h-full object-cover" />
                ) : mode === 'video' && videoPreviewUrl ? (
                  <video src={videoPreviewUrl} style={{ filter: selectedFilter.css }} muted className="w-full h-full object-cover" />
                ) : mode === 'audio' ? (
                  <div className="w-full h-full flex items-center justify-center keep-white" style={{ background: audioBg }}>
                    <Mic className="w-7 h-7" />
                  </div>
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-1 text-center keep-white" style={{ background: mode === 'poll' ? pollBg : textBg }}>
                    <Sparkles className="w-6 h-6" />
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-2 min-w-0">
                <label className="text-[10px] font-bold uppercase tracking-wider block text-slate-500 dark:text-slate-400">
                  Título (opcional)
                </label>
                <input
                  type="text"
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  placeholder="Ej: Mi tarde en la Burbuja..."
                  className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 focus:border-pink-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Descripción / Caption */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold block text-slate-700 dark:text-slate-200">
                Descripción y #hashtags
              </label>
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Cuenta algo sobre esta publicación, agrega #hashtags..."
                rows={4}
                className="w-full px-3.5 py-2.5 rounded-2xl text-xs resize-none bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 focus:border-pink-500 focus:outline-none"
              />
            </div>

            {/* Opciones de Seguridad */}
            {(mode === 'image' || mode === 'video') && (
              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer shadow-sm">
                <div className="flex items-center gap-2.5">
                  <EyeOff className="w-4 h-4 text-amber-500 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Contenido sensible</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Se difumina hasta que el usuario toque para verlo</p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={isSensitive}
                  onChange={(e) => setIsSensitive(e.target.checked)}
                  className="w-4 h-4 accent-pink-500"
                />
              </label>
            )}

            {/* Permiso individual para permitir o bloquear reposteo */}
            <label className="flex items-center justify-between p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer shadow-sm">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-pink-500 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">Permitir repostear</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {allowRepost
                      ? 'Otras personas podrán compartir esta publicación en sus historias'
                      : 'Bloqueado: nadie podrá repostear esta publicación'}
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={allowRepost}
                onChange={(e) => setAllowRepost(e.target.checked)}
                className="w-4 h-4 accent-pink-500"
              />
            </label>

            {target === 'story' && isAdmin && (
              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-pink-50 dark:bg-pink-950/40 border border-pink-200 dark:border-pink-500/40 cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-pink-700 dark:text-pink-300">📢 Publicar como Historia Oficial</p>
                  <p className="text-[10px] text-pink-600/80 dark:text-slate-300">Visible para toda la comunidad Burbuja LGBTIQA+</p>
                </div>
                <input
                  type="checkbox"
                  checked={isOfficialStory}
                  onChange={(e) => setIsOfficialStory(e.target.checked)}
                  className="w-4 h-4 accent-pink-500"
                />
              </label>
            )}
          </div>
        )}

        {/* ==================== FOOTER FIJO INFERIOR SIEMPRE VISIBLE ==================== */}
        <div
          className="p-3 border-t border-slate-800 shrink-0 z-30"
          style={{ backgroundColor: '#0f172a' }}
        >
          {step === 'edit' ? (
            <button
              type="button"
              disabled={!canProceedToDetails}
              onClick={handleGoToDetails}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-pink-600 to-purple-600 disabled:opacity-40 font-black text-sm flex items-center justify-center gap-2 shadow-xl active:scale-[0.99] transition-all cursor-pointer"
              style={{ color: '#ffffff' }}
            >
              <span>Siguiente: Agregar título y descripción</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={isPublishing}
              onClick={handleFinalPublish}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-cyan-600 disabled:opacity-50 font-black text-sm flex items-center justify-center gap-2 shadow-xl active:scale-[0.99] transition-all cursor-pointer"
              style={{ color: '#ffffff' }}
            >
              {isPublishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Subiendo publicación...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>{target === 'story' ? 'Publicar Historia (24h)' : 'Publicar en Comunidad'}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <ImageCropModal
        isOpen={isPhotoCropOpen}
        imageSrc={rawImageUrl}
        defaultAspect={target === 'story' ? '9:16' : '4:5'}
        title="Recortar foto"
        onCancel={() => setIsPhotoCropOpen(false)}
        onApply={(croppedDataUrl) => {
          setIsPhotoCropOpen(false);
          setPhotoSlides((prev) =>
            prev.map((s, idx) =>
              idx === activePhotoSlideIdx ? { ...s, rawSrc: croppedDataUrl, bakedDataUrl: undefined } : s
            )
          );
          loadImageIntoEditor(croppedDataUrl, false, filterIndex);
        }}
      />
    </div>
  );
};
