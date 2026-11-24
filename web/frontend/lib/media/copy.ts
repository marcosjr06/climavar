import type { PrepSummary } from "./prepare";
import { AUDIO_SEGMENT_SECONDS, MAX_VIDEO_FRAMES, VIDEO_WINDOW_SECONDS } from "./config";

interface PrepCopy {
  preparingVideo: (pct: number) => string;
  preparingAudio: string;
  whyFrames: string;
  video: (frames: number, scenes: number) => string;
  truncated: string;
  audio: (seconds: number) => string;
  noSpeech: string;
  fallback: string;
}

const en: PrepCopy = {
  preparingVideo: (p) => `Choosing frames on your device… ${p}%`,
  preparingAudio: "Looking for speech on your device…",
  whyFrames: `To keep checks free, we send up to ${MAX_VIDEO_FRAMES} distinct frames (one per scene), not the whole video.`,
  video: (f, s) => `Checked ${f} frame${f === 1 ? "" : "s"} from ${s} scene${s === 1 ? "" : "s"}.`,
  truncated: `Only the first ${VIDEO_WINDOW_SECONDS} seconds of the video were looked at.`,
  audio: (s) => `Checked ${s} seconds of speech (up to ${AUDIO_SEGMENT_SECONDS} seconds are analysed).`,
  noSpeech: "There is no speech to analyse in this file, so nothing was sent.",
  fallback: "Your browser couldn't read this file, so the whole file was sent instead.",
};

const pt: PrepCopy = {
  preparingVideo: (p) => `Escolhendo quadros no seu dispositivo… ${p}%`,
  preparingAudio: "Procurando fala no seu dispositivo…",
  whyFrames: `Para manter as verificações gratuitas, enviamos até ${MAX_VIDEO_FRAMES} quadros distintos (um por cena), não o vídeo inteiro.`,
  video: (f, s) => `Verificados ${f} quadro${f === 1 ? "" : "s"} de ${s} cena${s === 1 ? "" : "s"}.`,
  truncated: `Apenas os primeiros ${VIDEO_WINDOW_SECONDS} segundos do vídeo foram analisados.`,
  audio: (s) => `Verificados ${s} segundos de fala (são analisados até ${AUDIO_SEGMENT_SECONDS} segundos).`,
  noSpeech: "Não há fala para analisar neste arquivo, então nada foi enviado.",
  fallback: "Seu navegador não conseguiu ler este arquivo, então o arquivo inteiro foi enviado.",
};

const es: PrepCopy = {
  preparingVideo: (p) => `Eligiendo fotogramas en tu dispositivo… ${p}%`,
  preparingAudio: "Buscando voz en tu dispositivo…",
  whyFrames: `Para que las verificaciones sigan siendo gratuitas, enviamos hasta ${MAX_VIDEO_FRAMES} fotogramas distintos (uno por escena), no el vídeo completo.`,
  video: (f, s) => `Se verificaron ${f} fotograma${f === 1 ? "" : "s"} de ${s} escena${s === 1 ? "" : "s"}.`,
  truncated: `Solo se analizaron los primeros ${VIDEO_WINDOW_SECONDS} segundos del vídeo.`,
  audio: (s) => `Se verificaron ${s} segundos de voz (se analizan hasta ${AUDIO_SEGMENT_SECONDS} segundos).`,
  noSpeech: "No hay voz que analizar en este archivo, así que no se envió nada.",
  fallback: "Tu navegador no pudo leer este archivo, así que se envió el archivo completo.",
};

const ar: PrepCopy = {
  preparingVideo: (p) => `جارٍ اختيار الإطارات على جهازك… ${p}%`,
  preparingAudio: "جارٍ البحث عن كلام على جهازك…",
  whyFrames: `لإبقاء الفحص مجانيًا، نرسل حتى ${MAX_VIDEO_FRAMES} إطارًا مميزًا (إطار لكل مشهد) بدلًا من الفيديو كاملًا.`,
  video: (f, s) => `تم فحص ${f} إطار من ${s} مشهد.`,
  truncated: `تم النظر في أول ${VIDEO_WINDOW_SECONDS} ثانية فقط من الفيديو.`,
  audio: (s) => `تم فحص ${s} ثانية من الكلام (يُحلَّل حتى ${AUDIO_SEGMENT_SECONDS} ثانية).`,
  noSpeech: "لا يوجد كلام لتحليله في هذا الملف، لذلك لم يُرسل شيء.",
  fallback: "تعذّر على متصفحك قراءة هذا الملف، لذلك أُرسل الملف كاملًا.",
};

const tr: PrepCopy = {
  preparingVideo: (p) => `Kareler cihazınızda seçiliyor… %${p}`,
  preparingAudio: "Cihazınızda konuşma aranıyor…",
  whyFrames: `Kontrolleri ücretsiz tutmak için videonun tamamını değil, en fazla ${MAX_VIDEO_FRAMES} farklı kare (her sahneden bir) gönderiyoruz.`,
  video: (f, s) => `${s} sahneden ${f} kare kontrol edildi.`,
  truncated: `Videonun yalnızca ilk ${VIDEO_WINDOW_SECONDS} saniyesine bakıldı.`,
  audio: (s) => `${s} saniyelik konuşma kontrol edildi (en fazla ${AUDIO_SEGMENT_SECONDS} saniye analiz edilir).`,
  noSpeech: "Bu dosyada analiz edilecek konuşma yok, bu yüzden hiçbir şey gönderilmedi.",
  fallback: "Tarayıcınız bu dosyayı okuyamadı, bu yüzden dosyanın tamamı gönderildi.",
};

const ALL = { en, pt, es, ar, tr } as const;
export const getPrepCopy = (lang: string): PrepCopy => ALL[lang as keyof typeof ALL] ?? en;

export function summaryLines(c: PrepCopy, summaries: PrepSummary[]): string[] {
  const out: string[] = [];
  for (const s of summaries) {
    if (s.type === "video") {
      out.push(c.video(s.frames, s.scenes));
      if (s.truncated) out.push(c.truncated);
    } else if (s.type === "audio") out.push(c.audio(s.seconds));
    else if (s.type === "noSpeech") out.push(c.noSpeech);
    else if (s.type === "fallback") out.push(c.fallback);
  }
  return out;
}
