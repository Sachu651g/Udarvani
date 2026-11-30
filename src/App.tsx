import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  Edit3,
  FileText,
  FlaskConical,
  HandCoins,
  Home,
  Languages,
  Lightbulb,
  MessageSquare,
  Mic,
  Package,
  PhoneCall,
  Plus,
  Receipt,
  Search,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Square,
  Undo2,
  Upload,
  UserPlus,
  Users,
  Volume2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AppData,
  Customer,
  Invoice,
  LanguageCode,
  PendingBillDraft,
  PendingClarification,
  PendingTransaction,
  STTMode,
  Transaction,
  VoiceState,
} from './types';
import { formatINR, fromPaise, toPaise } from './utils/money';
import { formatDisplayDate, getTodayIST } from './utils/date';
import {
  commitTransaction,
  computeDashboardMetrics,
  createCustomerRecord,
  undoLastTransaction,
} from './services/ledgerService';
import { evaluateCreditAdvice } from './services/creditAdvisor';
import { classifyAndProcessVoice, type VoiceAction } from './services/language/intentClassifier';
import { UI_TRANSLATIONS } from './services/language/i18n';
import {
  defaultTTSProvider,
  LANGUAGE_LOCALES,
  type VoiceCapabilityReport,
} from './services/speech/speechSynthesis';
import {
  checkSpeechRecognitionSupport,
  defaultSTTProvider,
  type RecognitionDebugInfo,
  type STTSessionHandle,
} from './services/speech/speechRecognition';
import {
  createDemoAppData,
  createEmptyAppData,
  loadAppData,
  parseBackupJSON,
  REAL_BACKUP_KEY,
  saveAppData,
} from './services/storage';
import { cancelInvoice, commitInvoice } from './services/billingService';
import { createProduct, deleteProduct, updateProduct } from './services/productService';
import {
  fetchAIBackendHealth,
  hybridSpeechProvider,
  type AIBackendHealth,
} from './services/ai/speechProvider';
import { guardedTTS } from './services/ai/ttsProvider';
import { processVoiceWithAI, type AIVoiceAction } from './services/ai/intentProvider';
import { BillingView } from './components/BillingView';
import { ProductsView } from './components/ProductsView';
import { InvoiceModal } from './components/InvoiceModal';
import { CreditAdvisorView } from './components/CreditAdvisorView';
import { RemindersView } from './components/RemindersView';
import { RestockView } from './components/RestockView';
import { OverviewDashboard } from './components/OverviewDashboard';
import { createStandardKiranaProducts } from './services/kiranaCatalogue';

const NAV_ITEMS = [
  { id: 'home', icon: Home },
  { id: 'voice', icon: Mic },
  { id: 'billing', icon: Receipt },
  { id: 'products', icon: Package },
  { id: 'customers', icon: Users },
  { id: 'ledger', icon: Wallet },
  { id: 'advisor', icon: Lightbulb },
  { id: 'reminders', icon: Bell },
  { id: 'restock', icon: ShoppingBasket },
] as const;

