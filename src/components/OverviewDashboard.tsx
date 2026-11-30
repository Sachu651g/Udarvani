import { useMemo } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Clock3,
  Mic,
  Package,
  Plus,
  Receipt,
  Send,
  ShoppingBasket,
  Sparkles,
  Square,
  TrendingUp,
  Volume2,
  Wallet,
} from 'lucide-react';
import type { Customer, Invoice, LanguageCode, RestockItem, Transaction, VoiceState } from '../types';
import type { AIBackendHealth } from '../services/ai/speechProvider';
import { addDaysToISO, formatDisplayDate } from '../utils/date';
import { formatINR } from '../utils/money';

type OverviewDashboardProps = {
  shopName: string;
  language: LanguageCode;
  customers: Customer[];
  invoices: Invoice[];
  activeTx: Transaction[];
  restockItems: RestockItem[];
  todayISO: string;
  outstandingPaise: number;
  todayCreditPaise: number;
  todayPaidPaise: number;
  overdueCustomers: Customer[];
  voiceState: VoiceState;
  transcript: string;
  assistantReply: string;
  typedCommand: string;
  onTypedCommandChange: (val: string) => void;
  onSendTyped: () => void;
  onStartMic: () => void;
  onStopMic: () => void;
  onChangeLanguage: (lang: LanguageCode) => void;
  onNavigate: (page: string) => void;
  onOpenManualEntry: () => void;
  onShareReminder: (customer: Customer) => void;
  onListenSummary: () => void;
  aiHealth: AIBackendHealth | null;
  confirmationNode: React.ReactNode;
};

