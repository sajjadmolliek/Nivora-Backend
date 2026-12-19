/* =============================================================================
 * NIVORA — ADMIN DASHBOARD (staff-only app, served by the backend)
 * -----------------------------------------------------------------------------
 * Lives inside the backend project because only staff deploy/use it. It ships
 * as a static bundle the API serves at /admin. Customers never load this code:
 * the storefront is a completely separate app in ../../../frontend.
 *
 * Every route is behind <Protected staff>, and the API enforces the same rule
 * server-side (RBAC), so hiding the UI alone is never the security boundary.
 * ========================================================================== */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import './styles.css';

/* =============================================================================
 * 1. TYPES
 * ========================================================================== */

interface Settings {
  storeName: string;
  tagline: string;
  taglineBn?: string;
  announcement: string;
  announcementBn?: string;
  phone: string;
  email: string;
  address: string;
  addressBn?: string;
  facebook: string;
  instagram: string;
  whatsapp: string;
  freeShippingThreshold: number;
  codEnabled: boolean;
  walletEnabled: boolean;
  bkashNumber: string;
  nagadNumber: string;
  rocketNumber: string;
  shippingZones: { district: string; charge: number }[];
  defaultShippingCharge: number;
  returnPolicy: string;
  returnPolicyBn?: string;
  supportWhatsapp: string;
  supportMessenger: string;
  supportEmail: string;
  supportCover: string;
  heroSlides: HeroSlide[];
  navCategorySlugs: string[];
  loyaltyEnabled: boolean;
  pointsEarnPerHundred: number;
  pointsPerTaka: number;
}

interface HeroSlide {
  image: string;
  color: string;
  eyebrow: string;
  eyebrowBn?: string;
  title: string;
  titleBn?: string;
  subtitle: string;
  subtitleBn?: string;
}

interface Image {
  url: string;
  alt?: string;
}

interface Variant {
  _id: string;
  label: string;
  sku?: string;
  price: number;
  compareAtPrice: number;
  stock: number;
}

interface Product {
  id: string;
  _id?: string;
  name: string;
  nameBn?: string;
  slug: string;
  description: string;
  descriptionBn?: string;
  category: string | null;
  categoryId: string;
  images: Image[];
  priceMin: number;
  priceMax: number;
  compareAtPrice: number;
  inStock: boolean;
  variants: Variant[];
  isFeatured: boolean;
  isNewIn: boolean;
  ratingAvg: number;
  ratingCount: number;
  sold: number;
  tags: string[];
  createdAt: string;
  isActive?: boolean;
}

interface Category {
  id?: string;
  _id?: string;
  name: string;
  nameBn?: string;
  slug: string;
  description?: string;
  descriptionBn?: string;
  image?: string;
  sortOrder?: number;
  isActive?: boolean;
  productCount?: number;
}

interface Address {
  _id?: string;
  label?: string;
  name: string;
  phone: string;
  area: string;
  city: string;
  district: string;
  postcode?: string;
  address: string;
  isDefault?: boolean;
}

interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'customer' | 'manager' | 'admin';
  addresses: Address[];
  /** Main admin: every permission, and the only account that can grant them. */
  isSuperAdmin?: boolean;
  permissions?: string[];
}

interface QuoteLine {
  productId: string;
  variantId: string;
  name: string;
  slug: string;
  image: string;
  variantLabel: string;
  unitPrice: number;
  compareAtPrice: number;
  qty: number;
  lineTotal: number;
  stock: number;
}

interface Quote {
  lines: QuoteLine[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  coupon: { code: string; type: string; value: number } | null;
  warnings: string[];
  currency: string;
}

interface OrderItem {
  product: string;
  variantId: string;
  name: string;
  slug: string;
  image: string;
  variantLabel: string;
  unitPrice: number;
  qty: number;
  lineTotal: number;
}

interface Order {
  _id: string;
  orderNo: string;
  user: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  shippingAddress: Address;
  payment: {
    method: 'cod' | 'bkash' | 'nagad' | 'rocket';
    status: 'unpaid' | 'pending_verification' | 'paid' | 'failed' | 'refunded';
    senderPhone?: string;
    trxId?: string;
    amount?: number;
    note?: string;
    verifiedAt?: string;
  };
  status: OrderStatus;
  statusHistory: { status: string; at: string; note?: string }[];
  couponCode: string;
  adminReadAt?: string | null;
  note: string;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'returned';

const STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};

/* =============================================================================
 * 2. UTILITIES
 * ========================================================================== */

const taka = (poisha: number): string =>
  '৳' +
  (poisha / 100).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

const toPoisha = (takaValue: string | number): number => {
  const n = typeof takaValue === 'number' ? takaValue : parseFloat(takaValue);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

const fromPoisha = (poisha: number): string => String(Math.round(poisha) / 100);

const dateShort = (iso?: string): string =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const dateTime = (iso?: string): string =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

const cx = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(' ');

const title = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const initials = (name: string): string =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');

function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

function readCookie(name: string): string {
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : '';
}

/**
 * Downscale + re-encode in the browser before uploading, so a phone photo
 * becomes a small, web-friendly banner instead of a 6 MB original.
 */
async function shrinkImage(file: File, maxWidth = 1600): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file (JPEG, PNG, WebP or GIF).');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process that image.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  if (!blob) throw new Error('Could not process that image.');
  return blob;
}

/** Upload a picture chosen from this device; the API stores the bytes. */
async function uploadImageFile(file: File, maxWidth = 1600): Promise<string> {
  const blob = await shrinkImage(file, maxWidth);
  const token = await csrfToken();
  const res = await fetch(apiUrl('/admin/images'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': blob.type || 'image/jpeg', 'x-csrf-token': token },
    body: blob,
  });
  const data = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!res.ok || !data?.url) throw new Error(data?.error ?? 'Could not upload that image.');
  return data.url;
}

/* =============================================================================
 * 3. API CLIENT — cookies + CSRF double-submit + silent refresh
 * ========================================================================== */

class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, message: string, code = 'error', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const CSRF_COOKIE = 'bl_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Same-origin by default (dev proxies /api here). Set VITE_API_URL otherwise. */
const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
const apiUrl = (p: string): string => `${API_BASE}/api${p}`;
/** Resolve server-relative asset paths (e.g. /api/img/…). */
const assetUrl = (url: string): string =>
  !url || !API_BASE || /^https?:\/\//i.test(url) ? url : `${API_BASE}${url}`;
/** Public storefront (separate app) so staff can jump back to the shop. */
const STORE_URL = import.meta.env.VITE_STORE_URL ?? 'http://localhost:5001';

async function csrfToken(): Promise<string> {
  let token = readCookie(CSRF_COOKIE);
  if (!token) {
    await fetch(apiUrl('/auth/csrf'), { credentials: 'include' }).catch(() => undefined);
    token = readCookie(CSRF_COOKIE);
  }
  return token;
}

let refreshInFlight: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const token = await csrfToken();
        const res = await fetch(apiUrl('/auth/refresh'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': token },
          body: '{}',
        });
        return res.ok;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

interface ReqOptions {
  body?: unknown;
  idempotencyKey?: string;
}

async function request<T>(method: string, path: string, opts: ReqOptions = {}, retried = false): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (!SAFE_METHODS.has(method)) headers['x-csrf-token'] = await csrfToken();
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;

  const res = await fetch(apiUrl(path), {
    method,
    credentials: 'include',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  let data: Record<string, unknown> | null = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text.slice(0, 300) };
    }
  }

  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    if (await refreshSession()) return request<T>(method, path, opts, true);
  }

  if (!res.ok) {
    const message = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    const code = typeof data?.code === 'string' ? data.code : 'error';
    throw new ApiError(res.status, message, code, data?.warnings ?? data?.details);
  }
  return (data ?? {}) as T;
}

const api = {
  get: <T,>(path: string) => request<T>('GET', path),
  post: <T,>(path: string, body?: unknown, idempotencyKey?: string) =>
    request<T>('POST', path, { body: body ?? {}, idempotencyKey }),
  patch: <T,>(path: string, body?: unknown) => request<T>('PATCH', path, { body: body ?? {} }),
  put: <T,>(path: string, body?: unknown) => request<T>('PUT', path, { body: body ?? {} }),
  del: <T,>(path: string) => request<T>('DELETE', path),
};

/* =============================================================================
 * 4. CONTEXTS — toasts, settings, auth, cart
 * ========================================================================== */

interface Toast {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

const ToastCtx = createContext<{ notify: (message: string, tone?: Toast['tone']) => void }>({
  notify: () => undefined,
});
const useToast = () => useContext(ToastCtx);

function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const notify = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setItems((cur) => [...cur.slice(-3), { id, message, tone }]);
    window.setTimeout(() => setItems((cur) => cur.filter((t) => t.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ notify }), [notify]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={cx('toast', `toast-${t.tone}`)}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

const SettingsCtx = createContext<Settings | null>(null);
const useSettings = (): Settings => {
  const s = useContext(SettingsCtx);
  if (!s) throw new Error('Settings not loaded');
  return s;
};

function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api
      .get<{ settings: Settings }>('/settings')
      .then((r) => setSettings(r.settings))
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    if (settings) document.title = `${settings.storeName} — ${settings.tagline}`;
  }, [settings]);
  if (!settings) {
    return (
      <div className="boot">
        <img className="boot-logo" src="/brand/nivora-logo.png?v=2" alt="Nivora" />
        <p>{failed ? 'We could not reach the store. Please refresh in a moment.' : 'Loading…'}</p>
      </div>
    );
  }
  return <SettingsCtx.Provider value={settings}>{children}</SettingsCtx.Provider>;
}

interface AuthState {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  setUser: (u: User | null) => void;
}
const AuthCtx = createContext<AuthState>({
  user: null,
  loading: true,
  refresh: async () => undefined,
  logout: async () => undefined,
  setUser: () => undefined,
});
const useAuth = () => useContext(AuthCtx);

function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { notify } = useToast();

  const refresh = useCallback(async () => {
    try {
      const r = await api.get<{ user: User | null }>('/auth/me');
      setUser(r.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
      notify('You have been signed out.', 'info');
    }
  }, [notify]);

  const value = useMemo<AuthState>(
    () => ({ user, loading, refresh, logout, setUser }),
    [user, loading, refresh, logout]
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

/**
 * Permission helper. `isSuperAdmin` (the main admin) implicitly holds every
 * permission; everyone else is limited to the list the API returned.
 */
function usePermissions() {
  const { user } = useAuth();
  return useMemo(
    () => ({
      isSuperAdmin: Boolean(user?.isSuperAdmin),
      has: (perm: string) => Boolean(user?.isSuperAdmin || (user?.permissions ?? []).includes(perm)),
    }),
    [user]
  );
}

/* =============================================================================
 * 5. UI PRIMITIVES
 * ========================================================================== */

function Button({
  children,
  variant = 'primary',
  size,
  loading,
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'outline' | 'danger' | 'subtle';
  size?: 'sm' | 'lg';
  loading?: boolean;
}) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cx('btn', `btn-${variant}`, size && `btn-${size}`, className)}
    >
      {loading ? <span className="spinner" aria-hidden /> : children}
    </button>
  );
}

function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cx('field', className)}>
      {label && <span className="field-label">{label}</span>}
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

function Badge({ status }: { status: string }) {
  return <span className={cx('badge', `badge-${status.replace(/\s+/g, '-')}`)}>{title(status.replace(/_/g, ' '))}</span>;
}

function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading-block">
      <span className="spinner dark" />
      <span>{label}</span>
    </div>
  );
}

