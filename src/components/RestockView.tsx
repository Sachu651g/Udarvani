import { useState } from 'react';
import { Check, Copy, Mic, Plus, Send, ShoppingBasket, X } from 'lucide-react';
import type { RestockItem } from '../types';

type RestockViewProps = {
  items: RestockItem[];
  onAddItem: (name: string, qty: string) => void;
  onToggleItem: (id: string) => void;
  onUpdateQty: (id: string, qty: string) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  onShareWhatsApp: () => void;
  onGoToVoice: () => void;
  onNotify: (msg: string) => void;
};

export function RestockView({
  items,
  onAddItem,
  onToggleItem,
  onUpdateQty,
  onRemoveItem,
  onClearAll,
  onShareWhatsApp,
  onGoToVoice,
  onNotify,
}: RestockViewProps) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');

  const total = items.length;
  const doneCount = items.filter((i) => i.done).length;
  const pendingCount = total - doneCount;
  const progressPct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddItem(name.trim(), qty.trim() || '1 pack');
    setName('');
    setQty('');
  };

  const handleCopyOrder = async () => {
    const pending = items.filter((i) => !i.done);
    if (pending.length === 0) {
      onNotify('No pending items to copy.');
      return;
    }
    const text = pending.map((i, idx) => `${idx + 1}. ${i.name} — ${i.qty}`).join('\n');
    await navigator.clipboard?.writeText(text);
    onNotify('Copied supplier restock order.');
  };

  return (
    <div className="page-section">
      <div className="page-title">
        <div>
          <div className="eyebrow">SMART INVENTORY REPLENISHMENT</div>
          <h1>Restock List</h1>
          <p>Track low-stock kirana staples and send a formatted order to your wholesaler.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="outline-btn" onClick={handleCopyOrder}>
            <Copy size={14} /> Copy Order
          </button>
          <button type="button" className="primary-btn" onClick={onShareWhatsApp}>
            <Send size={15} /> Share on WhatsApp
          </button>
        </div>
      </div>

      {/* Progress & Voice Banner */}
      <div className="restock-top-grid">
        <div className="panel restock-progress-card">
          <div className="panel-title" style={{ marginBottom: 8 }}>
            <div>
              <h3>Stocking Progress</h3>
              <p>
                {pendingCount} pending · {doneCount} restocked
              </p>
            </div>
            <b>{progressPct}%</b>
          </div>
          <div className="health-track">
            <div className="health-fill good" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
        <div className="restock-voice" style={{ marginBottom: 0 }}>
          <div className="restock-voice-icon">
            <Mic size={20} />
          </div>
          <div>
            <b>Voice Restock</b>
            <small>Say what finished in Hindi, Kannada, Marathi, or English.</small>
          </div>
          <button type="button" className="outline-btn" onClick={onGoToVoice}>
            Open Mic
          </button>
        </div>
      </div>

      {/* Supplier Shopping List */}
      <div className="panel restock-panel" style={{ marginTop: 16 }}>
        <div className="panel-title">
          <div>
            <h3>Supplier Shopping List ({pendingCount} to order)</h3>
          </div>
          {items.length > 0 && (
            <button type="button" className="text-btn" onClick={onClearAll}>
              Clear all
            </button>
          )}
        </div>

        <form className="add-item-row" onSubmit={handleAdd}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Kirana item name (e.g. Toor Dal)"
          />
          <input
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder="Quantity (e.g. 5 kg)"
          />
          <button type="submit" className="primary-btn">
            <Plus size={15} /> Add Item
          </button>
        </form>

        {items.map((i) => (
          <div className={`restock-item ${i.done ? 'done' : ''}`} key={i.id}>
            <button
              type="button"
              className="check-item"
              onClick={() => onToggleItem(i.id)}
              aria-label={`Toggle ${i.name}`}
            >
              {i.done && <Check size={14} />}
            </button>
            <div style={{ flex: 1 }}>
              <b>{i.name}</b>
            </div>
            <input
              className="qty-inline"
              value={i.qty}
              onChange={(e) => onUpdateQty(i.id, e.target.value)}
            />
            <button
              type="button"
              className="round-action danger-icon"
              onClick={() => onRemoveItem(i.id)}
              aria-label={`Remove ${i.name}`}
            >
              <X size={14} />
            </button>
          </div>
        ))}

        {items.length === 0 && (
          <div className="empty-state">
            <div>
              <ShoppingBasket size={17} />
            </div>
            <p>Your restock list is empty. Tap any Kirana staple above or add an item.</p>
          </div>
        )}
      </div>
    </div>
  );
}