function App() {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [page, setPage] = useState<string>('home');
  const ui = UI_TRANSLATIONS[data.settings.language];
  const [ttsReport, setTtsReport] = useState<VoiceCapabilityReport>(() =>
    defaultTTSProvider.inspectLanguageSupport(data.settings.language),
  );
  const [sttDebug, setSttDebug] = useState<RecognitionDebugInfo | null>(null);
  const srSupport = checkSpeechRecognitionSupport(data.settings.language);

  // Voice state machine
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [transcript, setTranscript] = useState('');
  const [assistantReply, setAssistantReply] = useState('');
  const [typedCommand, setTypedCommand] = useState('');
  const [pending, setPending] = useState<PendingTransaction | null>(null);
  const [clarification, setClarification] = useState<PendingClarification | null>(null);
  const [missingAmountInput, setMissingAmountInput] = useState('');
  const [pendingBillDraft, setPendingBillDraft] = useState<PendingBillDraft | null>(null);
  const [activeInvoiceModal, setActiveInvoiceModal] = useState<Invoice | null>(null);
  const [aiHealth, setAiHealth] = useState<AIBackendHealth | null>(null);
  const [activeAIModel, setActiveAIModel] = useState<string>('Deterministic Multilingual Engine');

  // Filters & UI state
  const [query, setQuery] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'all' | 'credit' | 'payment'>('all');
  const [ledgerDateFilter, setLedgerDateFilter] = useState('');
  const [toast, setToast] = useState('');

  // Modals
  const [manualOpen, setManualOpen] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualType, setManualType] = useState<'credit' | 'payment'>('credit');
  const [manualDueDate, setManualDueDate] = useState('');

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [custNameInput, setCustNameInput] = useState('');
  const [custPhoneInput, setCustPhoneInput] = useState('');
  const [custLangInput, setCustLangInput] = useState<LanguageCode>('Hindi');

  // Restock & Call simulation
  const [restockName, setRestockName] = useState('');
  const [restockQty, setRestockQty] = useState('');
  const [simCustomerId, setSimCustomerId] = useState<string>('');
  const [simLang, setSimLang] = useState<LanguageCode>('Hindi');
  const [isSpeaking, setIsSpeaking] = useState(false);

  const recognitionRef = useRef<STTSessionHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clean up active mic/TTS on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      guardedTTS.stop();
    };
  }, []);

  // Poll local AI backend health & configure HybridSpeechProvider
  useEffect(() => {
    let active = true;
    const refreshAI = async () => {
      const health = await fetchAIBackendHealth(data.settings.aiBackendUrl);
      if (!active) return;
      setAiHealth(health);
      hybridSpeechProvider.configure({
        backendUrl: data.settings.aiBackendUrl,
        mode: data.settings.sttMode,
        whisperHealthy: health.online && health.whisperLoaded,
      });
      guardedTTS.configure({
        backendUrl: data.settings.aiBackendUrl,
        backendOnline: health.online,
      });
      setTtsReport(guardedTTS.inspectLanguageSupport(data.settings.language));
    };
    refreshAI();
    const interval = setInterval(refreshAI, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [data.settings.aiBackendUrl, data.settings.sttMode, data.settings.language]);

  // Persist to localStorage
  useEffect(() => {
    saveAppData(data);
  }, [data]);

  // Refresh TTS voice capability when language changes or browser voices load
  useEffect(() => {
    const refresh = () =>
      setTtsReport(defaultTTSProvider.inspectLanguageSupport(data.settings.language));
    refresh();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
      return () => window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
    }
  }, [data.settings.language]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  const metrics = useMemo(
    () => computeDashboardMetrics(data.customers, data.transactions),
    [data.customers, data.transactions],
  );

  const customerName = (id: string) =>
    data.customers.find((c) => c.id === id)?.name || 'Unknown customer';

  const say = (text: string, overrideLang?: LanguageCode) => {
    setAssistantReply(text);
    const targetLang = overrideLang || data.settings.language;
    const report = guardedTTS.speak(text, targetLang, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
      onError: (reason) => {
        setIsSpeaking(false);
        if (reason) setToast(reason);
      },
    });
    setTtsReport(report);
  };

  const stopSpeaking = () => {
    guardedTTS.stop();
    setIsSpeaking(false);
  };

  const applyVoiceAction = (action: AIVoiceAction) => {
    switch (action.type) {
      case 'BILLING_DRAFT':
        setPending(null);
        setClarification(null);
        setPendingBillDraft(action.draft);
        setVoiceState('success');
        setToast(action.toast);
        setPage('billing');
        say(action.spokenReply);
        break;
      case 'CONFIRM_PENDING':
        confirmPending();
        break;
      case 'REJECT_PENDING':
        setPending(null);
        setClarification(null);
        setVoiceState('idle');
        setToast(action.toast);
        say(action.spokenReply);
        break;
      case 'UPDATE_PENDING':
        setPending(action.updated);
        setVoiceState('confirming');
        setToast(action.toast);
        say(action.spokenReply);
        break;
      case 'SHOW_CONFIRMATION':
        setClarification(null);
        setPending(action.pending);
        setVoiceState('confirming');
        say(action.spokenReply);
        break;
      case 'ASK_CLARIFICATION':
        setPending(null);
        setClarification(action.clarification);
        setMissingAmountInput('');
        setVoiceState('confirming');
        setToast(action.toast);
        say(action.spokenReply);
        break;
      case 'BALANCE_RESULT':
      case 'ADVISOR_RESULT':
        setPending(null);
        setClarification(null);
        setVoiceState('success');
        setToast(action.toast);
        say(action.spokenReply);
        break;
      case 'CREATE_CUSTOMER_DIRECT': {
        const newCust = createCustomerRecord(
          action.customerName,
          data.settings.language,
          '',
          data.settings.demoMode,
        );
        setData((prev) => ({ ...prev, customers: [...prev.customers, newCust] }));
        setClarification(null);
        setVoiceState('success');
        setToast(action.toast);
        say(action.spokenReply);
        break;
      }
      case 'EVENING_SUMMARY':
        setPending(null);
        setClarification(null);
        setVoiceState('success');
        setToast(action.toast);
        say(action.spokenReply);
        break;
      case 'ADD_RESTOCK': {
        const now = new Date().toISOString();
        setData((prev) => ({
          ...prev,
          restockItems: [
            ...prev.restockItems,
            ...action.items.map((name, idx) => ({
              id: `item_${Date.now()}_${idx}`,
              name,
              qty: 'To order',
              done: false,
              createdAt: now,
            })),
          ],
        }));
        setClarification(null);
        setVoiceState('success');
        setToast(action.toast);
        say(action.spokenReply);
        break;
      }
      case 'RETRY':
        setVoiceState('error');
        setToast(action.toast);
        say(action.spokenReply);
        break;
    }
  };

  const handleUtterance = async (rawText: string) => {
    setTranscript(rawText);
    setVoiceState('processing');
    const res = await processVoiceWithAI(rawText, {
      language: data.settings.language,
      customers: data.customers,
      products: data.products,
      transactions: data.transactions,
      pending,
      clarification,
      todayCreditPaise: metrics.todayCreditPaise,
      todayPaidPaise: metrics.todayPaidPaise,
      useLocalLLM: data.settings.useLocalLLM,
      aiBackendUrl: data.settings.aiBackendUrl,
    });
    setActiveAIModel(res.modelName);
    applyVoiceAction(res.action);
  };

  const handleLanguageChange = (newLang: LanguageCode) => {
    // Stop any active recognition session before switching language
    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
      setVoiceState('idle');
    }
    guardedTTS.stop();
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, language: newLang },
    }));
  };

  const startListening = () => {
    // Prevent duplicate listeners or TTS echo bleeding into mic
    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
    }
    guardedTTS.stop();
    setIsSpeaking(false);
    setTranscript('');
    setVoiceState('listening');

    const session = hybridSpeechProvider.startSession(data.settings.language, {
      onDebugUpdate: (info) => {
        setSttDebug(info);
        if (info.micStatus === 'listening') {
          setVoiceState('listening');
        }
      },
      onInterim: (interimText, finalSoFar) => {
        const combined = [finalSoFar, interimText].filter(Boolean).join(' ').trim();
        setTranscript(combined);
      },
      onComplete: (finalText, confidence) => {
        recognitionRef.current = null;
        setTranscript(finalText);
        if (typeof confidence === 'number' && confidence > 0 && confidence < 0.5) {
          setVoiceState('error');
          const msg =
            data.settings.language === 'Kannada'
              ? 'ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಸ್ಪಷ್ಟವಾಗಿ ಹೇಳಿ.'
              : 'थोड़ा दोबारा बोलें? कम आवाज़ के कारण एंट्री सेव नहीं हुई।';
          setToast(msg);
          say(msg);
          return;
        }
        handleUtterance(finalText);
      },
      onError: (message) => {
        recognitionRef.current = null;
        setVoiceState('error');
        setToast(message);
      },
    });

    if (session) {
      recognitionRef.current = session;
    } else {
      setVoiceState('error');
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      setVoiceState('processing');
      recognitionRef.current.stop();
    } else {
      setVoiceState('idle');
    }
  };

  const confirmPending = () => {
    if (!pending) return;
    const res = commitTransaction(data, pending, 'voice');
    if (!res.ok) {
      setVoiceState('error');
      setToast(res.error);
      say(res.error);
      return;
    }
    setData(res.data);
    setPending(null);
    setClarification(null);
    setVoiceState('success');
    const savedMsg =
      data.settings.language === 'Kannada'
        ? 'ಹೌದು, ಲೆಕ್ಕ ಉಳಿಸಲಾಗಿದೆ.'
        : data.settings.language === 'Marathi'
          ? 'होय, नोंद जतन झाली आहे.'
          : data.settings.language === 'English'
            ? 'Saved to your ledger.'
            : 'हाँ, हिसाब सेव हो गया।';
    setToast(`${pending.kind === 'credit' ? 'Udhaar' : 'Payment'} saved for ${res.customer.name}`);
    say(savedMsg);
  };

  const rejectPending = () => {
    setPending(null);
    setClarification(null);
    setVoiceState('idle');
    setToast('Entry cancelled. No changes saved.');
  };

  const undoLast = () => {
    const res = undoLastTransaction(data);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setData(res.data);
    setToast('Last transaction safely reversed.');
  };

  const saveManual = () => {
    const rupees = Number(manualAmount);
    if (!manualName.trim() || !Number.isFinite(rupees) || rupees <= 0) {
      setToast('Enter a customer name and a valid positive amount.');
      return;
    }
    const amountPaise = toPaise(rupees);
    const existing = data.customers.find(
      (c) => c.name.trim().toLowerCase() === manualName.trim().toLowerCase(),
    );
    const pendingManual: PendingTransaction = {
      kind: manualType,
      customerName: existing ? existing.name : manualName.trim(),
      customerId: existing?.id,
      isNewCustomer: !existing,
      amountPaise,
      promisedDate: manualType === 'credit' && manualDueDate ? manualDueDate : undefined,
      note: manualType === 'credit' ? 'Manual udhaar entry' : 'Payment received',
      transcript: '',
      idempotencyKey: `manual-${Date.now()}`,
    };
    const res = commitTransaction(data, pendingManual, 'manual');
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setData(res.data);
    setManualOpen(false);
    setManualName('');
    setManualAmount('');
    setManualDueDate('');
    setToast('Transaction saved to ledger.');
  };

  const openAddCustomer = () => {
    setEditingCustomerId(null);
    setCustNameInput('');
    setCustPhoneInput('');
    setCustLangInput(data.settings.language);
    setCustomerModalOpen(true);
  };

  const openEditCustomer = (c: Customer) => {
    setEditingCustomerId(c.id);
    setCustNameInput(c.name);
    setCustPhoneInput(c.phone);
    setCustLangInput(c.preferredLanguage);
    setCustomerModalOpen(true);
  };

  const saveCustomerModal = () => {
    const trimmed = custNameInput.trim();
    if (!trimmed) {
      setToast('Customer name is required.');
      return;
    }
    const cleanPhone = custPhoneInput.replace(/\D/g, '').slice(-10);
    if (editingCustomerId) {
      setData((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === editingCustomerId
            ? { ...c, name: trimmed, phone: cleanPhone, preferredLanguage: custLangInput }
            : c,
        ),
      }));
      setToast('Customer details updated.');
    } else {
      const duplicate = data.customers.find(
        (c) => c.name.toLowerCase() === trimmed.toLowerCase(),
      );
      if (duplicate) {
        setToast(`${duplicate.name} already exists.`);
        return;
      }
      const created = createCustomerRecord(trimmed, custLangInput, cleanPhone, data.settings.demoMode);
      setData((prev) => ({ ...prev, customers: [...prev.customers, created] }));
      setToast(`Customer "${trimmed}" added.`);
    }
    setCustomerModalOpen(false);
  };

  const enableDemoMode = () => {
    if (!data.settings.demoMode) {
      // Preserve any real user data separately before loading demo data
      localStorage.setItem(REAL_BACKUP_KEY, JSON.stringify(data));
      setData(createDemoAppData(data.settings.language));
      setPending(null);
      setClarification(null);
      setToast('Demo Mode enabled with 5 sample customers (separated from real data).');
    }
  };

  const exitDemoMode = () => {
    const rawBackup = localStorage.getItem(REAL_BACKUP_KEY);
    if (rawBackup) {
      const restored = parseBackupJSON(rawBackup);
      if (restored) {
        setData({ ...restored, settings: { ...restored.settings, demoMode: false } });
        localStorage.removeItem(REAL_BACKUP_KEY);
        setToast('Exited Demo Mode and restored your shop records.');
        return;
      }
    }
    setData(createEmptyAppData(data.settings.language));
    setToast('Exited Demo Mode. Started with a clean shop ledger.');
  };

  const buildUpiLink = (amountPaise: number) => {
    const pa = encodeURIComponent(data.settings.upiId.trim() || 'shopowner@upi');
    const pn = encodeURIComponent(data.settings.shopName.trim() || 'My Kirana Store');
    const am = fromPaise(amountPaise).toFixed(amountPaise % 100 === 0 ? 0 : 2);
    return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR`;
  };

  const buildReminderMessage = (c: Customer) => {
    const payLink = buildUpiLink(c.balancePaise);
    return `Namaste ${c.name}, ${data.settings.shopName} mein aapke khate mein ${formatINR(c.balancePaise)} baaki hain. Jab suvidha ho, kripya payment kar dein. UPI: ${payLink} Dhanyavaad!`;
  };

  const shareWhatsAppReminder = (c: Customer) => {
    const msg = buildReminderMessage(c);
    const url = `https://wa.me/${c.phone ? `91${c.phone}` : ''}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setToast(`Prepared WhatsApp reminder for ${c.name} (review & send in WhatsApp).`);
  };

  const shareSmsReminder = (c: Customer) => {
    const msg = buildReminderMessage(c);
    const url = `sms:${c.phone ? `+91${c.phone}` : ''}?body=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setToast(`Prepared SMS draft for ${c.name} (review & send in Messages).`);
  };

  const playVoiceCallSimulation = () => {
    const target =
      data.customers.find((c) => c.id === simCustomerId) ||
      metrics.overdueCustomers[0] ||
      data.customers.find((c) => c.balancePaise > 0);
    const langToUse = simLang || target?.preferredLanguage || data.settings.language;
    const msg = target
      ? `Namaste ${target.name} ji, yeh ${data.settings.shopName} se ek gentle reminder hai. Aapke khate mein ${Math.round(target.balancePaise / 100)} rupaye baaki hain. Jab suvidha ho, kripya dukaan par ya UPI se payment kar dein. Dhanyavaad.`
      : `Namaste, yeh ${data.settings.shopName} se ek gentle reminder hai. Aapke khate mein payment baaki hai. Dhanyavaad.`;
    say(msg, langToUse);
  };

  const addRestockItem = () => {
    if (!restockName.trim()) return;
    setData((prev) => ({
      ...prev,
      restockItems: [
        ...prev.restockItems,
        {
          id: `item_${Date.now()}`,
          name: restockName.trim(),
          qty: restockQty.trim() || 'To order',
          done: false,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setRestockName('');
    setRestockQty('');
  };

  const shareRestockWhatsApp = () => {
    const pendingItems = data.restockItems.filter((i) => !i.done);
    if (pendingItems.length === 0) {
      setToast('Add at least one pending item before sharing.');
      return;
    }
    const msg =
      `Namaste, ${data.settings.shopName} ke liye yeh items bhej dein: ` +
      pendingItems.map((i) => `${i.name} (${i.qty})`).join(', ');
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
    setToast('Prepared supplier list in WhatsApp.');
  };

  const handleExportJSON = () => {
    const payload = { ...data, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `udarwani-backup-${getTodayIST()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setToast('Backup exported.');
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseBackupJSON(String(reader.result || ''));
      if (!parsed) {
        setToast('Invalid backup file.');
        return;
      }
      setData(parsed);
      setToast('Backup restored successfully.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredCustomers = data.customers.filter((c) =>
    c.name.toLowerCase().includes(query.toLowerCase()),
  );

  const filteredLedgerTx = metrics.activeTx.filter((t) => {
    const matchesCustomer = query
      ? customerName(t.customerId).toLowerCase().includes(query.toLowerCase())
      : true;
    const matchesType = ledgerTypeFilter === 'all' ? true : t.kind === ledgerTypeFilter;
    const matchesDate = ledgerDateFilter ? t.date === ledgerDateFilter : true;
    return matchesCustomer && matchesType && matchesDate;
  });

  const recentTx = metrics.activeTx.slice(0, 5);

  const navTo = (id: string) => {
    setPage(id);
    if (id !== 'ledger') setQuery('');
  };

  const renderConfirmationOrClarification = (isStudio = false) => (
    <>
      {clarification && (
        <section className={`confirm-card ${isStudio ? 'voice-confirm' : ''}`}>
          <div className="confirm-head">
            <div className="confirm-symbol">
              <AlertTriangle size={20} />
            </div>
            <div>
              <b>
                {clarification.type === 'ambiguous_customer' && 'Clarify customer'}
                {clarification.type === 'suggested_customer' &&
                  `Did you mean ${clarification.candidate.name}?`}
                {clarification.type === 'missing_amount' && 'Kitne ka? Enter amount'}
                {clarification.type === 'confirm_new_customer' && 'New customer confirmation'}
              </b>
              <small>{assistantReply || 'Please confirm before continuing.'}</small>
            </div>
            <button className="close-btn" onClick={rejectPending} aria-label="Close">
              <X size={18} />
            </button>
          </div>

          {clarification.type === 'ambiguous_customer' && (
            <div className="clarify-options">
              {clarification.candidates.map((cand) => (
                <button
                  key={cand.id}
                  className="outline-btn"
                  onClick={() => handleUtterance(cand.name)}
                >
                  {cand.name} ({formatINR(cand.balancePaise)})
                </button>
              ))}
              <button className="outline-btn" onClick={rejectPending}>
                <X size={15} /> Nahi, cancel
              </button>
            </div>
          )}

          {clarification.type === 'suggested_customer' && (
            <div className="confirm-actions" style={{ marginTop: 14 }}>
              <button className="outline-btn" onClick={() => handleUtterance('Nahi')}>
                <X size={16} /> Nahi ({clarification.extractedName})
              </button>
              <button className="primary-btn" onClick={() => handleUtterance('Haan')}>
                <Check size={16} /> Haan, {clarification.candidate.name}
              </button>
            </div>
          )}

          {clarification.type === 'missing_amount' && (
            <div className="clarify-amount-row">
              <input
                className="field"
                type="number"
                min="1"
                placeholder={`Amount in ₹ for ${clarification.customerName}`}
                value={missingAmountInput}
                onChange={(e) => setMissingAmountInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && Number(missingAmountInput) > 0) {
                    handleUtterance(missingAmountInput);
                  }
                }}
              />
              <button
                className="primary-btn"
                onClick={() => {
                  if (Number(missingAmountInput) > 0) handleUtterance(missingAmountInput);
                }}
              >
                <Check size={16} /> Continue
              </button>
              <button className="outline-btn" onClick={rejectPending}>
                Cancel
              </button>
            </div>
          )}

          {clarification.type === 'confirm_new_customer' && (
            <div className="confirm-actions" style={{ marginTop: 14 }}>
              <button className="outline-btn" onClick={rejectPending}>
                <X size={16} /> Nahi, cancel
              </button>
              <button className="primary-btn" onClick={() => handleUtterance('Haan')}>
                <UserPlus size={16} /> Haan, add {clarification.customerName}
              </button>
            </div>
          )}
        </section>
      )}

      {pending && (
        <section className={`confirm-card ${isStudio ? 'voice-confirm' : ''}`}>
          <div className="confirm-head">
            <div className="confirm-symbol">
              <ShieldCheck size={20} />
            </div>
            <div>
              <b>{ui.voice.confirmTitle}</b>
              <small>{ui.voice.confirmSub}</small>
            </div>
            <button className="close-btn" onClick={rejectPending} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          <div className="confirm-details">
            <div>
              <small>CUSTOMER {pending.isNewCustomer ? '(NEW)' : ''}</small>
              <b>{pending.customerName}</b>
            </div>
            <div>
              <small>{pending.kind === 'credit' ? 'UDHAAR AMOUNT' : 'PAYMENT RECEIVED'}</small>
              <b className="confirm-amount">{formatINR(pending.amountPaise)}</b>
            </div>
            <div>
              <small>PROMISED DATE</small>
              <b>{pending.promisedDate ? formatDisplayDate(pending.promisedDate) : 'Not set'}</b>
            </div>
          </div>
          <div className="confirm-edit">
            <label>
              Customer
              <input
                value={pending.customerName}
                onChange={(e) =>
                  setPending({ ...pending, customerName: e.target.value, customerId: undefined })
                }
              />
            </label>
            <label>
              Amount (₹)
              <input
                type="number"
                min="1"
                value={fromPaise(pending.amountPaise) || ''}
                onChange={(e) =>
                  setPending({ ...pending, amountPaise: toPaise(Number(e.target.value)) })
                }
              />
            </label>
            <label>
              Promised date
              <input
                type="date"
                value={pending.promisedDate || ''}
                onChange={(e) =>
                  setPending({ ...pending, promisedDate: e.target.value || undefined })
                }
              />
            </label>
          </div>
          <div className="confirm-actions">
            <button className="outline-btn large-touch" onClick={rejectPending}>
              <X size={16} /> {ui.voice.confirmNo}
            </button>
            <button className="primary-btn large-touch" onClick={confirmPending}>
              <Check size={17} /> {ui.voice.confirmYes}
            </button>
            <button
              className="speak-btn"
              onClick={() =>
                say(
                  data.settings.language === 'Kannada'
                    ? `${pending.customerName} ${Math.round(pending.amountPaise / 100)} ರೂಪಾಯಿ. ಸರಿಯೇ?`
                    : `${pending.customerName}, ${Math.round(pending.amountPaise / 100)} rupaye. Sahi hai?`,
                )
              }
              aria-label="Repeat confirmation aloud"
            >
              <Volume2 size={17} />
            </button>
          </div>
        </section>
      )}
    </>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <HandCoins size={22} />
          </div>
          <div>
            <b>udarwani</b>
            <small>YOUR VOICE. YOUR HISAAB.</small>
          </div>
        </div>

        <div className="shop-switch">
          <div className="shop-avatar">{(data.settings.shopName[0] || 'U').toUpperCase()}</div>
          <div>
            <b>{data.settings.shopName}</b>
            <small>{data.settings.demoMode ? 'Demo mode active' : 'Local shop workspace'}</small>
          </div>
          <ChevronDown size={15} />
        </div>

        <div className="nav-caption">WORKSPACE</div>
        <nav>
          {NAV_ITEMS.map((n) => (
            <button
              key={n.id}
              className={`nav-item ${page === n.id ? 'active' : ''}`}
              onClick={() => navTo(n.id)}
            >
              <n.icon size={18} />
              <span>{ui.nav[n.id]}</span>
              {n.id === 'reminders' && metrics.overdueCustomers.length > 0 && (
                <i>{metrics.overdueCustomers.length}</i>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon">
              <Sparkles size={17} />
            </div>
            <b>{ui.voice.headline}</b>
            <p>{ui.voice.subline}</p>
            <button onClick={() => navTo('voice')}>
              {ui.nav.voice} <ChevronRight size={14} />
            </button>
          </div>
          <button
            className={`nav-item ${page === 'settings' ? 'active' : ''}`}
            onClick={() => navTo('settings')}
          >
            <Settings size={18} />
            {ui.nav.settings}
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="mobile-brand">
            <div className="brand-mark">
              <HandCoins size={19} />
            </div>
            <b>udarwani</b>
          </div>
          <div className="breadcrumb">
            Workspace <ChevronRight size={14} />{' '}
            <b>{ui.nav[page as keyof typeof ui.nav] || ui.nav.settings}</b>
            {data.settings.demoMode && <span className="demo-badge">DEMO MODE</span>}
          </div>
          <div className="top-actions">
            {data.settings.demoMode && (
              <button className="outline-btn small-btn" onClick={exitDemoMode}>
                Exit demo
              </button>
            )}
            <div className="lang-select">
              <Languages size={16} />
              <select
                value={data.settings.language}
                onChange={(e) => handleLanguageChange(e.target.value as LanguageCode)}
                aria-label="Select language"
              >
                <option value="Hindi">Hindi</option>
                <option value="Kannada">Kannada</option>
                <option value="Marathi">Marathi</option>
                <option value="English">English</option>
              </select>
              <ChevronDown size={13} />
            </div>
            <button className="icon-btn" onClick={() => navTo('reminders')} aria-label="Reminders">
              <Bell size={18} />
              {metrics.overdueCustomers.length > 0 && <i />}
            </button>
            <button className="icon-btn" onClick={() => navTo('settings')} aria-label="Settings">
              <Settings size={18} />
            </button>
          </div>
        </header>

        <div className="content">
          {page === 'home' && (
            <OverviewDashboard
              shopName={data.settings.shopName}
              language={data.settings.language}
              customers={data.customers}
              invoices={data.invoices}
              activeTx={metrics.activeTx}
              restockItems={data.restockItems}
              todayISO={metrics.todayISO}
              outstandingPaise={metrics.totalOutstandingPaise}
              todayCreditPaise={metrics.todayCreditPaise}
              todayPaidPaise={metrics.todayPaidPaise}
              overdueCustomers={metrics.overdueCustomers}
              voiceState={voiceState}
              transcript={transcript}
              assistantReply={assistantReply}
              typedCommand={typedCommand}
              onTypedCommandChange={setTypedCommand}
              onSendTyped={() => {
                if (typedCommand.trim()) {
                  handleUtterance(typedCommand);
                  setTypedCommand('');
                }
              }}
              onStartMic={startListening}
              onStopMic={stopListening}
              onChangeLanguage={handleLanguageChange}
              onNavigate={navTo}
              onOpenManualEntry={() => setManualOpen(true)}
              onShareReminder={shareWhatsAppReminder}
              onListenSummary={() =>
                say(
                  `Aaj ${Math.round(metrics.todayCreditPaise / 100)} rupaye ka udhaar aur ${Math.round(
                    metrics.todayPaidPaise / 100,
                  )} rupaye payment receive hua.`,
                )
              }
              aiHealth={aiHealth}
              confirmationNode={renderConfirmationOrClarification(false)}
            />
          )}

          {page === 'voice' && (
            <section className="voice-studio">
              <div className="voice-studio-top">
                <button className="back-link" onClick={() => navTo('home')}>
                  <ChevronRight size={15} /> Back to overview
                </button>
                <span className="voice-tag light-tag">
                  {data.settings.language.toUpperCase()} · {voiceState.toUpperCase()}
                </span>
              </div>
              <div className="voice-studio-heading">
                <div className="eyebrow">
                  <span className="live-dot" /> {ui.nav.voice.toUpperCase()} · {LANGUAGE_LOCALES[data.settings.language]}
                </div>
                <h1>{ui.voice.headline}</h1>
                <p>{ui.voice.subline}</p>
              </div>

              <div className="voice-capability-bar">
                <span>
                  Speech Recognition: <b>{srSupport.available ? `Ready (${srSupport.locale})` : 'Unavailable (use text fallback)'}</b>
                </span>
                <span>
                  TTS Voice ({ttsReport.locale}):{' '}
                  <b>{ttsReport.supported ? ttsReport.matchedVoiceName : 'Not installed in browser/OS'}</b>
                </span>
              </div>

              <div className={`voice-orb-wrap ${voiceState === 'listening' ? 'is-listening' : ''}`}>
                <div className="voice-orb-halo halo-one" />
                <div className="voice-orb-halo halo-two" />
                <button
                  className={`voice-orb ${voiceState === 'listening' ? 'listening' : ''} ${
                    voiceState === 'success' ? 'orb-success' : ''
                  } ${voiceState === 'error' ? 'orb-error' : ''}`}
                  onClick={voiceState === 'listening' ? stopListening : startListening}
                  aria-label={voiceState === 'listening' ? 'Stop listening' : ui.voice.tapToSpeak}
                >
                  {voiceState === 'success' ? <Check size={42} /> : <Mic size={42} />}
                </button>
              </div>

              <div className="voice-status">
                {voiceState === 'listening' && ui.voice.listening}
                {voiceState === 'processing' && ui.voice.processing}
                {voiceState === 'confirming' && ui.voice.confirmPrompt}
                {voiceState === 'success' && assistantReply}
                {voiceState === 'error' && assistantReply}
                {voiceState === 'idle' && ui.voice.idleHint}
              </div>

              <div className="voice-wave" aria-hidden="true">
                {Array.from({ length: 31 }, (_, i) => (
                  <i
                    key={i}
                    style={{
                      height: `${voiceState === 'listening' ? 12 + ((i * 17) % 38) : 5 + ((i * 7) % 13)}px`,
                    }}
                  />
                ))}
              </div>

              {(transcript || assistantReply) && (
                <div className="voice-transcript">
                  {transcript && (
                    <>
                      <span>WHAT I HEARD</span>
                      <p>{transcript}</p>
                    </>
                  )}
                  {assistantReply && (
                    <>
                      <span>ASSISTANT RESPONSE</span>
                      <p>{assistantReply}</p>
                    </>
                  )}
                  <button
                    className="text-btn"
                    onClick={() => {
                      setTranscript('');
                      setAssistantReply('');
                      setVoiceState('idle');
                    }}
                  >
                    Clear
                  </button>
                </div>
              )}

              <div className="voice-studio-actions">
                <button
                  className="outline-btn"
                  onClick={() =>
                    say(
                      data.settings.language === 'Kannada'
                        ? 'ಹೇಳಿ, ನಾನು ನಿಮ್ಮ ಲೆಕ್ಕ ಬರೆದುಕೊಳ್ಳುತ್ತೇನೆ.'
                        : 'बोलिए, मैं आपका हिसाब लिख लूँगा।',
                    )
                  }
                >
                  <Volume2 size={17} /> {ui.voice.hearPrompt}
                </button>
                <button
                  className="outline-btn"
                  onClick={() => handleUtterance(ui.voice.sampleCredit)}
                >
                  {ui.voice.sampleCredit}
                </button>
              </div>

              <div className="voice-language">
                <Languages size={17} />
                <div className="lang-pill-group">
                  {(
                    [
                      { code: 'Hindi', label: 'हिंदी (hi-IN)' },
                      { code: 'Kannada', label: 'ಕನ್ನಡ (kn-IN)' },
                      { code: 'Marathi', label: 'मराठी (mr-IN)' },
                      { code: 'English', label: 'English (en-IN)' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      className={`lang-pill ${data.settings.language === item.code ? 'active' : ''}`}
                      onClick={() => handleLanguageChange(item.code)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="voice-capability-bar" style={{ marginBottom: 16 }}>
                <span>
                  STT: <b>{aiHealth?.online ? aiHealth.whisperModel : 'Browser Web Speech'}</b>
                </span>
                <span>
                  Context AI: <b>{aiHealth?.llmAvailable ? aiHealth.llmModel : activeAIModel}</b>
                </span>
                <span>
                  Voice: <b>{aiHealth?.online ? `Neural ${data.settings.language}` : ttsReport.matchedVoiceName || 'Browser TTS'}</b>
                </span>
              </div>

              <div className="voice-type-row">
                <input
                  value={typedCommand}
                  onChange={(e) => setTypedCommand(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && typedCommand.trim()) {
                      handleUtterance(typedCommand);
                      setTypedCommand('');
                    }
                  }}
                  placeholder={ui.voice.typePlaceholder}
                />
                <button
                  className="primary-btn"
                  onClick={() => {
                    if (typedCommand.trim()) {
                      handleUtterance(typedCommand);
                      setTypedCommand('');
                    }
                  }}
                >
                  <Send size={15} /> {ui.voice.send}
                </button>
              </div>

              {renderConfirmationOrClarification(true)}

              {import.meta.env.DEV && sttDebug && (
                <div className="stt-debug-panel">
                  <div className="stt-debug-head">
                    <b>Transcript Debug (Dev Only)</b>
                    <span>Session: {sttDebug.sessionId}</span>
                  </div>
                  <div className="stt-debug-grid">
                    <div>
                      <small>MIC STATUS</small>
                      <b>{sttDebug.micStatus}</b>
                    </div>
                    <div>
                      <small>LOCALE</small>
                      <b>{sttDebug.locale}</b>
                    </div>
                    <div>
                      <small>SUBMITTED TO INTENT</small>
                      <b>{sttDebug.submittedToIntent ? 'Yes' : 'No'}</b>
                    </div>
                    <div>
                      <small>CONFIDENCE</small>
                      <b>{sttDebug.confidence !== null ? sttDebug.confidence.toFixed(2) : '—'}</b>
                    </div>
                    <div>
                      <small>STARTED AT</small>
                      <b>{sttDebug.startedAt || '—'}</b>
                    </div>
                    <div>
                      <small>ENDED AT</small>
                      <b>{sttDebug.endedAt || '—'}</b>
                    </div>
                    <div className="stt-debug-full">
                      <small>INTERIM TRANSCRIPT</small>
                      <b>{sttDebug.interimTranscript || '—'}</b>
                    </div>
                    <div className="stt-debug-full">
                      <small>FINAL TRANSCRIPT</small>
                      <b>{sttDebug.finalTranscript || '—'}</b>
                    </div>
                    {sttDebug.error && (
                      <div className="stt-debug-full stt-debug-err">
                        <small>ERROR</small>
                        <b>{sttDebug.error}</b>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {page === 'billing' && (
            <BillingView
              customers={data.customers}
              products={data.products}
              invoices={data.invoices}
              settings={data.settings}
              pendingDraft={pendingBillDraft}
              onClearDraft={() => setPendingBillDraft(null)}
              isListening={voiceState === 'listening'}
              onToggleMic={voiceState === 'listening' ? stopListening : startListening}
              onCommitBill={(payload) => {
                const res = commitInvoice(data, payload);
                if (!res.ok) {
                  setToast(res.error);
                  return null;
                }
                setData(res.data);
                setToast(`Invoice ${res.invoice.invoiceNumber} saved (${res.invoice.paymentStatus}).`);
                return res.invoice;
              }}
              onCancelBill={(invoiceId) => {
                const res = cancelInvoice(data, invoiceId);
                if (!res.ok) {
                  setToast(res.error);
                  return;
                }
                setData(res.data);
                setToast(`Cancelled ${res.invoice.invoiceNumber} and reversed ledger balance.`);
              }}
              onOpenInvoice={(inv) => setActiveInvoiceModal(inv)}
              onNotify={(msg) => setToast(msg)}
              language={data.settings.language}
            />
          )}

          {page === 'products' && (
            <ProductsView
              products={data.products}
              onAddProduct={(input) => {
                const res = createProduct(data, input);
                if (!res.ok) {
                  setToast(res.error);
                  return;
                }
                setData(res.data);
                setToast(`Added ${res.product.name} to catalogue.`);
              }}
              onUpdateProduct={(productId, patch) => {
                const res = updateProduct(data, productId, patch);
                if (!res.ok) {
                  setToast(res.error);
                  return;
                }
                setData(res.data);
                setToast(`Updated ${res.product.name}.`);
              }}
              onDeleteProduct={(productId) => {
                setData((prev) => deleteProduct(prev, productId));
                setToast('Product removed from catalogue.');
              }}
              onRestoreKiranaPack={() => {
                const kiranaPack = createStandardKiranaProducts();
                setData((prev) => {
                  const existingIds = new Set(prev.products.map((p) => p.id));
                  const toAdd = kiranaPack.filter((k) => !existingIds.has(k.id));
                  return { ...prev, products: [...prev.products, ...toAdd] };
                });
                setToast('Standard Kirana products loaded into catalogue.');
              }}
            />
          )}

          {page === 'customers' && (
            <>
              <PageTitle
                eyebrow="YOUR PEOPLE"
                title="Customers"
                sub="Every customer, every khata — accurate balances with zero guesswork."
                action={
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="outline-btn" onClick={openAddCustomer}>
                      <UserPlus size={16} /> Add customer
                    </button>
                    <button className="primary-btn" onClick={() => setManualOpen(true)}>
                      <Plus size={17} /> Add transaction
                    </button>
                  </div>
                }
              />
              <div className="toolbar">
                <div className="search-box">
                  <Search size={17} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search customers..."
                  />
                </div>
                <span className="muted-label">{filteredCustomers.length} customers</span>
              </div>
              <div className="customer-grid">
                {filteredCustomers.map((c) => {
                  const advice = evaluateCreditAdvice(c, metrics.activeTx);
                  const txCount = metrics.activeTx.filter((t) => t.customerId === c.id).length;
                  return (
                    <div className="panel customer-card" key={c.id}>
                      <div className="customer-top">
                        <Avatar name={c.name} />
                        <div>
                          <b>{c.name}</b>
                          <small>
                            {c.phone || 'Phone not added'} · {c.preferredLanguage}
                          </small>
                        </div>
                        <button
                          className="dots-btn"
                          onClick={() => openEditCustomer(c)}
                          title="Edit customer details"
                          aria-label={`Edit ${c.name}`}
                        >
                          <Edit3 size={16} />
                        </button>
                      </div>
                      <div className="customer-balance">
                        <small>OUTSTANDING BALANCE</small>
                        <b>{formatINR(c.balancePaise)}</b>
                      </div>
                      <div className="customer-meta">
                        <span>
                          <Clock3 size={14} />{' '}
                          {c.lastPaidDate ? `Paid ${formatDisplayDate(c.lastPaidDate)}` : `${txCount} entries`}
                        </span>
                        <span className={`risk-pill ${advice.tone}`}>
                          {advice.label.split('—')[0].trim()}
                        </span>
                      </div>
                      <div className="customer-actions">
                        <button
                          className="outline-btn"
                          onClick={() => {
                            setQuery(c.name);
                            setPage('ledger');
                          }}
                        >
                          View khata
                        </button>
                        <button
                          className="primary-btn small"
                          onClick={() => shareWhatsAppReminder(c)}
                        >
                          <Send size={14} /> Remind
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {filteredCustomers.length === 0 && (
                <section className="panel" style={{ marginTop: 12 }}>
                  <Empty text="No customers yet. Add your first customer or record a voice transaction." />
                </section>
              )}
            </>
          )}

          {page === 'ledger' && (
            <>
              <PageTitle
                eyebrow="THE COMPLETE RECORD"
                title="Hisaab ledger"
                sub="Every confirmed udhaar and payment in integer-paise precision."
                action={
                  <button className="primary-btn" onClick={() => setManualOpen(true)}>
                    <Plus size={17} /> Add entry
                  </button>
                }
              />
              <div className="metric-grid compact">
                <Metric
                  icon={<Wallet />}
                  label="Outstanding"
                  value={formatINR(metrics.totalOutstandingPaise)}
                  hint="Across all customers"
                  tone="navy"
                />
                <Metric
                  icon={<ArrowUpRight />}
                  label="Total udhaar"
                  value={formatINR(metrics.totalCreditAllTimePaise)}
                  hint="All confirmed credits"
                  tone="blue"
                />
                <Metric
                  icon={<ArrowDownLeft />}
                  label="Total collected"
                  value={formatINR(metrics.totalCollectedAllTimePaise)}
                  hint="All confirmed payments"
                  tone="green"
                />
              </div>

              <div className="toolbar ledger-filters">
                <div className="search-box">
                  <Search size={16} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter by customer name..."
                  />
                </div>
                <select
                  className="field filter-select"
                  value={ledgerTypeFilter}
                  onChange={(e) => setLedgerTypeFilter(e.target.value as 'all' | 'credit' | 'payment')}
                >
                  <option value="all">All types</option>
                  <option value="credit">Udhaar only</option>
                  <option value="payment">Payments only</option>
                </select>
                <input
                  className="field filter-date"
                  type="date"
                  value={ledgerDateFilter}
                  onChange={(e) => setLedgerDateFilter(e.target.value)}
                />
                {(query || ledgerTypeFilter !== 'all' || ledgerDateFilter) && (
                  <button
                    className="outline-btn"
                    onClick={() => {
                      setQuery('');
                      setLedgerTypeFilter('all');
                      setLedgerDateFilter('');
                    }}
                  >
                    <X size={15} /> Clear filters
                  </button>
                )}
              </div>

              <section className="panel ledger-panel">
                <div className="panel-title">
                  <div>
                    <h3>{query ? `Khata for ${query}` : 'All transactions'}</h3>
                    <p>{filteredLedgerTx.length} confirmed entries</p>
                  </div>
                  <button className="outline-btn" onClick={undoLast}>
                    <Undo2 size={15} /> Undo last
                  </button>
                </div>
                <div className="table-head">
                  <span>TRANSACTION</span>
                  <span>DATE</span>
                  <span>TYPE</span>
                  <span>AMOUNT</span>
                </div>
                {filteredLedgerTx.map((t) => (
                  <TransactionRow key={t.id} tx={t} name={customerName(t.customerId)} />
                ))}
                {filteredLedgerTx.length === 0 && (
                  <Empty text="No matching transactions in the ledger." />
                )}
              </section>
            </>
          )}

          {page === 'advisor' && (
            <CreditAdvisorView
              customers={data.customers}
              activeTransactions={metrics.activeTx}
              onSpeak={(text) => say(text)}
            />
          )}

          {page === 'reminders' && (
            <RemindersView
              customers={data.customers}
              activeTransactions={metrics.activeTx}
              overdueCount={metrics.overdueCustomers.length}
              todayISO={metrics.todayISO}
              shopName={data.settings.shopName}
              upiId={data.settings.upiId}
              defaultLanguage={data.settings.language}
              isSpeaking={isSpeaking}
              onSpeak={(text, lang) => say(text, lang)}
              onStopSpeaking={stopSpeaking}
              onShareWhatsApp={shareWhatsAppReminder}
              onShareSms={shareSmsReminder}
              onNotify={(msg) => setToast(msg)}
            />
          )}

          {page === 'restock' && (
            <RestockView
              items={data.restockItems}
              onAddItem={(name, qty) => {
                setData((prev) => ({
                  ...prev,
                  restockItems: [
                    ...prev.restockItems,
                    {
                      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                      name,
                      qty,
                      done: false,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }));
                setToast(`Added ${name} (${qty}) to restock list.`);
              }}
              onToggleItem={(id) =>
                setData((prev) => ({
                  ...prev,
                  restockItems: prev.restockItems.map((x) =>
                    x.id === id ? { ...x, done: !x.done } : x,
                  ),
                }))
              }
              onUpdateQty={(id, qty) =>
                setData((prev) => ({
                  ...prev,
                  restockItems: prev.restockItems.map((x) => (x.id === id ? { ...x, qty } : x)),
                }))
              }
              onRemoveItem={(id) =>
                setData((prev) => ({
                  ...prev,
                  restockItems: prev.restockItems.filter((x) => x.id !== id),
                }))
              }
              onClearAll={() => setData((prev) => ({ ...prev, restockItems: [] }))}
              onShareWhatsApp={shareRestockWhatsApp}
              onGoToVoice={() => navTo('voice')}
              onNotify={(msg) => setToast(msg)}
            />
          )}

          {page === 'settings' && (
            <>
              <PageTitle
                eyebrow="MAKE IT YOURS"
                title="Settings"
                sub="Shop profile, UPI placeholder, demo mode, and local backup controls."
              />
              <div className="settings-grid">
                <section className="panel settings-panel">
                  <h3>Shop profile &amp; UPI</h3>
                  <p>
                    Configure your shop name and UPI ID used in payment reminder links. Replace
                    placeholders before real use.
                  </p>
                  <label>Shop name</label>
                  <input
                    className="field"
                    value={data.settings.shopName}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, shopName: e.target.value },
                      }))
                    }
                  />
                  <label>UPI ID (placeholder)</label>
                  <input
                    className="field"
                    value={data.settings.upiId}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, upiId: e.target.value },
                      }))
                    }
                  />
                  <label>Preferred language</label>
                  <select
                    className="field"
                    value={data.settings.language}
                    onChange={(e) => handleLanguageChange(e.target.value as LanguageCode)}
                  >
                    <option value="Hindi">Hindi</option>
                    <option value="Kannada">Kannada</option>
                    <option value="Marathi">Marathi</option>
                    <option value="English">English</option>
                  </select>
                  <button
                    className="outline-btn"
                    onClick={() => say('Namaste! Udarwani mein aapka swagat hai.')}
                  >
                    <Volume2 size={16} /> Test voice
                  </button>

                  <h3 style={{ marginTop: 18 }}>AI Engine &amp; POS Tax Settings</h3>
                  <label>Speech Recognition Provider</label>
                  <select
                    className="field"
                    value={data.settings.sttMode}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, sttMode: e.target.value as STTMode },
                      }))
                    }
                  >
                    <option value="auto">Auto (Whisper Small 244M + Web Speech fallback)</option>
                    <option value="whisper">OpenAI Whisper Small (244M Local Backend)</option>
                    <option value="webspeech">Browser Web Speech API</option>
                  </select>
                  <label>AI Backend URL</label>
                  <input
                    className="field"
                    value={data.settings.aiBackendUrl}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, aiBackendUrl: e.target.value },
                      }))
                    }
                  />
                  <div className="privacy-line">
                    <Sparkles size={16} />
                    <span>
                      {aiHealth?.online
                        ? `Connected: ${aiHealth.whisperModel} (${aiHealth.device}) · ${aiHealth.llmModel}`
                        : 'AI backend offline — running deterministic multilingual fallback'}
                    </span>
                  </div>
                  <label>Shop Address (for Invoices)</label>
                  <input
                    className="field"
                    value={data.settings.shopAddress}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, shopAddress: e.target.value },
                      }))
                    }
                  />
                  <label>Shop Phone (for Invoices)</label>
                  <input
                    className="field"
                    value={data.settings.shopPhone}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, shopPhone: e.target.value },
                      }))
                    }
                  />
                </section>

                <section className="panel settings-panel">
                  <h3>Data, backup &amp; demo mode</h3>
                  <p>
                    All shop data is stored locally in this browser using integer-paise precision
                    and INR (₹) formatting.
                  </p>
                  <div className="privacy-line">
                    <ShieldCheck size={18} />
                    <span>Local-first storage active · Currency: INR (₹)</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="outline-btn" onClick={handleExportJSON}>
                      <Download size={16} /> Export JSON
                    </button>
                    <button
                      className="outline-btn"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload size={16} /> Restore JSON
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json"
                      style={{ display: 'none' }}
                      onChange={handleImportJSON}
                    />
                  </div>
                  {!data.settings.demoMode ? (
                    <button className="outline-btn" onClick={enableDemoMode}>
                      <FlaskConical size={16} /> Enable Demo Mode (for judging)
                    </button>
                  ) : (
                    <button className="outline-btn" onClick={exitDemoMode}>
                      <FlaskConical size={16} /> Exit Demo Mode &amp; restore real data
                    </button>
                  )}
                  <button
                    className="danger-btn"
                    onClick={() => {
                      if (confirm('Clear all local shop data and start fresh?')) {
                        localStorage.removeItem(REAL_BACKUP_KEY);
                        setData(createEmptyAppData(data.settings.language));
                        setPending(null);
                        setClarification(null);
                        setToast('Shop data cleared.');
                      }
                    }}
                  >
                    Clear all shop data
                  </button>
                </section>
              </div>
            </>
          )}
        </div>

        <footer className="footer">
          <span>© 2026 Udarwani</span>
          <span>
            <ShieldCheck size={13} /> Your records stay on this device
          </span>
          <span>Built for India&apos;s neighbourhood shops · INR (₹)</span>
        </footer>
      </main>

      <nav className="mobile-nav">
        {[
          { id: 'home', icon: Home, label: ui.nav.home },
          { id: 'voice', icon: Mic, label: ui.nav.voice },
          { id: 'billing', icon: Receipt, label: ui.nav.billing },
          { id: 'customers', icon: Users, label: ui.nav.customers },
          { id: 'ledger', icon: Wallet, label: ui.nav.ledger },
        ].map((n) => (
          <button
            key={n.id}
            className={page === n.id ? 'active' : ''}
            onClick={() => navTo(n.id)}
          >
            <n.icon size={19} />
            <small>{n.label}</small>
          </button>
        ))}
      </nav>

      {manualOpen && (
        <div className="modal-backdrop" onClick={() => setManualOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Add a ledger entry</h3>
                <p>Use this when voice isn&apos;t convenient.</p>
              </div>
              <button className="close-btn" onClick={() => setManualOpen(false)}>
                <X size={19} />
              </button>
            </div>
            <div className="type-switch">
              <button
                className={manualType === 'credit' ? 'selected' : ''}
                onClick={() => setManualType('credit')}
              >
                <ArrowUpRight size={16} /> Udhaar given
              </button>
              <button
                className={manualType === 'payment' ? 'selected' : ''}
                onClick={() => setManualType('payment')}
              >
                <ArrowDownLeft size={16} /> Payment received
              </button>
            </div>
            <label>Customer name</label>
            <input
              className="field"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="e.g. Ramesh Kumar"
              list="customer-list"
            />
            <datalist id="customer-list">
              {data.customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
            <label>Amount (₹)</label>
            <input
              className="field"
              type="number"
              min="1"
              value={manualAmount}
              onChange={(e) => setManualAmount(e.target.value)}
              placeholder="250"
            />
            {manualType === 'credit' && (
              <>
                <label>Promised payment date (optional)</label>
                <input
                  className="field"
                  type="date"
                  value={manualDueDate}
                  onChange={(e) => setManualDueDate(e.target.value)}
                />
              </>
            )}
            <div className="modal-actions">
              <button className="outline-btn" onClick={() => setManualOpen(false)}>
                Cancel
              </button>
              <button className="primary-btn" onClick={saveManual}>
                <Check size={16} /> Save entry
              </button>
            </div>
          </div>
        </div>
      )}

      {customerModalOpen && (
        <div className="modal-backdrop" onClick={() => setCustomerModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>{editingCustomerId ? 'Edit customer' : 'Add customer'}</h3>
                <p>Store customer name, WhatsApp number and language.</p>
              </div>
              <button className="close-btn" onClick={() => setCustomerModalOpen(false)}>
                <X size={19} />
              </button>
            </div>
            <label>Customer name</label>
            <input
              className="field"
              value={custNameInput}
              onChange={(e) => setCustNameInput(e.target.value)}
              placeholder="e.g. Ramesh Kumar"
            />
            <label>Phone number (10 digits)</label>
            <input
              className="field"
              value={custPhoneInput}
              onChange={(e) => setCustPhoneInput(e.target.value)}
              placeholder="9876543210"
            />
            <label>Preferred language</label>
            <select
              className="field"
              value={custLangInput}
              onChange={(e) => setCustLangInput(e.target.value as LanguageCode)}
            >
              <option value="Hindi">Hindi</option>
              <option value="Kannada">Kannada</option>
              <option value="Marathi">Marathi</option>
              <option value="English">English</option>
            </select>
            <div className="modal-actions">
              <button className="outline-btn" onClick={() => setCustomerModalOpen(false)}>
                Cancel
              </button>
              <button className="primary-btn" onClick={saveCustomerModal}>
                <Check size={16} /> Save customer
              </button>
            </div>
          </div>
        </div>
      )}

      {activeInvoiceModal && (
        <InvoiceModal
          invoice={activeInvoiceModal}
          settings={data.settings}
          onClose={() => setActiveInvoiceModal(null)}
          onNotify={(msg) => setToast(msg)}
        />
      )}

      {toast && (
        <div className="toast">
          <CheckCircle2 size={17} />
          {toast}
          <button onClick={() => setToast('')} aria-label="Dismiss notification">
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  tone: string;
}) {
  return (
    <div className="metric-card">
      <div className={`metric-icon ${tone}`}>{icon}</div>
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      <div className="metric-hint">{hint}</div>
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <div className={`avatar av-${name.charCodeAt(0) % 5}`}>
      {name
        .split(' ')
        .map((x) => x[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()}
    </div>
  );
}

function TransactionRow({ tx, name }: { tx: Transaction; name: string }) {
  const credit = tx.kind === 'credit';
  return (
    <div className="transaction-row">
      <div className="transaction-main">
        <div className={`transaction-icon ${credit ? 'out' : 'in'}`}>
          {credit ? <ArrowUpRight size={17} /> : <ArrowDownLeft size={17} />}
        </div>
        <div>
          <b>{name}</b>
          <small>
            {tx.note} {tx.source === 'voice' && <span className="voice-source">· Voice</span>}
            {tx.promisedDate && ` · Due ${formatDisplayDate(tx.promisedDate)}`}
          </small>
        </div>
      </div>
      <span className="date-cell">{formatDisplayDate(tx.date)}</span>
      <span className={`type-label ${credit ? 'credit' : 'payment'}`}>
        {credit ? 'Udhaar' : 'Payment'}
      </span>
      <b className={`amount-cell ${credit ? 'red-text' : 'green-text'}`}>
        {credit ? '+' : '−'}
        {formatINR(tx.amountPaise)}
      </b>
    </div>
  );
}

function PageTitle({
  eyebrow,
  title,
  sub,
  action,
}: {
  eyebrow: string;
  title: string;
  sub: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {action}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="empty-state">
      <div>
        <FileText size={21} />
      </div>
      <p>{text}</p>
    </div>
  );
}

export default App;