export function OverviewDashboard({
  shopName,
  language,
  customers,
  invoices,
  activeTx,
  restockItems,
  todayISO,
  outstandingPaise,
  todayCreditPaise,
  todayPaidPaise,
  overdueCustomers,
  voiceState,
  transcript,
  assistantReply,
  typedCommand,
  onTypedCommandChange,
  onSendTyped,
  onStartMic,
  onStopMic,
  onChangeLanguage,
  onNavigate,
  onOpenManualEntry,
  onShareReminder,
  onListenSummary,
  aiHealth,
  confirmationNode,
}: OverviewDashboardProps) {
  const activeInvoices = useMemo(
    () => invoices.filter((i) => i.paymentStatus !== 'CANCELLED'),
    [invoices],
  );
  const todayInvoices = useMemo(
    () => activeInvoices.filter((i) => i.date === todayISO),
    [activeInvoices, todayISO],
  );
  const todayPosRevenuePaise = useMemo(
    () => todayInvoices.reduce((s, i) => s + i.totalPaise, 0),
    [todayInvoices],
  );
  const todayCollectedTotalPaise =
    todayPaidPaise + todayInvoices.reduce((s, i) => s + i.amountPaidPaise, 0);

  // Build 7-day cashflow bars (Credit vs Collected)
  const sevenDaySeries = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, idx) => addDaysToISO(todayISO, idx - 6));
    const rows = days.map((d) => {
      const dayCredit = activeTx
        .filter((t) => t.date === d && t.kind === 'credit')
        .reduce((s, t) => s + t.amountPaise, 0);
      const dayPaid =
        activeTx
          .filter((t) => t.date === d && t.kind === 'payment')
          .reduce((s, t) => s + t.amountPaise, 0) +
        activeInvoices
          .filter((i) => i.date === d)
          .reduce((s, i) => s + i.amountPaidPaise, 0);
      return {
        date: d,
        label: new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' }),
        credit: dayCredit,
        paid: dayPaid,
      };
    });
    const maxVal = Math.max(10000, ...rows.map((r) => Math.max(r.credit, r.paid)));
    return rows.map((r) => ({
      ...r,
      creditPct: Math.round((r.credit / maxVal) * 100),
      paidPct: Math.round((r.paid / maxVal) * 100),
    }));
  }, [activeTx, activeInvoices, todayISO]);

  const customerName = (id: string) =>
    customers.find((c) => c.id === id)?.name || 'Customer';

  const pendingRestock = restockItems.filter((r) => !r.done);

  return (
    <div className="dash-v3">
      {/* Header + Quick Action Bar */}
      <div className="dash-hero-bar">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> REAL-TIME STORE COMMAND CENTER
          </div>
          <h1>Namaste, {shopName}</h1>
          <p>Live POS billing, multilingual voice udhaar, and cashflow intelligence.</p>
        </div>
        <div className="dash-quick-actions">
          <button type="button" className="primary-btn" onClick={() => onNavigate('billing')}>
            <Receipt size={15} /> New POS Bill
          </button>
          <button type="button" className="outline-btn" onClick={onOpenManualEntry}>
            <Plus size={15} /> Add Ledger Entry
          </button>
          <button type="button" className="outline-btn" onClick={() => onNavigate('products')}>
            <Package size={15} /> Catalogue
          </button>
        </div>
      </div>

      {/* 4 Fintech KPI Cards */}
      <section className="kpi-grid-v3">
        <div className="kpi-card-v3 accent-navy">
          <div className="kpi-top">
            <div className="metric-icon navy">
              <Wallet size={17} />
            </div>
            <span className="kpi-badge neutral">
              {customers.filter((c) => c.balancePaise > 0).length} active khatas
            </span>
          </div>
          <div className="metric-label">Total Udhaar Outstanding</div>
          <div className="metric-value">{formatINR(outstandingPaise)}</div>
          <div className="metric-hint">Receivable across all customers</div>
        </div>

        <div className="kpi-card-v3 accent-blue">
          <div className="kpi-top">
            <div className="metric-icon blue">
              <TrendingUp size={17} />
            </div>
            <span className="kpi-badge blue">{todayInvoices.length} bills today</span>
          </div>
          <div className="metric-label">Today&apos;s POS Sales + Credit</div>
          <div className="metric-value">{formatINR(todayPosRevenuePaise + todayCreditPaise)}</div>
          <div className="metric-hint">POS {formatINR(todayPosRevenuePaise)} · Udhaar {formatINR(todayCreditPaise)}</div>
        </div>

        <div className="kpi-card-v3 accent-green">
          <div className="kpi-top">
            <div className="metric-icon green">
              <ArrowDownLeft size={17} />
            </div>
            <span className="kpi-badge good">Cash + UPI</span>
          </div>
          <div className="metric-label">Collected Today</div>
          <div className="metric-value">{formatINR(todayCollectedTotalPaise)}</div>
          <div className="metric-hint">POS payments + udhaar recovery</div>
        </div>

        <div className="kpi-card-v3 accent-orange">
          <div className="kpi-top">
            <div className="metric-icon orange">
              <Clock3 size={17} />
            </div>
            <span className={`kpi-badge ${overdueCustomers.length > 0 ? 'warn' : 'good'}`}>
              {overdueCustomers.length > 0 ? 'Follow-up due' : 'All clear'}
            </span>
          </div>
          <div className="metric-label">Overdue Customers</div>
          <div className="metric-value">{String(overdueCustomers.length).padStart(2, '0')}</div>
          <div className="metric-hint">Past promised due date</div>
        </div>
      </section>

      {/* 2-Column Interactive AI Command Center + 7-Day Cashflow Analytics */}
      <div className="dash-split-grid">
        {/* Left: AI Voice Command Hub */}
        <section className="ai-hub-card">
          <div className="ai-hub-top">
            <div className="ai-hub-status">
              <span className="pulse-dot" />
              <span>AI VOICE ENGINE</span>
              <span className="ai-pill-tag">
                {aiHealth?.online ? 'Whisper 244M · Qwen 1.5B' : 'Offline Ready'}
              </span>
            </div>
            <div className="ai-lang-mini">
              {(['Hindi', 'Kannada', 'Marathi', 'English'] as LanguageCode[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  className={language === lang ? 'active' : ''}
                  onClick={() => onChangeLanguage(lang)}
                >
                  {lang === 'Hindi' ? 'हिं' : lang === 'Kannada' ? 'ಕ' : lang === 'Marathi' ? 'म' : 'EN'}
                </button>
              ))}
            </div>
          </div>

          <div className="ai-hub-body">
            <div>
              <h2>Speak any kirana or udhaar command</h2>
              <p>
                Record credit, repayments, balance checks, or multi-item POS bills naturally in{' '}
                <b>{language}</b>.
              </p>
              <div className="ai-hub-links">
                <button type="button" className="ai-link-btn" onClick={() => onNavigate('voice')}>
                  <Sparkles size={13} /> Open Full Voice Studio <ChevronRight size={13} />
                </button>
              </div>
            </div>

            <div className="ai-mic-wrap">
              <button
                type="button"
                className={`mic-button ${voiceState === 'listening' ? 'listening' : ''}`}
                onClick={voiceState === 'listening' ? onStopMic : onStartMic}
                aria-label={voiceState === 'listening' ? 'Stop listening' : 'Start speaking'}
              >
                {voiceState === 'listening' ? <Square size={22} /> : <Mic size={26} />}
              </button>
              <small>
                {voiceState === 'listening'
                  ? 'Listening... tap to stop'
                  : voiceState === 'processing'
                    ? 'Processing...'
                    : `Tap to speak (${language})`}
              </small>
            </div>
          </div>

          {/* Integrated Command Bar */}
          <div className="ai-command-bar">
            <input
              value={typedCommand}
              onChange={(e) => onTypedCommandChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && typedCommand.trim()) onSendTyped();
              }}
              placeholder={`Type a command in ${language} or Hinglish...`}
            />
            <button
              type="button"
              className="primary-btn small"
              onClick={onSendTyped}
            >
              <Send size={13} /> Run
            </button>
          </div>

          {(transcript || assistantReply) && (
            <div className="ai-live-feedback">
              {transcript && (
                <div>
                  <small>HEARD</small>
                  <b>{transcript}</b>
                </div>
              )}
              {assistantReply && (
                <div>
                  <small>RESPONSE</small>
                  <span>{assistantReply}</span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right: 7-Day Cashflow & Udhaar Pulse */}
        <section className="panel pulse-chart-card">
          <div className="panel-title">
            <div>
              <h3>7-Day Cashflow Pulse</h3>
              <p>Daily credit extended vs cash/UPI collected</p>
            </div>
            <Activity size={18} className="voice-source" />
          </div>

          <div className="pulse-legend">
            <span>
              <i className="dot-credit" /> Udhaar Given
            </span>
            <span>
              <i className="dot-paid" /> Collected
            </span>
          </div>

          <div className="pulse-bars">
            {sevenDaySeries.map((day) => (
              <div key={day.date} className="pulse-col">
                <div className="pulse-bar-pair">
                  <div
                    className="bar-credit"
                    style={{ height: `${Math.max(6, day.creditPct)}%` }}
                    title={`Udhaar: ${formatINR(day.credit)}`}
                  />
                  <div
                    className="bar-paid"
                    style={{ height: `${Math.max(6, day.paidPct)}%` }}
                    title={`Collected: ${formatINR(day.paid)}`}
                  />
                </div>
                <small>{day.label}</small>
              </div>
            ))}
          </div>

          <div className="pulse-footer-stats">
            <div>
              <small>POS INVOICES</small>
              <b>{activeInvoices.length} total</b>
            </div>
            <div>
              <small>RESTOCK PENDING</small>
              <b>{pendingRestock.length} items</b>
            </div>
            <button type="button" className="text-btn" onClick={onListenSummary}>
              <Volume2 size={14} /> Hear Summary
            </button>
          </div>
        </section>
      </div>

      {/* Voice Confirmation / Clarification Card */}
      {confirmationNode}

      {/* Bottom 2-Column Operational Grid */}
      <div className="bottom-grid" style={{ marginTop: 18 }}>
        <section className="panel transaction-panel">
          <div className="panel-title" style={{ paddingTop: 16 }}>
            <div>
              <h3>Recent Activity</h3>
              <p>Latest confirmed POS bills &amp; khata entries</p>
            </div>
            <button type="button" className="text-btn" onClick={() => onNavigate('ledger')}>
              View ledger <ChevronRight size={14} />
            </button>
          </div>
          <div className="table-head">
            <span>CUSTOMER / NOTE</span>
            <span>DATE</span>
            <span>TYPE</span>
            <span className="num">AMOUNT</span>
          </div>
          {activeTx.slice(0, 5).map((t) => {
            const isCredit = t.kind === 'credit';
            return (
              <div key={t.id} className="transaction-row">
                <div className="transaction-main">
                  <div className={`transaction-icon ${isCredit ? 'out' : 'in'}`}>
                    {isCredit ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />}
                  </div>
                  <div>
                    <b>{customerName(t.customerId)}</b>
                    <small>{t.note}</small>
                  </div>
                </div>
                <span className="date-cell">{formatDisplayDate(t.date)}</span>
                <span className={`type-label ${isCredit ? 'credit' : 'payment'}`}>
                  {isCredit ? 'Udhaar' : 'Payment'}
                </span>
                <b className={`amount-cell ${isCredit ? 'red-text' : 'green-text'}`}>
                  {isCredit ? '+' : '−'}
                  {formatINR(t.amountPaise)}
                </b>
              </div>
            );
          })}
          {activeTx.length === 0 && (
            <div className="empty-state">
              <div>
                <Receipt size={17} />
              </div>
              <p>No transactions yet. Create a POS bill or use voice above.</p>
            </div>
          )}
        </section>

        <section className="panel mini-panel">
          <div className="panel-title">
            <div>
              <h3>Follow-up Queue</h3>
              <p>Top customers with outstanding balances</p>
            </div>
            <button type="button" className="text-btn" onClick={() => onNavigate('reminders')}>
              Reminders <ChevronRight size={14} />
            </button>
          </div>

          {customers
            .filter((c) => c.balancePaise > 0)
            .sort((a, b) => b.balancePaise - a.balancePaise)
            .slice(0, 4)
            .map((c) => (
              <div className="follow-row" key={c.id}>
                <div className={`avatar av-${c.name.charCodeAt(0) % 5}`}>
                  {c.name
                    .split(' ')
                    .map((x) => x[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </div>
                <div className="follow-info">
                  <b>{c.name}</b>
                  <small>{c.phone ? `+91 ${c.phone}` : 'No phone added'}</small>
                </div>
                <strong className="red-text">{formatINR(c.balancePaise)}</strong>
                <button
                  type="button"
                  className="round-action"
                  onClick={() => onShareReminder(c)}
                  title="Send WhatsApp reminder"
                >
                  <Send size={13} />
                </button>
              </div>
            ))}

          {customers.filter((c) => c.balancePaise > 0).length === 0 && (
            <div className="empty-state">
              <div>
                <ShoppingBasket size={17} />
              </div>
              <p>All customer balances are settled.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
