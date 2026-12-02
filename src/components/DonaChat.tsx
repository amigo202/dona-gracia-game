import React, { useEffect, useRef, useState } from 'react';
import {
  askDona,
  ChatMessage,
  initialGreeting,
  suggestedQuestions,
} from '../game/donaChat';
import { useReplySpeech } from '../game/chatSpeech';

import {
  canRecord,
  getSpeechRecCtor,
  micPermission,
  MSG,
  SpeechRecInstance,
  SttError,
  startRecording,
  transcribe,
  voiceAvailable,
} from '../game/voiceInput';

export function DonaChat({
  open,
  onClose,
  stationSlug,
}: {
  open: boolean;
  onClose: () => void;
  stationSlug?: string;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    { id: 'greet-0', role: 'dona', text: initialGreeting(stationSlug), station: stationSlug },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [actions, setActions] = useState<{ label: string; run: () => void }[]>([]);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<SpeechRecInstance | null>(null);
  const speechSupported = voiceAvailable();
  const recorderRef = useRef<{ stop: () => void } | null>(null);
  const speechBroken = useRef(false); // זיהוי הדפדפן נפל בשגיאת שירות: בהמשך הביקור עוברים ישר להקלטה
  const tapLock = useRef(0);
  const tts = useReplySpeech();

  useEffect(() => {
    if (!tts.playing) setSpeakingId(null);
  }, [tts.playing]);

  useEffect(() => {
    if (!open) {
      stopVoice();
      tts.stop();
      setListening(false);
      setSpeakingId(null);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 160);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open, busy]);

  useEffect(() => {
    return () => {
      stopVoice();
    };
  }, []); // eslint-disable-line

  const send = async (raw?: string, isRetry = false) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;
    setVoiceNote('');
    setActions([]);
    let nextHistory: ChatMessage[];
    if (isRetry) {
      // שליחה חוזרת: מסירים את הודעת ה"עמוס" ולא מוסיפים שוב את השאלה
      nextHistory = messagesRef.current.filter(m => !m.id.startsWith('busy-'));
      setMessages(nextHistory);
    } else {
      const userMsg: ChatMessage = {
        id: 'u-' + Date.now() + Math.random().toString(36).slice(2, 6),
        role: 'user',
        text,
        station: stationSlug,
      };
      nextHistory = [...messagesRef.current, userMsg];
      setMessages(nextHistory);
      if (raw === undefined) setInput('');
    }
    setBusy(true);
    try {
      const { reply, mode } = await askDona(text, nextHistory, stationSlug);
      setMessages(prev => [
        ...prev,
        {
          id: (mode === 'busy' ? 'busy-' : 'd-') + Date.now() + Math.random().toString(36).slice(2, 6),
          role: 'dona',
          text: reply,
          station: stationSlug,
        },
      ]);
      if (mode === 'busy') setActions([{ label: '↻ שליחה חוזרת', run: () => void send(text, true) }]);
    } finally {
      setBusy(false);
    }
  };

  const stopVoice = () => {
    const r = recRef.current;
    recRef.current = null;
    if (r) { r.onend = null; r.onerror = null; r.onresult = null; try { r.abort ? r.abort() : r.stop(); } catch { /* כבר נסגר */ } }
    recorderRef.current?.stop();
    recorderRef.current = null;
    setListening(false);
  };

  // תמלול ושליחה. אם התמלול נכשל, שומרים את ההקלטה ומציעים "שליחה חוזרת" בלי להקליט מחדש
  const transcribeAndSend = async (blob: Blob) => {
    setActions([]);
    setVoiceNote(MSG.transcribing);
    try {
      const text = await transcribe(blob);
      if (text.replace(/[\s.,?!־-]/g, '').length < 2) { setVoiceNote(MSG.noSpeech); return; }
      setVoiceNote('');
      void send(text);
    } catch (e) {
      const kind = e instanceof SttError ? e.kind : 'other';
      setVoiceNote(kind === 'rate' ? MSG.sttRate : kind === 'network' ? MSG.sttNetwork : kind === 'busy' ? MSG.sttBusy : MSG.sttFailed);
      const acts: { label: string; run: () => void }[] = [];
      if (kind !== 'audio') acts.push({ label: '↻ שליחה חוזרת', run: () => void transcribeAndSend(blob) });
      // גיבוי נוסף: זיהוי הדיבור של הדפדפן עצמו (בלי שרת ובלי מכסה), אם הוא זמין ולא נפל קודם
      if (getSpeechRecCtor() && !speechBroken.current) acts.push({ label: '🎙️ נסו זיהוי של הדפדפן', run: () => { setActions([]); setVoiceNote(''); startSpeechPath(0); } });
      setActions(acts);
    }
  };

  // גיבוי: הקלטה ותמלול בשרת
  const startRecorderPath = async () => {
    try {
      const r = await startRecording();
      recorderRef.current = r;
      setListening(true);
      setVoiceNote(MSG.recording);
      const blob = await r.done;
      recorderRef.current = null;
      setListening(false);
      if (blob.size < 1200) { setVoiceNote(MSG.noSpeech); return; }
      if (r.peak() < 0.02) { setVoiceNote(MSG.tooQuiet); return; }
      await transcribeAndSend(blob);
    } catch (e: any) {
      recorderRef.current = null;
      setListening(false);
      const n = e?.name || '';
      if (n === 'NotAllowedError' || n === 'SecurityError') setVoiceNote(MSG.denied);
      else if (n === 'NotFoundError' || n === 'OverconstrainedError') setVoiceNote(MSG.noMic);
      else if (n === 'NotReadableError' || n === 'AbortError') setVoiceNote(MSG.busy);
      else setVoiceNote(MSG.sttFailed);
    }
  };

  // מסלול ראשי: זיהוי הדיבור של הדפדפן, עם ניסיון חוזר אחד בשגיאות חולפות
  const startSpeechPath = (attempt = 0) => {
    const Ctor = getSpeechRecCtor();
    if (!Ctor) return void startRecorderPath();
    let rec: SpeechRecInstance;
    try {
      rec = new Ctor();
    } catch {
      return canRecord() ? void startRecorderPath() : setVoiceNote(MSG.transient);
    }
    rec.lang = 'he-IL';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let latest = '';
    let sent = false;
    let failed = false;
    rec.onresult = (e: any) => {
      let transcript = '';
      let isFinal = false;
      for (let i = 0; i < e.results.length; i++) {
        transcript += e.results[i][0]?.transcript || '';
        if (e.results[i].isFinal) isFinal = true;
      }
      latest = transcript.trim();
      setInput(latest);
      if (isFinal && latest && !sent) {
        sent = true;
        stopVoice();
        setInput('');
        void send(latest);
      }
    };
    rec.onerror = (e: any) => {
      failed = true;
      const err = e?.error || '';
      recRef.current = null;
      setListening(false);
      if (err === 'not-allowed') {
        setVoiceNote(MSG.denied);
      } else if (err === 'audio-capture') {
        setVoiceNote(MSG.noMic);
      } else if (err === 'no-speech') {
        setVoiceNote(MSG.noSpeech);
      } else if (err === 'aborted' && attempt === 0) {
        window.setTimeout(() => startSpeechPath(1), 300); // התנגשות עם מופע קודם: עוד ניסיון אחד
      } else if (err === 'network' || err === 'service-not-allowed' || err === 'language-not-supported' || err === 'aborted' || err === 'bad-grammar') {
        // שירות הזיהוי של הדפדפן לא זמין כרגע: אם אפשר, עוברים להקלטה ותמלול בשרת
        if (canRecord()) { speechBroken.current = true; void startRecorderPath(); }
        else if (err === 'network' && attempt === 0) window.setTimeout(() => startSpeechPath(1), 600);
        else setVoiceNote(MSG.transient);
      } else {
        setVoiceNote(MSG.transient);
      }
    };
    rec.onend = () => {
      if (recRef.current === rec) recRef.current = null;
      setListening(false);
      if (!sent && !failed) {
        if (latest) { sent = true; setInput(''); void send(latest); } // יש טקסט חלקי: שולחים אותו
        else setVoiceNote(MSG.noSpeech);
      }
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      // InvalidStateError: מופע קודם עוד פתוח. סוגרים ומנסים שוב פעם אחת
      recRef.current = null;
      try { rec.abort ? rec.abort() : rec.stop(); } catch { /* */ }
      if (attempt === 0) window.setTimeout(() => startSpeechPath(1), 350);
      else if (canRecord()) void startRecorderPath();
      else setVoiceNote(MSG.busy);
    }
  };

  const toggleVoice = async () => {
    if (listening || recRef.current || recorderRef.current) {
      // עצירה: בהקלטה, העצירה שולחת את השאלה לתמלול
      if (recorderRef.current) { recorderRef.current.stop(); return; }
      const r = recRef.current;
      if (r) { try { r.stop(); } catch { stopVoice(); } } else stopVoice();
      setListening(false);
      return;
    }
    const now = Date.now();
    if (now - tapLock.current < 600) return; // נגיעה כפולה במסך מגע
    tapLock.current = now;
    if (!voiceAvailable()) { setVoiceNote(MSG.unsupported); return; }
    setVoiceNote('');
    setActions([]);
    if (await micPermission() === 'denied') { setVoiceNote(MSG.denied); return; }
    if (getSpeechRecCtor() && !speechBroken.current) startSpeechPath(0);
    else void startRecorderPath();
  };

  const speakReply = (msg: ChatMessage) => {
    if (speakingId === msg.id && tts.playing) {
      tts.stop();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(msg.id);
    tts.speak(msg.text);
  };

  if (!open) return null;

  const chips = suggestedQuestions(stationSlug);

  return (
    <div
      className="dc-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dc-title"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="dc-drawer" dir="rtl" lang="he">
        <header className="dc-head">
          <div className="dc-persona">
            <span className="dc-seal" aria-hidden="true">✦</span>
            <div>
              <h2 id="dc-title">כתבו לדונה</h2>
              <p>שאלו את דונה גרציה על המסע, הבחירות והחזון</p>
            </div>
          </div>
          <button
            type="button"
            className="dc-close"
            onClick={onClose}
            aria-label="סגירת השיחה עם דונה"
          >
            ✕
          </button>
        </header>

        <div className="dc-messages" ref={listRef}>
          {messages.map(m => (
            <div key={m.id} className={'dc-msg ' + m.role}>
              <div className="dc-bubble">
                {m.role === 'dona' && <span className="dc-who">דונה גרציה</span>}
                <p>{m.text}</p>
                {m.role === 'dona' && tts.supported && !m.id.startsWith('busy-') && (
                  <button
                    type="button"
                    className={'dc-speak' + (speakingId === m.id && (tts.playing || tts.loading) ? ' on' : '')}
                    onClick={() => speakReply(m)}
                    disabled={tts.loading && speakingId !== m.id}
                    aria-label={
                      speakingId === m.id && tts.loading
                        ? 'מכינה הקראה'
                        : speakingId === m.id && tts.playing
                          ? 'עצירת הקראה'
                          : 'האזנה לתשובה'
                    }
                  >
                    {speakingId === m.id && tts.loading ? '… מכינה הקראה' : speakingId === m.id && tts.playing ? '❚❚ עצירה' : '🔊 הקראה'}
                  </button>
                )}
              </div>
            </div>
          ))}
          {busy && (
            <div className="dc-msg dona">
              <div className="dc-bubble typing" aria-label="דונה כותבת">
                <span className="dc-who">דונה גרציה</span>
                <span className="dc-dots"><i /><i /><i /></span>
              </div>
            </div>
          )}
        </div>

        <div className="dc-chips" aria-label="שאלות לדוגמה">
          {chips.map(q => (
            <button
              key={q}
              type="button"
              className="dc-chip"
              onClick={() => void send(q)}
              disabled={busy}
            >
              {q}
            </button>
          ))}
        </div>

        {(voiceNote || tts.note || actions.length > 0) && (
          <div className="dc-note" role="status">
            {voiceNote || tts.note}
            {actions.length > 0 && (
              <span className="dc-note-actions">
                {actions.map(a => (
                  <button key={a.label} type="button" onClick={a.run} disabled={busy}>{a.label}</button>
                ))}
              </span>
            )}
          </div>
        )}

        <form
          className="dc-form"
          onSubmit={e => {
            e.preventDefault();
            void send();
          }}
        >
          <button
            type="button"
            className={'dc-mic' + (listening ? ' on' : '') + (!speechSupported ? ' dim' : '')}
            onClick={() => void toggleVoice()}
            aria-pressed={listening}
            aria-label={listening ? 'עצירת דיבור' : 'דיבור בעברית'}
            title={speechSupported ? 'שאלו בקול בעברית' : 'בדפדפן הזה אפשר רק להקליד'}
          >
            <span aria-hidden="true">{listening ? '⏹' : '🎙️'}</span>
          </button>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={listening ? 'מקשיבה בעברית…' : 'כתבו שאלה לדונה גרציה…'}
            maxLength={300}
            aria-label="שאלה לדונה גרציה"
          />
          <button type="submit" className="dc-send" disabled={!input.trim() || busy}>
            שליחה
          </button>
        </form>
      </section>
    </div>
  );
}
