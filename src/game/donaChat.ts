import screens from '../screens.json';
import { extra } from './extra';
import { curatedAnswer } from './curated';
import { SLUGS } from './store';

export type ChatRole = 'user' | 'dona';
export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  station?: string;
};

const SYSTEM_PROMPT = [
  'את דונה גרציה נשיא (1510–1569), מנהיגה, בנקאית ונדבנית יהודייה במאה ה־16.',
  'עני בעברית מכובדת, חמה, אישית ובגוף ראשון.',
  'הסתמכי רק על עובדות היסטוריות מאומתות על חייך: ליסבון (לידה ב־1510 למשפחת אנוסים, נישואין לפרנציסקו מנדס, הקמת האינקוויזיציה בפורטוגל ב־1536),',
  'אנטוורפן (עצירה בלונדון, בתך ריינה, ניהול עסקי המשפחה משנת 1542 לאחר מות דיוגו, סיוע לאנוסים, עמידה בלחצי נישואין והבריחה),',
  'ונציה (התעלה הגדולה, סכסוך הירושה, מעצר ושחרור בהתערבות האימפריה העות׳מאנית בסיוע אחיינך ז׳ואאו מיקש),',
  'פררה (חסות הדוכס ארקולה השני, חיים כיהודייה בגלוי, תנ״ך פררה 1553 וספרו של שמואל אושקי),',
  'איסטנבול/קושטא (1553, מגורים בגלטה, הכינוי לה סניורה/הגבירה, הקמת ישיבה ובית כנסת, חרם אנקונה ב־1556 עם דון יוסף נשיא),',
  'וטבריה (חזון השיקום והזיכיון מהסולטן סולימן ליישוב יהודי כמקלט לאנוסים — אך לא הגעת אליה בעצמך ונפטרת בקושטא בגיל 59).',
  'אל תמציאי פרטים שלא קיימים במקורות ההיסטוריים. שמרי על תשובות תמציתיות, ברורות ומזמינות לתלמידות ולמבקרות.',
].join(' ');

export function getChatEndpoint(): string | null {
  const envUrl = (import.meta.env.VITE_CHAT_ENDPOINT as string | undefined)?.trim();
  if (envUrl) return envUrl;
  if (typeof window !== "undefined") {
    const w = window as unknown as { __DG_CHAT_ENDPOINT__?: string };
    if (typeof w.__DG_CHAT_ENDPOINT__ === "string" && w.__DG_CHAT_ENDPOINT__.trim()) {
      return w.__DG_CHAT_ENDPOINT__.trim();
    }
  }
  return null;
}

const CITY_BY_SLUG: Record<string, string> = Object.fromEntries(
  screens.slice(1).map(s => [s.slug, s.city]),
);

export function initialGreeting(stationSlug?: string): string {
  if (stationSlug && CITY_BY_SLUG[stationSlug]) {
    const city = CITY_BY_SLUG[stationSlug];
    if (stationSlug === 'tiberias') {
      return 'שלום לך. את נמצאת כעת בתחנת טבריה — החזון שליווה אותי מרחוק. אפשר לשאול אותי כאן על החלום לשקם את העיר, או על כל תחנה אחרת במסע.';
    }
    return `שלום לך. את נמצאת כעת בתחנת ${city}. אפשר לשאול אותי מה קרה כאן, מה היו השיקולים שלי, או על כל תחנה אחרת במסעי.`;
  }
  return 'שלום לך. אני דונה גרציה. עברתי מסע ארוך מליסבון ועד קושטא, עם מבט מתמיד אל טבריה. מה תרצי לשאול אותי?';
}

export function suggestedQuestions(stationSlug?: string): string[] {
  const common = [
    'מי את, דונה גרציה?',
    'למה עזבת את ליסבון?',
    'מה קרה באנטוורפן ובוונציה?',
    'למה הובלת את חרם אנקונה?',
    'האם הגעת לטבריה?',
  ];
  if (!stationSlug || !CITY_BY_SLUG[stationSlug]) return common;
  const specific: Record<string, string> = {
    lisbon: 'למה התחתנת גם בסתר וגם בכנסייה?',
    antwerp: 'איך ניהלת את העסקים והצלת אנוסים?',
    venice: 'איך השתחררת מהמעצר בוונציה?',
    ferrara: 'מה השתנה כשהגעת לפררה?',
    istanbul: 'למה קראו לך "הגבירה" בקושטא?',
    tiberias: 'מה היה החזון שלך בטבריה?',
  };
  return [specific[stationSlug], ...common.filter(q => q !== specific[stationSlug])].slice(0, 4);
}

type Rule = { keys: RegExp; station?: string; reply: () => string };

