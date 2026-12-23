import type { LanguageCode } from '../types/receptionist';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  speechLang: string;
  greeting: string;
  silenceNudge: string;
  placeholder: string;
  rtl?: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: 'en-US',
    label: 'English',
    nativeLabel: 'English',
    speechLang: 'en-US',
    greeting:
      'Aloha and welcome to Kaimana Beach Resort! I’m Kai at the front desk. May I know your name and how I can assist you today?',
    silenceNudge:
      'Take your time—I’m still on the line whenever you’d like to check anything for your stay.',
    placeholder:
      'Ask Kai anything—e.g. What time is breakfast or can I book a massage?',
  },
  {
    code: 'hi-IN',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    speechLang: 'hi-IN',
    greeting:
      'नमस्ते और कैमाना बीच रिज़ॉर्ट में आपका स्वागत है! मैं फ्रंट डेस्क से काई हूँ। क्या मैं आपका शुभ नाम जान सकता हूँ और आज मैं आपकी क्या सहायता करूँ?',
    silenceNudge:
      'आराम से बोलिए—मैं यहीं लाइन पर हूँ, जब भी आपको कुछ पूछना या बुक करना हो बताइए।',
    placeholder:
      'काई से कुछ भी पूछें—जैसे नाश्ते का समय या स्पा बुकिंग...',
  },
  {
    code: 'te-IN',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
    speechLang: 'te-IN',
    greeting:
      'నమస్కారం! కైమానా బీచ్ రిసార్ట్‌కు స్వాగతం. నేను ఫ్రంట్ డెస్క్ నుండి కాయ్. మీ పేరు ఏమిటో తెలుసుకోవచ్చా, మరియు ఈరోజు మీకు ఎలా సహాయం చేయగలను?',
    silenceNudge:
      'తీరికగా చెప్పండి—మీ స్టే గురించి ఏదైనా తెలుసుకోవాలన్నా లేదా బుక్ చేయాలన్నా నేను ఇక్కడే ఉన్నాను.',
    placeholder:
      'కాయ్‌ను ఏదైనా అడగండి—ఉదాహరణకు టిఫిన్ టైమ్ లేదా స్పా బుకింగ్...',
  },
  {
    code: 'kn-IN',
    label: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    speechLang: 'kn-IN',
    greeting:
      'ನಮಸ್ಕಾರ! ಕೈಮಾನಾ ಬೀಚ್ ರೆಸಾರ್ಟ್‌ಗೆ ಸುಸ್ವಾಗತ. ನಾನು ಫ್ರಂಟ್ ಡೆಸ್ಕ್‌ನಿಂದ ಕಾಯ್. ನಿಮ್ಮ ಹೆಸರೇನು ಎಂದು ತಿಳಿಯಬಹುದೇ, ಮತ್ತು ಇಂದು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?',
    silenceNudge:
      'ಆರಾಮಾಗಿ ಹೇಳಿ—ನಿಮ್ಮ ವಾಸ್ತವ್ಯದ ಬಗ್ಗೆ ಏನಾದರೂ ಕೇಳಬೇಕಿದ್ದರೆ ಅಥವಾ ಬುಕ್ ಮಾಡಬೇಕಿದ್ದರೆ ನಾನು ಇಲ್ಲೇ ಇದ್ದೇನೆ.',
    placeholder:
      'ಕಾಯ್ ಅವರನ್ನು ಏನಾದರೂ ಕೇಳಿ—ಉದಾಹರಣೆಗೆ ಉಪಾಹಾರದ ಸಮಯ ಅಥವಾ ಸ್ಪಾ ಬುಕಿಂಗ್...',
  },
  {
    code: 'es-ES',
    label: 'Spanish',
    nativeLabel: 'Español',
    speechLang: 'es-ES',
    greeting:
      '¡Hola y bienvenido a Kaimana Beach Resort! Soy Kai, en recepción. ¿Cómo se llama y en qué puedo ayudarle hoy?',
    silenceNudge:
      'Tómese su tiempo, sigo en la línea para cuando necesite ayuda con su estancia.',
    placeholder:
      'Pregúntele a Kai—por ejemplo, horario del desayuno o reservar un masaje...',
  },
  {
    code: 'fr-FR',
    label: 'French',
    nativeLabel: 'Français',
    speechLang: 'fr-FR',
    greeting:
      'Bonjour et bienvenue au Kaimana Beach Resort ! Je suis Kai à la réception. Puis-je connaître votre nom et comment puis-je vous aider aujourd’hui ?',
    silenceNudge:
      'Prenez votre temps, je reste en ligne dès que vous avez besoin d’aide pour votre séjour.',
    placeholder:
      'Demandez à Kai—par exemple l’heure du petit-déjeuner ou un massage...',
  },
  {
    code: 'de-DE',
    label: 'German',
    nativeLabel: 'Deutsch',
    speechLang: 'de-DE',
    greeting:
      'Hallo und willkommen im Kaimana Beach Resort! Ich bin Kai an der Rezeption. Darf ich Ihren Namen erfahren und wie ich Ihnen heute helfen kann?',
    silenceNudge:
      'Lassen Sie sich ruhig Zeit—ich bleibe in der Leitung, sobald ich etwas für Sie tun kann.',
    placeholder:
      'Fragen Sie Kai—z. B. Frühstückszeiten oder eine Massage buchen...',
  },
  {
    code: 'ja-JP',
    label: 'Japanese',
    nativeLabel: '日本語',
    speechLang: 'ja-JP',
    greeting:
      'アロハ、カイマナ・ビーチリゾートへようこそ！フロントのカイでございます。お名前をお伺いできますか？本日はどのようなご用件でしょうか？',
    silenceNudge:
      'ごゆっくりどうぞ。ご滞在について何かございましたら、いつでもお申し付けください。',
    placeholder:
      'カイに何でもお尋ねください（例：朝食の時間やスパの予約など）...',
  },
  {
    code: 'ar-SA',
    label: 'Arabic',
    nativeLabel: 'العربية',
    speechLang: 'ar-SA',
    greeting:
      'أهلاً ومرحباً بكم في منتجع كايمانا بيتش! أنا كاي في مكتب الاستقبال. هل لي أن أعرف اسمكم وكيف يمكنني مساعدتكم اليوم؟',
    silenceNudge:
      'خذوا وقتكم، أنا ما زلت على الخط متى ما احتجتم إلى أي مساعدة لإقامتكم.',
    placeholder:
      'اسأل كاي أي شيء—مثلاً موعد الإفطار أو حجز جلسة سبا...',
    rtl: true,
  },
];

