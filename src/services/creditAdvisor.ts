import type { CreditAdvice, Customer, Transaction } from '../types';
import { formatINR, toPaise } from '../utils/money';

/**
 * Evaluates whether additional udhaar should be extended to a customer
 * based on actual recorded payment history, delays, and current balance.
 * Never fabricates confidence when history is insufficient.
 */
export function evaluateCreditAdvice(customer: Customer, transactions: Transaction[]): CreditAdvice {
  const activeTx = transactions.filter((t) => t.customerId === customer.id && !t.undone);
  const paymentCount = activeTx.filter((t) => t.kind === 'payment').length;
  const totalCycles = Math.max(customer.delays.length, paymentCount);

  if (totalCycles < 2) {
    return {
      decision: 'INSUFFICIENT_HISTORY',
      label: 'Not enough history',
      tone: 'neutral',
      suggestedExtraLimitPaise: 0,
      reason: 'At least two recorded payment cycles are needed before recommending a credit limit.',
    };
  }

  const avgDelay =
    customer.delays.length > 0
      ? customer.delays.reduce((sum, d) => sum + d, 0) / customer.delays.length
      : 0;

  if (avgDelay <= 2 && customer.balancePaise < toPaise(2000)) {
    const rawLimit = Math.max(toPaise(500), Math.round((toPaise(3000) - customer.balancePaise) / 10000) * 10000);
    return {
      decision: 'YES',
      label: 'YES — Low risk',
      tone: 'good',
      suggestedExtraLimitPaise: rawLimit,
      reason: `Average delay ${avgDelay.toFixed(1)} days across ${totalCycles} cycles with manageable balance (${formatINR(customer.balancePaise)}).`,
    };
  }

  if (avgDelay <= 7 && customer.balancePaise < toPaise(4000)) {
    const rawLimit = Math.max(0, Math.round((toPaise(1500) - customer.balancePaise) / 10000) * 10000);
    return {
      decision: 'CAUTION',
      label: 'CAUTION — Keep small',
      tone: 'warn',
      suggestedExtraLimitPaise: rawLimit,
      reason: `Average delay ${avgDelay.toFixed(1)} days with ${formatINR(customer.balancePaise)} outstanding. Keep any new credit small.`,
    };
  }

  return {
    decision: 'NO',
    label: 'NO — High risk',
    tone: 'bad',
    suggestedExtraLimitPaise: 0,
    reason: `Average delay ${avgDelay.toFixed(1)} days and ${formatINR(customer.balancePaise)} outstanding. Collect existing dues first.`,
  };
}
