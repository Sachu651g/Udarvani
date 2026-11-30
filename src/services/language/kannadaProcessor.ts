import type { CreditAdvice } from '../../types';

export const KANNADA_PATTERNS = {
  yes: /^(ಹೌದು|ಸರಿ|ಸರಿಯಾಗಿದೆ|ಹೂಂ|ಹಾ|houdu|howdu|sari|yes|haan)\b/i,
  no: /^(ಇಲ್ಲ|ಬೇಡ|ರದ್ದು|illa|beda|no|cancel|nahi)\b/i,
  balance: /(ಬಾಕಿ ಎಷ್ಟು|ಎಷ್ಟು ಬಾಕಿ|ಬಾಕಿ ಇದೆ|ಲೆಕ್ಕ ಹೇಳಿ|ಲೆಕ್ಕ ಎಷ್ಟು|baaki eshtu|eshtu baaki|balance)/i,
  advisor: /(ಇನ್ನಷ್ಟು ಸಾಲ|ಸಾಲ ಕೊಡಬಹುದಾ|ಸಾಲ ಕೊಡಬಹುದೇ|ಸಾಲ ನೀಡಬಹುದಾ|ಕೊಡಬಹುದಾ|innashtu saala|saala kodabahuda)/i,
  createCustomer: /^(ಹೊಸ ಗ್ರಾಹಕ|ಹೊಸ ಕಸ್ಟಮರ್|hosa grahaka)/i,
  payment: /(ವಾಪಸ್ ಕೊಟ್ಟರು|ವಾಪಸ್ ಕೊಟ್ಟಿದ್ದಾರೆ|ಮರುಪಾವತಿ ಮಾಡಿದರು|ಮರುಪಾವತಿ|ಹಿಂತಿರುಗಿಸಿದರು|ಪಾವತಿ ಮಾಡಿದರು|ಹಣ ಕೊಟ್ಟರು|ಕೊಟ್ಟರು|vapas kottaru|marupavati|hintirugisidaru)/i,
  credit: /(ಸಾಲ ತೆಗೆದುಕೊಂಡರು|ಸಾಲ ಕೊಟ್ಟಿದ್ದೇನೆ|ಸಾಲ ಪಡೆದರು|ಸಾಮಾನು ತೆಗೆದುಕೊಂಡರು|ಸಾಲ|ತೆಗೆದುಕೊಂಡರು|ಕೊಟ್ಟಿದ್ದೇನೆ|saala|tegedukondaru|kottiddene)/i,
  summary: /(ಇಂದಿನ ಲೆಕ್ಕ|ಇವತ್ತಿನ ಲೆಕ್ಕ|indina lekka|ivattina lekka)/i,
  restockVerb: /(ಖಾಲಿ|ಮುಗಿದಿದೆ|ಬೇಕು|ಬೇಕಾಗಿದೆ|khali|mugidide|beku)/i,
};

export const KANNADA_DATE_WEEKDAYS = [
  'ಭಾನುವಾರ',
  'ಸೋಮವಾರ',
  'ಮಂಗಳವಾರ',
  'ಬುಧವಾರ',
  'ಗುರುವಾರ',
  'ಶುಕ್ರವಾರ',
  'ಶನಿವಾರ',
];

export const KANNADA_RESPONSES = {
  prompt: 'ಹೇಳಿ, ನಾನು ನಿಮ್ಮ ಲೆಕ್ಕ ಬರೆದುಕೊಳ್ಳುತ್ತೇನೆ.',
  retry: 'ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಿ.',
  missingAmount: 'ಎಷ್ಟು ರೂಪಾಯಿ?',
  confirmCredit: (name: string, rupees: number) =>
    `${name} ಅವರಿಗೆ ${rupees} ರೂಪಾಯಿ ಸಾಲ ಬರೆಯಲಾ?`,
  confirmPayment: (name: string, rupees: number) =>
    `${name} ${rupees} ರೂಪಾಯಿ ಹಿಂತಿರುಗಿಸಿದ್ದಾರೆ. ಸರಿಯೇ?`,
  balanceResult: (name: string, rupees: number) =>
    `${name} ಅವರ ಬಾಕಿ ${rupees} ರೂಪಾಯಿ ಇದೆ.`,
  advisorResult: (name: string, advice: CreditAdvice) => {
    const limitRupees = Math.round(advice.suggestedExtraLimitPaise / 100);
    const decisionKn =
      advice.decision === 'YES'
        ? 'ಹೌದು, ಕಡಿಮೆ ಅಪಾಯವಿದೆ'
        : advice.decision === 'CAUTION'
          ? 'ಎಚ್ಚರಿಕೆಯಿಂದ ಸಾಲ ನೀಡಿ'
          : advice.decision === 'NO'
            ? 'ಈಗ ಹೆಚ್ಚುವರಿ ಸಾಲ ಬೇಡ'
            : 'ಸಾಕಷ್ಟು ಪಾವತಿ ಇತಿಹಾಸ ಇಲ್ಲ';
    return `${name}: ${decisionKn}.${limitRupees > 0 ? ` ಸಲಹೆ ಮಿತಿ ${limitRupees} ರೂಪಾಯಿ.` : ''}`;
  },
  savedSuccess: 'ಹೌದು, ಲೆಕ್ಕ ಉಳಿಸಲಾಗಿದೆ.',
  cancelled: 'ಸರಿ, ರದ್ದುಮಾಡಲಾಗಿದೆ.',
  ambiguousCustomer: (shortNames: string[]) =>
    `${shortNames.slice(0, -1).join(', ')} ಅಥವಾ ${shortNames[shortNames.length - 1]}? ಯಾರು?`,
  suggestedCustomer: (candidateName: string) =>
    `${candidateName} ಅವರೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`,
  askNewCustomer: (name: string) =>
    `${name} ಹೊಸ ಗ್ರಾಹಕರಂತೆ ಕಾಣುತ್ತಾರೆ. ಸೇರಿಸಬೇಕೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`,
  customerAdded: (name: string) => `${name} ಅವರನ್ನು ಗ್ರಾಹಕರ ಪಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.`,
  customerNotFound: (_name?: string) => 'ದಯವಿಟ್ಟು ಗ್ರಾಹಕರ ಹೆಸರನ್ನು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.',
  eveningSummary: (creditRupees: number, paidRupees: number) =>
    `ಇಂದು ${creditRupees} ರೂಪಾಯಿ ಸಾಲ ಮತ್ತು ${paidRupees} ರೂಪಾಯಿ ಪಾವತಿ ದಾಖಲಾಗಿದೆ.`,
  restockAdded: 'ಸಾಮಗ್ರಿ ಪಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.',
};