export function getLanguageOption(code: LanguageCode): LanguageOption {
  return (
    SUPPORTED_LANGUAGES.find((item) => item.code === code) ??
    SUPPORTED_LANGUAGES[0]
  );
}

const PREFERRED_VOICE_PATTERN =
  /natural|neural|google|microsoft|samantha|daniel|karen|moira|aria|heera|kalpana|shruti|mohan|gagan|sapna/i;

export function findBestVoiceForLanguage(
  voices: SpeechSynthesisVoice[],
  option: LanguageOption
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const targetFull = option.speechLang.toLowerCase();
  const targetPrefix = targetFull.split('-')[0];

  const exactMatches = voices.filter(
    (v) => v.lang.replace('_', '-').toLowerCase() === targetFull
  );
  if (exactMatches.length > 0) {
    return (
      exactMatches.find((v) => PREFERRED_VOICE_PATTERN.test(v.name)) ??
      exactMatches[0]
    );
  }

  const prefixMatches = voices.filter((v) =>
    v.lang.replace('_', '-').toLowerCase().startsWith(`${targetPrefix}-`) ||
    v.lang.toLowerCase() === targetPrefix
  );
  if (prefixMatches.length > 0) {
    return (
      prefixMatches.find((v) => PREFERRED_VOICE_PATTERN.test(v.name)) ??
      prefixMatches[0]
    );
  }

  if (option.code === 'en-US') {
    return (
      voices.find(
        (v) => v.lang.startsWith('en') && PREFERRED_VOICE_PATTERN.test(v.name)
      ) ??
      voices.find((v) => v.lang.startsWith('en')) ??
      null
    );
  }

  return null;
}
