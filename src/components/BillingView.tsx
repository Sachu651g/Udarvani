import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Mic,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Square,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  Customer,
  Invoice,
  InvoiceItem,
  LanguageCode,
  PaymentMethod,
  PendingBillDraft,
  Product,
  ShopSettings,
} from '../types';
import { calculateBillTotals, validateIndianPhone } from '../services/billingService';
import { lookupProductBySpokenName } from '../services/productService';
import { extractBillItemsFromText } from '../services/ai/entityExtractor';
import { formatDisplayDate, formatDisplayTime } from '../utils/date';
import { formatINR, fromPaise, toPaise } from '../utils/money';

type BillingViewProps = {
  customers: Customer[];
  products: Product[];
  invoices: Invoice[];
  settings: ShopSettings;
  pendingDraft: PendingBillDraft | null;
  onClearDraft: () => void;
  isListening: boolean;
  onToggleMic: () => void;
  onCommitBill: (payload: {
    customerId?: string;
    customerName: string;
    customerPhone: string;
    customerAddress?: string;
    items: InvoiceItem[];
    discountPaise: number;
    taxRatePct: number;
    amountPaidPaise: number;
    paymentMethod: PaymentMethod;
    dueDate?: string;
    notes?: string;
  }) => Invoice | null;
  onCancelBill: (invoiceId: string) => void;
  onOpenInvoice: (invoice: Invoice) => void;
  onNotify: (msg: string) => void;
  language: LanguageCode;
};