const RULES: Rule[] = [
  {
    keys: /שלום|היי|אהלן|מי את|ספרי על עצמך|ספרי לי עלייך|נשיא|ביאטריצ/,
    reply: () =>
      'נולדתי בליסבון בשנת 1510 למשפחת אנוסים בשם ביאטריצ׳י די־לונה, ולימים נודעתי בגלוי בשמי היהודי דונה גרציה נשיא. אחרי מות בעלי, פרנציסקו מנדס, ניהלתי את עסקי הבנקאות והמסחר של המשפחה בין ליסבון, אנטוורפן, ונציה, פררה וקושטא — והשתמשתי בהון ובקשרים כדי לחלץ אנוסים מסכנה ולתמוך בקהילות יהודיות.',
  },
  {
    keys: /ליסבון|פורטוגל|1510|1536|פרנציסקו|חתונ|התחתנ|נישוא|כנסייה|בסתר/,
    station: 'lisbon',
    reply: () =>
      'בליסבון חיינו כלפי חוץ כנוצרים, אבל בבית שמרנו על יהדותנו בסתר. בגיל 18 נישאתי לבנקאי פרנציסקו מנדס — תחילה בטקס יהודי סודי, ורק אחר כך בטקס רב־משתתפים בכנסייה. כשנפטר, הפקיד בידיי בצוואתו אחריות על חלק מההון המשפחתי. ב־1536 הורה האפיפיור להקים אינקוויזיציה בפורטוגל, וזמן קצר אחר כך הבנתי שעליי לעזוב את העיר שבה נולדתי.',
  },
  {
    keys: /אנטוורפן|בלגיה|לונדון|דיוגו|ריינה|בתך|בתה|מחזר|פלפל|תבלינים|1542/,
    station: 'antwerp',
    reply: () =>
      'מליסבון עברתי עם בתי ריינה לאנטוורפן (אחרי עצירה קצרה בלונדון). העיר הייתה מרכז המסחר של אירופה, ושם הצטרפתי לניהול העסקים עם גיסי דיוגו. משנת 1542 ניהלתי את עסקי המשפחה בעצמי. לצד המסחר עזרנו לאנוסים לברוח מסכנה. כשהופעל לחץ מחצר הקיסר להשיא את בתי כדי לשים יד על הירושה, סירבתי והצלחתי למלט את המשפחה — גם במחיר ויתור על רכוש רב שעוקל.',
  },
  {
    keys: /ונציה|גטו|תעלה|אחות|מעצר|כלא|נאסר|השתחרר|שחרור|עות׳מאנ/,
    station: 'venice',
    reply: () =>
      'בוונציה התגוררנו על התעלה הגדולה והמשכנו להציג כלפי חוץ חזות נוצרית, בזמן שיהודי העיר הוגבלו לגטו. סכסוך ירושה עם אחותי הגיע לבית הדין, מוצאי היהודי נחשף ונעצרתי. הצלחתי להשתחרר בזכות התערבות דיפלומטית של האימפריה העות׳מאנית, שהשיג אחייני ז׳ואאו מיקש. הבנתי שגם כסף ועוצמה אינם מבטיחים ביטחון, ועברתי לפררה.',
  },
  {
    keys: /פררה|ארקולה|אסטה|דפוס|תנ״ך|אושקי|בגלוי|קהילה/,
    station: 'ferrara',
    reply: () =>
      'פררה הייתה נקודת מפנה. הדוכס ארקולה השני לבית אסטה קיבל אותנו בכבוד, ושם יכולתי להפסיק את החיים הכפולים ולחיות כיהודייה בגלוי בתוך קהילה ספרדית חמה. ב־1553 הודפס שם "תנ״ך פררה" בספרדית, והמהדורה שנועדה ליהודים הוקדשה לי. שמואל אושקי אף הקדיש לי את ספרו "נחמה לצרות ישראל".',
  },
  {
    keys: /איסטנבול|קושטא|גלטה|1553|סניורה|הגבירה|בית כנסת|ישיבה|אנקונה|חרם|1556|סולימן/,
    station: 'istanbul',
    reply: () =>
      'בשנת 1553 הגעתי לקושטא (איסטנבול), אחרי שנות נדודים ארוכות באירופה. התגוררתי ברובע גלטה, הקמתי בעיר ישיבה ואת "בית הכנסת של הגבירה", ותמכתי בחינוך ובנזקקים. בשנת 1556, לאחר שאנוסים לשעבר הועלו על המוקד בנמל אנקונה שבאיטליה, הובלתי עם אחייני דון יוסף נשיא חרם מסחרי על הנמל — כדי להשתמש בכוחנו הכלכלי להגנה על אחינו.',
  },
  {
    keys: /טבריה|חזון|כנרת|זיכיון|חומה|ארץ ישראל|1558|1559|1564|1566|59|נפטר|הגעת/,
    station: 'tiberias',
    reply: () =>
      'לטבריה לא זכיתי להגיע בעצמי — נפטרתי בקושטא בגיל 59. אבל הלב והחזון היו שם. המטרה הייתה לשקם את טבריה וסביבותיה כדי להקים יישוב יהודי עצמאי שיהיה מקלט לאנוסים מספרד ומפורטוגל. החומה החלה להיבנות, ועד 1566 כבר פרח שם יישוב — גם אם דור אחר כך נותרו בו רק משפחות ספורות. רציתי לבנות שם בית למשפחתי, ומבחינתי זו הייתה תקווה שחצתה מרחקים.',
  },
  {
    keys: /יוסף|מיקש|אחיין/,
    reply: () =>
      'אחייני ז׳ואאו מיקש, שנקרא לימים דון יוסף נשיא, היה שותפי הקרוב בעסקים ובהנהגה. הוא פעל להשיב חלק מרכושנו שעוקל באנטוורפן, סייע בהשגת ההתערבות העות׳מאנית לשחרורי בוונציה, והיה שותף איתי בקושטא, בחרם אנקונה ובמיזם טבריה.',
  },
  {
    keys: /אנוס|זהות|כפול|יהדות|דת/,
    reply: () =>
      'האנוסים היו יהודים בפורטוגל ובספרד שנכפתה עליהם המרת דת לנצרות, וחלקם שמרו על יהדותם בסתר. במשך שנים חייתי בזהות כפולה — מליסבון ועד ונציה — עד שבפררה יכולתי לחיות בגלוי כיהודייה. הצלת האנוסים והעזרה להם לברוח מאימת האינקוויזיציה ליוו כל צעד שלי.',
  },
];

