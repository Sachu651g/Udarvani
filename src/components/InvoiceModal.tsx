import { Printer, Share2, X } from 'lucide-react';
import type { Invoice, ShopSettings } from '../types';
import { formatDisplayDate, formatDisplayTime } from '../utils/date';
import { formatINR } from '../utils/money';

type InvoiceModalProps = {
  invoice: Invoice;
  settings: ShopSettings;
  onClose: () => void;
  onNotify: (msg: string) => void;
};

export function InvoiceModal({ invoice, settings, onClose, onNotify }: InvoiceModalProps) {
  const handlePrint = () => {
    window.print();
  };

  const handleShare = async () => {
    const lines = [
      `*${settings.shopName}*`,
      `Invoice: ${invoice.invoiceNumber}`,
      `Date: ${formatDisplayDate(invoice.date)} ${formatDisplayTime(invoice.time)}`,
      `Customer: ${invoice.customerName} (${invoice.customerPhone})`,
      '---',
      ...invoice.items.map(
        (i) => `${i.name} x ${i.quantity} ${i.unit} = ${formatINR(i.lineTotalPaise)}`,
      ),
      '---',
      `Total: ${formatINR(invoice.totalPaise)}`,
      `Paid (${invoice.paymentMethod}): ${formatINR(invoice.amountPaidPaise)}`,
      `Remaining Due: ${formatINR(invoice.remainingPaise)}`,
      `Status: ${invoice.paymentStatus}`,
    ];
    const text = lines.join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: `Invoice ${invoice.invoiceNumber}`, text });
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      onNotify(`Invoice ${invoice.invoiceNumber} copied for sharing.`);
    }
  };

  const statusTone =
    invoice.paymentStatus === 'PAID'
      ? 'good'
      : invoice.paymentStatus === 'PARTIALLY_PAID'
        ? 'warn'
        : invoice.paymentStatus === 'CANCELLED'
          ? 'bad'
          : 'bad';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal invoice-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head no-print">
          <div>
            <h3>Invoice Receipt</h3>
            <p>{invoice.invoiceNumber}</p>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="invoice-sheet">
          <div className="invoice-header">
            <div>
              <h2>{settings.shopName}</h2>
              <p>{settings.shopAddress || 'Local Kirana & General Store'}</p>
              <p>
                Ph: {settings.shopPhone || 'N/A'}
                {settings.gstin ? ` · GSTIN: ${settings.gstin}` : ''}
              </p>
            </div>
            <div className="invoice-meta-right">
              <span className={`risk-pill ${statusTone}`}>{invoice.paymentStatus.replace('_', ' ')}</span>
              <b>{invoice.invoiceNumber}</b>
              <small>
                {formatDisplayDate(invoice.date)} · {formatDisplayTime(invoice.time)}
              </small>
            </div>
          </div>

          <div className="invoice-customer-box">
            <div>
              <small>BILLED TO</small>
              <b>{invoice.customerName}</b>
              <span>+91 {invoice.customerPhone}</span>
            </div>
            <div>
              <small>PAYMENT METHOD</small>
              <b>{invoice.paymentMethod}</b>
              {invoice.dueDate && <span>Due: {formatDisplayDate(invoice.dueDate)}</span>}
            </div>
          </div>

          <table className="invoice-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Qty</th>
                <th>Rate</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item) => (
                <tr key={item.id}>
                  <td>{item.name}</td>
                  <td>
                    {item.quantity} {item.unit}
                  </td>
                  <td>{formatINR(item.unitPricePaise)}</td>
                  <td className="num">{formatINR(item.lineTotalPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="invoice-totals">
            <div>
              <span>Subtotal</span>
              <b>{formatINR(invoice.subtotalPaise)}</b>
            </div>
            {invoice.discountPaise > 0 && (
              <div>
                <span>Discount</span>
                <b>-{formatINR(invoice.discountPaise)}</b>
              </div>
            )}
            {invoice.taxPaise > 0 && (
              <div>
                <span>Tax ({invoice.taxRatePct}%)</span>
                <b>{formatINR(invoice.taxPaise)}</b>
              </div>
            )}
            <div className="grand-total">
              <span>Grand Total</span>
              <b>{formatINR(invoice.totalPaise)}</b>
            </div>
            <div>
              <span>Amount Paid</span>
              <b className="green-text">{formatINR(invoice.amountPaidPaise)}</b>
            </div>
            {invoice.refundDuePaise > 0 && (
              <div>
                <span>Change / Refund Due</span>
                <b>{formatINR(invoice.refundDuePaise)}</b>
              </div>
            )}
            <div className="remaining-row">
              <span>Remaining Balance (Added to Ledger)</span>
              <b className={invoice.remainingPaise > 0 ? 'red-text' : 'green-text'}>
                {formatINR(invoice.remainingPaise)}
              </b>
            </div>
          </div>

          {invoice.paymentStatus === 'CANCELLED' && (
            <div className="invoice-cancelled-banner">
              CANCELLED: {invoice.cancelReason || 'Reversed in ledger'}
            </div>
          )}
        </div>

        <div className="modal-actions no-print">
          <button type="button" className="outline-btn" onClick={handleShare}>
            <Share2 size={14} /> Share
          </button>
          <button type="button" className="primary-btn" onClick={handlePrint}>
            <Printer size={14} /> Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