export function BillingView({
  customers,
  products,
  invoices,
  settings,
  pendingDraft,
  onClearDraft,
  isListening,
  onToggleMic,
  onCommitBill,
  onCancelBill,
  onOpenInvoice,
  onNotify,
}: BillingViewProps) {
  // Customer state
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [isNewCustomerMode, setIsNewCustomerMode] = useState(false);

  // Items state
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [productQuery, setProductQuery] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualQty, setManualQty] = useState('1');
  const [manualUnit, setManualUnit] = useState('kg');
  const [manualPrice, setManualPrice] = useState('');
  const [voiceBillInput, setVoiceBillInput] = useState('');

  // Totals & payment state
  const [discountRupees, setDiscountRupees] = useState('0');
  const [taxEnabled, setTaxEnabled] = useState(settings.taxEnabled);
  const [taxRatePct, setTaxRatePct] = useState(settings.defaultTaxRatePct || 5);
  const [amountReceivedRupees, setAmountReceivedRupees] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId],
  );

  // Hydrate from voice billing draft if arrived from Voice Assistant
  useEffect(() => {
    if (!pendingDraft) return;

    if (pendingDraft.customerId) {
      const cust = customers.find((c) => c.id === pendingDraft.customerId);
      if (cust) {
        setSelectedCustomerId(cust.id);
        setCustomerName(cust.name);
        setCustomerPhone(cust.phone || '');
        setIsNewCustomerMode(false);
      }
    } else {
      setSelectedCustomerId('');
      setCustomerName(pendingDraft.customerName);
      setCustomerPhone('');
      setIsNewCustomerMode(true);
    }

    const mappedItems: InvoiceItem[] = pendingDraft.items.map((ext, idx) => {
      const matchedProd = lookupProductBySpokenName(ext.name, products);
      const unitPricePaise = matchedProd ? matchedProd.sellingPricePaise : 0;
      const priceMissing = !matchedProd || unitPricePaise <= 0;
      return {
        id: `bi_${Date.now()}_${idx}`,
        productId: matchedProd?.id,
        name: matchedProd ? matchedProd.name : ext.name,
        quantity: ext.quantity,
        unit: ext.unit || matchedProd?.unit || 'pcs',
        unitPricePaise,
        lineTotalPaise: Math.round(ext.quantity * unitPricePaise),
        priceMissing,
      };
    });

    setItems(mappedItems);
    onClearDraft();
  }, [pendingDraft, customers, products, onClearDraft]);

  const resetBill = () => {
    setSelectedCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setIsNewCustomerMode(false);
    setItems([]);
    setDiscountRupees('0');
    setAmountReceivedRupees('');
    setPaymentMethod('Cash');
    setDueDate('');
    setNotes('');
    setVoiceBillInput('');
  };

  const handleSelectCustomer = (cust: Customer) => {
    setSelectedCustomerId(cust.id);
    setCustomerName(cust.name);
    setCustomerPhone(cust.phone || '');
    setCustomerAddress(cust.address || '');
    setIsNewCustomerMode(false);
    setCustomerSearch('');
  };

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 8);
    return activeProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.aliases || []).some((a) => a.toLowerCase().includes(q)),
      )
      .slice(0, 8);
  }, [activeProducts, productQuery]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 6);
    return customers
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 6);
  }, [customers, customerSearch]);

  const addCatalogueProduct = (prod: Product) => {
    setItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.productId === prod.id);
      if (existingIdx >= 0) {
        return prev.map((item, idx) => {
          if (idx !== existingIdx) return item;
          const nextQty = item.quantity + 1;
          return {
            ...item,
            quantity: nextQty,
            lineTotalPaise: Math.round(nextQty * item.unitPricePaise),
          };
        });
      }
      return [
        ...prev,
        {
          id: `bi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          productId: prod.id,
          name: prod.name,
          quantity: 1,
          unit: prod.unit,
          unitPricePaise: prod.sellingPricePaise,
          lineTotalPaise: prod.sellingPricePaise,
          priceMissing: prod.sellingPricePaise <= 0,
        },
      ];
    });
  };

  const handleAddManualItem = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(manualQty);
    const price = Number(manualPrice);
    if (!manualName.trim() || !Number.isFinite(qty) || qty <= 0) return;

    const unitPricePaise = Number.isFinite(price) && price > 0 ? toPaise(price) : 0;
    setItems((prev) => [
      ...prev,
      {
        id: `bi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: manualName.trim(),
        quantity: qty,
        unit: manualUnit,
        unitPricePaise,
        lineTotalPaise: Math.round(qty * unitPricePaise),
        priceMissing: unitPricePaise <= 0,
      },
    ]);
    setManualName('');
    setManualQty('1');
    setManualPrice('');
  };

  const handleParseVoiceItems = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voiceBillInput.trim()) return;
    const extracted = extractBillItemsFromText(voiceBillInput);
    if (extracted.length === 0) {
      onNotify('Could not detect items. Try: "do kilo chawal aur ek kilo cheeni".');
      return;
    }
    const newItems: InvoiceItem[] = extracted.map((ext, idx) => {
      const matchedProd = lookupProductBySpokenName(ext.name, products);
      const unitPricePaise = matchedProd ? matchedProd.sellingPricePaise : 0;
      return {
        id: `bi_${Date.now()}_${idx}`,
        productId: matchedProd?.id,
        name: matchedProd ? matchedProd.name : ext.name,
        quantity: ext.quantity,
        unit: ext.unit || matchedProd?.unit || 'pcs',
        unitPricePaise,
        lineTotalPaise: Math.round(ext.quantity * unitPricePaise),
        priceMissing: !matchedProd || unitPricePaise <= 0,
      };
    });
    setItems((prev) => [...prev, ...newItems]);
    setVoiceBillInput('');
    const missingCount = newItems.filter((i) => i.priceMissing).length;
    if (missingCount > 0) {
      onNotify(`Added ${newItems.length} items. Please enter price for ${missingCount} item(s) not in catalogue.`);
    } else {
      onNotify(`Added ${newItems.length} items with catalogue prices.`);
    }
  };

  const updateItemQty = (id: string, qtyVal: string) => {
    const qty = Math.max(0, Number(qtyVal) || 0);
    setItems((prev) =>
      prev.map((i) =>
        i.id === id ? { ...i, quantity: qty, lineTotalPaise: Math.round(qty * i.unitPricePaise) } : i,
      ),
    );
  };

  const updateItemPrice = (id: string, rupeesVal: string) => {
    const p = toPaise(Math.max(0, Number(rupeesVal) || 0));
    setItems((prev) =>
      prev.map((i) =>
        i.id === id
          ? { ...i, unitPricePaise: p, lineTotalPaise: Math.round(i.quantity * p), priceMissing: p <= 0 }
          : i,
      ),
    );
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const discountPaise = toPaise(Math.max(0, Number(discountRupees) || 0));
  const amountPaidPaise = toPaise(Math.max(0, Number(amountReceivedRupees) || 0));
  const totals = useMemo(
    () =>
      calculateBillTotals({
        items,
        discountPaise,
        taxRatePct: taxEnabled ? taxRatePct : 0,
        amountPaidPaise,
      }),
    [items, discountPaise, taxEnabled, taxRatePct, amountPaidPaise],
  );

  const phoneValidation = validateIndianPhone(customerPhone);
  const hasMissingPrices = items.some((i) => i.priceMissing || i.unitPricePaise <= 0);

  const handleSaveAndGenerate = () => {
    if (items.length === 0) {
      onNotify('Add at least one item to generate an invoice.');
      return;
    }
    if (hasMissingPrices) {
      onNotify('Please enter a valid unit price (₹) for every item.');
      return;
    }
    if (!customerName.trim()) {
      onNotify('Please select or enter a customer name in Step 1.');
      return;
    }
    if (!phoneValidation.valid) {
      onNotify(phoneValidation.error || 'Enter a valid 10-digit Indian mobile number in Step 1.');
      return;
    }

    const inv = onCommitBill({
      customerId: selectedCustomer?.id,
      customerName,
      customerPhone,
      customerAddress,
      items,
      discountPaise,
      taxRatePct: taxEnabled ? taxRatePct : 0,
      amountPaidPaise,
      paymentMethod,
      dueDate: dueDate || undefined,
      notes: notes || undefined,
    });
    if (inv) {
      onOpenInvoice(inv);
      resetBill();
    }
  };

  return (
    <div className="page-section">
      <div className="page-title">
        <div>
          <div className="eyebrow">POINT OF SALE · INVOICING</div>
          <h1>POS Billing</h1>
          <p>Create itemized bills via voice or catalogue, collect partial/full payments, and sync ledger.</p>
        </div>
        <div className="pos-header-actions">
          <button type="button" className="outline-btn" onClick={onToggleMic}>
            {isListening ? <Square size={14} /> : <Mic size={14} />}
            {isListening ? 'Stop Mic' : 'Voice Bill'}
          </button>
          <button type="button" className="primary-btn" onClick={resetBill}>
            <Plus size={14} /> New Bill
          </button>
        </div>
      </div>

      <div className="pos-layout">
        {/* Left column: Customer + Voice/Catalogue + Bill Items */}
        <div className="pos-left">
          {/* Customer Selection Panel */}
          <div className="panel pos-card">
            <div className="panel-title">
              <div>
                <h3>1. Customer Details</h3>
                <p>Select existing customer or enter new customer with verified Indian phone.</p>
              </div>
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  setSelectedCustomerId('');
                  setIsNewCustomerMode(true);
                  setCustomerName('');
                  setCustomerPhone('');
                }}
              >
                <UserPlus size={13} /> New Customer
              </button>
            </div>

            {!isNewCustomerMode && !selectedCustomer && (
              <>
                <div className="search-box" style={{ width: '100%', marginBottom: 10 }}>
                  <Search size={14} />
                  <input
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search customer by name or phone..."
                  />
                </div>
                <div className="pos-chip-row">
                  {filteredCustomers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="pos-chip"
                      onClick={() => handleSelectCustomer(c)}
                    >
                      <b>{c.name}</b>
                      <small>{c.phone || 'No phone'} · Bal: {formatINR(c.balancePaise)}</small>
                    </button>
                  ))}
                </div>
              </>
            )}

            {(selectedCustomer || isNewCustomerMode) && (
              <div className="pos-customer-form">
                <div className="pos-customer-fields">
                  <label>
                    Customer Name *
                    <input
                      className="field"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Ramesh Kumar"
                      readOnly={Boolean(selectedCustomer)}
                    />
                  </label>
                  <label>
                    Indian Mobile (+91) *
                    <input
                      className="field"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="10-digit mobile (6-9...)"
                    />
                  </label>
                </div>
                {!phoneValidation.valid && customerPhone.length > 0 && (
                  <small className="red-text">{phoneValidation.error}</small>
                )}
                {selectedCustomer && (
                  <div className="pos-customer-meta">
                    <span>
                      Current Ledger Balance: <b className={selectedCustomer.balancePaise > 0 ? 'red-text' : 'green-text'}>{formatINR(selectedCustomer.balancePaise)}</b>
                    </span>
                    <button type="button" className="text-btn" onClick={() => { setSelectedCustomerId(''); setIsNewCustomerMode(false); }}>
                      Change Customer
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Voice + Catalogue Item Entry */}
          <div className="panel pos-card">
            <div className="panel-title">
              <div>
                <h3>2. Add Items (Voice or Catalogue)</h3>
                <p>Catalogue prices are applied automatically. Missing prices are never guessed.</p>
              </div>
            </div>

            <form className="pos-voice-bar" onSubmit={handleParseVoiceItems}>
              <Sparkles size={15} className="voice-source" />
              <input
                value={voiceBillInput}
                onChange={(e) => setVoiceBillInput(e.target.value)}
                placeholder="Type or speak items & quantities (e.g. 2 kg rice, 1 litre oil)..."
              />
              <button type="submit" className="primary-btn small">
                Extract Items
              </button>
            </form>

            <div className="pos-catalogue-strip">
              <div className="search-box" style={{ width: '100%', marginBottom: 8 }}>
                <Search size={14} />
                <input
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Quick add from Product Catalogue..."
                />
              </div>
              <div className="pos-product-grid">
                {filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="pos-product-btn"
                    onClick={() => addCatalogueProduct(p)}
                  >
                    <b>{p.name}</b>
                    <span>
                      {formatINR(p.sellingPricePaise)} / {p.unit}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <form className="pos-manual-row" onSubmit={handleAddManualItem}>
              <input
                className="field"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Custom item name"
              />
              <input
                className="field"
                type="number"
                min="0.1"
                step="0.1"
                value={manualQty}
                onChange={(e) => setManualQty(e.target.value)}
                placeholder="Qty"
              />
              <select className="field" value={manualUnit} onChange={(e) => setManualUnit(e.target.value)}>
                <option value="kg">kg</option>
                <option value="g">g</option>
                <option value="litre">litre</option>
                <option value="pcs">pcs</option>
                <option value="pack">pack</option>
              </select>
              <input
                className="field"
                type="number"
                min="0"
                step="0.5"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder="Price ₹"
              />
              <button type="submit" className="outline-btn">
                <Plus size={14} /> Add
              </button>
            </form>
          </div>

          {/* Bill Line Items Table */}
          <div className="panel pos-card">
            <div className="panel-title">
              <h3>3. Bill Items ({items.length})</h3>
              {hasMissingPrices && (
                <span className="risk-pill warn">
                  <AlertTriangle size={12} /> Enter missing prices
                </span>
              )}
            </div>

            {items.length === 0 ? (
              <div className="empty-state">
                <div>
                  <ShoppingBag size={16} />
                </div>
                <p>No items in this bill yet. Click a product above or use Voice Bill.</p>
              </div>
            ) : (
              <div className="pos-items-table">
                <div className="pos-items-head">
                  <span>ITEM</span>
                  <span>QTY</span>
                  <span>UNIT PRICE (₹)</span>
                  <span className="num">SUBTOTAL</span>
                  <span />
                </div>
                {items.map((item) => (
                  <div key={item.id} className={`pos-item-row ${item.priceMissing ? 'missing-price-row' : ''}`}>
                    <div>
                      <b>{item.name}</b>
                      <small>{item.unit}</small>
                    </div>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      className="qty-inline"
                      value={item.quantity}
                      onChange={(e) => updateItemQty(item.id, e.target.value)}
                    />
                    <div>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        className={`qty-inline ${item.priceMissing ? 'input-warn' : ''}`}
                        value={item.unitPricePaise > 0 ? fromPaise(item.unitPricePaise) : ''}
                        placeholder="Ask price ₹"
                        onChange={(e) => updateItemPrice(item.id, e.target.value)}
                      />
                    </div>
                    <b className="num">{formatINR(item.lineTotalPaise)}</b>
                    <button
                      type="button"
                      className="round-action danger-icon"
                      onClick={() => removeItem(item.id)}
                      aria-label="Remove item"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Payment Collection & Summary */}
        <div className="pos-right">
          <div className="panel pos-summary-card">
            <div className="panel-title">
              <div>
                <h3>Payment & Summary</h3>
                <p>Customer ne kitne rupaye diye?</p>
              </div>
              <Receipt size={18} className="voice-source" />
            </div>

            <div className="pos-calc-rows">
              <div>
                <span>Items Subtotal</span>
                <b>{formatINR(totals.subtotalPaise)}</b>
              </div>
              <div className="pos-inline-input">
                <span>Discount (₹)</span>
                <input
                  type="number"
                  min="0"
                  value={discountRupees}
                  onChange={(e) => setDiscountRupees(e.target.value)}
                />
              </div>
              <div className="pos-inline-input">
                <label className="pos-tax-toggle">
                  <input
                    type="checkbox"
                    checked={taxEnabled}
                    onChange={(e) => setTaxEnabled(e.target.checked)}
                  />
                  <span>GST / Tax ({taxRatePct}%)</span>
                </label>
                {taxEnabled ? (
                  <input
                    type="number"
                    min="0"
                    max="28"
                    value={taxRatePct}
                    onChange={(e) => setTaxRatePct(Number(e.target.value) || 0)}
                  />
                ) : (
                  <b>₹0</b>
                )}
              </div>
              <div className="pos-grand-total">
                <span>Bill Total</span>
                <b>{formatINR(totals.totalPaise)}</b>
              </div>
            </div>

            <div className="pos-payment-box">
              <label>Amount Received (₹)</label>
              <input
                className="field pos-amount-input"
                type="number"
                min="0"
                step="1"
                value={amountReceivedRupees}
                onChange={(e) => setAmountReceivedRupees(e.target.value)}
                placeholder="0 for full udhaar"
              />
              <div className="pos-quick-pay">
                <button
                  type="button"
                  className="outline-btn small-btn"
                  onClick={() => setAmountReceivedRupees(String(fromPaise(totals.totalPaise)))}
                >
                  Full Paid ({formatINR(totals.totalPaise)})
                </button>
                <button
                  type="button"
                  className="outline-btn small-btn"
                  onClick={() => setAmountReceivedRupees(String(Math.floor(fromPaise(totals.totalPaise) / 2)))}
                >
                  Half
                </button>
                <button
                  type="button"
                  className="outline-btn small-btn"
                  onClick={() => setAmountReceivedRupees('0')}
                >
                  Unpaid (₹0)
                </button>
              </div>

              <label style={{ marginTop: 12 }}>Payment Method</label>
              <div className="pos-methods">
                {(['Cash', 'UPI', 'Card', 'Credit'] as PaymentMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={paymentMethod === m ? 'selected' : ''}
                    onClick={() => setPaymentMethod(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="pos-balance-banner">
                <div>
                  <small>STATUS</small>
                  <span className={`risk-pill ${totals.paymentStatus === 'PAID' ? 'good' : totals.paymentStatus === 'PARTIALLY_PAID' ? 'warn' : 'bad'}`}>
                    {totals.paymentStatus.replace('_', ' ')}
                  </span>
                </div>
                <div className="num">
                  <small>{totals.refundDuePaise > 0 ? 'REFUND / CHANGE DUE' : 'REMAINING TO LEDGER'}</small>
                  <b className={totals.remainingPaise > 0 ? 'red-text' : 'green-text'}>
                    {totals.refundDuePaise > 0
                      ? formatINR(totals.refundDuePaise)
                      : formatINR(totals.remainingPaise)}
                  </b>
                </div>
              </div>

              {totals.remainingPaise > 0 && (
                <div style={{ marginTop: 10 }}>
                  <label>Due Date (Optional)</label>
                  <input
                    className="field"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
              )}

              {(!customerName.trim() || !phoneValidation.valid || items.length === 0 || hasMissingPrices) && (
                <div style={{ marginTop: 10, fontSize: 11, color: '#b76d22', fontWeight: 600 }}>
                  {!customerName.trim()
                    ? 'Required: Select or enter customer name (Step 1)'
                    : !phoneValidation.valid
                      ? 'Required: Enter 10-digit Indian mobile number (Step 1)'
                      : items.length === 0
                        ? 'Required: Add at least 1 item (Step 2)'
                        : 'Required: Enter unit price for all items'}
                </div>
              )}

              <button
                type="button"
                className="primary-btn large-touch"
                style={{ width: '100%', marginTop: 12 }}
                onClick={handleSaveAndGenerate}
              >
                <CheckCircle2 size={16} /> Save & Generate Invoice
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Invoices & Reversals */}
      <div className="panel" style={{ marginTop: 22, padding: 18 }}>
        <div className="panel-title">
          <div>
            <h3>Recent Invoices ({invoices.length})</h3>
            <p>Full audit trail. Cancelling an invoice automatically reverses unpaid debt from customer ledger.</p>
          </div>
        </div>
        {invoices.length === 0 ? (
          <div className="empty-state">
            <div>
              <FileText size={16} />
            </div>
            <p>No invoices generated yet.</p>
          </div>
        ) : (
          <div className="pos-history-list">
            {invoices.slice(0, 15).map((inv) => (
              <div key={inv.id} className="pos-history-row">
                <div>
                  <b>{inv.invoiceNumber}</b>
                  <small>
                    {inv.customerName} (+91 {inv.customerPhone}) · {formatDisplayDate(inv.date)} {formatDisplayTime(inv.time)}
                  </small>
                </div>
                <div>
                  <b>{formatINR(inv.totalPaise)}</b>
                  <small>
                    Paid {formatINR(inv.amountPaidPaise)} · Due {formatINR(inv.remainingPaise)}
                  </small>
                </div>
                <span
                  className={`risk-pill ${
                    inv.paymentStatus === 'PAID'
                      ? 'good'
                      : inv.paymentStatus === 'PARTIALLY_PAID'
                        ? 'warn'
                        : 'bad'
                  }`}
                >
                  {inv.paymentStatus.replace('_', ' ')}
                </span>
                <div className="product-actions">
                  <button type="button" className="outline-btn small-btn" onClick={() => onOpenInvoice(inv)}>
                    Receipt
                  </button>
                  {inv.paymentStatus !== 'CANCELLED' && (
                    <button
                      type="button"
                      className="outline-btn small-btn danger-text-btn"
                      onClick={() => onCancelBill(inv.id)}
                    >
                      <RotateCcw size={12} /> Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
