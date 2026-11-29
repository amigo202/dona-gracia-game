// קלט קולי לצ'אט עם דונה.
// מסלול 1: זיהוי דיבור של הדפדפן (SpeechRecognition / webkitSpeechRecognition).
// מסלול 2 (גיבוי): הקלטה עם MediaRecorder ותמלול בשרת הצ'אט (/stt), כשהמסלול הראשון חסר או נופל
// (למשל "network" או "service-not-allowed" בכרום, שקורים לסירוגין ברשתות של בתי ספר).
// "לא נתמך" מוצג רק כשאין אף מסלול שעובד.
import { getChatEndpoint } from './donaChat';

export type SpeechRecInstance = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives?: number;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};
type SpeechRecCtor = new () => SpeechRecInstance;

export function getSpeechRecCtor(): SpeechRecCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/aac',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

/** הפורמט הראשון שהדפדפן יודע להקליט. '' = ברירת המחדל של הדפדפן; null = אין MediaRecorder בכלל */
export function pickRecorderMime(): string | null {
  if (typeof window === 'undefined' || typeof (window as any).MediaRecorder === 'undefined') return null;
  const MR = (window as any).MediaRecorder as { isTypeSupported?: (t: string) => boolean };
  if (typeof MR.isTypeSupported !== 'function') return '';
  for (const t of MIME_CANDIDATES) {
    try { if (MR.isTypeSupported(t)) return t; } catch { /* */ }
  }
  return '';
}

export function sttEndpoint(): string | null {
  const base = getChatEndpoint();
  return base ? base.replace(/\/+$/, '') + '/stt' : null;
}

export function canRecord(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && pickRecorderMime() !== null && !!sttEndpoint();
}

export function voiceAvailable(): boolean {
  return !!getSpeechRecCtor() || canRecord();
}

/** 'denied' אם המשתמשת חסמה את המיקרופון לאתר; 'unknown' כשאי אפשר לדעת מראש */
export async function micPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  try {
    const p = await (navigator as any).permissions?.query({ name: 'microphone' });
    return p?.state || 'unknown';
  } catch {
    return 'unknown';
  }
}

export const MSG = {
  denied: 'המיקרופון חסום לאתר הזה. לחצו על סמל המנעול שליד הכתובת, אפשרו "מיקרופון", ונסו שוב. אפשר גם להקליד.',
  noMic: 'לא נמצא מיקרופון פעיל במכשיר. בדקו שהוא מחובר ולא בשימוש בתוכנה אחרת, או הקלידו את השאלה.',
  noSpeech: 'לא שמעתי דיבור. לחצו על המיקרופון ודברו מיד, קרוב למכשיר.',
  busy: 'המיקרופון עוד נסגר מהפעם הקודמת. נסו שוב בעוד שנייה.',
  transient: 'הזיהוי הקולי לא הצליח הפעם. נסו שוב, או הקלידו את השאלה.',
  sttFailed: 'לא הצלחתי להבין את ההקלטה. נסו שוב לאט יותר, או הקלידו את השאלה.',
  unsupported: 'בדפדפן הזה אין אפשרות לדבר עם דונה. אפשר להקליד כאן בשמחה, או לפתוח את האתר ב־Chrome.',
  recording: 'מקליטה… לחצו שוב על ⏹ כשסיימתם לשאול.',
  transcribing: 'מתמללת את השאלה…',
};

/** הקלטה קצרה עם MediaRecorder. מחזיר פונקציית עצירה, וההבטחה מתממשת בקובץ השמע */
export async function startRecording(maxMs = 15000): Promise<{ stop: () => void; done: Promise<Blob> }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  const mime = pickRecorderMime();
  let rec: MediaRecorder;
  try {
    rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch {
    rec = new MediaRecorder(stream); // הפורמט שנבחר נדחה בפועל: ברירת המחדל של הדפדפן
  }
  const chunks: Blob[] = [];
  const done = new Promise<Blob>((resolve, reject) => {
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      resolve(new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }));
    };
    rec.onerror = (e: any) => { stream.getTracks().forEach(t => t.stop()); reject(e?.error || e); };
  });
  rec.start(250);
  const timer = window.setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, maxMs);
  return { stop: () => { clearTimeout(timer); if (rec.state !== 'inactive') rec.stop(); }, done };
}

export async function transcribe(blob: Blob): Promise<string> {
  const url = sttEndpoint();
  if (!url) throw new Error('no-endpoint');
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 20000);
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob, signal: ctl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        return String(data?.text || '').trim();
      }
      lastErr = new Error('http-' + res.status);
      if (res.status !== 429 && res.status < 500) break; // 4xx: לא מנסים שוב
    } catch (e) {
      lastErr = e;
    }
    await new Promise(r => setTimeout(r, 700));
  }
  throw lastErr;
}
