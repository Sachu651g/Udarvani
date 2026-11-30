import { useMemo, useState } from 'react';
import { Edit3, Package, Plus, Power, Search, Trash2, X } from 'lucide-react';
import type { Product } from '../types';
import { formatINR, fromPaise } from '../utils/money';

type ProductsViewProps = {
  products: Product[];
  onAddProduct: (input: {
    name: string;
    aliases: string[];
    category: string;
    unit: string;
    sellingPriceRupees: number;
    sku?: string;
  }) => void;
  onUpdateProduct: (
    productId: string,
    patch: {
      name?: string;
      aliases?: string[];
      category?: string;
      unit?: string;
      sellingPriceRupees?: number;
      sku?: string;
      active?: boolean;
    },
  ) => void;
  onDeleteProduct: (productId: string) => void;
  onRestoreKiranaPack?: () => void;
};

const CATEGORIES = ['Grains & Staples', 'Essentials', 'Oils & Ghee', 'Pulses', 'Dairy', 'Beverages', 'Snacks', 'General'];
const UNITS = ['kg', 'g', 'litre', 'ml', 'pcs', 'pack', 'dozen'];

export function ProductsView({
  products,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onRestoreKiranaPack,
}: ProductsViewProps) {
  const [query, setQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  const [name, setName] = useState('');
  const [aliasesText, setAliasesText] = useState('');
  const [category, setCategory] = useState('Grains & Staples');
  const [unit, setUnit] = useState('kg');
  const [price, setPrice] = useState('');
  const [sku, setSku] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.aliases || []).some((a) => a.toLowerCase().includes(q)),
    );
  }, [products, query]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setAliasesText('');
    setCategory('Grains & Staples');
    setUnit('kg');
    setPrice('');
    setSku('');
    setShowModal(true);
  };

  const openEdit = (prod: Product) => {
    setEditing(prod);
    setName(prod.name);
    setAliasesText((prod.aliases || []).join(', '));
    setCategory(prod.category);
    setUnit(prod.unit);
    setPrice(String(fromPaise(prod.sellingPricePaise)));
    setSku(prod.sku || '');
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numPrice = Number(price);
    if (!name.trim() || !Number.isFinite(numPrice) || numPrice < 0) return;

    const aliases = aliasesText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    if (editing) {
      onUpdateProduct(editing.id, {
        name,
        aliases,
        category,
        unit,
        sellingPriceRupees: numPrice,
        sku,
      });
    } else {
      onAddProduct({
        name,
        aliases,
        category,
        unit,
        sellingPriceRupees: numPrice,
        sku,
      });
    }
    setShowModal(false);
  };

  return (
    <div className="page-section">
      <div className="page-title">
        <div>
          <div className="eyebrow">INVENTORY & PRICING</div>
          <h1>Product Catalogue</h1>
          <p>Configured prices are used automatically during voice and manual POS billing.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {onRestoreKiranaPack && (
            <button type="button" className="outline-btn" onClick={onRestoreKiranaPack}>
              <Package size={15} /> Load Kirana Pack
            </button>
          )}
          <button type="button" className="primary-btn" onClick={openCreate}>
            <Plus size={15} /> Add Product
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by product name, voice alias, SKU, or category..."
          />
        </div>
        <span className="muted-label">
          {filtered.filter((p) => p.active).length} active / {filtered.length} total products
        </span>
      </div>

      <div className="panel product-table-panel">
        <div className="product-table-head">
          <span>PRODUCT</span>
          <span>CATEGORY</span>
          <span>UNIT</span>
          <span>SELLING PRICE</span>
          <span>STATUS</span>
          <span className="num">ACTIONS</span>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <div>
              <Package size={16} />
            </div>
            <p>No products in catalogue yet. Add products so voice billing can look up prices automatically.</p>
          </div>
        ) : (
          filtered.map((p) => (
            <div key={p.id} className={`product-row ${p.active ? '' : 'inactive-row'}`}>
              <div>
                <b>{p.name}</b>
                <small>
                  {p.sku ? `SKU: ${p.sku}` : 'No SKU'}
                  {p.aliases?.length ? ` · Voice: ${p.aliases.slice(0, 4).join(', ')}` : ''}
                </small>
              </div>
              <span className="date-cell">{p.category}</span>
              <span className="type-label">{p.unit}</span>
              <b>{formatINR(p.sellingPricePaise)}</b>
              <span>
                <span className={`risk-pill ${p.active ? 'good' : 'neutral'}`}>
                  {p.active ? 'Active' : 'Inactive'}
                </span>
              </span>
              <div className="product-actions">
                <button
                  type="button"
                  className="round-action"
                  title={p.active ? 'Deactivate' : 'Activate'}
                  onClick={() => onUpdateProduct(p.id, { active: !p.active })}
                >
                  <Power size={13} />
                </button>
                <button type="button" className="round-action" title="Edit" onClick={() => openEdit(p)}>
                  <Edit3 size={13} />
                </button>
                <button
                  type="button"
                  className="round-action danger-icon"
                  title="Delete"
                  onClick={() => onDeleteProduct(p.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>{editing ? 'Edit Product' : 'Add New Product'}</h3>
                <p>Set exact selling price in ₹ and spoken aliases for voice billing.</p>
              </div>
              <button type="button" className="close-btn" onClick={() => setShowModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <label>Product Name *</label>
              <input
                className="field"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Basmati Chawal"
                required
              />

              <label>Voice Aliases (comma separated)</label>
              <input
                className="field"
                value={aliasesText}
                onChange={(e) => setAliasesText(e.target.value)}
                placeholder="e.g. chawal, rice, akki, tandul"
              />

              <div className="confirm-edit" style={{ marginTop: 12 }}>
                <label>
                  Category
                  <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Unit
                  <select className="field" value={unit} onChange={(e) => setUnit(e.target.value)}>
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Selling Price (₹) *
                  <input
                    className="field"
                    type="number"
                    min="0"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="85"
                    required
                  />
                </label>
              </div>

              <label>Optional SKU</label>
              <input
                className="field"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="e.g. GR-RICE-01"
              />

              <div className="modal-actions">
                <button type="button" className="outline-btn" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="primary-btn">
                  {editing ? 'Save Changes' : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
