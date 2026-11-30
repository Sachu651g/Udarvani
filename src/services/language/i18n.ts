import type { LanguageCode } from '../../types';

export type UIStrings = {
  nav: {
    home: string;
    voice: string;
    billing: string;
    products: string;
    customers: string;
    ledger: string;
    advisor: string;
    reminders: string;
    restock: string;
    settings: string;
  };
  voice: {
    headline: string;
    subline: string;
    tapToSpeak: string;
    listening: string;
    processing: string;
    confirmPrompt: string;
    idleHint: string;
    confirmTitle: string;
    confirmSub: string;
    confirmYes: string;
    confirmNo: string;
    hearPrompt: string;
    sampleCredit: string;
    samplePayment: string;
    sampleBalance: string;
    typePlaceholder: string;
    send: string;
  };
  dashboard: {
    outstanding: string;
    todayCredit: string;
    todayPaid: string;
    overdue: string;
    addEntry: string;
    recentTitle: string;
    eveningSummary: string;
    listenSummary: string;
  };
};

export const UI_TRANSLATIONS: Record<LanguageCode, UIStrings> = {
  Hindi: {
    nav: {
      home: 'डैशबोर्ड',
      voice: 'वॉइस असिस्टेंट',
      billing: 'बिलिंग POS',
      products: 'प्रोडक्ट सूची',
      customers: 'ग्राहक',
      ledger: 'हिसाब खाता',
      advisor: 'क्रेडिट सलाह',
      reminders: 'रिमाइंडर',
      restock: 'रेस्टॉक सूची',
      settings: 'सेटिंग्स',
    },
    voice: {
      headline: 'बोलो, मैं लिख लूँगा।',
      subline: 'उधार, पेमेंट या बाकी — हिंदी, हिंग्लिश या अंग्रेज़ी में बोलें।',
      tapToSpeak: 'बोलने के लिए दबाएँ',
      listening: 'सुन रहा हूँ...',
      processing: 'समझ रहा हूँ...',
      confirmPrompt: 'नीचे पुष्टि करें या सुधारें',
      idleHint: 'माइक दबाएँ और अपनी बात बोलें।',
      confirmTitle: 'इस एंट्री की पुष्टि करें',
      confirmSub: 'हाँ बोलने या दबाने पर ही खाते में सेव होगा।',
      confirmYes: 'हाँ, सेव करें',
      confirmNo: 'नहीं, रद्द करें',
      hearPrompt: 'उदाहरण सुनें',
      sampleCredit: 'रमेश ने चार सौ रुपये का उधार लिया।',
      samplePayment: 'रमेश ने चार सौ रुपये लौटाए।',
      sampleBalance: 'रमेश का कितना पैसा बाकी है?',
      typePlaceholder: 'यहाँ लिखें: रमेश ने 250 का सामान लिया...',
      send: 'भेजें',
    },
    dashboard: {
      outstanding: 'कुल बाकी उधार',
      todayCredit: 'आज का नया उधार',
      todayPaid: 'आज मिली वसूली',
      overdue: 'बकाया ग्राहक',
      addEntry: 'एंट्री जोड़ें',
      recentTitle: 'हाल के लेन-देन',
      eveningSummary: 'आज का हिसाब',
      listenSummary: 'सारांश सुनें',
    },
  },
  Kannada: {
    nav: {
      home: 'ಮುಖಪುಟ',
      voice: 'ಧ್ವನಿ ಸಹಾಯಕ',
      billing: 'ಬಿಲ್ಲಿಂಗ್ POS',
      products: 'ಉತ್ಪನ್ನ ಪಟ್ಟಿ',
      customers: 'ಗ್ರಾಹಕರು',
      ledger: 'ಲೆಕ್ಕದ ಪುಸ್ತಕ',
      advisor: 'ಸಾಲ ಸಲಹೆಗಾರ',
      reminders: 'ಜ್ಞಾಪನೆಗಳು',
      restock: 'ಸಾಮಗ್ರಿ ಪಟ್ಟಿ',
      settings: 'ಸೆಟ್ಟಿಂಗ್ಸ್',
    },
    voice: {
      headline: 'ಹೇಳಿ, ನಾನು ಬರೆದುಕೊಳ್ಳುತ್ತೇನೆ.',
      subline: 'ಸಾಲ, ಪಾವತಿ ಅಥವಾ ಬಾಕಿ — ಕನ್ನಡದಲ್ಲಿ ಸಹಜವಾಗಿ ಮಾತನಾಡಿ.',
      tapToSpeak: 'ಮಾತನಾಡಲು ಒತ್ತಿರಿ',
      listening: 'ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ...',
      processing: 'ಅರ್ಥೈಸಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ...',
      confirmPrompt: 'ದಯವಿಟ್ಟು ಕೆಳಗೆ ದೃಢೀಕರಿಸಿ',
      idleHint: 'ಮೈಕ್ ಒತ್ತಿ ಮತ್ತು ನಿಮ್ಮ ಲೆಕ್ಕವನ್ನು ಹೇಳಿ.',
      confirmTitle: 'ಈ ಲೆಕ್ಕವನ್ನು ದೃಢೀಕರಿಸಿ',
      confirmSub: 'ಹೌದು ಎಂದು ಒತ್ತಿದ ನಂತರವೇ ಖಾತೆಯಲ್ಲಿ ಉಳಿಸಲಾಗುತ್ತದೆ.',
      confirmYes: 'ಹೌದು, ಉಳಿಸಿ',
      confirmNo: 'ಇಲ್ಲ, ರದ್ದುಮಾಡಿ',
      hearPrompt: 'ಮಾದರಿ ಕೇಳಿ',
      sampleCredit: 'ರಮೇಶ್ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು.',
      samplePayment: 'ರಮೇಶ್ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ವಾಪಸ್ ಕೊಟ್ಟರು.',
      sampleBalance: 'ರಮೇಶ್ ಅವರ ಬಾಕಿ ಎಷ್ಟು ಇದೆ?',
      typePlaceholder: 'ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ: ರಮೇಶ್ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು...',
      send: 'ಕಳುಹಿಸಿ',
    },
    dashboard: {
      outstanding: 'ಒಟ್ಟು ಬಾಕಿ ಸಾಲ',
      todayCredit: 'ಇಂದಿನ ಹೊಸ ಸಾಲ',
      todayPaid: 'ಇಂದಿನ ಪಾವತಿ',
      overdue: 'ಬಾಕಿ ಗ್ರಾಹಕರು',
      addEntry: 'ಲೆಕ್ಕ ಸೇರಿಸಿ',
      recentTitle: 'ಇತ್ತೀಚಿನ ವಹಿವಾಟುಗಳು',
      eveningSummary: 'ಇಂದಿನ ಲೆಕ್ಕ ಸಾರಾಂಶ',
      listenSummary: 'ಸಾರಾಂಶ ಕೇಳಿ',
    },
  },
  Marathi: {
    nav: {
      home: 'डॅशबोर्ड',
      voice: 'व्हॉइस असिस्टंट',
      billing: 'बिलिंग POS',
      products: 'उत्पादन यादी',
      customers: 'ग्राहक',
      ledger: 'हिशोब वही',
      advisor: 'उधार सल्लागार',
      reminders: 'आठवण',
      restock: 'साठा यादी',
      settings: 'सेटिंग्ज',
    },
    voice: {
      headline: 'बोला, मी लिहून घेतो.',
      subline: 'उधार, पैसे परत किंवा बाकी — सहज बोला.',
      tapToSpeak: 'बोलण्यासाठी दाबा',
      listening: 'ऐकत आहे...',
      processing: 'समजून घेत आहे...',
      confirmPrompt: 'खाली खात्री करा',
      idleHint: 'माइक दाबा आणि व्यवहार सांगा.',
      confirmTitle: 'या नोंदीची खात्री करा',
      confirmSub: 'होय दाबल्याशिवाय नोंद जतन होणार नाही.',
      confirmYes: 'होय, जतन करा',
      confirmNo: 'नाही, रद्द करा',
      hearPrompt: 'उदाहरण ऐका',
      sampleCredit: 'रमेश ने 400 रुपये उधार घेतले.',
      samplePayment: 'रमेश ने 400 रुपये परत दिले.',
      sampleBalance: 'रमेश कडे किती बाकी आहे?',
      typePlaceholder: 'येथे टाइप करा: रमेश ने 400 रुपये उधार घेतले...',
      send: 'पाठवा',
    },
    dashboard: {
      outstanding: 'एकूण बाकी उधार',
      todayCredit: 'आजचे नवीन उधार',
      todayPaid: 'आज जमा झालेले पैसे',
      overdue: 'थकीत ग्राहक',
      addEntry: 'नोंद जोडा',
      recentTitle: 'अलीकडील व्यवहार',
      eveningSummary: 'आजचा हिशोब',
      listenSummary: 'सारांश ऐका',
    },
  },
  English: {
    nav: {
      home: 'Overview',
      voice: 'Voice assistant',
      billing: 'POS Billing',
      products: 'Products',
      customers: 'Customers',
      ledger: 'Hisaab ledger',
      advisor: 'Credit advisor',
      reminders: 'Reminders',
      restock: 'Restock list',
      settings: 'Settings',
    },
    voice: {
      headline: 'Bolo, main likh lunga.',
      subline: 'Credit, payment or balance enquiry — speak naturally.',
      tapToSpeak: 'Tap to speak',
      listening: 'Listening...',
      processing: 'Understanding...',
      confirmPrompt: 'Please confirm or edit below',
      idleHint: 'Tap the microphone and tell me what happened.',
      confirmTitle: 'Confirm this entry',
      confirmSub: 'Nothing is saved until you tap Haan or say Haan.',
      confirmYes: 'Haan, save entry',
      confirmNo: 'Nahi, cancel',
      hearPrompt: 'Hear prompt',
      sampleCredit: 'Ramesh ne 250 ka samaan liya, Friday ko denge.',
      samplePayment: 'Ramesh ne sau rupaye diye.',
      sampleBalance: 'Ramesh ka kitna udhaar hai?',
      typePlaceholder: 'Type command: Ramesh ne 250 ka samaan liya...',
      send: 'Send',
    },
    dashboard: {
      outstanding: 'Total udhaar outstanding',
      todayCredit: 'Udhaar added today',
      todayPaid: 'Payments collected',
      overdue: 'Overdue customers',
      addEntry: 'Add entry',
      recentTitle: 'Recent transactions',
      eveningSummary: 'Evening summary',
      listenSummary: 'Listen to summary',
    },
  },
};
