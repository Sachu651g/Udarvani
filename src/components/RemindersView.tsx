import { useMemo, useState } from 'react';
import {
  Bell,
  Copy,
  MessageSquare,
  PhoneCall,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import type { Customer, LanguageCode, Transaction } from '../types';
import { formatINR } from '../utils/money';

type RemindersViewProps = {
  customers: Customer[];
  activeTransactions: Transaction[];
  overdueCount: number;
  todayISO: string;
  shopName: string;
  upiId: string;
  defaultLanguage: LanguageCode;
  isSpeaking: boolean;
  onSpeak: (text: string, lang: LanguageCode) => void;
  onStopSpeaking: () => void;
  onShareWhatsApp: (customer: Customer) => void;
  onShareSms: (customer: Customer) => void;
  onNotify: (msg: string) => void;
};

export function buildLocalizedReminderScript(
  customerName: string,
  amountRupees: number,
  shopName: string,
  lang: LanguageCode,
): string {
  switch (lang) {
    case 'Kannada':
      return `ನಮಸ್ಕಾರ ${customerName} ಅವರೇ, ಇದು ${shopName} ನಿಂದ ಸೌಜನ್ಯಯುತ ನೆನಪಿಸುವಿಕೆ. ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ${amountRupees} ರೂಪಾಯಿ ಬಾಕಿ ಇದೆ. ದಯವಿಟ್ಟು ಅನುಕೂಲವಾದಾಗ ಪಾವತಿಸಿ. ಧನ್ಯವಾದಗಳು.`;
    case 'Marathi':
      return `नमस्कार ${customerName}, हा ${shopName} कडून एक नम्र स्मरणपत्र संदेश आहे. तुमच्या खात्यावर ${amountRupees} रुपये बाकी आहेत. कृपया सोयीनुसार पैसे जमा करा. धन्यवाद.`;
    case 'English':
      return `Hello ${customerName}, this is a gentle payment reminder from ${shopName}. Your current outstanding balance is ${amountRupees} rupees. Please pay at your convenience via cash or UPI. Thank you.`;
    case 'Hindi':
    default:
      return `नमस्ते ${customerName} जी, यह ${shopName} से एक विनम्र रिमाइंडर है। आपके खाते में ${amountRupees} रुपये बाकी हैं। कृपया सुविधा अनुसार दुकान पर या UPI से भुगतान करें। धन्यवाद।`;
  }
}

export function RemindersView({
  customers,
  activeTransactions,
  overdueCount,
  todayISO,
  shopName,
  upiId,
  defaultLanguage,
  isSpeaking,
  onSpeak,
  onStopSpeaking,
  onShareWhatsApp,
  onShareSms,
  onNotify,
}: RemindersViewProps) {
  const activeBalances = useMemo(() => customers.filter((c) => c.balancePaise > 0), [customers]);
  const [simCustomerId, setSimCustomerId] = useState<string>(activeBalances[0]?.id || '');
  const [simLang, setSimLang] = useState<LanguageCode>(defaultLanguage);
  const [filterMode, setFilterMode] = useState<'all' | 'overdue'>('all');

  const isCustomerOverdue = (c: Customer) =>
    activeTransactions.some(
      (t) =>
        t.customerId === c.id &&
        t.kind === 'credit' &&
        t.promisedDate &&
        t.promisedDate < todayISO,
    );

  const visibleCustomers = useMemo(() => {
    if (filterMode === 'overdue') return activeBalances.filter(isCustomerOverdue);
    return activeBalances;
  }, [activeBalances, filterMode, activeTransactions, todayISO]);

  const simTarget =
    activeBalances.find((c) => c.id === simCustomerId) || activeBalances[0] || null;
  const simScript = simTarget
    ? buildLocalizedReminderScript(
        simTarget.name,
        Math.round(simTarget.balancePaise / 100),
        shopName,
        simLang,
      )
    : buildLocalizedReminderScript('Customer', 500, shopName, simLang);

  return (
    <div className="page-section">
      <div className="page-title">
        <div>
          <div className="eyebrow">GENTLE FOLLOW-UPS &amp; NEURAL VOICE</div>
          <h1>Reminders</h1>
          <p>Multilingual voice call preview and one-tap WhatsApp / SMS payment reminders.</p>
        </div>
        <div className="pos-methods" style={{ width: 'auto', minWidth: 200 }}>
          <button
            type="button"
            className={filterMode === 'all' ? 'selected' : ''}
            onClick={() => setFilterMode('all')}
          >
            All ({activeBalances.length})
          </button>
          <button
            type="button"
            className={filterMode === 'overdue' ? 'selected' : ''}
            onClick={() => setFilterMode('overdue')}
          >
            Overdue ({overdueCount})
          </button>
        </div>
      </div>

      <div className="reminder-note">
        <Bell size={19} />
        <div>
          <b>{overdueCount} overdue customers</b>
          <small>
            WhatsApp and SMS drafts include your UPI ID ({upiId}). Nothing is sent automatically without your click.
          </small>
        </div>
      </div>

      {/* Modern Live Voice Call Reminder Simulator */}
      <div className="panel call-sim-v3">
        <div className="call-sim-header">
          <div className="call-icon">
            <PhoneCall size={20} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <b>Neural Voice Call Reminder Simulator</b>
              <span className={`risk-pill ${isSpeaking ? 'good' : 'neutral'}`}>
                {isSpeaking ? `Speaking (${simLang})...` : 'Ready'}
              </span>
            </div>
            <small>
              Generates an authentic localized call script in Hindi, Kannada, Marathi, or English using Neural TTS.
            </small>
          </div>
        </div>

        <div className="sim-controls" style={{ marginTop: 12 }}>
          <select
            className="field"
            value={simTarget?.id || ''}
            onChange={(e) => setSimCustomerId(e.target.value)}
          >
            {activeBalances.length === 0 && <option value="">No active balances (Sample preview)</option>}
            {activeBalances.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({formatINR(c.balancePaise)})
              </option>
            ))}
          </select>
          <select
            className="field"
            value={simLang}
            onChange={(e) => setSimLang(e.target.value as LanguageCode)}
          >
            <option value="Hindi">Hindi (hi-IN)</option>
            <option value="Kannada">Kannada (kn-IN)</option>
            <option value="Marathi">Marathi (mr-IN)</option>
            <option value="English">English (en-IN)</option>
          </select>
        </div>

        <div className="call-script-box">
          <small>SPOKEN SCRIPT PREVIEW ({simLang.toUpperCase()})</small>
          <p>{simScript}</p>
        </div>

        <div className="call-sim-actions">
          <button
            type="button"
            className="primary-btn small"
            onClick={() => onSpeak(simScript, simLang)}
          >
            <Volume2 size={15} /> Play Voice Call
          </button>
          {isSpeaking && (
            <button type="button" className="outline-btn small-btn" onClick={onStopSpeaking}>
              <Square size={13} /> Stop Audio
            </button>
          )}
          <button
            type="button"
            className="outline-btn small-btn"
            onClick={async () => {
              await navigator.clipboard?.writeText(simScript);
              onNotify(`Copied ${simLang} reminder script.`);
            }}
          >
            <Copy size={13} /> Copy Script
          </button>
        </div>
      </div>

      {/* Customer Reminder List */}
      <div className="reminder-list" style={{ marginTop: 16 }}>
        {visibleCustomers.map((c) => {
          const late = isCustomerOverdue(c);
          return (
            <div className="panel reminder-row" key={c.id}>
              <div className={`avatar av-${c.name.charCodeAt(0) % 5}`}>
                {c.name
                  .split(' ')
                  .map((x) => x[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase()}
              </div>
              <div className="reminder-person">
                <b>{c.name}</b>
                <small>{c.phone ? `+91 ${c.phone}` : 'Add phone number in Customers'}</small>
              </div>
              <div className="reminder-due">
                <small>OUTSTANDING</small>
                <b>{formatINR(c.balancePaise)}</b>
              </div>
              <span className={`risk-pill ${late ? 'warn' : 'good'}`}>
                {late ? 'Overdue' : 'Active'}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="round-action"
                  title="Play voice reminder"
                  onClick={() =>
                    onSpeak(
                      buildLocalizedReminderScript(
                        c.name,
                        Math.round(c.balancePaise / 100),
                        shopName,
                        c.preferredLanguage || defaultLanguage,
                      ),
                      c.preferredLanguage || defaultLanguage,
                    )
                  }
                >
                  <Volume2 size={14} />
                </button>
                <button
                  type="button"
                  className="outline-btn small-btn"
                  onClick={() => onShareSms(c)}
                >
                  <MessageSquare size={14} /> SMS
                </button>
                <button
                  type="button"
                  className="primary-btn small"
                  onClick={() => onShareWhatsApp(c)}
                >
                  <Send size={14} /> WhatsApp
                </button>
              </div>
            </div>
          );
        })}
        {visibleCustomers.length === 0 && (
          <section className="panel">
            <div className="empty-state">
              <div>
                <Bell size={17} />
              </div>
              <p>No customers match this reminder filter.</p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