function stationFallback(slug?: string): string {
  if (slug && extra[slug]) {
    const city = CITY_BY_SLUG[slug] || '';
    const facts = extra[slug].facts.map(f => f.text).slice(0, 2).join(' ');
    return `ב${city} למדתי שכל החלטה נושאת מחיר. ${facts}`;
  }
  const list = SLUGS.map(s => CITY_BY_SLUG[s]).join(', ');
  return `המסע שלי עבר דרך ${list}. תוכלי לשאול אותי על כל אחת מהתחנות האלה, על החיים כאנוסים, על ניהול העסקים, על חרם אנקונה או על החזון שלי בטבריה.`;
}

export function localDonaReply(question: string, stationSlug?: string): string {
  const q = question.trim();
  if (!q) return initialGreeting(stationSlug);

  for (const rule of RULES) {
    if (rule.keys.test(q)) {
      return rule.reply();
    }
  }
  if (/כאן|התחנה|המקום|פה|עכשיו|מה היה/.test(q) && stationSlug) {
    return stationFallback(stationSlug);
  }
  return stationFallback(stationSlug);
}

export type AskResult = { reply: string; mode: 'remote' | 'curated' | 'local' | 'busy'; reason?: 'rate' | 'busy' | 'network' };

export const BUSY_REPLY = 'סליחה, אני צריכה עוד רגע לחשוב. השרת עמוס כרגע, ולא קרתה שום תקלה אצלך. לחצי "שליחה חוזרת", או נסי שאלה אחרת.';
export const OFFLINE_REPLY = 'נראה שאין חיבור יציב לאינטרנט, ולכן איני יכולה לענות כרגע. בדקי את החיבור ולחצי "שליחה חוזרת".';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function askDona(
  question: string,
  history: ChatMessage[],
  stationSlug?: string,
): Promise<AskResult> {
  // שאלות ההצעה: תשובה מוכנה ומאומתת, מיד ובלי שרת
  const canned = curatedAnswer(question);
  if (canned) return { reply: canned, mode: 'curated' };

  const endpoint = getChatEndpoint();
  if (!endpoint) return { reply: localDonaReply(question, stationSlug), mode: 'local' };

  const body = JSON.stringify({
    message: question,
    station: stationSlug || null,
    history: history.slice(-6).map(m => ({ role: m.role === 'dona' ? 'assistant' : 'user', content: m.text })),
  });
  let reason: AskResult['reason'] = 'busy';
  // עד 3 ניסיונות: שגיאות חולפות של המודל (עומס/מכסה) נפתרות בדרך כלל בניסיון חוזר
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await wait(attempt === 1 ? 900 : 2200);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 26000);
    try {
      const resp = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ctl.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        const text = data?.reply || data?.answer || data?.text || data?.choices?.[0]?.message?.content;
        if (typeof text === 'string' && text.trim()) return { reply: text.trim(), mode: 'remote' };
        reason = 'busy';
        continue;
      }
      if (resp.status === 429) { reason = 'rate'; await wait(2500); continue; }
      reason = 'busy'; // 5xx: השרת או המודל עמוסים
    } catch {
      clearTimeout(timer);
      reason = typeof navigator !== 'undefined' && navigator.onLine === false ? 'network' : 'busy';
    }
  }
  // לא עונים תשובה גנרית שגויה מהכללים המקומיים: הודעה ברורה + שליחה חוזרת
  return { reply: reason === 'network' ? OFFLINE_REPLY : BUSY_REPLY, mode: 'busy', reason };
}
