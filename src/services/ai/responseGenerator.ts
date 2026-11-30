import type { LanguageCode } from '../../types';
import { formatINR } from '../../utils/money';

export function buildCreditConfirmReply(
  lang: LanguageCode,
  customerName: string,
  amountPaise: number,
): string {
  const amt = formatINR(amountPaise);
  switch (lang) {
    case 'Kannada':
      return `${customerName} ಹೆಸರಿನಲ್ಲಿ ${amt} ಉದ್ರಿ ಬರೆಯಲಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.`;
    case 'Marathi':
      return `${customerName} च्या नावावर ${amt} उधार लिहू का? हो किंवा नाही सांगा.`;
    case 'English':
      return `Add ${amt} credit for ${customerName}? Say Yes to save or No to cancel.`;
    case 'Hindi':
    default:
      return `${customerName} ke naam ${amt} udhaar likhna hai? Haan ya Nahi bolein.`;
  }
}

export function buildPaymentConfirmReply(
  lang: LanguageCode,
  customerName: string,
  amountPaise: number,
): string {
  const amt = formatINR(amountPaise);
  switch (lang) {
    case 'Kannada':
      return `${customerName} ಅವರು ${amt} ಕೊಟ್ಟಿದ್ದಾರೆ, ಸೇವ್ ಮಾಡಲಾ?`;
    case 'Marathi':
      return `${customerName} ने ${amt} परत दिले, सेव्ह करू का?`;
    case 'English':
      return `Record ${amt} payment from ${customerName}? Say Yes to save or No to cancel.`;
    case 'Hindi':
    default:
      return `${customerName} ne ${amt} jama kiye, save karein? Haan ya Nahi bolein.`;
  }
}

export function buildBalanceReply(
  lang: LanguageCode,
  customerName: string,
  balancePaise: number,
): string {
  const amt = formatINR(balancePaise);
  switch (lang) {
    case 'Kannada':
      return `${customerName} ಅವರ ಬಾಕಿ ${amt} ಇದೆ.`;
    case 'Marathi':
      return `${customerName} कडे ${amt} बाकी आहे.`;
    case 'English':
      return `${customerName}'s current outstanding balance is ${amt}.`;
    case 'Hindi':
    default:
      return `${customerName} ka baaki ${amt} hai.`;
  }
}

export function buildNonFinancialReply(lang: LanguageCode): string {
  switch (lang) {
    case 'Kannada':
      return 'ಇದು ವ್ಯಾಪಾರ ಅಥವಾ ಉದ್ರಿ ಮಾತಿಲ್ಲ. ದಯವಿಟ್ಟು ಗ್ರಾಹಕರ ಹೆಸರು ಮತ್ತು ಮೊತ್ತ ಹೇಳಿ.';
    case 'Marathi':
      return 'हा व्यवहार किंवा उधारीचा आदेश नाही. कृपया ग्राहकाचे नाव आणि रक्कम सांगा.';
    case 'English':
      return 'That did not sound like a shop transaction. Please say a customer name and amount.';
    case 'Hindi':
    default:
      return 'Yeh dukaan ya udhaar ka hisaab nahi laga. Kripya grahak ka naam aur rakam bolein.';
  }
}

export function buildBillingDraftReply(
  lang: LanguageCode,
  customerName: string,
  itemCount: number,
): string {
  switch (lang) {
    case 'Kannada':
      return `${customerName} ಅವರಿಗೆ ${itemCount} ವಸ್ತುಗಳ ಬಿಲ್ ಸಿದ್ಧವಾಗಿದೆ. ಗ್ರಾಹಕರು ಎಷ್ಟು ರೂಪಾಯಿ ಕೊಟ್ಟರು?`;
    case 'Marathi':
      return `${customerName} साठी ${itemCount} वस्तूंचे बिल तयार आहे. ग्राहकाने किती रुपये दिले?`;
    case 'English':
      return `Prepared bill with ${itemCount} items for ${customerName}. How much did the customer pay?`;
    case 'Hindi':
    default:
      return `${customerName} ke liye ${itemCount} items ka bill taiyaar hai. Customer ne kitne rupaye diye?`;
  }
}
