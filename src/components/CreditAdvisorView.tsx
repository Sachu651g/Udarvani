import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Volume2,
} from 'lucide-react';
import type { Customer, Transaction } from '../types';
import { evaluateCreditAdvice } from '../services/creditAdvisor';
import { formatINR, toPaise } from '../utils/money';

type CreditAdvisorViewProps = {
  customers: Customer[];
  activeTransactions: Transaction[];
  onSpeak: (text: string) => void;
};

function computeHealthScore(customer: Customer, txCount: number): number {
  if (customer.delays.length === 0 && txCount < 2) return 55;
  const avgDelay =
    customer.delays.length > 0
      ? customer.delays.reduce((a, b) => a + b, 0) / customer.delays.length
      : 0;
  const balancePenalty = Math.min(30, Math.round(customer.balancePaise / 10000)); // ₹100 = 1pt up to 30
  const delayPenalty = Math.min(55, Math.round(avgDelay * 7));
  return Math.max(10, Math.min(98, 95 - delayPenalty - balancePenalty));
}

export function CreditAdvisorView({
  customers,
  activeTransactions,
  onSpeak,
}: CreditAdvisorViewProps) {
  const [simCustId, setSimCustId] = useState<string>(customers[0]?.id || '');
  const [simAmount, setSimAmount] = useState<string>('500');

  const evaluations = useMemo(
    () =>
      customers.map((c) => {
        const advice = evaluateCreditAdvice(c, activeTransactions);
        const custTx = activeTransactions.filter((t) => t.customerId === c.id);
        const healthScore = computeHealthScore(c, custTx.length);
        const avgDelay =
          c.delays.length > 0
            ? (c.delays.reduce((a, b) => a + b, 0) / c.delays.length).toFixed(1)
            : '0.0';
        return { customer: c, advice, healthScore, avgDelay, txCount: custTx.length };
      }),
    [customers, activeTransactions],
  );

  const summary = useMemo(() => {
    const safe = evaluations.filter((e) => e.advice.decision === 'YES').length;
    const caution = evaluations.filter((e) => e.advice.decision === 'CAUTION').length;
    const blocked = evaluations.filter((e) => e.advice.decision === 'NO').length;
    const totalExposure = customers.reduce((s, c) => s + c.balancePaise, 0);
    return { safe, caution, blocked, totalExposure };
  }, [evaluations, customers]);

  const simTarget = evaluations.find((e) => e.customer.id === simCustId) || evaluations[0] || null;
  const simAmountPaise = toPaise(Math.max(0, Number(simAmount) || 0));
  const projectedBalancePaise = (simTarget?.customer.balancePaise || 0) + simAmountPaise;
  const simVerdict = useMemo(() => {
    if (!simTarget) return null;
    if (simTarget.advice.decision === 'NO') {
      return { tone: 'bad', label: 'BLOCK RECOMMENDED', msg: 'Clear existing overdue balance before extending new udhaar.' };
    }
    if (
      simTarget.advice.suggestedExtraLimitPaise > 0 &&
      simAmountPaise > simTarget.advice.suggestedExtraLimitPaise
    ) {
      return {
        tone: 'warn',
        label: 'EXCEEDS SAFE LIMIT',
        msg: `Requested ${formatINR(simAmountPaise)} exceeds safe extra limit of ${formatINR(simTarget.advice.suggestedExtraLimitPaise)}.`,
      };
    }
    if (simTarget.advice.decision === 'CAUTION') {
      return {
        tone: 'warn',
        label: 'APPROVE WITH DUE DATE',
        msg: 'Collect partial cash upfront and record a firm promised payment date.',
      };
    }
    if (simTarget.advice.decision === 'INSUFFICIENT_HISTORY') {
      return {
        tone: 'neutral',
        label: 'STARTER LIMIT ONLY',
        msg: 'New customer history — keep initial udhaar small and verify phone number.',
      };
    }
    return {
      tone: 'good',
      label: 'SAFE TO APPROVE',
      msg: `Strong repayment track record. Projected balance: ${formatINR(projectedBalancePaise)}.`,
    };
  }, [simTarget, simAmountPaise, projectedBalancePaise]);

  return (
    <div className="page-section">
      <div className="page-title">
        <div>
          <div className="eyebrow">RESPONSIBLE CREDIT INTELLIGENCE</div>
          <h1>Credit Advisor</h1>
          <p>Real-time credit health scoring, delay analytics, and what-if exposure simulation.</p>
        </div>
      </div>

      {/* Portfolio Risk KPI Strip */}
      <div className="metric-grid">
        <div className="metric-card">
          <div className="metric-icon green">
            <ShieldCheck size={17} />
          </div>
          <div className="metric-label">Safe to Extend</div>
          <div className="metric-value">{summary.safe}</div>
          <div className="metric-hint">Reliable payment cycles</div>
        </div>
        <div className="metric-card">
          <div className="metric-icon orange">
            <AlertTriangle size={17} />
          </div>
          <div className="metric-label">Caution Watchlist</div>
          <div className="metric-value">{summary.caution}</div>
          <div className="metric-hint">Moderate payment delays</div>
        </div>
        <div className="metric-card">
          <div className="metric-icon navy">
            <ShieldAlert size={17} />
          </div>
          <div className="metric-label">Credit Restricted</div>
          <div className="metric-value">{summary.blocked}</div>
          <div className="metric-hint">High overdue exposure</div>
        </div>
        <div className="metric-card">
          <div className="metric-icon blue">
            <Activity size={17} />
          </div>
          <div className="metric-label">Portfolio Exposure</div>
          <div className="metric-value">{formatINR(summary.totalExposure)}</div>
          <div className="metric-hint">Active outstanding across shop</div>
        </div>
      </div>

      {/* Interactive What-If Credit Simulator */}
      {simTarget && (
        <div className="panel simulator-card">
          <div className="simulator-head">
            <div className="advisor-icon">
              <Sliders size={20} />
            </div>
            <div>
              <h3>What-If Credit Simulator</h3>
              <p>Test a new udhaar request before approving it at the counter.</p>
            </div>
          </div>
          <div className="simulator-grid">
            <label>
              Select Customer
              <select
                className="field"
                value={simTarget.customer.id}
                onChange={(e) => setSimCustId(e.target.value)}
              >
                {evaluations.map((e) => (
                  <option key={e.customer.id} value={e.customer.id}>
                    {e.customer.name} (Bal: {formatINR(e.customer.balancePaise)})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Requested New Udhaar (₹)
              <input
                className="field"
                type="number"
                min="0"
                step="50"
                value={simAmount}
                onChange={(e) => setSimAmount(e.target.value)}
              />
            </label>
            <div className="sim-result-box">
              <div className="sim-result-top">
                <span className={`risk-pill ${simVerdict?.tone}`}>{simVerdict?.label}</span>
                <b>Projected: {formatINR(projectedBalancePaise)}</b>
              </div>
              <small>{simVerdict?.msg}</small>
            </div>
          </div>
        </div>
      )}

      {/* Per-Customer Credit Cards */}
      <div className="advisor-list" style={{ marginTop: 18 }}>
        {evaluations.map(({ customer: c, advice: r, healthScore, avgDelay, txCount }) => (
          <div className="panel advisor-card-v3" key={c.id}>
            <div className="advisor-card-top">
              <div className={`avatar av-${c.name.charCodeAt(0) % 5}`}>
                {c.name
                  .split(' ')
                  .map((x) => x[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase()}
              </div>
              <div className="advisor-person">
                <b>{c.name}</b>
                <small>
                  {formatINR(c.balancePaise)} outstanding · {txCount} entries · Avg delay {avgDelay}d
                </small>
              </div>
              <span className={`risk-pill ${r.tone}`}>{r.label}</span>
              <div className="advisor-limit">
                <small>SUGGESTED EXTRA LIMIT</small>
                <b>{r.suggestedExtraLimitPaise > 0 ? formatINR(r.suggestedExtraLimitPaise) : '—'}</b>
              </div>
              <button
                type="button"
                className="round-action"
                onClick={() =>
                  onSpeak(
                    `${c.name}. ${r.label}. ${r.reason}${
                      r.suggestedExtraLimitPaise > 0
                        ? ` Suggested extra limit is ${Math.round(r.suggestedExtraLimitPaise / 100)} rupees.`
                        : ''
                    }`,
                  )
                }
                aria-label={`Listen to advice for ${c.name}`}
              >
                <Volume2 size={16} />
              </button>
            </div>
            <div className="health-bar-row">
              <span>Credit Health Score: <b>{healthScore}/100</b></span>
              <div className="health-track">
                <div
                  className={`health-fill ${healthScore >= 70 ? 'good' : healthScore >= 45 ? 'warn' : 'bad'}`}
                  style={{ width: `${healthScore}%` }}
                />
              </div>
            </div>
            <p className="advisor-reason-v3">
              <CheckCircle2 size={13} /> {r.reason}
            </p>
          </div>
        ))}

        {customers.length === 0 && (
          <section className="panel">
            <div className="empty-state">
              <div>
                <Lightbulb size={18} />
              </div>
              <p>Add customers and record payment history to unlock AI credit risk scoring.</p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