function Empty({ title: heading, text, action }: { title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <h3>{heading}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

function Stars({ rating, count }: { rating: number; count?: number }) {
  const full = Math.round(rating);
  return (
    <span className="stars" aria-label={`${rating.toFixed(1)} out of 5`}>
      {'★★★★★'.slice(0, full)}
      <span className="stars-empty">{'★★★★★'.slice(full)}</span>
      {typeof count === 'number' && <span className="stars-count">({count})</span>}
    </span>
  );
}

function Modal({
  open,
  title: heading,
  onClose,
  children,
  wide,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cx('modal', wide && 'modal-wide')} role="dialog" aria-modal="true" aria-label={heading}>
        <header className="modal-head">
          <h2>{heading}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** Picture field: thumbnails, upload from this device, or paste a link. */
function ImagePicker({
  value,
  onChange,
  max = 8,
  hint,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  max?: number;
  hint?: string;
}) {
  const { notify } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState('');

  async function pick(files: FileList | File[] | null) {
    if (!files?.length) return;
    const replaceSingle = max === 1;
    if (!replaceSingle && value.length >= max) {
      notify(`You can add up to ${max} picture(s).`, 'error');
      return;
    }
    const slots = replaceSingle ? 1 : max - value.length;
    if (slots <= 0) {
      notify(`You can add up to ${max} picture(s).`, 'error');
      return;
    }
    const chosen = Array.from(files).slice(0, slots);
    setBusy(true);
    const added: string[] = [];
    try {
      for (const file of chosen) added.push(await uploadImageFile(file));
      onChange(replaceSingle ? (added.length ? [added[0] as string] : value) : [...value, ...added]);
      notify(added.length > 1 ? `${added.length} pictures uploaded.` : 'Picture uploaded.', 'success');
    } catch (err) {
      if (added.length) onChange(replaceSingle ? [added[0] as string] : [...value, ...added]);
      notify(err instanceof Error ? err.message : 'Could not upload that image.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="image-picker">
      {value.length > 0 && (
        <div className="image-picker-grid">
          {value.map((url, i) => (
            <div key={`${url}-${i}`} className="image-picker-thumb">
              <img src={assetUrl(url)} alt={`Picture ${i + 1}`} />
              <button
                type="button"
                className="icon-btn"
                aria-label="Remove picture"
                onClick={() => onChange(value.filter((_, idx) => idx !== i))}
              >
                ✕
              </button>
              {i === 0 && max > 1 && <span className="image-picker-tag">Cover</span>}
            </div>
          ))}
        </div>
      )}
      <div className="row">
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{ cursor: busy ? 'progress' : 'pointer' }}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          {busy ? 'Uploading…' : 'Upload from this device'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple={max > 1}
          disabled={busy}
          style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
          onChange={(e) => {
            const files = e.target.files ? Array.from(e.target.files) : null;
            e.target.value = '';
            void pick(files);
          }}
        />
        {value.length < max && (
          <>
            <input
              placeholder="…or paste an image link"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              style={{ flex: '1 1 220px' }}
            />
            <Button
              type="button"
              variant="subtle"
              size="sm"
              disabled={!link.trim()}
              onClick={() => {
                onChange([...value, link.trim()]);
                setLink('');
              }}
            >
              Use this link
            </Button>
          </>
        )}
      </div>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

function Price({ value, compare }: { value: number; compare?: number }) {
  return (
    <span className="price">
      <strong>{taka(value)}</strong>
      {!!compare && compare > value && <s>{taka(compare)}</s>}
    </span>
  );
}

function ProductImage({ product, className }: { product: Pick<Product, 'images' | 'name'>; className?: string }) {
  const [broken, setBroken] = useState(false);
  const src = assetUrl(product.images[0]?.url ?? '');
  if (!src || broken) {
    return (
      <div className={cx('img-fallback', className)} aria-label={product.name}>
        <span>{initials(product.name)}</span>
      </div>
    );
  }
  return <img className={className} src={src} alt={product.images[0]?.alt || product.name} loading="lazy" onError={() => setBroken(true)} />;
}

/** Staff-only gate. The API re-checks the role on every request. */
function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!user) {
    return <Navigate to={`/admin/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (user.role === 'customer') {
    return (
      <Empty
        title="Staff access only"
        text="Your account does not have dashboard permissions. Use the storefront for shopping."
        action={
          <a className="btn btn-primary" href={STORE_URL}>
            Go to the store
          </a>
        }
      />
    );
  }
  return <>{children}</>;
}

/** Route-level permission gate; the API enforces the same rule server-side. */
function Permission({ perm, children }: { perm: string; children: React.ReactNode }) {
  const { has } = usePermissions();
  if (!has(perm)) {
    return (
      <Empty
        title="No access to this page"
        text={`Your account does not have the "${perm}" permission. Ask the main admin to grant it.`}
        action={
          <Link className="btn btn-primary" to="/admin">
            Back to overview
          </Link>
        }
      />
    );
  }
  return <>{children}</>;
}

/* =============================================================================
 * 18. DASHBOARD — LAYOUT
 * ========================================================================== */

/** Menu entries carry the permission the API requires for that section. */
/** Badge keys match the counters from /admin/unread-counts. */
type UnreadKey = 'orders' | 'reviews' | 'messages';

/** Let the sidebar refetch its badges right after a page marks things read. */
const pingUnread = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('nivora:unread-changed'));
};

const ADMIN_NAV: { to: string; label: string; end?: boolean; perm: string; badge?: UnreadKey }[] = [
  { to: '/admin', label: 'Overview', end: true, perm: 'dashboard.view' },
  { to: '/admin/orders', label: 'Orders', perm: 'orders.view', badge: 'orders' },
  { to: '/admin/products', label: 'Products', perm: 'products.view' },
  { to: '/admin/categories', label: 'Categories', perm: 'products.view' },
  { to: '/admin/customers', label: 'Customers', perm: 'customers.view' },
  { to: '/admin/investors', label: 'Investors', perm: 'investors.view' },
  { to: '/admin/coupons', label: 'Coupons', perm: 'coupons.manage' },
  { to: '/admin/reviews', label: 'Reviews', perm: 'reviews.manage', badge: 'reviews' },
  { to: '/admin/messages', label: 'Messages', perm: 'messages.manage', badge: 'messages' },
  { to: '/admin/settings', label: 'Store settings', perm: 'settings.view' },
  { to: '/admin/team', label: 'Admins', perm: 'admins.view' },
  { to: '/admin/roles', label: 'Roles', perm: 'roles.manage' },
  { to: '/admin/audit', label: 'Activity log', perm: 'audit.view' },
];

/**
 * The admin can drag the menu into any order they like. The order is stored in
 * this browser (per account), so it never changes what other admins see and
 * needs no server round-trip. Unknown/new sections keep their default spot at
 * the end until the admin drags them.
 */
const NAV_ORDER_KEY = 'nivora.admin.nav-order';

function loadNavOrder(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

function sortNav(items: typeof ADMIN_NAV, order: string[]): typeof ADMIN_NAV {
  const remaining = new Map(items.map((n) => [n.to, n]));
  const sorted: typeof ADMIN_NAV = [];
  for (const to of order) {
    const item = remaining.get(to);
    if (item) {
      sorted.push(item);
      remaining.delete(to);
    }
  }
  return [...sorted, ...items.filter((n) => remaining.has(n.to))];
}

function AdminLayout() {
  const { user, logout } = useAuth();
  const settings = useSettings();
  const { has, isSuperAdmin } = usePermissions();
  const navOrderKey = `${NAV_ORDER_KEY}.${user?.id ?? 'guest'}`;
  const [order, setOrder] = useState<string[]>(() => loadNavOrder(navOrderKey));
  const [dragging, setDragging] = useState('');
  const nav = useMemo(() => sortNav(ADMIN_NAV, order).filter((n) => has(n.perm)), [order, has]);
  const [unread, setUnread] = useState<Record<UnreadKey, number>>({ orders: 0, reviews: 0, messages: 0 });

  // Badge counts refresh on their own so a new order shows up without a
  // reload, and pages ping this listener after marking items read.
  useEffect(() => {
    let active = true;
    const load = () => {
      api
        .get<Record<UnreadKey, number>>('/admin/unread-counts')
        .then((r) => {
          if (active) setUnread({ orders: r.orders ?? 0, reviews: r.reviews ?? 0, messages: r.messages ?? 0 });
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 30_000);
    const onChange = () => load();
    window.addEventListener('nivora:unread-changed', onChange);
    window.addEventListener('focus', onChange);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('nivora:unread-changed', onChange);
      window.removeEventListener('focus', onChange);
    };
  }, []);

  function persistNavOrder(next: string[]) {
    setOrder(next);
    try {
      window.localStorage.setItem(navOrderKey, JSON.stringify(next));
    } catch {
      // Storage can be blocked (private mode); the order still applies for this visit.
    }
  }

  function moveNav(from: string, to: string) {
    if (!from || from === to) return;
    const current = sortNav(ADMIN_NAV, order).map((n) => n.to);
    const fromIndex = current.indexOf(from);
    const toIndex = current.indexOf(to);
    if (fromIndex < 0 || toIndex < 0) return;
    const next = [...current];
    const [moved] = next.splice(fromIndex, 1);
    if (!moved) return;
    next.splice(toIndex, 0, moved);
    persistNavOrder(next);
  }

  function resetNavOrder() {
    setOrder([]);
    try {
      window.localStorage.removeItem(navOrderKey);
    } catch {
      // Nothing to clean up if storage is unavailable.
    }
  }

  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Link to="/admin" className="admin-brand">
          <img className="admin-logo" src="/brand/nivora-logo.png?v=2" alt={settings.storeName} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
          <small>Dashboard</small>
        </Link>
        <nav className="admin-nav" aria-label="Dashboard sections">
          {nav.map((n) => (
            <div
              key={n.to}
              className={cx('admin-nav-item', dragging === n.to && 'is-dragging')}
              draggable
              title="Drag to reorder"
              onDragStart={(e) => {
                setDragging(n.to);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', n.to);
              }}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                moveNav(dragging, n.to);
              }}
              onDrop={(e) => e.preventDefault()}
              onDragEnd={() => setDragging('')}
            >
              <span className="nav-grip" aria-hidden>
                ⠿
              </span>
              <NavLink
                to={n.to}
                end={n.end}
                draggable={false}
                className={({ isActive }) => cx('admin-link', isActive && 'active')}
              >
                {n.label}
                {n.badge && unread[n.badge] > 0 && (
                  <span className="nav-badge" aria-label={`${unread[n.badge]} unread`}>
                    {unread[n.badge] > 99 ? '99+' : unread[n.badge]}
                  </span>
                )}
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="admin-side-foot">
          <span>
            {user?.name} · {isSuperAdmin ? 'Main admin' : user?.role}
          </span>
          {order.length > 0 && (
            <button className="nav-reset" onClick={resetNavOrder}>
              Reset menu order
            </button>
          )}
          <a href={STORE_URL}>← Back to storefront</a>
          <button className="admin-link" style={{ border: 0, background: 'none', padding: 0, textAlign: 'left' }} onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </aside>
      <div className="admin-main">
        <Outlet />
      </div>
    </div>
  );
}

function AdminHeader({ title: heading, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  const { user } = useAuth();
  return (
    <div className="admin-top">
      <div>
        <h1>{heading}</h1>
        {subtitle && <p className="muted small" style={{ margin: 0 }}>{subtitle}</p>}
      </div>
      <div className="admin-user">
        {actions}
        <span>{user?.name}</span>
      </div>
    </div>
  );
}

/* =============================================================================
 * 19. DASHBOARD — OVERVIEW
 * ========================================================================== */

interface Stats {
  revenue: number;
  orders: number;
  itemsSold: number;
  averageOrderValue: number;
  today: { revenue: number; orders: number };
  statusBreakdown: { status: string; count: number }[];
  recentOrders: { _id: string; orderNo: string; total: number; status: string; payment: { status: string }; createdAt: string }[];
  lowStock: { _id: string; name: string; label: string; stock: number }[];
  salesSeries: { _id: string; revenue: number; orders: number }[];
  topProducts: { _id: string; name: string; sold: number; images?: Image[] }[];
  pendingPayments: number;
  newCustomers: number;
}

function Sparkline({ data }: { data: { _id: string; revenue: number }[] }) {
  if (data.length < 2) {
    return <p className="muted small">Not enough sales yet to draw a trend.</p>;
  }
  const width = 600;
  const height = 120;
  const max = Math.max(...data.map((d) => d.revenue), 1);
  const step = width / (data.length - 1);
  const points = data.map((d, i) => `${i * step},${height - (d.revenue / max) * (height - 12)}`);
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Revenue trend">
      <polyline points={`0,${height} ${points.join(' ')} ${width},${height}`} fill="rgba(164,68,42,.10)" stroke="none" />
      <polyline points={points.join(' ')} fill="none" stroke="#a4442a" strokeWidth="2" />
    </svg>
  );
}

function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .get<Stats>('/admin/stats')
      .then(setStats)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load stats.'));
  }, []);
  if (error) return <div className="notice err">{error}</div>;
  if (!stats) return <Spinner label="Loading dashboard…" />;

  const maxStatus = Math.max(...stats.statusBreakdown.map((s) => s.count), 1);

  return (
    <>
      <AdminHeader title="Overview" subtitle="A live snapshot of the store." />
      <div className="stat-grid">
        <div className="stat">
          <span>Revenue</span>
          <strong>{taka(stats.revenue)}</strong>
          <small>{stats.orders} paid or active orders</small>
        </div>
        <div className="stat">
          <span>Today</span>
          <strong>{taka(stats.today.revenue)}</strong>
          <small>{stats.today.orders} order(s) today</small>
        </div>
        <div className="stat">
          <span>Average order</span>
          <strong>{taka(stats.averageOrderValue)}</strong>
          <small>{stats.itemsSold} items sold</small>
        </div>
        <div className="stat">
          <span>Pending payments</span>
          <strong style={{ color: stats.pendingPayments ? 'var(--amber)' : undefined }}>{stats.pendingPayments}</strong>
          <small>Waiting for verification</small>
        </div>
        <div className="stat">
          <span>New customers</span>
          <strong>{stats.newCustomers}</strong>
          <small>Last 14 days</small>
        </div>
      </div>

      <div className="two-panel">
        <div className="panel">
          <div className="panel-head">
            <h2>Revenue, last 14 days</h2>
            <Link className="text-btn" to="/admin/orders">
              All orders →
            </Link>
          </div>
          <Sparkline data={stats.salesSeries} />
          <div className="status-bars mt">
            {stats.statusBreakdown.map((s) => (
              <div key={s.status} className="status-bar">
                <span>{title(s.status)}</span>
                <span className="track">
                  <span className="fill" style={{ width: `${(s.count / maxStatus) * 100}%` }} />
                </span>
                <span>{s.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Low stock</h2>
            <Link className="text-btn" to="/admin/products">
              Manage →
            </Link>
          </div>
          {stats.lowStock.length === 0 ? (
            <p className="muted small">Everything is comfortably stocked.</p>
          ) : (
            <div className="lowstock">
              {stats.lowStock.map((l) => (
                <div key={`${l._id}-${l.label}`}>
                  <span>
                    {l.name} <span className="muted">· {l.label}</span>
                  </span>
                  <strong style={{ color: l.stock === 0 ? 'var(--red)' : 'var(--amber)' }}>{l.stock}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="two-panel">
        <div className="panel">
          <div className="panel-head">
            <h2>Recent orders</h2>
            <Link className="text-btn" to="/admin/orders">
              View all →
            </Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {stats.recentOrders.map((o) => (
                  <tr key={o._id}>
                    <td>
                      <strong>{o.orderNo}</strong>
                      <div className="muted small">{dateShort(o.createdAt)}</div>
                    </td>
                    <td>
                      <Badge status={o.status} />
                    </td>
                    <td>
                      <Badge status={o.payment.status} />
                    </td>
                    <td>{taka(o.total)}</td>
                    <td>
                      <Link className="text-btn" to={`/admin/orders/${o._id}`}>
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <h3>Best sellers</h3>
          {stats.topProducts.length === 0 ? (
            <p className="muted small">No sales yet.</p>
          ) : (
            <div className="lowstock">
              {stats.topProducts.map((p) => (
                <div key={p._id}>
                  <span>{p.name}</span>
                  <strong>{p.sold}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* =============================================================================
 * 20. DASHBOARD — PRODUCTS
 * ========================================================================== */

/** A product with no real sizes carries one "Full Set" / "Default" variant. */
const isSizeLabel = (label: string | undefined | null): boolean => {
  const v = (label ?? '').trim().toLowerCase();
  return !!v && v !== 'full set' && v !== 'default';
};

interface VariantDraft {
  _id?: string;
  label: string;
  sku: string;
  price: string;
  compare: string;
  stock: string;
}

interface ProductDraft {
  id?: string;
  name: string;
  nameBn: string;
  slug: string;
  description: string;
  descriptionBn: string;
  category: string;
  images: string[];
  tags: string;
  sizesText: string;
  isActive: boolean;
  isFeatured: boolean;
  isNewIn: boolean;
  variants: VariantDraft[];
}

const emptyDraft = (categoryId: string): ProductDraft => ({
  name: '',
  nameBn: '',
  slug: '',
  description: '',
  descriptionBn: '',
  category: categoryId,
  images: [],
  tags: '',
  sizesText: '',
  isActive: true,
  isFeatured: false,
  isNewIn: true,
  variants: [{ label: 'Full Set', sku: '', price: '', compare: '', stock: '0' }],
});

function ProductsAdminPage() {
  const { notify } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const debouncedQ = useDebounced(q, 350);
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const search = new URLSearchParams({ page: String(page), limit: '20' });
    if (debouncedQ) search.set('q', debouncedQ);
    if (category) search.set('category', category);
    if (active) search.set('active', active);
    api
      .get<{ products: Product[]; categories: Category[]; total: number; pages: number }>(`/admin/products?${search.toString()}`)
      .then((r) => {
        setProducts(r.products);
        setCategories(r.categories);
        setTotal(r.total);
        setPages(r.pages);
      })
      .catch((e: unknown) => notify(e instanceof Error ? e.message : 'Could not load products.', 'error'))
      .finally(() => setLoading(false));
  }, [debouncedQ, category, active, page, notify]);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setFormError('');
    setDraft(emptyDraft(categories[0] ? String(categories[0]._id ?? categories[0].id) : ''));
  }

  function openEdit(p: Product) {
    setFormError('');
    setDraft({
      id: p.id,
      name: p.name,
      nameBn: p.nameBn ?? '',
      slug: p.slug,
      description: p.description,
      descriptionBn: p.descriptionBn ?? '',
      category: p.categoryId,
      images: p.images.map((i) => i.url),
      tags: p.tags.join(', '),
      sizesText:
        p.variants.length === 1 && !isSizeLabel(p.variants[0]?.label)
          ? ''
          : p.variants.map((v) => v.label).join(', '),
      isActive: p.isActive !== false,
      isFeatured: p.isFeatured,
      isNewIn: p.isNewIn === true,
      variants: p.variants.map((v) => ({
        _id: v._id,
        label: v.label,
        sku: v.sku ?? '',
        price: fromPoisha(v.price),
        compare: v.compareAtPrice ? fromPoisha(v.compareAtPrice) : '',
        stock: String(v.stock),
      })),
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setFormError('');
    const images = draft.images.map((url) => ({ url, alt: draft.name }));
    const variants = draft.variants.map((v) => ({
      ...(v._id ? { _id: v._id } : {}),
      label: v.label.trim(),
      sku: v.sku.trim(),
      price: toPoisha(v.price),
      compareAtPrice: v.compare ? toPoisha(v.compare) : 0,
      stock: Math.max(0, parseInt(v.stock || '0', 10) || 0),
    }));
    if (variants.some((v) => !v.label || v.price <= 0)) {
      setFormError('Every option needs a label and a price above zero.');
      return;
    }
    const payload = {
      name: draft.name.trim(),
      nameBn: draft.nameBn.trim(),
      slug: draft.slug.trim() || undefined,
      description: draft.description.trim(),
      descriptionBn: draft.descriptionBn.trim(),
      category: draft.category,
      images,
      tags: draft.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      isActive: draft.isActive,
      isFeatured: draft.isFeatured,
      isNewIn: draft.isNewIn,
      variants,
    };
    setSaving(true);
    try {
      if (draft.id) await api.patch(`/admin/products/${draft.id}`, payload);
      else await api.post('/admin/products', payload);
      notify(draft.id ? 'Product updated.' : 'Product created.', 'success');
      setDraft(null);
      load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save the product.');
    } finally {
      setSaving(false);
    }
  }

  /** Hide or show a product on the storefront without touching its data. */
  async function setVisibility(p: Product, nextActive: boolean) {
    try {
      await api.patch(`/admin/products/${p.id}`, { isActive: nextActive });
      notify(nextActive ? 'Product is live on the website.' : 'Product hidden from the website.', 'success');
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update the product.', 'error');
    }
  }

  /** Permanent delete, with a clear warning before anything is removed. */
  async function removeProduct(p: Product) {
    if (
      !window.confirm(
        `Delete “${p.name}” permanently?\n\nThis cannot be undone. Past orders keep their own copy of the item.`
      )
    )
      return;
    try {
      await api.del(`/admin/products/${p.id}`);
      notify('Product deleted.', 'success');
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete the product.', 'error');
    }
  }

  function updateDraft(patch: Partial<ProductDraft>) {
    setDraft((d) => (d ? { ...d, ...patch } : d));
  }

  function updateVariant(index: number, patch: Partial<VariantDraft>) {
    setDraft((d) =>
      d ? { ...d, variants: d.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)) } : d
    );
  }

  /** Typing sizes (e.g. "S, M, L") creates one stock/price row per size. */
  function updateSizesText(text: string) {
    setDraft((d) => {
      if (!d) return d;
      const sizes = Array.from(new Set(text.split(',').map((s) => s.trim()).filter(Boolean)));
      const existing = d.variants;
      const base = existing[0];
      if (sizes.length === 0) {
        return {
          ...d,
          sizesText: text,
          variants: [
            { ...(base ?? { label: 'Full Set', sku: '', price: '', compare: '', stock: '0' }), label: 'Full Set' },
          ],
        };
      }
      const next = sizes.map((label) => {
        const match = existing.find((v) => v.label.trim().toLowerCase() === label.toLowerCase());
        return match
          ? { ...match, label }
          : { label, sku: '', price: base?.price ?? '', compare: base?.compare ?? '', stock: base?.stock ?? '0' };
      });
      return { ...d, sizesText: text, variants: next };
    });
  }

  return (
    <>
      <AdminHeader
        title="Products"
        subtitle={`${total} product(s) in the catalogue`}
        actions={
          <Button variant="primary" size="sm" onClick={openNew}>
            + New product
          </Button>
        }
      />
      <div className="panel">
        <div className="toolbar">
          <input placeholder="Search products…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="grow" />
          <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={String(c._id ?? c.id)} value={String(c._id ?? c.id)}>
                {c.name}
              </option>
            ))}
          </select>
          <select value={active} onChange={(e) => { setActive(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            <option value="1">Active</option>
            <option value="0">Hidden (inactive)</option>
          </select>
        </div>

        {loading ? (
          <Spinner label="Loading products…" />
        ) : products.length === 0 ? (
          <Empty title="No products match" text="Adjust the filters or create a new product." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const stock = p.variants.reduce((n, v) => n + v.stock, 0);
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="row" style={{ flexWrap: 'nowrap', gap: 10 }}>
                          <div style={{ width: 40, height: 52, borderRadius: 6, overflow: 'hidden', flex: '0 0 auto' }}>
                            <ProductImage product={p} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <strong>{p.name}</strong>
                            <div className="muted small">
                              {p.variants.length === 1 && !isSizeLabel(p.variants[0]?.label)
                                ? 'No sizes'
                                : `${p.variants.length} size(s)`}{' '}
                              · {p.sold} sold
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>{p.category ?? '—'}</td>
                      <td>{taka(p.priceMin)}</td>
                      <td style={{ color: stock === 0 ? 'var(--red)' : stock <= 5 ? 'var(--amber)' : undefined }}>{stock}</td>
                      <td>
                        <Badge status={p.isActive === false ? 'inactive' : 'active'} />
                        {p.isFeatured && <span className="badge" style={{ marginLeft: 4 }}>Featured</span>}
                        {p.isNewIn && <span className="badge" style={{ marginLeft: 4 }}>New in</span>}
                      </td>
                      <td>
                        <div className="table-actions">
                          <Button type="button" variant="subtle" size="sm" onClick={() => openEdit(p)}>
                            Edit
                          </Button>
                          {p.isActive === false ? (
                            <Button type="button" variant="primary" size="sm" onClick={() => void setVisibility(p, true)}>
                              Activate
                            </Button>
                          ) : (
                            <Button type="button" variant="outline" size="sm" onClick={() => void setVisibility(p, false)}>
                              Deactivate
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            aria-label={`Delete ${p.name}`}
                            onClick={() => void removeProduct(p)}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <div className="pager">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              ‹
            </button>
            <span className="muted small" style={{ alignSelf: 'center' }}>
              Page {page} of {pages}
            </span>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              ›
            </button>
          </div>
        )}
      </div>

      <Modal open={!!draft} title={draft?.id ? 'Edit product' : 'New product'} onClose={() => setDraft(null)} wide>
        {draft && (
          <form className="stack" onSubmit={save}>
            {formError && <div className="notice err">{formError}</div>}
            <div className="form-grid">
              <Field label="Name">
                <input required minLength={2} maxLength={140} value={draft.name} onChange={(e) => updateDraft({ name: e.target.value })} />
              </Field>
              <Field label="Name (Bangla)" hint="Shown when the shopper picks Bangla. Leave blank to use the English name.">
                <input maxLength={140} value={draft.nameBn} onChange={(e) => updateDraft({ nameBn: e.target.value })} />
              </Field>
              <Field label="Slug" hint="Leave blank to generate from the name.">
                <input value={draft.slug} maxLength={160} onChange={(e) => updateDraft({ slug: e.target.value })} />
              </Field>
              <Field label="Category">
                <select required value={draft.category} onChange={(e) => updateDraft({ category: e.target.value })}>
                  <option value="">Choose…</option>
                  {categories.map((c) => (
                    <option key={String(c._id ?? c.id)} value={String(c._id ?? c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Tags" hint="Comma separated, e.g. kurti-set, new">
                <input value={draft.tags} onChange={(e) => updateDraft({ tags: e.target.value })} />
              </Field>
              <div className="field full">
                <span className="field-label">Pictures</span>
                <ImagePicker
                  value={draft.images}
                  onChange={(images) => updateDraft({ images })}
                  max={8}
                  hint="Upload from this device or paste a link. First picture is the cover — up to 8."
                />
              </div>
              <Field label="Description" className="full">
                <textarea maxLength={6000} value={draft.description} onChange={(e) => updateDraft({ description: e.target.value })} />
              </Field>
              <Field label="Description (Bangla)" className="full" hint="Shown when the shopper picks Bangla. Leave blank to use the English description.">
                <textarea maxLength={6000} value={draft.descriptionBn} onChange={(e) => updateDraft({ descriptionBn: e.target.value })} />
              </Field>
              <div className="row full" style={{ gap: 18 }}>
                <label className="checkbox">
                  <input type="checkbox" checked={draft.isActive} onChange={(e) => updateDraft({ isActive: e.target.checked })} />
                  Visible in the shop
                </label>
                <label className="checkbox">
                  <input type="checkbox" checked={draft.isFeatured} onChange={(e) => updateDraft({ isFeatured: e.target.checked })} />
                  Featured on the home page
                </label>
                <label className="checkbox">
                  <input type="checkbox" checked={draft.isNewIn} onChange={(e) => updateDraft({ isNewIn: e.target.checked })} />
                  Show in “New in”
                </label>
              </div>
            </div>

            <Field
              label="Sizes (optional)"
              hint="Comma separated, e.g. S, M, L, XL. Leave blank if this piece has no sizes — the website will then show no size selector."
            >
              <input
                value={draft.sizesText}
                onChange={(e) => updateSizesText(e.target.value)}
                placeholder="e.g. S, M, L"
              />
            </Field>

            <div>
              <div className="panel-head">
                <h3>Sizes &amp; stock</h3>
                <Button
                  type="button"
                  variant="subtle"
                  size="sm"
                  onClick={() => setDraft((d) => (d ? { ...d, variants: [...d.variants, { label: '', sku: '', price: '', compare: '', stock: '0' }] } : d))}
                >
                  + Add size
                </Button>
              </div>
              {draft.variants.map((v, i) => (
                <div key={v._id ?? i} className="variant-editor">
                  <div className="variant-row">
                    <Field label="Size">
                      <input required value={v.label} onChange={(e) => updateVariant(i, { label: e.target.value })} placeholder="e.g. S, M, L" />
                    </Field>
                    <Field label="Price (৳)">
                      <input required type="number" min="1" step="0.01" value={v.price} onChange={(e) => updateVariant(i, { price: e.target.value })} />
                    </Field>
                    <Field label="Compare at (৳)">
                      <input type="number" min="0" step="0.01" value={v.compare} onChange={(e) => updateVariant(i, { compare: e.target.value })} />
                    </Field>
                    <Field label="Stock">
                      <input type="number" min="0" step="1" value={v.stock} onChange={(e) => updateVariant(i, { stock: e.target.value })} />
                    </Field>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Remove size"
                      disabled={draft.variants.length === 1}
                      onClick={() => setDraft((d) => (d ? { ...d, variants: d.variants.filter((_, idx) => idx !== i) } : d))}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="form-actions">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {draft.id ? 'Save changes' : 'Create product'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

/* =============================================================================
 * 21. DASHBOARD — CATEGORIES
 * ========================================================================== */

interface CategoryDraft {
  id?: string;
  name: string;
  nameBn: string;
  slug: string;
  description: string;
  descriptionBn: string;
  image: string;
  sortOrder: string;
  isActive: boolean;
}

function CategoriesAdminPage() {
  const { notify } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<CategoryDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<{ categories: Category[] }>('/admin/categories')
      .then((r) => setCategories(r.categories))
      .catch((e: unknown) => notify(e instanceof Error ? e.message : 'Could not load categories.', 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError('');
    const payload = {
      name: draft.name.trim(),
      nameBn: draft.nameBn.trim(),
      slug: draft.slug.trim() || undefined,
      description: draft.description.trim(),
      descriptionBn: draft.descriptionBn.trim(),
      image: draft.image.trim(),
      sortOrder: parseInt(draft.sortOrder || '0', 10) || 0,
      isActive: draft.isActive,
    };
    try {
      if (draft.id) await api.patch(`/admin/categories/${draft.id}`, payload);
      else await api.post('/admin/categories', payload);
      notify(draft.id ? 'Category updated.' : 'Category created.', 'success');
      setDraft(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the category.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(c: Category) {
    if (!window.confirm(`Delete the “${c.name}” category?`)) return;
    try {
      await api.del(`/admin/categories/${c._id ?? c.id}`);
      notify('Category deleted.', 'info');
      load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete the category.', 'error');
    }
  }

  return (
    <>
      <AdminHeader
        title="Categories"
        subtitle="Groups used by the shop filters and home page."
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setError('');
              setDraft({ name: '', nameBn: '', slug: '', description: '', descriptionBn: '', image: '', sortOrder: '0', isActive: true });
            }}
          >
            + New category
          </Button>
        }
      />
      <div className="panel">
        {loading ? (
          <Spinner />
        ) : categories.length === 0 ? (
          <Empty title="No categories yet" text="Create your first category to organise the catalogue." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cover</th>
                  <th>Name</th>
                  <th>Slug</th>
                  <th>Order</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c._id ?? c.id}>
                    <td style={{ width: 64 }}>
                      {c.image ? (
                        <img src={assetUrl(c.image)} alt={c.name} style={{ width: 48, height: 64, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--beige)' }} />
                      ) : (
                        <div className="img-fallback" style={{ width: 48, height: 64, borderRadius: 4 }}>
                          <span>{initials(c.name)}</span>
                        </div>
                      )}
                    </td>
                    <td>
                      <strong>{c.name}</strong>
                      {c.description && <div className="muted small">{c.description}</div>}
                    </td>
                    <td className="mono">{c.slug}</td>
                    <td>{c.sortOrder ?? 0}</td>
                    <td>
                      <Badge status={c.isActive === false ? 'inactive' : 'active'} />
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="text-btn"
                          onClick={() => {
                            setError('');
                            setDraft({
                              id: String(c._id ?? c.id),
                              name: c.name,
                              nameBn: c.nameBn ?? '',
                              slug: c.slug,
                              description: c.description ?? '',
                              descriptionBn: c.descriptionBn ?? '',
                              image: c.image ?? '',
                              sortOrder: String(c.sortOrder ?? 0),
                              isActive: c.isActive !== false,
                            });
                          }}
                        >
                          Edit
                        </button>
                        <button className="text-btn" style={{ color: 'var(--red)' }} onClick={() => void remove(c)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={!!draft} title={draft?.id ? 'Edit category' : 'New category'} onClose={() => setDraft(null)}>
        {draft && (
          <form className="stack" onSubmit={save}>
            {error && <div className="notice err">{error}</div>}
            <Field label="Name">
              <input required minLength={2} maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field label="Slug" hint="Leave blank to generate from the name.">
              <input value={draft.slug} maxLength={80} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} />
            </Field>
            <Field label="Description">
              <input maxLength={300} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </Field>
            <Field label="Name (Bangla)" hint="Shown when the shopper picks Bangla. Leave blank to use the English name.">
              <input maxLength={60} value={draft.nameBn} onChange={(e) => setDraft({ ...draft, nameBn: e.target.value })} />
            </Field>
            <Field label="Description (Bangla)" hint="Shown when the shopper picks Bangla. Leave blank to use the English description.">
              <input maxLength={300} value={draft.descriptionBn} onChange={(e) => setDraft({ ...draft, descriptionBn: e.target.value })} />
            </Field>
            <div className="field">
              <span className="field-label">Cover picture</span>
              <ImagePicker
                value={draft.image ? [draft.image] : []}
                onChange={(next) => setDraft({ ...draft, image: next[0] ?? '' })}
                max={1}
                hint="Upload from this device or paste a link."
              />
            </div>
            <div className="form-grid">
              <Field label="Sort order">
                <input type="number" min="0" max="999" value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />
              </Field>
              <label className="checkbox" style={{ alignSelf: 'end', paddingBottom: 10 }}>
                <input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
                Active
              </label>
            </div>
            <div className="form-actions">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                Save
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
/* =============================================================================
 * 22. DASHBOARD — ORDERS
 * ========================================================================== */

const PAYMENT_STATUSES = ['unpaid', 'pending_verification', 'paid', 'failed', 'refunded'] as const;

function OrdersAdminPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [payment, setPayment] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const debouncedQ = useDebounced(q, 350);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const search = new URLSearchParams({ page: String(page), limit: '20' });
    if (status) search.set('status', status);
    if (payment) search.set('payment', payment);
    if (debouncedQ) search.set('q', debouncedQ);
    api
      .get<{ orders: Order[]; total: number; pages: number }>(`/admin/orders?${search.toString()}`)
      .then((r) => {
        if (!active) return;
        setOrders(r.orders);
        setTotal(r.total);
        setPages(r.pages);
        setError('');
      })
      .catch((e: unknown) => active && setError(e instanceof Error ? e.message : 'Could not load orders.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [page, status, payment, debouncedQ, refreshKey]);

  async function markAllRead() {
    try {
      await api.post('/admin/orders/read-all', {});
      pingUnread();
      setRefreshKey((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not mark orders read.');
    }
  }

  async function markRead(id: string) {
    try {
      await api.post(`/admin/orders/${id}/read`, {});
      pingUnread();
      setRefreshKey((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not mark the order read.');
    }
  }

  return (
    <>
      <AdminHeader
        title="Orders"
        subtitle={`${total} order(s)`}
        actions={
          <Button type="button" variant="subtle" size="sm" onClick={() => void markAllRead()}>
            Mark all read
          </Button>
        }
      />
      <div className="panel">
        <div className="toolbar">
          <input
            placeholder="Order no, name or phone…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            className="grow"
          />
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            {Object.keys(STATUS_TRANSITIONS).map((s) => (
              <option key={s} value={s}>
                {title(s)}
              </option>
            ))}
          </select>
          <select value={payment} onChange={(e) => { setPayment(e.target.value); setPage(1); }}>
            <option value="">All payments</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {title(s.replace(/_/g, ' '))}
              </option>
            ))}
          </select>
        </div>
        {error && <div className="notice err mb">{error}</div>}
        {loading ? (
          <Spinner />
        ) : orders.length === 0 ? (
          <Empty title="No orders match" text="Try clearing the filters." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o._id} className={cx(!o.adminReadAt && 'row-unread')}>
                    <td>
                      <strong>{o.orderNo}</strong>
                      {!o.adminReadAt && <span className="unread-dot" aria-label="Unread" />}
                      <div className="muted small">{dateShort(o.createdAt)}</div>
                    </td>
                    <td>
                      {o.shippingAddress.name}
                      <div className="muted small">{o.shippingAddress.phone}</div>
                    </td>
                    <td>{o.items.reduce((n, i) => n + i.qty, 0)}</td>
                    <td>{taka(o.total)}</td>
                    <td>
                      <Badge status={o.status} />
                    </td>
                    <td>
                      <Badge status={o.payment.status} />
                      <div className="muted small">{o.payment.method.toUpperCase()}</div>
                    </td>
                    <td>
                      <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                        <Link className="text-btn" to={`/admin/orders/${o._id}`}>
                          Open
                        </Link>
                        {!o.adminReadAt && (
                          <button className="text-btn" onClick={() => void markRead(o._id)}>
                            Mark read
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <div className="pager">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              ‹
            </button>
            <span className="muted small" style={{ alignSelf: 'center' }}>
              Page {page} of {pages}
            </span>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              ›
            </button>
          </div>
        )}
      </div>
    </>
  );
}

interface AdminCustomer {
  id?: string;
  _id: string;
  name: string;
  email: string;
  phone: string;
  role: 'customer' | 'manager' | 'admin';
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string;
  totalSpent: number;
  orderCount: number;
}

function AdminOrderPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const { notify } = useToast();
  const [order, setOrder] = useState<Order | null>(null);
  const [customer, setCustomer] = useState<AdminCustomer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [adminNote, setAdminNote] = useState('');
  const canPay = Boolean(user?.isSuperAdmin || (user?.permissions ?? []).includes('orders.payment'));

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<{ order: Order; customer: AdminCustomer | null }>(`/admin/orders/${encodeURIComponent(id)}`)
      .then((r) => {
        setOrder(r.order);
        setCustomer(r.customer);
        setAdminNote(r.order.adminNote ?? '');
        setError('');
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the order.'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function setStatus(next: OrderStatus) {
    if (!order) return;
    setBusy(true);
    try {
      const r = await api.patch<{ order: Order }>(`/admin/orders/${order._id}/status`, { status: next, note });
      setOrder(r.order);
      setNote('');
      notify(`Order moved to ${next}.`, 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not change status.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function setPaymentStatus(next: string) {
    if (!order) return;
    setBusy(true);
    try {
      const r = await api.patch<{ order: Order }>(`/admin/orders/${order._id}/payment`, { status: next });
      setOrder(r.order);
      notify('Payment updated.', 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update payment.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveAdminNote() {
    if (!order) return;
    setBusy(true);
    try {
      const r = await api.patch<{ order: Order }>(`/admin/orders/${order._id}/note`, { adminNote });
      setOrder(r.order);
      notify('Internal note saved.', 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save note.', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Spinner label="Loading order…" />;
  if (error || !order) {
    return (
      <Empty
        title="Order not found"
        text={error}
        action={
          <Link className="btn btn-outline" to="/admin/orders">
            Back to orders
          </Link>
        }
      />
    );
  }

  const nextSteps = STATUS_TRANSITIONS[order.status] ?? [];

  return (
    <>
      <AdminHeader
        title={order.orderNo}
        subtitle={`Placed ${dateTime(order.createdAt)} · ${order.shippingAddress.name} · ${order.shippingAddress.phone}`}
        actions={
          <Link className="btn btn-outline btn-sm" to="/admin/orders">
            ← All orders
          </Link>
        }
      />

      <div className="detail-grid">
        <div className="stack">
          <div className="panel">
            <div className="panel-head">
              <h3>Items</h3>
              <div className="row">
                <Badge status={order.status} />
                <Badge status={order.payment.status} />
              </div>
            </div>
            {order.items.map((item) => (
              <div key={`${item.variantId}-${item.name}`} className="row-between" style={{ borderBottom: '1px solid var(--line)', padding: '10px 0' }}>
                <div>
                  <strong className="small">{item.name}</strong>
                  <div className="muted small">
                    {isSizeLabel(item.variantLabel) ? `Size: ${item.variantLabel}` : item.variantLabel} · {taka(item.unitPrice)} × {item.qty}
                  </div>
                </div>
                <strong>{taka(item.lineTotal)}</strong>
              </div>
            ))}
            <div className="sum-row">
              <span>Subtotal</span>
              <span>{taka(order.subtotal)}</span>
            </div>
            {order.discount > 0 && (
              <div className="sum-row" style={{ color: 'var(--green)' }}>
                <span>Discount {order.couponCode && `(${order.couponCode})`}</span>
                <span>−{taka(order.discount)}</span>
              </div>
            )}
            <div className="sum-row">
              <span>Delivery</span>
              <span>{order.shipping === 0 ? 'Free' : taka(order.shipping)}</span>
            </div>
            <div className="sum-row total">
              <span>Total</span>
              <span>{taka(order.total)}</span>
            </div>
          </div>

          <div className="panel">
            <h3>Fulfilment</h3>
            {nextSteps.length === 0 ? (
              <p className="muted small">This order is closed — no further transitions.</p>
            ) : (
              <>
                {order.status === 'pending' && (
                  <div className="notice warn mb">
                    Confirm after checking stock and, for wallet payments, verifying the transaction id.
                  </div>
                )}
                <Field label="Note for the timeline (optional)">
                  <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Called customer to confirm" />
                </Field>
                <div className="row mt">
                  {nextSteps.map((s) => (
                    <Button
                      key={s}
                      variant={s === 'cancelled' || s === 'returned' ? 'danger' : 'primary'}
                      size="sm"
                      loading={busy}
                      onClick={() => void setStatus(s)}
                    >
                      {s === 'cancelled' ? 'Cancel order' : s === 'returned' ? 'Mark returned' : `Move to ${s}`}
                    </Button>
                  ))}
                </div>
              </>
            )}
            <hr className="hr" />
            <Field label="Internal note (not shown to the customer)">
              <textarea value={adminNote} maxLength={400} onChange={(e) => setAdminNote(e.target.value)} style={{ minHeight: 68 }} />
            </Field>
            <div className="form-actions">
              <Button variant="subtle" size="sm" loading={busy} onClick={() => void saveAdminNote()}>
                Save note
              </Button>
            </div>
          </div>

          <div className="panel">
            <h3>Timeline</h3>
            <div className="timeline">
              {order.statusHistory.map((h, i) => (
                <div key={`${h.status}-${i}`} className="step done">
                  <span className="dot" />
                  <div>
                    <strong>{title(h.status)}</strong>
                    <span>
                      {dateTime(h.at)}
                      {h.note ? ` · ${h.note}` : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="panel">
            <h3>Payment</h3>
            <dl className="kv">
              <dt>Method</dt>
              <dd>{order.payment.method.toUpperCase()}</dd>
              <dt>Status</dt>
              <dd>
                <Badge status={order.payment.status} />
              </dd>
              {order.payment.trxId && (
                <>
                  <dt>Transaction</dt>
                  <dd className="mono">{order.payment.trxId}</dd>
                </>
              )}
              {order.payment.senderPhone && (
                <>
                  <dt>Sender</dt>
                  <dd>{order.payment.senderPhone}</dd>
                </>
              )}
              {order.payment.verifiedAt && (
                <>
                  <dt>Verified</dt>
                  <dd>{dateTime(order.payment.verifiedAt)}</dd>
                </>
              )}
            </dl>
            {canPay ? (
              <div className="mt">
                <Field label="Update payment status">
                  <select value={order.payment.status} onChange={(e) => void setPaymentStatus(e.target.value)} disabled={busy}>
                    {PAYMENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {title(s.replace(/_/g, ' '))}
                      </option>
                    ))}
                  </select>
                </Field>
                <p className="muted small mt">
                  Verify the transaction in your bKash/Nagad statement before marking an order paid.
                </p>
              </div>
            ) : (
              <p className="muted small mt">Only an admin can change payment status.</p>
            )}
          </div>

          <div className="panel">
            <h3>Delivery address</h3>
            <dl className="kv">
              <dt>Name</dt>
              <dd>{order.shippingAddress.name}</dd>
              <dt>Phone</dt>
              <dd>{order.shippingAddress.phone}</dd>
              <dt>Address</dt>
              <dd>
                {order.shippingAddress.address}, {order.shippingAddress.area}, {order.shippingAddress.city},{' '}
                {order.shippingAddress.district}
                {order.shippingAddress.postcode ? ` ${order.shippingAddress.postcode}` : ''}
              </dd>
              {order.note && (
                <>
                  <dt>Customer note</dt>
                  <dd>{order.note}</dd>
                </>
              )}
            </dl>
          </div>

          {customer && (
            <div className="panel">
              <h3>Customer</h3>
              <dl className="kv">
                <dt>Name</dt>
                <dd>{customer.name}</dd>
                <dt>Email</dt>
                <dd>{customer.email}</dd>
                <dt>Phone</dt>
                <dd>{customer.phone}</dd>
                <dt>Since</dt>
                <dd>{dateShort(customer.createdAt)}</dd>
              </dl>
              <Link className="text-btn mt" to="/admin/customers">
                Open customer list →
              </Link>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* =============================================================================
 * 23. DASHBOARD — CUSTOMERS
 * ========================================================================== */

function CustomersAdminPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const debouncedQ = useDebounced(q, 350);
  const canManage = Boolean(user?.isSuperAdmin || (user?.permissions ?? []).includes('customers.manage'));

  const load = useCallback(() => {
    setLoading(true);
    const search = new URLSearchParams();
    if (debouncedQ) search.set('q', debouncedQ);
    api
      .get<{ customers: AdminCustomer[] }>(`/admin/customers?${search.toString()}`)
      .then((r) => setCustomers(r.customers))
      .catch((e: unknown) => notify(e instanceof Error ? e.message : 'Could not load customers.', 'error'))
      .finally(() => setLoading(false));
  }, [debouncedQ, notify]);

  useEffect(() => {
    load();
  }, [load]);

  async function update(c: AdminCustomer, patch: { isActive?: boolean; role?: string }) {
    setBusy(c._id);
    try {
      await api.patch(`/admin/customers/${c._id}`, patch);
      notify('Customer updated.', 'success');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update customer.', 'error');
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <AdminHeader title="Customers" subtitle="Accounts, spend and access." />
      <div className="panel">
        <div className="toolbar">
          <input placeholder="Search name, email or phone…" value={q} onChange={(e) => setQ(e.target.value)} className="grow" />
        </div>
        {loading ? (
          <Spinner />
        ) : customers.length === 0 ? (
          <Empty title="No customers yet" text="Accounts will appear here after the first sign-up." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Orders</th>
                  <th>Spent</th>
                  <th>Joined</th>
                  <th>Status</th>
                  {canManage && <th>Access</th>}
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c._id}>
                    <td>
                      <strong>{c.name}</strong>
                      <div className="muted small">{c.email}</div>
                      <div className="muted small">{c.phone}</div>
                    </td>
                    <td>{c.orderCount}</td>
                    <td>{taka(c.totalSpent)}</td>
                    <td>{dateShort(c.createdAt)}</td>
                    <td>
                      <Badge status={c.isActive ? 'active' : 'inactive'} />
                    </td>
                    {canManage && (
                      <td>
                        <div className="table-actions">
                          <select
                            value={c.role}
                            disabled={busy === c._id}
                            onChange={(e) => void update(c, { role: e.target.value })}
                            style={{ width: 'auto', padding: '5px 8px', fontSize: '.78rem' }}
                            aria-label={`Role for ${c.name}`}
                          >
                            <option value="customer">Customer</option>
                            <option value="manager">Manager</option>
                            <option value="admin">Admin</option>
                          </select>
                          <button
                            className="text-btn"
                            disabled={busy === c._id}
                            onClick={() => void update(c, { isActive: !c.isActive })}
                          >
                            {c.isActive ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/* =============================================================================
 * 24. DASHBOARD — COUPONS
 * ========================================================================== */

interface Coupon {
  _id: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minSubtotal: number;
  maxDiscount: number;
  usageLimit: number;
  usedCount: number;
  perUserLimit: number;
  startsAt: string;
  expiresAt?: string | null;
  isActive: boolean;
}

interface CouponDraft {
  id?: string;
  code: string;
  type: 'percent' | 'fixed';
  value: string;
  minSubtotal: string;
  maxDiscount: string;
  usageLimit: string;
  perUserLimit: string;
  expiresAt: string;
  isActive: boolean;
}

function CouponsAdminPage() {
  const { notify } = useToast();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<CouponDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<{ coupons: Coupon[] }>('/admin/coupons')
      .then((r) => setCoupons(r.coupons))
      .catch((e: unknown) => notify(e instanceof Error ? e.message : 'Could not load coupons.', 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError('');
    const payload = {
      code: draft.code.trim().toUpperCase(),
      type: draft.type,
      // Percentages are whole numbers, fixed discounts are money (poisha).
      value: draft.type === 'percent' ? Math.round(Number(draft.value)) : toPoisha(draft.value),
      minSubtotal: toPoisha(draft.minSubtotal || '0'),
      maxDiscount: toPoisha(draft.maxDiscount || '0'),
      usageLimit: parseInt(draft.usageLimit || '0', 10) || 0,
      perUserLimit: Math.max(1, parseInt(draft.perUserLimit || '1', 10) || 1),
      ...(draft.expiresAt ? { expiresAt: new Date(draft.expiresAt).toISOString() } : {}),
      isActive: draft.isActive,
    };
    if (payload.value <= 0) {
      setError('Value must be greater than zero.');
      setSaving(false);
      return;
    }
    try {
      if (draft.id) await api.patch(`/admin/coupons/${draft.id}`, payload);
      else await api.post('/admin/coupons', payload);
      notify(draft.id ? 'Coupon updated.' : 'Coupon created.', 'success');
      setDraft(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the coupon.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(c: Coupon) {
    if (!window.confirm(`Delete coupon ${c.code}?`)) return;
    try {
      await api.del(`/admin/coupons/${c._id}`);
      notify('Coupon deleted.', 'info');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete the coupon.', 'error');
    }
  }

  return (
    <>
      <AdminHeader
        title="Coupons"
        subtitle="Discounts are always recalculated on the server at checkout."
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setError('');
              setDraft({
                code: '',
                type: 'percent',
                value: '10',
                minSubtotal: '0',
                maxDiscount: '0',
                usageLimit: '0',
                perUserLimit: '1',
                expiresAt: '',
                isActive: true,
              });
            }}
          >
            + New coupon
          </Button>
        }
      />
      <div className="panel">
        {loading ? (
          <Spinner />
        ) : coupons.length === 0 ? (
          <Empty title="No coupons yet" text="Create a code to run your first promotion." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Discount</th>
                  <th>Min. order</th>
                  <th>Used</th>
                  <th>Expires</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {coupons.map((c) => (
                  <tr key={c._id}>
                    <td>
                      <strong className="mono">{c.code}</strong>
                    </td>
                    <td>{c.type === 'percent' ? `${c.value}%` : taka(c.value)}</td>
                    <td>{c.minSubtotal ? taka(c.minSubtotal) : '—'}</td>
                    <td>
                      {c.usedCount}
                      {c.usageLimit ? ` / ${c.usageLimit}` : ''}
                    </td>
                    <td>{c.expiresAt ? dateShort(c.expiresAt) : 'Never'}</td>
                    <td>
                      <Badge status={c.isActive ? 'active' : 'inactive'} />
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="text-btn"
                          onClick={() => {
                            setError('');
                            setDraft({
                              id: c._id,
                              code: c.code,
                              type: c.type,
                              value: c.type === 'percent' ? String(c.value) : fromPoisha(c.value),
                              minSubtotal: fromPoisha(c.minSubtotal),
                              maxDiscount: fromPoisha(c.maxDiscount),
                              usageLimit: String(c.usageLimit),
                              perUserLimit: String(c.perUserLimit),
                              expiresAt: c.expiresAt ? c.expiresAt.slice(0, 10) : '',
                              isActive: c.isActive,
                            });
                          }}
                        >
                          Edit
                        </button>
                        <button className="text-btn" style={{ color: 'var(--red)' }} onClick={() => void remove(c)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={!!draft} title={draft?.id ? 'Edit coupon' : 'New coupon'} onClose={() => setDraft(null)}>
        {draft && (
          <form className="stack" onSubmit={save}>
            {error && <div className="notice err">{error}</div>}
            <div className="form-grid">
              <Field label="Code">
                <input required minLength={3} maxLength={30} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Type">
                <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as 'percent' | 'fixed' })}>
                  <option value="percent">Percent</option>
                  <option value="fixed">Fixed amount</option>
                </select>
              </Field>
              <Field label={draft.type === 'percent' ? 'Percent off' : 'Amount off (৳)'}>
                <input required type="number" min="1" step={draft.type === 'percent' ? '1' : '0.01'} value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} />
              </Field>
              <Field label="Minimum order (৳)" hint="0 means no minimum">
                <input type="number" min="0" step="0.01" value={draft.minSubtotal} onChange={(e) => setDraft({ ...draft, minSubtotal: e.target.value })} />
              </Field>
              <Field label="Max discount (৳)" hint="0 means no cap">
                <input type="number" min="0" step="0.01" value={draft.maxDiscount} onChange={(e) => setDraft({ ...draft, maxDiscount: e.target.value })} />
              </Field>
              <Field label="Total uses" hint="0 means unlimited">
                <input type="number" min="0" value={draft.usageLimit} onChange={(e) => setDraft({ ...draft, usageLimit: e.target.value })} />
              </Field>
              <Field label="Uses per customer">
                <input type="number" min="1" max="100" value={draft.perUserLimit} onChange={(e) => setDraft({ ...draft, perUserLimit: e.target.value })} />
              </Field>
              <Field label="Expires">
                <input type="date" value={draft.expiresAt} onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })} />
              </Field>
              <label className="checkbox full">
                <input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
                Active
              </label>
            </div>
            <div className="form-actions">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                Save coupon
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

/* =============================================================================
 * 25. DASHBOARD — REVIEWS
 * ========================================================================== */

interface AdminReview {
  _id: string;
  name: string;
  rating: number;
  title: string;
  body: string;
  status: 'pending' | 'approved' | 'rejected';
  adminReadAt?: string | null;
  createdAt: string;
  product?: { name: string; slug: string } | null;
}

function ReviewsAdminPage() {
  const { notify } = useToast();
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [status, setStatus] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const search = status ? `?status=${status}` : '';
    api
      .get<{ reviews: AdminReview[] }>(`/admin/reviews${search}`)
      .then((r) => setReviews(r.reviews))
      .catch((e: unknown) => notify(e instanceof Error ? e.message : 'Could not load reviews.', 'error'))
      .finally(() => setLoading(false));
  }, [status, notify]);

  useEffect(() => {
    load();
  }, [load]);

  async function moderate(id: string, next: 'approved' | 'rejected' | 'pending') {
    setBusy(id);
    try {
      await api.patch(`/admin/reviews/${id}`, { status: next });
      notify(`Review ${next}.`, 'success');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update review.', 'error');
    } finally {
      setBusy('');
    }
  }

  async function remove(id: string) {
    if (!window.confirm('Delete this review permanently?')) return;
    try {
      await api.del(`/admin/reviews/${id}`);
      notify('Review deleted.', 'info');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete review.', 'error');
    }
  }

  async function markAllRead() {
    try {
      await api.post('/admin/reviews/read-all', {});
      pingUnread();
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not mark reviews read.', 'error');
    }
  }

  async function markRead(id: string) {
    try {
      await api.post(`/admin/reviews/${id}/read`, {});
      pingUnread();
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not mark the review read.', 'error');
    }
  }

  return (
    <>
      <AdminHeader
        title="Reviews"
        subtitle="Only approved reviews are visible on product pages."
        actions={
          <Button type="button" variant="subtle" size="sm" onClick={() => void markAllRead()}>
            Mark all read
          </Button>
        }
      />
      <div className="panel">
        <div className="toolbar">
          <div className="chips">
            {['pending', 'approved', 'rejected', ''].map((s) => (
              <button key={s || 'all'} className={cx('chip', status === s && 'on')} onClick={() => setStatus(s)}>
                {s ? title(s) : 'All'}
              </button>
            ))}
          </div>
        </div>
        {loading ? (
          <Spinner />
        ) : reviews.length === 0 ? (
          <Empty title="No reviews here" text="Reviews land here for moderation after a delivered order." />
        ) : (
          <div className="stack">
            {reviews.map((r) => (
              <div key={r._id} className="order-card">
                <div className="order-card-head">
                  <div>
                    <strong>{r.product?.name ?? 'Product removed'}</strong>
                    <div className="muted small">
                      {r.name} · {dateShort(r.createdAt)}
                    </div>
                  </div>
                  <div className="row">
                    <Stars rating={r.rating} />
                    <Badge status={r.status} />
                  </div>
                </div>
                {r.title && <strong className="small">{r.title}</strong>}
                <p className="small" style={{ margin: 0 }}>{r.body}</p>
                <div className="row">
                  {r.status !== 'approved' && (
                    <Button size="sm" variant="primary" loading={busy === r._id} onClick={() => void moderate(r._id, 'approved')}>
                      Approve
                    </Button>
                  )}
                  {r.status !== 'rejected' && (
                    <Button size="sm" variant="danger" loading={busy === r._id} onClick={() => void moderate(r._id, 'rejected')}>
                      Reject
                    </Button>
                  )}
                  {!r.adminReadAt && (
                    <Button size="sm" variant="subtle" onClick={() => void markRead(r._id)}>
                      Mark read
                    </Button>
                  )}
                  <button className="text-btn" onClick={() => void remove(r._id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/* =============================================================================
 * 26. DASHBOARD — MESSAGES
 * ========================================================================== */

interface AdminMessage {
  _id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

function MessagesAdminPage() {
  const { notify } = useToast();
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<{ messages: AdminMessage[] }>('/admin/messages')
      .then((r) => setMessages(r.messages))
      .catch((e: unknown) => notify(e instanceof Error ? e.message : 'Could not load messages.', 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  async function markAllRead() {
    try {
      await api.post('/admin/messages/read-all', {});
      pingUnread();
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not mark messages read.', 'error');
    }
  }

  async function toggle(m: AdminMessage) {
    try {
      await api.patch(`/admin/messages/${m._id}`, { isRead: !m.isRead });
      pingUnread();
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update the message.', 'error');
    }
  }

  return (
    <>
      <AdminHeader
        title="Messages"
        subtitle="Enquiries from the contact form."
        actions={
          <Button type="button" variant="subtle" size="sm" onClick={() => void markAllRead()}>
            Mark all read
          </Button>
        }
      />
      <div className="panel">
        {loading ? (
          <Spinner />
        ) : messages.length === 0 ? (
          <Empty title="No messages" text="Contact form submissions will show up here." />
        ) : (
          <div className="stack">
            {messages.map((m) => (
              <div key={m._id} className="order-card" style={{ borderLeft: m.isRead ? '1px solid var(--line)' : '3px solid var(--accent)' }}>
                <div className="order-card-head">
                  <div>
                    <strong>{m.subject || 'General enquiry'}</strong>
                    <div className="muted small">
                      {m.name} · {m.email}
                      {m.phone ? ` · ${m.phone}` : ''} · {dateTime(m.createdAt)}
                    </div>
                  </div>
                  <div className="row">
                    <Badge status={m.isRead ? 'active' : 'pending'} />
                    <button className="text-btn" onClick={() => void toggle(m)}>
                      Mark {m.isRead ? 'unread' : 'read'}
                    </button>
                  </div>
                </div>
                <p className="small" style={{ margin: 0, whiteSpace: 'pre-line' }}>{m.message}</p>
                <a className="text-btn" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject || 'Your enquiry'}`)}`}>
                  Reply by email →
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/* =============================================================================
 * 27. DASHBOARD — SETTINGS
 * ========================================================================== */

function SettingsAdminPage() {
  const { notify } = useToast();
  const [form, setForm] = useState<Settings | null>(null);
  const [zones, setZones] = useState<{ district: string; charge: string }[]>([]);
  // Taka values are kept as strings so typing stays predictable; they are
  // converted to poisha once, on save.
  const [ship, setShip] = useState({ free: '0', def: '0' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const coverFileRef = useRef<HTMLInputElement>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverUrl, setCoverUrl] = useState('');
  const [slideBusy, setSlideBusy] = useState<number | null>(null);
  const [navCategoryOptions, setNavCategoryOptions] = useState<{ name: string; slug: string }[]>([]);

  useEffect(() => {
    api
      .get<{ settings: Settings }>('/admin/settings')
      .then((r) => {
        setForm(r.settings);
        setZones(r.settings.shippingZones.map((z) => ({ district: z.district, charge: fromPoisha(z.charge) })));
        setShip({ free: fromPoisha(r.settings.freeShippingThreshold), def: fromPoisha(r.settings.defaultShippingCharge) });
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load settings.'))
      .finally(() => setLoading(false));
    api
      .get<{ categories: { name: string; slug: string }[] }>('/admin/categories')
      .then((r) => setNavCategoryOptions(r.categories))
      .catch(() => undefined);
  }, []);

  if (loading) return <Spinner label="Loading settings…" />;
  if (!form) return <div className="notice err">{error || 'Settings unavailable.'}</div>;

  function set<K extends keyof Settings>(key: K, value: Settings[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f));
  }

  /** Upload a file from this computer: browser shrinks it, API stores the bytes. */
  async function uploadCoverFile(file: File) {
    setCoverBusy(true);
    try {
      const blob = await shrinkImage(file);
      const token = await csrfToken();
      const res = await fetch(apiUrl('/admin/support-cover'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': blob.type || 'image/jpeg', 'x-csrf-token': token },
        body: blob,
      });
      const data = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !data?.url) throw new Error(data?.error ?? 'Could not upload that image.');
      set('supportCover', data.url);
      notify('Cover saved — it is now served from your own API.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not upload that image.', 'error');
    } finally {
      setCoverBusy(false);
    }
  }

  /** Paste any public image link: the server downloads it once and hosts it. */
  async function importCoverLink() {
    const url = coverUrl.trim();
    if (!url) return;
    setCoverBusy(true);
    try {
      const r = await api.post<{ url: string }>('/admin/support-cover/url', { url });
      set('supportCover', r.url);
      setCoverUrl('');
      notify('Image downloaded and stored on your server.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not download that image.', 'error');
    } finally {
      setCoverBusy(false);
    }
  }

  async function removeCover() {
    setCoverBusy(true);
    try {
      await api.del('/admin/support-cover');
      set('supportCover', '');
      notify('Cover removed.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove the cover.', 'error');
    } finally {
      setCoverBusy(false);
    }
  }

  function updateSlide(index: number, patch: Partial<HeroSlide>) {
    set(
      'heroSlides',
      (form?.heroSlides ?? []).map((slide, i) => (i === index ? { ...slide, ...patch } : slide))
    );
  }

  function addSlide() {
    set('heroSlides', [
      ...(form?.heroSlides ?? []),
      { image: '', color: '#123B2A', eyebrow: form?.tagline ?? '', eyebrowBn: '', title: '', titleBn: '', subtitle: '', subtitleBn: '' },
    ]);
  }

  function moveSlide(index: number, direction: -1 | 1) {
    const slides = [...(form?.heroSlides ?? [])];
    const target = index + direction;
    const current = slides[index];
    const swapWith = slides[target];
    if (!current || !swapWith) return;
    slides[index] = swapWith;
    slides[target] = current;
    set('heroSlides', slides);
  }

  function removeSlide(index: number) {
    set('heroSlides', (form?.heroSlides ?? []).filter((_, i) => i !== index));
  }

  /** Upload one slider picture; the API keeps the bytes and returns a URL. */
  async function uploadSlideFile(index: number, file: File) {
    setSlideBusy(index);
    try {
      const url = await uploadImageFile(file, 2200);
      updateSlide(index, { image: url });
      notify(`Slide ${index + 1} picture uploaded. Save settings to publish it.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not upload that picture.', 'error');
    } finally {
      setSlideBusy(null);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError('');
    try {
      await api.put('/admin/settings', {
        storeName: form.storeName,
        tagline: form.tagline,
        taglineBn: form.taglineBn ?? '',
        announcement: form.announcement,
        announcementBn: form.announcementBn ?? '',
        phone: form.phone,
        email: form.email,
        address: form.address,
        addressBn: form.addressBn ?? '',
        facebook: form.facebook,
        instagram: form.instagram,
        whatsapp: form.whatsapp,
        freeShippingThreshold: toPoisha(ship.free),
        codEnabled: form.codEnabled,
        walletEnabled: form.walletEnabled,
        bkashNumber: form.bkashNumber,
        nagadNumber: form.nagadNumber,
        rocketNumber: form.rocketNumber,
        defaultShippingCharge: toPoisha(ship.def),
        returnPolicy: form.returnPolicy,
        returnPolicyBn: form.returnPolicyBn ?? '',
        supportWhatsapp: form.supportWhatsapp,
        supportMessenger: form.supportMessenger,
        supportEmail: form.supportEmail,
        navCategorySlugs: (form.navCategorySlugs ?? []).filter(Boolean),
        loyaltyEnabled: form.loyaltyEnabled,
        pointsEarnPerHundred: form.pointsEarnPerHundred,
        pointsPerTaka: form.pointsPerTaka,
        heroSlides: (form.heroSlides ?? [])
          .filter((slide) => slide.image.trim())
          .map((slide) => ({
            image: slide.image.trim(),
            color: /^#[0-9a-fA-F]{3,8}$/.test(slide.color.trim()) ? slide.color.trim() : '#123B2A',
            eyebrow: slide.eyebrow.trim(),
            eyebrowBn: (slide.eyebrowBn ?? '').trim(),
            title: slide.title.trim(),
            titleBn: (slide.titleBn ?? '').trim(),
            subtitle: slide.subtitle.trim(),
            subtitleBn: (slide.subtitleBn ?? '').trim(),
          })),
        shippingZones: zones
          .filter((z) => z.district.trim())
          .map((z) => ({ district: z.district.trim(), charge: toPoisha(z.charge) })),
      });
      notify('Store settings saved. Refresh the storefront to see the branding change.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AdminHeader title="Store settings" subtitle="Branding, contact details, delivery fees and payment switches." />
      <form className="stack" onSubmit={save}>
        {error && <div className="notice err">{error}</div>}
        <div className="panel">
          <h3>Brand</h3>
          <div className="form-grid">
            <Field label="Store name">
              <input required minLength={2} maxLength={80} value={form.storeName} onChange={(e) => set('storeName', e.target.value)} />
            </Field>
            <Field label="Tagline">
              <input maxLength={160} value={form.tagline} onChange={(e) => set('tagline', e.target.value)} />
            </Field>
            <Field label="Tagline (Bangla)" hint="Shown when the shopper picks Bangla. Leave blank to use the English tagline.">
              <input maxLength={160} value={form.taglineBn ?? ''} onChange={(e) => set('taglineBn', e.target.value)} />
            </Field>
            <Field label="Announcement bar" className="full" hint="Leave empty to hide the black bar at the top.">
              <input maxLength={200} value={form.announcement} onChange={(e) => set('announcement', e.target.value)} />
            </Field>
            <Field label="Announcement bar (Bangla)" className="full" hint="Shown when the shopper picks Bangla. Leave blank to use the English text.">
              <input maxLength={200} value={form.announcementBn ?? ''} onChange={(e) => set('announcementBn', e.target.value)} />
            </Field>
          </div>
        </div>

        <div className="panel">
          <h3>Navigation links</h3>
          <p className="muted small">
            The storefront header always shows Home and All Products. Pick up to two categories for the remaining links.
          </p>
          <div className="form-grid">
            {[0, 1].map((slot) => {
              const chosen = form.navCategorySlugs ?? [];
              return (
                <Field key={slot} label={`Nav link ${slot + 1}`}>
                  <select
                    value={chosen[slot] ?? ''}
                    onChange={(e) => {
                      const next = [chosen[0] ?? '', chosen[1] ?? ''];
                      next[slot] = e.target.value;
                      set('navCategorySlugs', next);
                    }}
                  >
                    <option value="">— None —</option>
                    {navCategoryOptions.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
              );
            })}
          </div>
        </div>

        <div className="panel">
          <h3>Loyalty points</h3>
          <p className="muted small">
            Shoppers earn points on every delivered order, whether it was paid by bKash, Nagad, Rocket or cash on
            delivery. Points can be spent only at checkout, in whole taka, and the balance leaves their account as soon
            as the order is placed.
          </p>
          <div className="form-grid">
            <div className="row full" style={{ gap: 18 }}>
              <label className="checkbox">
                <input type="checkbox" checked={form.loyaltyEnabled} onChange={(e) => set('loyaltyEnabled', e.target.checked)} />
                Points programme enabled
              </label>
            </div>
            <Field label="Points per ৳100 spent" hint="1 = one point for every ৳100 of a delivered order.">
              <input
                type="number"
                min="0"
                step="1"
                value={form.pointsEarnPerHundred}
                onChange={(e) => set('pointsEarnPerHundred', Number(e.target.value))}
              />
            </Field>
            <Field label="Points needed for ৳1" hint="10 = 10 points are worth ৳1 at checkout.">
              <input
                type="number"
                min="1"
                step="1"
                value={form.pointsPerTaka}
                onChange={(e) => set('pointsPerTaka', Number(e.target.value))}
              />
            </Field>
          </div>
        </div>

        <div className="panel">
          <h3>Contact</h3>
          <div className="form-grid">
            <Field label="Phone">
              <input maxLength={30} value={form.phone} onChange={(e) => set('phone', e.target.value)} />
            </Field>
            <Field label="Email">
              <input maxLength={120} value={form.email} onChange={(e) => set('email', e.target.value)} />
            </Field>
            <Field label="Address" className="full">
              <input maxLength={200} value={form.address} onChange={(e) => set('address', e.target.value)} />
            </Field>
            <Field label="Address (Bangla)" className="full" hint="Shown when the shopper picks Bangla. Leave blank to use the English address.">
              <input maxLength={200} value={form.addressBn ?? ''} onChange={(e) => set('addressBn', e.target.value)} />
            </Field>
            <Field label="Facebook URL">
              <input maxLength={200} value={form.facebook} onChange={(e) => set('facebook', e.target.value)} />
            </Field>
            <Field label="Instagram URL">
              <input maxLength={200} value={form.instagram} onChange={(e) => set('instagram', e.target.value)} />
            </Field>
            <Field label="WhatsApp number">
              <input maxLength={200} value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} />
            </Field>
          </div>
        </div>

        <div className="panel">
          <h3>Delivery &amp; payment</h3>
          <div className="form-grid">
            <Field label="Free delivery over (৳)" hint="0 disables free-delivery threshold">
              <input
                type="number"
                min="0"
                step="1"
                value={ship.free}
                onChange={(e) => setShip((s) => ({ ...s, free: e.target.value }))}
              />
            </Field>
            <Field label="Default delivery charge (৳)">
              <input
                type="number"
                min="0"
                step="1"
                value={ship.def}
                onChange={(e) => setShip((s) => ({ ...s, def: e.target.value }))}
              />
            </Field>
            <Field label="bKash number">
              <input maxLength={30} value={form.bkashNumber} onChange={(e) => set('bkashNumber', e.target.value)} />
            </Field>
            <Field label="Nagad number">
              <input maxLength={30} value={form.nagadNumber} onChange={(e) => set('nagadNumber', e.target.value)} />
            </Field>
            <Field label="Rocket number">
              <input maxLength={30} value={form.rocketNumber} onChange={(e) => set('rocketNumber', e.target.value)} />
            </Field>
            <div className="row" style={{ alignSelf: 'end', gap: 18, paddingBottom: 8 }}>
              <label className="checkbox">
                <input type="checkbox" checked={form.codEnabled} onChange={(e) => set('codEnabled', e.target.checked)} />
                Cash on delivery
              </label>
              <label className="checkbox">
                <input type="checkbox" checked={form.walletEnabled} onChange={(e) => set('walletEnabled', e.target.checked)} />
                Mobile wallets
              </label>
            </div>
            <Field label="Return policy" className="full">
              <textarea maxLength={500} value={form.returnPolicy} onChange={(e) => set('returnPolicy', e.target.value)} style={{ minHeight: 64 }} />
            </Field>
            <Field label="Return policy (Bangla)" className="full" hint="Shown when the shopper picks Bangla. Leave blank to use the English text.">
              <textarea maxLength={500} value={form.returnPolicyBn ?? ''} onChange={(e) => set('returnPolicyBn', e.target.value)} style={{ minHeight: 64 }} />
            </Field>
          </div>

          <div className="panel-head mt">
            <h3>District delivery charges</h3>
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={() => setZones((z) => [...z, { district: '', charge: '' }])}
            >
              + Add district
            </Button>
          </div>
          {zones.length === 0 && <p className="muted small">No zones — every district uses the default charge.</p>}
          {zones.map((z, i) => (
            <div key={i} className="zone-row">
              <Field label="District">
                <input
                  value={z.district}
                  onChange={(e) => setZones((cur) => cur.map((x, idx) => (idx === i ? { ...x, district: e.target.value } : x)))}
                />
              </Field>
              <Field label="Charge (৳)">
                <input
                  type="number"
                  min="0"
                  value={z.charge}
                  onChange={(e) => setZones((cur) => cur.map((x, idx) => (idx === i ? { ...x, charge: e.target.value } : x)))}
                />
              </Field>
              <button type="button" className="icon-btn" onClick={() => setZones((cur) => cur.filter((_, idx) => idx !== i))} aria-label="Remove zone">
                ✕
              </button>
            </div>
          ))}
        </div>

        <div className="panel">
          <h3>Support center</h3>
          <p className="muted small">
            Powers the floating help button on the storefront. Leave a channel blank to hide that option.
          </p>
          <div className="form-grid">
            <Field label="WhatsApp number or link">
              <input
                maxLength={200}
                placeholder="+8801700000000"
                value={form.supportWhatsapp}
                onChange={(e) => set('supportWhatsapp', e.target.value)}
              />
            </Field>
            <Field label="Facebook Messenger" hint="m.me/yourpage or a full https:// link">
              <input
                maxLength={200}
                placeholder="https://m.me/nivora"
                value={form.supportMessenger}
                onChange={(e) => set('supportMessenger', e.target.value)}
              />
            </Field>
            <Field label="Support email" className="full" hint="Falls back to the contact email above when empty.">
              <input
                maxLength={120}
                value={form.supportEmail}
                onChange={(e) => set('supportEmail', e.target.value)}
              />
            </Field>
          </div>

          <div className="panel-head mt">
            <h3>Support card picture</h3>
          </div>
          <p className="muted small">
            Shown at the top of the floating support card. The homepage hero uses the slider below; this picture is
            only the fallback when the slider has no slides.
          </p>
          {form.supportCover ? (
            <div className="cover-preview">
              <img src={assetUrl(form.supportCover)} alt="Support center cover" />
              <Button type="button" variant="danger" size="sm" loading={coverBusy} onClick={() => void removeCover()}>
                Remove
              </Button>
            </div>
          ) : (
            <p className="muted small">No cover yet — the hero falls back to a featured product photo.</p>
          )}
          <div className="row mt">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ cursor: coverBusy ? 'progress' : 'pointer' }}
              disabled={coverBusy}
              onClick={() => coverFileRef.current?.click()}
            >
              {coverBusy ? 'Working…' : 'Upload from this computer'}
            </button>
            <input
              ref={coverFileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              disabled={coverBusy}
              style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void uploadCoverFile(file);
              }}
            />
            <input
              placeholder="https://example.com/banner.jpg"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              style={{ flex: '1 1 240px' }}
            />
            <Button
              type="button"
              variant="subtle"
              size="sm"
              disabled={!coverUrl.trim() || coverBusy}
              onClick={() => void importCoverLink()}
            >
              Use this link
            </Button>
          </div>
          <p className="field-hint mt">
            Either route stores the picture on your own API (/api/support-cover) — nothing is hotlinked from another host.
          </p>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>Homepage hero slider</h3>
            <Button type="button" variant="outline" size="sm" onClick={addSlide}>
              + Add slide
            </Button>
          </div>
          <p className="muted small">
            Each picture becomes one slide, shown in this order and changed automatically every 15 seconds. Pick the
            picture's main colour — the hero headline, buttons and badges take that colour while the slide is showing.
          </p>

          {!(form.heroSlides ?? []).length ? (
            <div className="notice mt">No slides yet — the storefront shows the default banner.</div>
          ) : (
            <div className="slide-list mt">
              {(form.heroSlides ?? []).map((slide, index) => (
                <div className="slide-editor" key={index}>
                  <div className="slide-editor-head">
                    <span className="slide-number">#{index + 1}</span>
                    <strong>{slide.title.trim() || 'Untitled slide'}</strong>
                    <div className="slide-tools">
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => moveSlide(index, -1)}
                        disabled={index === 0}
                        aria-label={`Move slide ${index + 1} up`}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => moveSlide(index, 1)}
                        disabled={index === (form.heroSlides ?? []).length - 1}
                        aria-label={`Move slide ${index + 1} down`}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        onClick={() => removeSlide(index)}
                        aria-label={`Delete slide ${index + 1}`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  <div className="slide-editor-body">
                    <div className="slide-thumb">
                      {slide.image ? (
                        <img src={assetUrl(slide.image)} alt={`Slide ${index + 1}`} />
                      ) : (
                        <span>No picture</span>
                      )}
                      <label className="btn btn-outline btn-sm slide-upload">
                        {slideBusy === index ? 'Uploading…' : slide.image ? 'Replace picture' : 'Upload picture'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) void uploadSlideFile(index, file);
                          }}
                        />
                      </label>
                    </div>

                    <div className="slide-fields">
                      <Field label="Eyebrow" hint="Small line above the headline.">
                        <input
                          maxLength={60}
                          placeholder="Readymade & Unstitched"
                          value={slide.eyebrow}
                          onChange={(e) => updateSlide(index, { eyebrow: e.target.value })}
                        />
                      </Field>
                      <Field label="Eyebrow (Bangla)" hint="Shown when the shopper picks Bangla. Leave blank to use the English line.">
                        <input
                          maxLength={60}
                          value={slide.eyebrowBn ?? ''}
                          onChange={(e) => updateSlide(index, { eyebrowBn: e.target.value })}
                        />
                      </Field>
                      <Field label="Headline">
                        <input
                          maxLength={160}
                          placeholder="Step into Timeless Elegance"
                          value={slide.title}
                          onChange={(e) => updateSlide(index, { title: e.target.value })}
                        />
                      </Field>
                      <Field label="Headline (Bangla)" hint="Shown when the shopper picks Bangla. Leave blank to use the English headline.">
                        <input
                          maxLength={160}
                          value={slide.titleBn ?? ''}
                          onChange={(e) => updateSlide(index, { titleBn: e.target.value })}
                        />
                      </Field>
                      <Field label="Sub-text (Bangla)" className="full" hint="Shown when the shopper picks Bangla. Leave blank to use the English text.">
                        <input
                          maxLength={300}
                          value={slide.subtitleBn ?? ''}
                          onChange={(e) => updateSlide(index, { subtitleBn: e.target.value })}
                        />
                      </Field>
                      <Field label="Sub-text" className="full">
                        <input
                          maxLength={300}
                          placeholder="Discover our exclusive collection of premium women's fashion."
                          value={slide.subtitle}
                          onChange={(e) => updateSlide(index, { subtitle: e.target.value })}
                        />
                      </Field>
                      <Field label="Main colour" hint="Hero text and buttons use this colour.">
                        <div className="color-field">
                          <input
                            type="color"
                            value={/^#[0-9a-fA-F]{6}$/.test(slide.color) ? slide.color : '#123B2A'}
                            onChange={(e) => updateSlide(index, { color: e.target.value })}
                            aria-label={`Slide ${index + 1} colour`}
                          />
                          <input
                            value={slide.color}
                            maxLength={20}
                            onChange={(e) => updateSlide(index, { color: e.target.value })}
                            placeholder="#123B2A"
                          />
                        </div>
                      </Field>
                      <Field label="Picture number" hint="Order is set with the ↑ ↓ buttons.">
                        <input value={`${index + 1} of ${(form.heroSlides ?? []).length}`} readOnly />
                      </Field>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="field-hint mt">
            Publish the slider by saving settings at the bottom of this page.
          </p>
        </div>

        <div className="form-actions">
          <Button type="submit" variant="primary" loading={saving}>
            Save settings
          </Button>
        </div>
      </form>
    </>
  );
}

/* =============================================================================
 * 28. DASHBOARD — AUDIT LOG
 * ========================================================================== */

interface AuditEntry {
  _id: string;
  action: string;
  actorEmail: string;
  targetType: string;
  targetId: string;
  ip: string;
  at: string;
  meta?: Record<string, unknown>;
}

function AuditAdminPage() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const debouncedQ = useDebounced(q, 350);

  const load = useCallback(() => {
    setLoading(true);
    const search = new URLSearchParams();
    if (debouncedQ) search.set('q', debouncedQ);
    if (action) search.set('action', action);
    api
      .get<{ logs: AuditEntry[] }>(`/admin/audit?${search.toString()}`)
      .then((r) => {
        setLogs(r.logs);
        setError('');
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the activity log.'))
      .finally(() => setLoading(false));
  }, [debouncedQ, action]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <AdminHeader title="Activity log" subtitle="Who did what, when — every sensitive action, newest first." />
      <div className="panel">
        <div className="toolbar">
          <input
            placeholder="Search action, admin email or target…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="grow"
          />
          <select value={action} onChange={(e) => setAction(e.target.value)} style={{ width: 'auto' }}>
            <option value="">All actions</option>
            <option value="admin.">Admin accounts</option>
            <option value="role.">Roles</option>
            <option value="auth.">Sign-ins</option>
            <option value="order.">Orders</option>
            <option value="product.">Products</option>
            <option value="customer.">Customers</option>
            <option value="settings.">Settings</option>
            <option value="coupon.">Coupons</option>
          </select>
        </div>
        {loading ? (
          <Spinner />
        ) : error ? (
          <div className="notice err">{error}</div>
        ) : logs.length === 0 ? (
          <Empty title="No activity yet" text="Orders, product edits and settings changes are recorded here." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Target</th>
                  <th>Meta</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l._id}>
                    <td className="small">{dateTime(l.at)}</td>
                    <td>
                      <span className="mono">{l.action}</span>
                    </td>
                    <td className="small">{l.actorEmail || '—'}</td>
                    <td className="small">
                      {l.targetType}
                      {l.targetId ? `: ${l.targetId.slice(-6)}` : ''}
                    </td>
                    <td className="mono small" style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {l.meta && Object.keys(l.meta).length ? JSON.stringify(l.meta) : '—'}
                    </td>
                    <td className="mono small">{l.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}


/* =============================================================================
 * 29. DASHBOARD — TEAM (ADMINS), ROLES AND RBAC
 * -----------------------------------------------------------------------------
 * The main admin creates admins, picks a role template, fine-tunes individual
 * permissions, resets passwords, suspends or deletes accounts. The API checks
 * the same permission keys, so these screens only shape the UI.
 * ========================================================================== */

interface PermissionDef {
  key: string;
  group: string;
  label: string;
}

interface AdminRoleTpl {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem: boolean;
}

interface StaffAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  isActive: boolean;
  isSuperAdmin: boolean;
  permissions: string[];
  adminRole: { id: string; name: string } | null;
  suspendedReason: string;
  suspendedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string | null;
}

function PermissionGrid({
  permissions,
  value,
  onChange,
}: {
  permissions: PermissionDef[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, PermissionDef[]>();
    for (const p of permissions) {
      const list = map.get(p.group) ?? [];
      list.push(p);
      map.set(p.group, list);
    }
    return [...map.entries()];
  }, [permissions]);

  function toggle(key: string) {
    onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  }

  return (
    <div className="perm-groups">
      {groups.map(([group, items]) => {
        const keys = items.map((i) => i.key);
        const allOn = keys.every((k) => value.includes(k));
        return (
          <div key={group} className="perm-group">
            <div className="perm-group-head">
              <strong>{group}</strong>
              <button
                type="button"
                className="text-btn"
                onClick={() =>
                  onChange(
                    allOn
                      ? value.filter((k) => !keys.includes(k))
                      : [...new Set([...value, ...keys])]
                  )
                }
              >
                {allOn ? 'Clear all' : 'Select all'}
              </button>
            </div>
            {items.map((p) => (
              <label key={p.key} className="perm-item">
                <input type="checkbox" checked={value.includes(p.key)} onChange={() => toggle(p.key)} />
                <span>
                  {p.label}
                  <small className="mono perm-key">{p.key}</small>
                </span>
              </label>
            ))}
          </div>
        );
      })}
    </div>
  );
}

interface AdminDraft {
  id?: string;
  name: string;
  email: string;
  phone: string;
  password: string;
  roleId: string;
  permissions: string[];
  isActive: boolean;
}

const newAdminDraft = (): AdminDraft => ({
  name: '',
  email: '',
  phone: '',
  password: '',
  roleId: '',
  permissions: [],
  isActive: true,
});

function AdminsAdminPage() {
  const { user } = useAuth();
  const { has } = usePermissions();
  const { notify } = useToast();
  const [admins, setAdmins] = useState<StaffAccount[]>([]);
  const [roles, setRoles] = useState<AdminRoleTpl[]>([]);
  const [catalog, setCatalog] = useState<PermissionDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<AdminDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState('');
  const canManage = has('admins.manage');

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get<{ admins: StaffAccount[] }>('/admin/admins'),
      api.get<{ roles: AdminRoleTpl[] }>('/admin/roles'),
      api.get<{ permissions: PermissionDef[] }>('/admin/permissions'),
    ])
      .then(([a, r, p]) => {
        setAdmins(a.admins);
        setRoles(r.roles);
        setCatalog(p.permissions);
      })
      .catch((e: unknown) => notify(e instanceof Error ? e.message : 'Could not load admin accounts.', 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return admins;
    return admins.filter(
      (a) =>
        a.name.toLowerCase().includes(needle) ||
        a.email.toLowerCase().includes(needle) ||
        (a.adminRole?.name ?? '').toLowerCase().includes(needle)
    );
  }, [admins, q]);

  function edit(a: StaffAccount) {
    setFormError('');
    setDraft({
      id: a.id,
      name: a.name,
      email: a.email,
      phone: a.phone ?? '',
      password: '',
      roleId: a.adminRole?.id ?? '',
      permissions: [...a.permissions],
      isActive: a.isActive,
    });
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    setFormError('');
    try {
      if (draft.id) {
        await api.patch(`/admin/admins/${draft.id}`, {
          name: draft.name,
          email: draft.email,
          phone: draft.phone,
          roleId: draft.roleId || null,
          permissions: draft.permissions,
          isActive: draft.isActive,
        });
      } else {
        await api.post('/admin/admins', {
          name: draft.name,
          email: draft.email,
          phone: draft.phone,
          password: draft.password,
          roleId: draft.roleId || null,
          permissions: draft.permissions,
        });
      }
      notify(draft.id ? 'Admin account updated.' : 'Admin account created.', 'success');
      setDraft(null);
      load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save this admin.');
    } finally {
      setSaving(false);
    }
  }

  async function run(a: StaffAccount, action: string, body?: unknown) {
    setBusy(a.id);
    try {
      await api.post(`/admin/admins/${a.id}/${action}`, body);
      notify('Admin account updated.', 'success');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not update this admin.', 'error');
    } finally {
      setBusy('');
    }
  }

  async function suspend(a: StaffAccount) {
    const reason = window.prompt(`Suspend ${a.name}? Their sessions end immediately.\n\nOptional reason:`);
    if (reason === null) return;
    await run(a, 'suspend', { reason });
  }

  async function resetPassword(a: StaffAccount) {
    const password = window.prompt(`New password for ${a.name} (at least 10 characters, letters and numbers):`);
    if (!password) return;
    await run(a, 'password', { password });
  }

  async function remove(a: StaffAccount) {
    if (!window.confirm(`Delete ${a.name} (${a.email})? Their access and sessions are removed permanently.`)) return;
    setBusy(a.id);
    try {
      await api.del(`/admin/admins/${a.id}`);
      notify('Admin account deleted.', 'success');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete this admin.', 'error');
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <AdminHeader
        title="Admins"
        subtitle="Who can sign in to this dashboard, and exactly what they may do."
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setFormError('');
                setDraft(newAdminDraft());
              }}
            >
              New admin
            </Button>
          ) : undefined
        }
      />
      <div className="panel">
        <div className="toolbar">
          <input
            placeholder="Search name, email or role…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="grow"
          />
        </div>
        {loading ? (
          <Spinner />
        ) : visible.length === 0 ? (
          <Empty title="No admin accounts" text="Create a teammate and give them only the access they need." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Admin</th>
                  <th>Role</th>
                  <th>Permissions</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((a) => {
                  const isSelf = a.id === user?.id;
                  const locked = !canManage || a.isSuperAdmin || isSelf;
                  return (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.name}</strong>
                        {a.isSuperAdmin && <span className="pill pill-main">Main admin</span>}
                        {isSelf && !a.isSuperAdmin && <span className="pill">You</span>}
                        <div className="muted small">{a.email}</div>
                        {a.phone && <div className="muted small">{a.phone}</div>}
                      </td>
                      <td className="small">
                        {a.isSuperAdmin ? 'Full system control' : (a.adminRole?.name ?? 'Custom permissions')}
                      </td>
                      <td>
                        <span className="pill">{a.isSuperAdmin ? 'All' : `${a.permissions.length} granted`}</span>
                      </td>
                      <td>
                        <Badge status={a.isActive ? 'active' : 'inactive'} />
                        {!a.isActive && a.suspendedReason && (
                          <div className="muted small">{a.suspendedReason}</div>
                        )}
                      </td>
                      <td className="small">{a.lastLoginAt ? dateShort(a.lastLoginAt) : 'Never'}</td>
                      <td>
                        <div className="table-actions">
                          <button className="text-btn" disabled={locked || busy === a.id} onClick={() => edit(a)}>
                            Edit
                          </button>
                          {a.isActive ? (
                            <button className="text-btn" disabled={locked || busy === a.id} onClick={() => void suspend(a)}>
                              Suspend
                            </button>
                          ) : (
                            <button
                              className="text-btn"
                              disabled={locked || busy === a.id}
                              onClick={() => void run(a, 'activate')}
                            >
                              Activate
                            </button>
                          )}
                          <button
                            className="text-btn"
                            disabled={locked || busy === a.id}
                            onClick={() => void resetPassword(a)}
                          >
                            Reset password
                          </button>
                          <button className="text-btn danger" disabled={locked || busy === a.id} onClick={() => void remove(a)}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={!!draft}
        wide
        title={draft?.id ? 'Edit admin' : 'New admin account'}
        onClose={() => setDraft(null)}
      >
        {draft && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {formError && <div className="alert alert-error">{formError}</div>}
            <div className="grid-2">
              <Field label="Full name">
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
              </Field>
              <Field label="Email">
                <input
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  required
                />
              </Field>
              <Field label="Phone" hint="Optional.">
                <input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
              </Field>
              {!draft.id && (
                <Field label="Temporary password" hint="At least 10 characters with a letter and a number.">
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={draft.password}
                    onChange={(e) => setDraft({ ...draft, password: e.target.value })}
                    required
                  />
                </Field>
              )}
              <Field label="Role template" hint="Choosing a role fills the permissions below; you can fine-tune them.">
                <select
                  value={draft.roleId}
                  onChange={(e) => {
                    const roleId = e.target.value;
                    const role = roles.find((r) => r.id === roleId);
                    setDraft({ ...draft, roleId, permissions: role ? [...role.permissions] : draft.permissions });
                  }}
                >
                  <option value="">Custom permissions</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </Field>
              {draft.id && (
                <Field label="Account status">
                  <select
                    value={draft.isActive ? 'active' : 'suspended'}
                    onChange={(e) => setDraft({ ...draft, isActive: e.target.value === 'active' })}
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </Field>
              )}
            </div>
            <div>
              <div className="row-between" style={{ marginBottom: 8 }}>
                <strong>Permissions</strong>
                <span className="muted small">{draft.permissions.length} selected</span>
              </div>
              <PermissionGrid
                permissions={catalog}
                value={draft.permissions}
                onChange={(permissions) => setDraft({ ...draft, permissions })}
              />
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                {draft.id ? 'Save changes' : 'Create admin'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

interface RoleDraft {
  id?: string;
  name: string;
  description: string;
  permissions: string[];
}

function RolesAdminPage() {
  const { notify } = useToast();
  const [roles, setRoles] = useState<AdminRoleTpl[]>([]);
  const [catalog, setCatalog] = useState<PermissionDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<RoleDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get<{ roles: AdminRoleTpl[] }>('/admin/roles'),
      api.get<{ permissions: PermissionDef[] }>('/admin/permissions'),
    ])
      .then(([r, p]) => {
        setRoles(r.roles);
        setCatalog(p.permissions);
      })
      .catch((e: unknown) => notify(e instanceof Error ? e.message : 'Could not load roles.', 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    if (!draft) return;
    setSaving(true);
    setError('');
    try {
      const body = { name: draft.name, description: draft.description, permissions: draft.permissions };
      if (draft.id) await api.patch(`/admin/roles/${draft.id}`, body);
      else await api.post('/admin/roles', body);
      notify(draft.id ? 'Role updated.' : 'Role created.', 'success');
      setDraft(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this role.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(role: AdminRoleTpl) {
    if (!window.confirm(`Delete the "${role.name}" role? Admins using it keep their current permissions.`)) return;
    try {
      await api.del(`/admin/roles/${role.id}`);
      notify('Role deleted.', 'success');
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete this role.', 'error');
    }
  }

  return (
    <>
      <AdminHeader
        title="Roles"
        subtitle="Reusable permission sets. Assign one when creating an admin."
        actions={
          <Button
            onClick={() => {
              setError('');
              setDraft({ name: '', description: '', permissions: [] });
            }}
          >
            New role
          </Button>
        }
      />
      <div className="panel">
        {loading ? (
          <Spinner />
        ) : roles.length === 0 ? (
          <Empty title="No roles yet" text="Create a role such as Order manager or Support agent." />
        ) : (
          <div className="role-grid">
            {roles.map((r) => (
              <div key={r.id} className="role-card">
                <div className="row-between">
                  <h3 style={{ margin: 0 }}>{r.name}</h3>
                  {r.isSystem && <span className="pill">Built-in</span>}
                </div>
                {r.description && <p className="muted small">{r.description}</p>}
                <div className="chip-row">
                  {r.permissions.length === 0 ? (
                    <span className="muted small">No permissions</span>
                  ) : (
                    r.permissions.map((p) => (
                      <span key={p} className="chip mono">
                        {p}
                      </span>
                    ))
                  )}
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                  <button
                    className="text-btn"
                    onClick={() => {
                      setError('');
                      setDraft({
                        id: r.id,
                        name: r.name,
                        description: r.description,
                        permissions: [...r.permissions],
                      });
                    }}
                  >
                    Edit
                  </button>
                  {!r.isSystem && (
                    <button className="text-btn danger" onClick={() => void remove(r)}>
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={!!draft} wide title={draft?.id ? 'Edit role' : 'New role'} onClose={() => setDraft(null)}>
        {draft && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {error && <div className="alert alert-error">{error}</div>}
            <div className="grid-2">
              <Field label="Role name">
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
              </Field>
              <Field label="Description" hint="What is this role for?">
                <input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </Field>
            </div>
            <div>
              <div className="row-between" style={{ marginBottom: 8 }}>
                <strong>Permissions</strong>
                <span className="muted small">{draft.permissions.length} selected</span>
              </div>
              <PermissionGrid
                permissions={catalog}
                value={draft.permissions}
                onChange={(permissions) => setDraft({ ...draft, permissions })}
              />
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                {draft.id ? 'Save role' : 'Create role'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

function NotFoundPage() {
  return (
    <div className="admin-main">
      <Empty
        title="Page not found"
        text="That dashboard page does not exist."
        action={
          <Link className="btn btn-primary" to="/admin">
            Back to overview
          </Link>
        }
      />
    </div>
  );
}

/* =============================================================================
 * 29. LOGIN (staff only) — customers never see this app
 * ========================================================================== */

function AdminLoginPage() {
  const { user, setUser } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/admin';
  const [form, setForm] = useState({ email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user && user.role !== 'customer') navigate(next, { replace: true });
  }, [user, navigate, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api.post<{ user: User }>('/auth/login', form);
      setUser(r.user);
      if (r.user.role === 'customer') {
        setError('This account does not have dashboard permissions.');
        return;
      }
      notify(`Welcome back, ${r.user.name.split(' ')[0]}.`, 'success');
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <img className="boot-logo" src="/brand/nivora-logo.png?v=2" alt="Nivora" style={{ marginBottom: 16 }} />
        <h1 style={{ fontSize: '1.7rem' }}>Dashboard sign in</h1>
        <p className="muted small">Staff and administrators only.</p>
        {error && <div className="alert alert-error">{error}</div>}
        <Field label="Email">
          <input
            type="email"
            autoComplete="username"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
        </Field>
        <Field label="Password">
          <input
            type="password"
            autoComplete="current-password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
        <p className="muted small mt">
          <a href={STORE_URL}>← Back to the storefront</a>
        </p>
      </form>
    </div>
  );
}

/* =============================================================================
 * 30. ROUTER + MOUNT — served by the API at /admin
 * ========================================================================== */

/* =============================================================================
 * 29. DASHBOARD — INVESTORS
 * -----------------------------------------------------------------------------
 * Each investor keeps a ledger, so "how much did they invest" is the sum of
 * their entries. Totals are computed by the API, never sent by the browser.
 * ========================================================================== */

interface InvestorEntry {
  id: string;
  amount: number;
  method: string;
  note: string;
  investedAt: string | null;
}

interface Investor {
  id: string;
  name: string;
  phone: string;
  email: string;
  company: string;
  note: string;
  isActive: boolean;
  totalInvested: number;
  investmentCount: number;
  lastInvestedAt: string | null;
  investments: InvestorEntry[];
  createdAt: string | null;
}

interface InvestorSummary {
  totalInvested: number;
  investorCount: number;
  activeCount: number;
  lastInvestedAt: string | null;
}

interface InvestorDraft {
  id?: string;
  name: string;
  phone: string;
  email: string;
  company: string;
  note: string;
  amount: string;
  isActive: boolean;
}

interface InvestmentDraft {
  investorId: string;
  investorName: string;
  amount: string;
  method: string;
  note: string;
  investedAt: string;
}

const todayInput = (): string => new Date().toISOString().slice(0, 10);

function InvestorsAdminPage() {
  const { has } = usePermissions();
  const { notify } = useToast();
  const canManage = has('investors.manage');
  const [investors, setInvestors] = useState<Investor[]>([]);
  const [summary, setSummary] = useState<InvestorSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const search = useDebounced(q);
  const [draft, setDraft] = useState<InvestorDraft | null>(null);
  const [investment, setInvestment] = useState<InvestmentDraft | null>(null);
  const [detail, setDetail] = useState<Investor | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const needle = search.trim();
    api
      .get<{ investors: Investor[]; summary: InvestorSummary }>(
        `/admin/investors${needle ? `?q=${encodeURIComponent(needle)}` : ''}`
      )
      .then((r) => {
        setInvestors(r.investors);
        setSummary(r.summary);
      })
      .catch((e: unknown) => notify(e instanceof Error ? e.message : 'Could not load investors.', 'error'))
      .finally(() => setLoading(false));
  }, [search, notify]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        name: draft.name.trim(),
        phone: draft.phone.trim(),
        email: draft.email.trim(),
        company: draft.company.trim(),
        note: draft.note.trim(),
        isActive: draft.isActive,
      };
      if (draft.id) {
        await api.patch(`/admin/investors/${draft.id}`, payload);
        notify('Investor updated.', 'success');
      } else {
        const amount = toPoisha(draft.amount || '0');
        await api.post('/admin/investors', { ...payload, ...(amount > 0 ? { amount } : {}) });
        notify('Investor added.', 'success');
      }
      setDraft(null);
      load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save this investor.');
    } finally {
      setSaving(false);
    }
  }

  async function addInvestment(e: React.FormEvent) {
    e.preventDefault();
    if (!investment) return;
    const amount = toPoisha(investment.amount);
    if (amount <= 0) {
      setFormError('Enter how much was invested.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const r = await api.post<{ investor: Investor }>(`/admin/investors/${investment.investorId}/investments`, {
        amount,
        method: investment.method.trim(),
        note: investment.note.trim(),
        investedAt: investment.investedAt ? new Date(investment.investedAt).toISOString() : undefined,
      });
      notify('Investment recorded.', 'success');
      setInvestment(null);
      if (detail?.id === r.investor.id) setDetail(r.investor);
      load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not record this investment.');
    } finally {
      setSaving(false);
    }
  }

  async function removeEntry(inv: Investor, entry: InvestorEntry) {
    if (!window.confirm(`Remove the ${taka(entry.amount)} investment from ${inv.name}?`)) return;
    try {
      const r = await api.del<{ investor: Investor }>(`/admin/investors/${inv.id}/investments/${entry.id}`);
      notify('Investment removed.', 'info');
      setDetail(r.investor);
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not remove this investment.', 'error');
    }
  }

  async function remove(inv: Investor) {
    if (!window.confirm(`Delete ${inv.name} and their ${inv.investmentCount} investment record(s)?`)) return;
    try {
      await api.del(`/admin/investors/${inv.id}`);
      notify('Investor deleted.', 'info');
      if (detail?.id === inv.id) setDetail(null);
      load();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete this investor.', 'error');
    }
  }

  return (
    <>
      <AdminHeader
        title="Investors"
        subtitle="Every investor and how much they have put in."
        actions={
          canManage ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setFormError('');
                setDraft({ name: '', phone: '', email: '', company: '', note: '', amount: '', isActive: true });
              }}
            >
              + New investor
            </Button>
          ) : undefined
        }
      />

      <div className="stat-grid">
        <div className="stat">
          <span>Total invested</span>
          <strong>{taka(summary?.totalInvested ?? 0)}</strong>
          <small>Across all investments</small>
        </div>
        <div className="stat">
          <span>Investors</span>
          <strong>{summary?.investorCount ?? 0}</strong>
          <small>{summary?.activeCount ?? 0} active</small>
        </div>
        <div className="stat">
          <span>Last investment</span>
          <strong>{summary?.lastInvestedAt ? dateShort(summary.lastInvestedAt) : '—'}</strong>
          <small>Most recent entry</small>
        </div>
      </div>

      <div className="panel">
        <div className="toolbar">
          <input
            className="grow"
            placeholder="Search by name, phone, email or company…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        {loading ? (
          <Spinner label="Loading investors…" />
        ) : investors.length === 0 ? (
          <Empty
            title={search ? 'No investors match' : 'No investors yet'}
            text={canManage ? 'Add an investor and record what they invested.' : 'Nothing has been recorded yet.'}
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Investor</th>
                  <th>Contact</th>
                  <th>Invested</th>
                  <th>Entries</th>
                  <th>Last investment</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {investors.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <strong>{inv.name}</strong>
                      {inv.company && (
                        <>
                          <br />
                          <span className="muted small">{inv.company}</span>
                        </>
                      )}
                    </td>
                    <td>
                      <span className="small">{inv.phone || '—'}</span>
                      {inv.email && (
                        <>
                          <br />
                          <span className="muted small">{inv.email}</span>
                        </>
                      )}
                    </td>
                    <td>
                      <strong>{taka(inv.totalInvested)}</strong>
                    </td>
                    <td>{inv.investmentCount}</td>
                    <td>{inv.lastInvestedAt ? dateShort(inv.lastInvestedAt) : '—'}</td>
                    <td>
                      <Badge status={inv.isActive ? 'active' : 'inactive'} />
                    </td>
                    <td>
                      <div className="table-actions">
                        <button className="text-btn" onClick={() => setDetail(inv)}>
                          History
                        </button>
                        {canManage && (
                          <button
                            className="text-btn"
                            onClick={() => {
                              setFormError('');
                              setInvestment({
                                investorId: inv.id,
                                investorName: inv.name,
                                amount: '',
                                method: '',
                                note: '',
                                investedAt: todayInput(),
                              });
                            }}
                          >
                            + Invest
                          </button>
                        )}
                        {canManage && (
                          <button
                            className="text-btn"
                            onClick={() => {
                              setFormError('');
                              setDraft({
                                id: inv.id,
                                name: inv.name,
                                phone: inv.phone,
                                email: inv.email,
                                company: inv.company,
                                note: inv.note,
                                amount: '',
                                isActive: inv.isActive,
                              });
                            }}
                          >
                            Edit
                          </button>
                        )}
                        {canManage && (
                          <button className="text-btn" style={{ color: 'var(--red)' }} onClick={() => void remove(inv)}>
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={!!draft} title={draft?.id ? 'Edit investor' : 'New investor'} onClose={() => setDraft(null)}>
        {draft && (
          <form className="stack" onSubmit={save}>
            {formError && <div className="notice err">{formError}</div>}
            <div className="form-grid">
              <Field label="Name">
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </Field>
              <Field label="Company / group" hint="Optional">
                <input
                  maxLength={120}
                  value={draft.company}
                  onChange={(e) => setDraft({ ...draft, company: e.target.value })}
                />
              </Field>
              <Field label="Phone">
                <input
                  maxLength={30}
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                />
              </Field>
              <Field label="Email">
                <input
                  type="email"
                  maxLength={160}
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                />
              </Field>
              {!draft.id && (
                <Field label="First investment (৳)" hint="Optional — you can add more later">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.amount}
                    onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                  />
                </Field>
              )}
              <Field label="Note" className="full">
                <textarea
                  rows={2}
                  maxLength={400}
                  value={draft.note}
                  onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                />
              </Field>
              <label className="checkbox full">
                <input
                  type="checkbox"
                  checked={draft.isActive}
                  onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
                />
                Active investor
              </label>
            </div>
            <div className="form-actions">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {draft.id ? 'Save investor' : 'Add investor'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!investment} title={`Investment — ${investment?.investorName ?? ''}`} onClose={() => setInvestment(null)}>
        {investment && (
          <form className="stack" onSubmit={addInvestment}>
            {formError && <div className="notice err">{formError}</div>}
            <div className="form-grid">
              <Field label="Amount (৳)">
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={investment.amount}
                  onChange={(e) => setInvestment({ ...investment, amount: e.target.value })}
                />
              </Field>
              <Field label="Date">
                <input
                  type="date"
                  value={investment.investedAt}
                  onChange={(e) => setInvestment({ ...investment, investedAt: e.target.value })}
                />
              </Field>
              <Field label="Method" hint="bKash, bank, cash…">
                <input
                  maxLength={40}
                  value={investment.method}
                  onChange={(e) => setInvestment({ ...investment, method: e.target.value })}
                />
              </Field>
              <Field label="Note" className="full">
                <textarea
                  rows={2}
                  maxLength={240}
                  value={investment.note}
                  onChange={(e) => setInvestment({ ...investment, note: e.target.value })}
                />
              </Field>
            </div>
            <div className="form-actions">
              <Button type="button" variant="ghost" onClick={() => setInvestment(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                Record investment
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!detail} title={detail ? `${detail.name} — investment history` : 'History'} onClose={() => setDetail(null)} wide>
        {detail && (
          <div className="stack">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span className="muted small">
                {detail.company || 'Individual'} · {detail.phone || detail.email || 'No contact'}
              </span>
              <strong>Total {taka(detail.totalInvested)}</strong>
            </div>
            {detail.note && <p className="muted small">{detail.note}</p>}
            {detail.investments.length === 0 ? (
              <Empty title="No investments yet" text="Record the first amount this investor put in." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Amount</th>
                      <th>Method</th>
                      <th>Note</th>
                      {canManage && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {detail.investments.map((entry) => (
                      <tr key={entry.id}>
                        <td>{dateShort(entry.investedAt ?? undefined)}</td>
                        <td>
                          <strong>{taka(entry.amount)}</strong>
                        </td>
                        <td>{entry.method || '—'}</td>
                        <td>{entry.note || '—'}</td>
                        {canManage && (
                          <td>
                            <button
                              className="text-btn"
                              style={{ color: 'var(--red)' }}
                              onClick={() => void removeEntry(detail, entry)}
                            >
                              Remove
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/admin/login" element={<AdminLoginPage />} />
      <Route
        path="/admin"
        element={
          <Protected>
            <AdminLayout />
          </Protected>
        }
      >
        <Route index element={<Permission perm="dashboard.view"><DashboardPage /></Permission>} />
        <Route path="orders" element={<Permission perm="orders.view"><OrdersAdminPage /></Permission>} />
        <Route path="orders/:id" element={<Permission perm="orders.view"><AdminOrderPage /></Permission>} />
        <Route path="products" element={<Permission perm="products.view"><ProductsAdminPage /></Permission>} />
        <Route path="categories" element={<Permission perm="products.view"><CategoriesAdminPage /></Permission>} />
        <Route path="customers" element={<Permission perm="customers.view"><CustomersAdminPage /></Permission>} />
        <Route path="investors" element={<Permission perm="investors.view"><InvestorsAdminPage /></Permission>} />
        <Route path="coupons" element={<Permission perm="coupons.manage"><CouponsAdminPage /></Permission>} />
        <Route path="reviews" element={<Permission perm="reviews.manage"><ReviewsAdminPage /></Permission>} />
        <Route path="messages" element={<Permission perm="messages.manage"><MessagesAdminPage /></Permission>} />
        <Route path="settings" element={<Permission perm="settings.view"><SettingsAdminPage /></Permission>} />
        <Route path="team" element={<Permission perm="admins.view"><AdminsAdminPage /></Permission>} />
        <Route path="roles" element={<Permission perm="roles.manage"><RolesAdminPage /></Permission>} />
        <Route path="audit" element={<Permission perm="audit.view"><AuditAdminPage /></Permission>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}

function Root() {
  return (
    <ToastProvider>
      <SettingsProvider>
        <AuthProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </SettingsProvider>
    </ToastProvider>
  );
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root was not found.');
}

createRoot(container).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
