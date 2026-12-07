import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, SignIn, SignUp, useClerk, useUser } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { arSA } from '@clerk/localizations';
import {
  getGetOrderQueryKey, getGetProductQueryKey, getGetStorefrontQueryKey, getListOrdersQueryKey, getListProductsQueryKey,
  useCreateOrder, useGetOrder, useGetProduct, useGetStorefront, useListOrders, useListProducts,
  type ListProductsParams, type Order, type Product,
} from '@workspace/api-client-react';
import { Link, Route, Router as WouterRouter, Switch, useLocation, useParams, useSearch } from 'wouter';
import {
  ArrowLeft, ArrowUpLeft, Check, ChevronDown, ChevronLeft, ChevronRight, Flower2, Gift, Heart, Leaf, Menu, Minus,
  PackageCheck, Plus, Search, ShoppingBag, SlidersHorizontal, Sprout, UserRound, X, Truck,
  Mail, MapPin, LogOut, CircleUserRound,
} from 'lucide-react';
import NotFound from '@/pages/not-found';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';

type CartLine = { product: Product; quantity: number };
const queryClient = new QueryClient();
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const checkoutReturnUrl = `${basePath}/?resumeCheckout=1`;
const clerkPubKey = publishableKeyFromHost(window.location.hostname, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const isOffer = (product: Product) => product.tag === 'عرض خاص' || (product.oldPrice != null && product.oldPrice > product.price);
const ghirasClerkLocalization = {
  ...arSA,
  formFieldInputPlaceholder__emailAddress: 'أدخل بريدك الإلكتروني',
  formFieldInputPlaceholder__emailAddress_username: 'أدخل بريدك الإلكتروني',
  formFieldInputPlaceholder__password: 'أدخل كلمة المرور',
  formFieldInputPlaceholder__signUpPassword: 'أنشئ كلمة مرور',
};
function stripBase(path: string) { return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || '/' : path; }
const money = (value: number) => `${Number(value || 0).toFixed(3)} د.ك`;
const orderStatusLabel = (status: string) => ({
  received: 'تم استلام الطلب',
  confirmed: 'تم تأكيد الطلب',
  preparing: 'قيد التجهيز',
  shipped: 'تم شحن الطلب',
  delivered: 'تم التوصيل',
  cancelled: 'ملغي',
}[status] || status);
const experienceLevels = [
  { title: 'مبتدئ', level: 'beginner', Icon: Sprout },
  { title: 'هاوي', level: 'hobbyist', Icon: Leaf },
  { title: 'محترف', level: 'professional', Icon: Flower2 },
];
const cartKey = 'ghiras-cart-v1';
const wishKey = 'ghiras-wishlist-v1';
function readStorage<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}

function useStore() {
  const [cart, setCart] = useState<CartLine[]>(() => readStorage<CartLine[]>(cartKey, []));
  const [wish, setWish] = useState<string[]>(() => readStorage<string[]>(wishKey, []));
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  useEffect(() => { localStorage.setItem(cartKey, JSON.stringify(cart)); }, [cart]);
  useEffect(() => { localStorage.setItem(wishKey, JSON.stringify(wish)); }, [wish]);
  const add = (product: Product) => setCart(old => {
    const found = old.find(line => line.product.id === product.id);
    return found ? old.map(line => line.product.id === product.id ? { ...line, quantity: Math.min(99, line.quantity + 1) } : line) : [...old, { product, quantity: 1 }];
  });
  const quantity = (id: string, amount: number) => setCart(old => old.map(line => line.product.id === id ? { ...line, quantity: Math.min(99, line.quantity + amount) } : line).filter(line => line.quantity > 0));
  const toggleWish = (id: string) => setWish(old => old.includes(id) ? old.filter(value => value !== id) : [...old, id]);
  return { cart, wish, cartOpen, setCartOpen, checkoutOpen, setCheckoutOpen, add, quantity, toggleWish, setCart };
}

const StoreContext = createContext<ReturnType<typeof useStore> | null>(null);
const StoreProvider = ({ children }: { children: ReactNode }) => {
  const store = useStore();
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
};
function useShopState() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('Shop state is unavailable');
  return store;
}

function Header() {
  const [mobileNav, setMobileNav] = useState(false);
  const [storeMenuOpen, setStoreMenuOpen] = useState(false);
  const [mobileStoreOpen, setMobileStoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { cart, setCartOpen } = useShopState();
  const { isSignedIn } = useUser();
  const [location, setLocation] = useLocation();
  const search = useSearch();
  const [hash, setHash] = useState(() => window.location.hash);
  const [navVisible, setNavVisible] = useState(true);
  const navRef = useRef<HTMLElement | null>(null);
  const storeMenuRef = useRef<HTMLDivElement | null>(null);
  const storeMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const searchPanelRef = useRef<HTMLDivElement | null>(null);
  const searchButtonRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    setSearchQuery(new URLSearchParams(search).get('q') || '');
  }, [search]);
  useEffect(() => {
    const syncHash = () => setHash(window.location.hash);
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);
  useEffect(() => {
    if (!storeMenuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!storeMenuRef.current?.contains(event.target as Node)) setStoreMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setStoreMenuOpen(false);
        storeMenuButtonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [storeMenuOpen]);
  useEffect(() => {
    if (!mobileStoreOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileStoreOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [mobileStoreOpen]);
  useEffect(() => {
    if (!searchOpen) return;
    const focusFrame = window.requestAnimationFrame(() => searchInputRef.current?.focus());
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!searchPanelRef.current?.contains(target) && !searchButtonRef.current?.contains(target)) setSearchOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSearchOpen(false);
        searchButtonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [searchOpen]);
  useEffect(() => {
    let previousY = window.scrollY;
    let accumulatedDelta = 0;
    let frame = 0;
    const syncVisibility = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const currentY = Math.max(window.scrollY, 0);
        const delta = currentY - previousY;
        previousY = currentY;
        if (currentY <= 48 || mobileNav || navRef.current?.contains(document.activeElement)) {
          accumulatedDelta = 0;
          setNavVisible(true);
          return;
        }
        if (Math.sign(accumulatedDelta) !== Math.sign(delta)) accumulatedDelta = delta;
        else accumulatedDelta += delta;
        if (accumulatedDelta >= 12) {
          setNavVisible(false);
          accumulatedDelta = 0;
        } else if (accumulatedDelta <= -12) {
          setNavVisible(true);
          accumulatedDelta = 0;
        }
      });
    };
    window.addEventListener('scroll', syncVisibility, { passive: true });
    return () => {
      window.removeEventListener('scroll', syncVisibility);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [mobileNav]);
  const links = [['الرئيسية', '/'], ['المتجر', '/shop'], ['دليل الزراعة', '/#journal']];
  const storeCategories = [
    ['نباتات وشتلات', 'plants'],
    ['بذور', 'seeds'],
    ['التربة والأسمدة', 'soil'],
    ['الأصص', 'pots'],
    ['أدوات الزراعة', 'tools'],
    ['هدايا نباتية', 'gifts'],
    ['مجموعات زراعة', 'kits'],
    ['هدايا وعروض', 'offers'],
  ];
  const storeCategoryHref = (category: string) => category === 'offers' ? '/shop?collection=offers' : `/shop?category=${category}`;
  const path = location.split(/[?#]/)[0] || '/';
  const activeHash = location.includes('#') ? `#${location.split('#')[1].split('?')[0]}` : hash;
  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = searchQuery.trim();
    setSearchOpen(false);
    setMobileNav(false);
    setLocation(query ? `/shop?q=${encodeURIComponent(query)}` : '/shop');
  };
  const toggleSearch = () => {
    setSearchOpen((open) => !open);
    setMobileNav(false);
    setMobileStoreOpen(false);
  };
  const isActive = (href: string) => {
    if (href === '/') return path === '/' && !activeHash;
    if (href === '/shop') return path === '/shop' || path.startsWith('/product/');
    if (href === '/#journal') return path.startsWith('/guide/') || (path === '/' && activeHash === '#journal');
    if (href === '/#about') return path === '/' && activeHash === '#about';
    return path === href;
  };
  const navLinkClass = (href: string) => `rounded-full px-4 py-2.5 text-sm no-underline transition-colors ${isActive(href) ? 'bg-[#D5DF79] font-semibold text-[#52765B]' : 'text-[#52765B] hover:bg-[#D5DF79]/45'}`;
  return <>
    <div className="bg-[#52765B] px-4 py-2 text-center text-xs text-[#F6F0DC]">توصيل داخل الكويت <span className="mx-2 text-[#F2B84B]">·</span> الدفع عند الاستلام</div>
    <header
      ref={navRef}
      onPointerEnter={(event) => { if (event.pointerType !== 'touch') setNavVisible(true); }}
      onFocusCapture={() => setNavVisible(true)}
      className={`sticky top-0 z-40 bg-transparent px-3 pt-3 transition-transform duration-300 ease-out will-change-transform motion-reduce:transition-none md:px-5 md:pt-4 ${navVisible ? 'translate-y-0' : '-translate-y-full'}`}
    >
      <div className="relative mx-auto max-w-[1180px]">
        <nav aria-label="التنقل الرئيسي" className="flex min-h-[68px] items-center justify-between gap-2 rounded-full bg-white px-4 py-2 shadow-[0_12px_34px_rgba(49,75,57,0.12)] ring-1 ring-[#52765B]/10 md:min-h-[76px] md:px-7">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-[#52765B] no-underline">
          <img src="/ghiras-logo.webp" alt="غراس" className="h-[40px] w-auto object-contain sm:h-[44px] md:h-[48px]" data-testid="img-header-logo"/>
          <span className="hidden border-r border-[#d7dfd3] pr-2 text-[10px] leading-4 text-[#777a64] sm:block">مساحة تنمو<br/>معك</span>
        </Link>
        <div className="hidden items-center gap-1 md:flex">
          {links.filter(([label]) => label !== 'المتجر').map(([label, href]) => <Link key={href} href={href} aria-current={isActive(href) ? 'page' : undefined} className={navLinkClass(href)}>{label}</Link>)}
          <div
            ref={storeMenuRef}
            className="relative"
            onPointerEnter={(event) => { if (event.pointerType === 'mouse') setStoreMenuOpen(true); }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse' && !event.currentTarget.contains(document.activeElement)) setStoreMenuOpen(false);
            }}
          >
            <button ref={storeMenuButtonRef} type="button" aria-expanded={storeMenuOpen} aria-controls="desktop-store-categories" aria-current={isActive('/shop') ? 'page' : undefined}
              onClick={(event) => setStoreMenuOpen((open) => event.detail === 0 ? !open : true)}
              className={`${navLinkClass('/shop')} flex items-center gap-2`}>
              المتجر <ChevronDown size={15} className={`transition-transform ${storeMenuOpen ? 'rotate-180' : ''}`}/>
            </button>
            {storeMenuOpen && <div id="desktop-store-categories" className="absolute right-0 top-full z-50 w-72 pt-3">
              <div className="rounded-2xl border border-[#52765B]/10 bg-white p-2 shadow-[0_14px_38px_rgba(49,75,57,0.16)]">
                <Link href="/shop" onClick={() => setStoreMenuOpen(false)} className="block rounded-xl px-4 py-3 text-sm font-semibold text-[#52765B] no-underline transition-colors hover:bg-[#D5DF79]/45">جميع المنتجات</Link>
                <p className="px-4 pb-2 pt-3 text-[11px] font-semibold text-[#9a9b83]">تسوّق حسب الفئة</p>
                <div className="mb-1 border-t border-[#ded7c3]"/>
                {storeCategories.map(([label, category]) => category === 'offers' ? (
                  <Link key={category} href={storeCategoryHref(category)} onClick={() => setStoreMenuOpen(false)} className="my-1 flex items-center justify-between rounded-xl bg-[#E68A6B]/15 px-4 py-2.5 text-sm font-semibold text-[#9E523F] no-underline transition-colors hover:bg-[#E68A6B]/25">
                  <span className="flex items-center gap-2"><Gift aria-hidden="true" size={16} className="text-[#D87558]"/>{label}</span>
                    <span className="rounded-full bg-[#E68A6B] px-2 py-0.5 text-[10px] font-semibold text-[#314b39]">خصم</span>
                  </Link>
                ) : (
                  <Link key={category} href={storeCategoryHref(category)} onClick={() => setStoreMenuOpen(false)} className="block rounded-xl px-4 py-2.5 text-sm text-[#52765B] no-underline transition-colors hover:bg-[#D5DF79]/45">{label}</Link>
                ))}
              </div>
            </div>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 text-[#52765B] sm:gap-1">
          <button ref={searchButtonRef} type="button" aria-label={searchOpen ? 'إغلاق البحث' : 'فتح البحث'} aria-expanded={searchOpen} aria-controls="navbar-search-panel" onClick={toggleSearch} className={`grid h-10 w-10 place-items-center rounded-full transition ${searchOpen ? 'bg-[#D5DF79] text-[#52765B]' : 'hover:bg-[#D5DF79]/45'}`}><Search size={19}/></button>
          <Link href={isSignedIn ? '/account' : '/sign-in'} aria-label="حسابي" className="hidden h-10 w-10 place-items-center rounded-full transition hover:bg-[#D5DF79]/45 sm:grid"><UserRound size={19}/></Link>
          <button onClick={() => setCartOpen(true)} aria-label="فتح السلة" className="relative grid h-10 w-10 place-items-center rounded-full transition hover:bg-[#D5DF79]/45"><ShoppingBag size={18}/>{cart.length > 0 && <b className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#E68A6B] px-1 text-[9px] text-white">{cart.reduce((n,l)=>n+l.quantity,0)}</b>}</button>
          <button className="grid h-10 w-10 place-items-center rounded-full transition hover:bg-[#D5DF79]/45 md:hidden" aria-label={mobileNav ? 'إغلاق القائمة' : 'فتح القائمة'} aria-expanded={mobileNav} onClick={() => { setMobileNav(!mobileNav); setMobileStoreOpen(false); }}>{mobileNav ? <X size={20}/> : <Menu size={20}/>}</button>
        </div>
        </nav>
        {searchOpen && <div id="navbar-search-panel" ref={searchPanelRef} className="absolute left-0 right-0 top-full z-50 mt-2 px-1 sm:left-auto sm:right-0 sm:w-[min(520px,calc(100vw-2rem))]">
          <form role="search" onSubmit={submitSearch} className="flex items-center gap-2 rounded-2xl border border-[#52765B]/10 bg-white p-3 shadow-[0_14px_38px_rgba(49,75,57,0.18)]">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-3">
              <Search aria-hidden="true" size={17} className="shrink-0 text-[#77816a]"/>
              <input ref={searchInputRef} type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="ابحث عن نبات أو أداة..." aria-label="ابحث عن منتج" autoComplete="off" className="w-full min-w-0 bg-transparent py-3 text-sm text-[#314b39] outline-none placeholder:text-[#92927f]"/>
              {searchQuery && <button type="button" aria-label="مسح البحث" onClick={() => { setSearchQuery(''); searchInputRef.current?.focus(); }} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#77816a] transition hover:bg-[#D5DF79]/45"><X size={15}/></button>}
            </div>
            <button type="submit" className="shrink-0 rounded-xl bg-[#52765B] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#405e48]">بحث</button>
          </form>
        </div>}
        {mobileNav && <nav aria-label="التنقل على الهاتف" className="mt-2 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-[1.75rem] bg-white p-2 shadow-[0_12px_34px_rgba(49,75,57,0.12)] ring-1 ring-[#52765B]/10 md:hidden">
          {links.map(([label, href]) => label === 'المتجر' ? <div key={href} className="mb-1">
            <button type="button" aria-expanded={mobileStoreOpen} aria-controls="mobile-store-categories" aria-current={isActive('/shop') ? 'page' : undefined}
              onClick={() => setMobileStoreOpen((open) => !open)}
              className={`flex w-full items-center justify-between rounded-full px-5 py-3 text-sm transition-colors ${isActive('/shop') ? 'bg-[#D5DF79] font-semibold text-[#52765B]' : 'text-[#52765B] hover:bg-[#D5DF79]/45'}`}>
              المتجر <ChevronDown size={16} className={`transition-transform ${mobileStoreOpen ? 'rotate-180' : ''}`}/>
            </button>
            {mobileStoreOpen && <div id="mobile-store-categories" className="mb-2 mr-4 border-r border-[#D5DF79] pr-3">
              <Link href="/shop" onClick={() => { setMobileNav(false); setMobileStoreOpen(false); }} className="block rounded-full px-4 py-2.5 text-sm font-semibold text-[#52765B] no-underline hover:bg-[#D5DF79]/45">جميع المنتجات</Link>
               {storeCategories.map(([categoryLabel, category]) => category === 'offers' ? (
                 <Link key={category} href={storeCategoryHref(category)} onClick={() => { setMobileNav(false); setMobileStoreOpen(false); }} className="my-1 flex items-center justify-between rounded-full bg-[#E68A6B]/15 px-4 py-2.5 text-sm font-semibold text-[#9E523F] no-underline hover:bg-[#E68A6B]/25">
                   <span className="flex items-center gap-2"><Gift aria-hidden="true" size={15} className="text-[#D87558]"/>{categoryLabel}</span>
                   <span className="rounded-full bg-[#E68A6B] px-2 py-0.5 text-[10px] font-semibold text-[#314b39]">خصم</span>
                 </Link>
               ) : (
                 <Link key={category} href={storeCategoryHref(category)} onClick={() => { setMobileNav(false); setMobileStoreOpen(false); }} className="block rounded-full px-4 py-2.5 text-sm text-[#52765B] no-underline hover:bg-[#D5DF79]/45">{categoryLabel}</Link>
               ))}
            </div>}
          </div> : <Link onClick={() => { setMobileNav(false); setMobileStoreOpen(false); }} key={href} href={href} aria-current={isActive(href) ? 'page' : undefined} className={`mb-1 block rounded-full px-5 py-3 text-sm no-underline last:mb-0 ${isActive(href) ? 'bg-[#D5DF79] font-semibold text-[#52765B]' : 'text-[#52765B] hover:bg-[#D5DF79]/45'}`}>{label}</Link>)}
          <Link onClick={() => { setMobileNav(false); setMobileStoreOpen(false); }} href={isSignedIn ? '/account' : '/sign-in'} className="block rounded-full px-5 py-3 text-sm text-[#52765B] no-underline hover:bg-[#D5DF79]/45">حسابي</Link>
        </nav>}
      </div>
    </header>
  </>;
}

function Footer() {
  return <footer className="mt-20 bg-[#314b39] text-[#F6F0DC]">
    <div className="page-wrap grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
      <div><div className="serif mb-3 text-4xl">غراس</div><p className="max-w-xs text-sm leading-7 text-[#d8ddc6]">نؤمن أن لكل بيت مساحة صغيرة يمكن أن تنمو. نختار لك أدوات تجعل البداية أجمل.</p><div className="mt-5 flex gap-3"><a href="mailto:hello@ghiras.store" aria-label="البريد الإلكتروني" className="rounded-full border border-white/20 p-2"><Mail size={17}/></a></div></div>
      <div><h3 className="mb-4 text-sm font-semibold">تسوق</h3><Link href="/shop" className="mb-3 block text-sm text-[#d8ddc6] no-underline">كل المنتجات</Link><Link href="/shop?level=beginner" className="mb-3 block text-sm text-[#d8ddc6] no-underline">للمبتدئين</Link><Link href="/wishlist" className="block text-sm text-[#d8ddc6] no-underline">قائمة الأمنيات</Link></div>
      <div><h3 className="mb-4 text-sm font-semibold">معلومات</h3><a href="/#about" className="mb-3 block text-sm text-[#d8ddc6] no-underline">قصتنا</a><a href="/#journal" className="mb-3 block text-sm text-[#d8ddc6] no-underline">دليل الزراعة</a><p className="text-sm text-[#d8ddc6]">الشحن والاستبدال</p></div>
      <div><h3 className="mb-4 text-sm font-semibold">تواصل معنا</h3><a href="mailto:hello@ghiras.store" className="mb-3 flex items-center gap-2 text-sm text-[#d8ddc6] no-underline"><Mail size={15}/> hello@ghiras.store</a><p className="flex items-center gap-2 text-sm text-[#d8ddc6]"><MapPin size={15}/> التوصيل داخل الكويت</p></div>
    </div>
      <div className="border-t border-white/15 py-4 text-center text-xs text-[#d8ddc6]">© غراس ٢٠٢٦ · مساحة تنمو معك</div>
  </footer>;
}

function ProductCard({ product, showDescription = false }: { product: Product; showDescription?: boolean }) {
  const { add, wish, toggleWish, setCartOpen } = useShopState();
  const saved = wish.includes(product.id);
  const offer = isOffer(product);
  const discountPercent = product.oldPrice && product.oldPrice > product.price
    ? Math.round((1 - product.price / product.oldPrice) * 100)
    : null;
  return <article className="product-card group min-w-0">
    <div className="relative overflow-hidden rounded-[1.35rem] bg-[#ebe4d0]">
      <Link href={`/product/${product.id}`} className="block aspect-[4/4.5] overflow-hidden">
        <img src={product.image} alt={product.name} loading="lazy" className="product-image h-full w-full object-cover"/>
      </Link>
      {(discountPercent || product.tag) && <span className={`absolute right-3 top-3 rounded-full px-3 py-1 text-[10px] font-semibold ${offer ? 'bg-[#E68A6B] text-[#1d3025]' : 'bg-[#F2B84B] text-[#3e4c36]'}`}>{discountPercent ? `خصم ${discountPercent}%` : product.tag}</span>}
      <button onClick={()=>toggleWish(product.id)} aria-label={saved?'إزالة من المفضلة':'أضف للمفضلة'} className={`absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-[#F6F0DC]/90 transition ${saved?'text-[#E68A6B]':'text-[#52765B]'}`}><Heart size={17} fill={saved?'currentColor':'none'}/></button>
    </div>
    <Link href={`/product/${product.id}`} className="mt-3 block text-[11px] text-[#777a64] no-underline">{product.categoryName}</Link>
    <Link href={`/product/${product.id}`} className="mt-1 block text-base font-semibold text-[#344a39] no-underline">{product.name}</Link>
    {showDescription && <p className="mt-1 text-xs leading-5 text-[#777a64]">{product.description}</p>}
    <div className="mt-2 flex items-center justify-between gap-2"><span className="flex flex-wrap items-baseline gap-x-2"><span className="font-semibold text-[#52765B]">{money(product.price)}</span>{product.oldPrice && <del className="text-xs text-[#99927c]">{money(product.oldPrice)}</del>}</span><span className="shrink-0 text-xs text-[#99927c]">{product.stock > 0 ? 'متوفر' : 'غير متوفر'}</span></div>
    <button type="button" disabled={product.stock <= 0} onClick={() => { add(product); setCartOpen(true); }}
      className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#52765B] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-[#405e48] disabled:cursor-not-allowed disabled:bg-[#9aa69a]">
      <ShoppingBag size={16}/>{product.stock > 0 ? 'أضف للسلة' : 'نفد المخزون'}
    </button>
  </article>;
}

function SectionTitle({ eyebrow, title, link }: { eyebrow: string; title: string; link?: string }) {
  return <div className="mb-8 flex items-end justify-between"><div><p className="eyebrow mb-2 text-[#E68A6B]">{eyebrow}</p><h2 className="serif text-3xl font-medium text-[#314b39] md:text-[40px]">{title}</h2></div>{link && <Link href={link} className="hidden items-center gap-2 text-sm text-[#52765B] no-underline sm:flex">اكتشف الكل <ArrowLeft size={16}/></Link>}</div>;
}

function LoadingProducts() { return <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">{[1,2,3,4].map(i=><div key={i} className="animate-pulse"><div className="aspect-[4/4.5] rounded-3xl bg-[#e9e2d1]"/><div className="mt-4 h-3 w-1/3 rounded bg-[#e9e2d1]"/><div className="mt-3 h-5 w-2/3 rounded bg-[#e9e2d1]"/></div>)}</div>; }
function ErrorPanel({ retry }: { retry: () => void }) { return <div className="rounded-3xl border border-[#e2d9c4] bg-[#f9f5e9] px-6 py-12 text-center"><Sprout className="mx-auto mb-3 text-[#52765B]"/><h3 className="font-semibold">لم نتمكن من تحميل المنتجات</h3><p className="mt-2 text-sm text-[#777a64]">تحقق من اتصالك وحاول مرة أخرى.</p><button onClick={retry} className="mt-5 rounded-full bg-[#52765B] px-5 py-2 text-sm text-white">إعادة المحاولة</button></div>; }

function HomePage() {
  const query = useGetStorefront({ query: { queryKey: getGetStorefrontQueryKey() } });
  const storefront = query.data;
  const essentialCategoryIds = ['plants', 'seeds', 'soil', 'pots'];
  const essentialCategories = storefront?.categories.filter((category) => essentialCategoryIds.includes(category.id)) ?? [];
  const [activeHeroSlide, setActiveHeroSlide] = useState(0);
  const heroTouchStartX = useRef<number | null>(null);
  const heroVideoRef = useRef<HTMLVideoElement | null>(null);
  const heroVideoHasStarted = useRef(false);
  const showHeroSlide = (index: number) => setActiveHeroSlide((index + 2) % 2);
  useEffect(() => {
    const video = heroVideoRef.current;
    if (!video) return;
    if (activeHeroSlide === 0) {
      if (!heroVideoHasStarted.current) return;
      video.currentTime = 0;
      void video.play().catch((error: unknown) => console.warn('تعذر تشغيل فيديو الواجهة تلقائياً', error));
    } else {
      heroVideoHasStarted.current = true;
      video.pause();
    }
  }, [activeHeroSlide]);
  const finishHeroSwipe = (endX: number) => {
    if (heroTouchStartX.current === null) return;
    const swipeDistance = endX - heroTouchStartX.current;
    if (Math.abs(swipeDistance) > 45) showHeroSlide(activeHeroSlide === 0 ? 1 : 0);
    heroTouchStartX.current = null;
  };
  return <><Header/>
    <main>
      <section
        aria-label="اكتشف متجر غراس"
        aria-roledescription="عارض شرائح"
        className="page-wrap relative mt-5 min-h-[550px] overflow-hidden rounded-[2rem] bg-[#52765B] md:min-h-[590px]"
        onTouchStart={(event) => { heroTouchStartX.current = event.changedTouches[0]?.clientX ?? null; }}
        onTouchEnd={(event) => { const endX = event.changedTouches[0]?.clientX; if (endX !== undefined) finishHeroSwipe(endX); }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            showHeroSlide(activeHeroSlide === 0 ? 1 : 0);
          }
        }}
        data-testid="carousel-home-hero"
      >
        <div aria-hidden={activeHeroSlide !== 0} inert={activeHeroSlide !== 0} className={`absolute inset-0 transition-[opacity,transform] duration-700 ease-in-out motion-reduce:transition-none ${activeHeroSlide === 0 ? 'translate-x-0 scale-100 opacity-100' : 'pointer-events-none translate-x-3 scale-[1.02] opacity-0'}`}>
          <video
            ref={heroVideoRef}
            autoPlay
            muted
            playsInline
            preload="metadata"
            onEnded={() => showHeroSlide(1)}
            aria-label="فيديو فتح صندوق غراس ومنتجات البستنة"
            className="absolute inset-0 h-full w-full object-cover"
            data-testid="video-hero-unboxing"
          >
            <source src="/ghiras-unboxing.mp4" type="video/mp4"/>
          </video>
          <div className="absolute inset-0 bg-gradient-to-l from-black/75 via-black/45 to-black/10"/>
          <div className="relative z-10 flex min-h-[550px] items-center px-6 py-14 md:min-h-[590px] md:px-16">
            <div className="max-w-[560px] text-white">
              <span className="mb-5 inline-flex rounded-full bg-[#E68A6B] px-4 py-2 text-xs font-semibold text-[#263d2e]">خصم 30% على أول طلب</span>
              <h1 className="serif mt-1 text-[42px] font-medium leading-[1.25] md:text-[64px]">من البذرة إلى نبتة</h1>
              <p className="mt-4 max-w-lg text-sm leading-8 text-white/90 md:text-base">كل ما تحتاجه لتبدأ زراعتك</p>
              <Link href="/shop" className="mt-8 inline-flex items-center gap-3 rounded-full bg-[#52765B] px-7 py-3.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-[#405e48]" data-testid="link-hero-shop-now">تسوّق الآن <ArrowLeft size={16}/></Link>
            </div>
          </div>
        </div>
        <div aria-hidden={activeHeroSlide !== 1} inert={activeHeroSlide !== 1} className={`absolute inset-0 transition-[opacity,transform] duration-700 ease-in-out motion-reduce:transition-none ${activeHeroSlide === 1 ? 'translate-x-0 scale-100 opacity-100' : 'pointer-events-none translate-x-3 scale-[1.02] opacity-0'}`}>
          <img src="/hero-products.webp" alt="أدوات ومنتجات غراس للعناية بالنباتات" className="absolute inset-0 h-full w-full object-cover" data-testid="img-hero-products"/>
          <div className="absolute inset-0 bg-gradient-to-l from-[#263d2e]/80 via-[#263d2e]/45 to-transparent"/>
          <div className="relative flex min-h-[550px] items-end px-6 pb-24 pt-14 md:min-h-[590px] md:px-16 md:pb-28">
            <div className="max-w-[520px] text-white">
              <p className="mb-4 inline-flex rounded-full bg-[#F6F0DC]/10 px-3 py-2 text-sm font-semibold text-[#E68A6B] ring-1 ring-[#E68A6B]/35 backdrop-blur-sm">توصيل داخل الكويت مجاني للطلب الأول</p>
              <h2 className="serif text-4xl font-medium leading-tight md:text-6xl">حديقتك تبدأ من هنا..</h2>
              <p className="mt-4 max-w-lg text-sm leading-7 text-white/90 md:text-base">اكتشف منتجات مختارة لتجعل العناية بنباتاتك أسهل وأجمل.</p>
              <Link href="/shop" className="mt-7 inline-flex items-center gap-3 rounded-full bg-[#52765B] px-7 py-3.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-[#405e48]" data-testid="link-hero-discover-products">اكتشف المنتجات <ArrowLeft size={16}/></Link>
            </div>
          </div>
        </div>
        <div className="absolute bottom-4 left-4 z-10 flex items-center gap-2 md:bottom-7 md:left-8">
          <button type="button" onClick={() => showHeroSlide(activeHeroSlide === 0 ? 1 : 0)} aria-label="الشريحة السابقة" className="grid h-10 w-10 place-items-center rounded-full border border-white/40 bg-black/20 text-white backdrop-blur-sm transition hover:bg-white/20" data-testid="button-hero-previous"><ChevronLeft size={19}/></button>
          <button type="button" onClick={() => showHeroSlide(activeHeroSlide === 0 ? 1 : 0)} aria-label="الشريحة التالية" className="grid h-10 w-10 place-items-center rounded-full border border-white/40 bg-black/20 text-white backdrop-blur-sm transition hover:bg-white/20" data-testid="button-hero-next"><ChevronRight size={19}/></button>
          <div className="mr-2 flex items-center gap-2" aria-label={`الشريحة ${activeHeroSlide + 1} من 2`}>
            {[0, 1].map((slide) => <button key={slide} type="button" onClick={() => showHeroSlide(slide)} aria-label={`انتقل إلى الشريحة ${slide + 1}`} aria-current={activeHeroSlide === slide ? 'true' : undefined} className={`h-2.5 rounded-full transition-all ${activeHeroSlide === slide ? 'w-7 bg-[#D5DF79]' : 'w-2.5 bg-white/70 hover:bg-white'}`} data-testid={`button-hero-slide-${slide + 1}`}/>)}
          </div>
        </div>
      </section>
      <section aria-labelledby="experience-level-title" className="page-wrap relative isolate mt-8 mb-12 overflow-hidden rounded-[1.8rem] bg-[#D5DF79] px-4 py-7 text-[#314b39] md:mt-10 md:mb-16 md:px-9 md:py-8">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full opacity-30" viewBox="0 0 1440 640" preserveAspectRatio="none">
          <path d="M-40 510 C210 430 300 570 520 480 S830 360 1030 475 S1290 580 1480 420" fill="none" stroke="#E68A6B" strokeWidth="1.5"/>
          <path d="M70 150 C310 235 410 70 655 152 S1000 245 1370 95" fill="none" stroke="#E68A6B" strokeWidth="1"/>
          <circle cx="255" cy="204" r="4" fill="#E68A6B"/>
          <circle cx="1165" cy="476" r="4" fill="#E68A6B"/>
        </svg>
        <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col justify-center gap-5 sm:flex-row sm:items-center sm:justify-between">
          <header className="text-center sm:text-right">
            <h2 id="experience-level-title" className="serif text-2xl font-medium leading-tight text-[#314b39] md:text-3xl">لكل مستوى، غراس يعرفك.</h2>
            <p className="mt-2 text-sm font-medium text-[#52765B]">اختر طريقك معنا</p>
            <span aria-hidden="true" className="mx-auto mt-3 block h-px w-12 bg-[#E68A6B] sm:mr-0"/>
          </header>
          <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:justify-end sm:gap-2.5">
            {experienceLevels.map(({ title, level, Icon }) => (
              <Link
                key={level}
                href={`/shop?level=${level}`}
                aria-label={`تصفح منتجات مستوى ${title}`}
                className="group inline-flex min-w-0 min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#52765B]/35 bg-[#FCFBF7]/90 px-2 py-2.5 text-[13px] font-semibold text-[#314b39] no-underline shadow-[0_4px_10px_rgba(31,53,39,0.08)] transition duration-300 ease-out hover:-translate-y-0.5 hover:border-[#52765B] hover:bg-[#52765B] hover:text-white hover:shadow-[0_8px_16px_rgba(31,53,39,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E68A6B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#D5DF79] sm:gap-2 sm:px-4 sm:py-3 sm:text-sm"
              >
                <Icon aria-hidden="true" size={17} strokeWidth={1.8} className="shrink-0 transition-transform duration-300 group-hover:scale-110"/>
                <span className="whitespace-nowrap">{title}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      <section id="categories" className="relative isolate mt-0 overflow-hidden bg-[#314b39] py-16 md:py-24">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-[230px] overflow-hidden md:h-[300px]">
          <svg viewBox="0 0 1320 300" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            <path d="M-20 225 C170 120 300 280 470 190 S760 95 920 205 S1150 280 1340 135" fill="none" stroke="#D5DF79" strokeOpacity="0.12" strokeWidth="2"/>
          </svg>
          <img src="/hero-botanical-line.png" alt="" className="absolute bottom-[-28px] left-[3%] h-[175px] w-auto brightness-0 invert opacity-[0.07] md:h-[255px] md:opacity-[0.09]"/>
          <img src="/hero-botanical-line.png" alt="" className="absolute bottom-[-40px] left-[38%] h-[155px] w-auto -rotate-12 brightness-0 invert opacity-[0.06] md:h-[220px] md:opacity-[0.08]"/>
          <img src="/hero-botanical-line.png" alt="" className="absolute bottom-[-32px] right-[4%] h-[170px] w-auto rotate-12 brightness-0 invert opacity-[0.07] md:h-[245px] md:opacity-[0.09]"/>
        </div>
        <div className="page-wrap relative z-10">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 md:mb-10">
            <div><p className="eyebrow mb-2 text-[#E68A6B]">مساحة لكل شغف</p><h2 className="serif text-3xl font-medium text-[#FCFBF7] md:text-[40px]">تسوّق حسب احتياجك</h2></div>
            <Link href="/shop" className="inline-flex items-center gap-2 text-sm text-[#D5DF79] no-underline transition-colors hover:text-white">اكتشف كل المنتجات <ArrowLeft size={16}/></Link>
          </div>
          {query.isLoading ? <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 xl:gap-5">{[1,2,3,4].map(n=><div key={n} className="aspect-[4/4.5] animate-pulse rounded-[1.5rem] bg-white/10"/>)}</div> :
            query.isError ? <ErrorPanel retry={()=>query.refetch()}/> :
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 xl:gap-5">{essentialCategories.map((cat)=><Link key={cat.id} href={`/shop?category=${encodeURIComponent(cat.id)}`} className="group relative block aspect-[4/4.5] overflow-hidden rounded-[1.5rem] bg-[#e4e3c9] no-underline ring-1 ring-white/10 transition hover:ring-[#D5DF79]/70"><img src={cat.image} alt={cat.name} className="h-full w-full object-cover transition duration-700 group-hover:scale-105"/><div className="absolute inset-0 bg-gradient-to-t from-[#263d2e]/80 via-[#263d2e]/5 to-transparent"/><div className="absolute bottom-4 right-4 text-[#fff9e9] md:bottom-5 md:right-5"><span className="mb-1 block text-xs text-[#e8ddb9]">{cat.count} منتج</span><h3 className="text-base font-semibold md:text-xl">{cat.name}</h3></div><ArrowUpLeft className="absolute left-4 top-4 text-white opacity-0 transition group-hover:opacity-100"/></Link>)}</div>}
        </div>
      </section>
      <section className="bg-[#f7f5ed] py-16 md:py-20"><div className="page-wrap">
        <SectionTitle eyebrow="اختيارات غراس" title="الأكثر طلباً" link="/shop"/>
        {query.isLoading ? <LoadingProducts/> : query.isError ? <ErrorPanel retry={()=>query.refetch()}/> : <div className="grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-4">{(storefront?.bestSellers || []).slice(0,4).map(p=><ProductCard key={p.id} product={p}/>)}</div>}
      </div></section>
      {storefront?.featuredProducts?.length ? <section className="page-wrap py-16 md:py-20">
        <div className="relative grid overflow-hidden rounded-[2rem] bg-[#E68A6B] text-[#3b4738] md:grid-cols-[1fr_.8fr]">
          <div className="relative z-10 flex flex-col items-start justify-center p-7 md:p-12"><p className="eyebrow mb-3">عرض الطلب الأول</p><h2 className="serif max-w-lg text-4xl leading-tight md:text-5xl">خصم 30% على طلبك الأول.</h2><p className="mt-4 max-w-md text-sm leading-7">ابدأ رحلتك الزراعية مع غراس واستفد من خصم 30% على أول طلب.</p><Link href="/shop" className="mt-7 rounded-full bg-[#314b39] px-6 py-3 text-sm text-[#F6F0DC] no-underline">ابدأ طلبك الأول</Link></div>
          <Link href={`/product/${storefront.featuredProducts[0].id}`} className="relative min-h-[230px] overflow-hidden no-underline md:min-h-[360px]"><img src={storefront.featuredProducts[0].image} alt={storefront.featuredProducts[0].name} className="absolute inset-0 h-full w-full object-cover"/><div className="absolute inset-0 bg-gradient-to-l from-transparent to-[#E68A6B]/40"/><span className={`absolute bottom-5 right-5 rounded-full px-4 py-2 text-xs ${isOffer(storefront.featuredProducts[0]) ? 'bg-[#E68A6B] text-[#1d3025]' : 'bg-[#F6F0DC] text-[#314b39]'}`}>{storefront.featuredProducts[0].tag || 'اختيار الموسم'}</span></Link>
        </div>
      </section> : null}
      <section className="bg-[#52765B] py-16 text-[#F6F0DC] md:py-20"><div className="page-wrap grid gap-10 md:grid-cols-[.8fr_1.2fr] md:items-center"><div><p className="eyebrow mb-4 text-[#F2B84B]">تعلم، جرّب، انمُ</p><h2 className="serif text-4xl leading-tight md:text-5xl">بدايتك لا تحتاج<br/>إلى خبرة.</h2><p className="mt-5 max-w-sm text-sm leading-7 text-[#e0e6d1]">أدلة بسيطة من خبراء الزراعة لتتعرف على الضوء والري واختيار نباتك الأول.</p><a href="#journal" className="mt-6 inline-flex items-center gap-2 border-b border-[#F2B84B] pb-2 text-sm text-[#F2B84B] no-underline">اقرأ الدليل <ArrowLeft size={15}/></a></div>
        <div id="journal" className="grid gap-3 sm:grid-cols-3">{[['النبتة الأولى','كيف تختار نباتاً يناسب مساحتك؟','01','first-plant'],['ضوء شرفتك','افهم الضوء قبل أن تزرع','02','balcony-light'],['ريّ بلا قلق','متى تحتاج نباتاتك للماء؟','03','watering-basics']].map(([cat,title,num,slug])=><Link href={`/guide/${slug}`} key={num} className="group rounded-2xl border border-white/20 p-5 text-[#F6F0DC] no-underline transition hover:bg-white/10"><span className="serif text-4xl text-[#D5DF79]">{num}</span><p className="mt-8 text-xs text-[#D5DF79]">{cat}</p><h3 className="mt-2 text-base leading-7">{title}</h3><span className="mt-5 flex items-center gap-2 text-xs text-[#e0e6d1]">اقرأ المقال <ArrowLeft size={13}/></span></Link>)}</div></div></section>
      <section id="about" className="page-wrap py-20 text-center md:py-28"><Leaf className="mx-auto mb-5 text-[#E68A6B]" size={27}/><p className="eyebrow mb-4 text-[#E68A6B]">عن غراس</p><h2 className="serif mx-auto max-w-3xl text-4xl leading-tight text-[#314b39] md:text-6xl">نؤمن أن العناية بالأرض تبدأ من البيت.</h2><p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-[#68705b]">غراس متجر كويتي يجمع مستلزمات زراعة مختارة بعناية، ليكون لكل هاوٍ ومبتدئ ومحترف مكان يبدأ منه وينمو معه.</p><a href="mailto:hello@ghiras.store" className="mt-7 inline-flex items-center gap-2 text-sm text-[#52765B] no-underline">تواصل معنا <ArrowLeft size={15}/></a></section>
    </main><Footer/>
  </>;
}

function ShopPage() {
  const search = useSearch();
  const queryClient = useQueryClient();
  const [queryText,setQueryText] = useState(()=>new URLSearchParams(window.location.search).get('q')||'');
  const [category,setCategory] = useState(()=>new URLSearchParams(window.location.search).get('category')||'');
  const [offersOnly,setOffersOnly] = useState(()=>new URLSearchParams(window.location.search).get('collection')==='offers');
  const [level,setLevel] = useState(()=>{
    const value=new URLSearchParams(window.location.search).get('level')||'';
    const aliases:Record<string,string>={'مبتدئ':'beginner','هاوٍ':'hobbyist','محترف':'professional'};
    return aliases[value]||value;
  });
  const [minPrice,setMinPrice] = useState('');
  const [maxPrice,setMaxPrice] = useState('');
  const [sort,setSort] = useState('featured');
  const [mobileFilters,setMobileFilters] = useState(false);
  useEffect(() => {
    const searchParams = new URLSearchParams(search);
    const levelValue = searchParams.get('level') || '';
    const aliases: Record<string, string> = { 'مبتدئ': 'beginner', 'هاوٍ': 'hobbyist', 'محترف': 'professional' };
    setQueryText(searchParams.get('q') || '');
    setCategory(searchParams.get('category') || '');
    setOffersOnly(searchParams.get('collection') === 'offers');
    setLevel(aliases[levelValue] || levelValue);
  }, [search]);
  useEffect(() => {
    const refreshCatalog = () => {
      void queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetStorefrontQueryKey() });
    };

    let disposed = false;
    let removeChannel: (() => void) | undefined;

    void import('@/lib/supabase')
      .then(({ supabase }) => {
        const channel = supabase
          .channel('ghiras-store-products')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'products' },
            refreshCatalog,
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'categories' },
            refreshCatalog,
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') refreshCatalog();
          });

        const cleanup = () => {
          void supabase.removeChannel(channel).catch(() => undefined);
        };
        if (disposed) cleanup();
        else removeChannel = cleanup;
      })
      .catch(() => {
        console.warn(
          'Supabase live updates are unavailable; periodic catalog refresh remains active.',
        );
      });

    return () => {
      disposed = true;
      removeChannel?.();
    };
  }, [queryClient]);
  const params = useMemo<ListProductsParams>(()=>({ q:queryText||undefined, category:category||undefined, level:level||undefined, minPrice:minPrice?Number(minPrice):undefined, maxPrice:maxPrice?Number(maxPrice):undefined, sort:sort as ListProductsParams['sort'] }),[queryText,category,level,minPrice,maxPrice,sort]);
  const result = useListProducts(params,{query:{queryKey:getListProductsQueryKey(params),refetchInterval:30000,refetchIntervalInBackground:false}});
  const visibleProducts = useMemo(() => {
    const products = result.data ?? [];
    return offersOnly ? products.filter(isOffer) : products;
  }, [offersOnly, result.data]);
  const storefront = useGetStorefront({query:{queryKey:getGetStorefrontQueryKey(),refetchInterval:30000,refetchIntervalInBackground:false}});
  const clear = () => {setQueryText('');setCategory('');setLevel('');setMinPrice('');setMaxPrice('');setSort('featured');};
  const filters = <div className="space-y-6">
    <div><label className="mb-2 block text-sm font-semibold">ابحث عن منتج</label><div className="flex items-center gap-2 rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-3"><Search size={17} className="text-[#77816a]"/><input value={queryText} onChange={e=>setQueryText(e.target.value)} placeholder="اسم المنتج..." className="w-full bg-transparent py-3 text-sm outline-none" data-testid="input-product-search"/></div></div>
    <div><label className="mb-2 block text-sm font-semibold">التصنيف</label><select value={category} onChange={e=>setCategory(e.target.value)} className="w-full rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-3 py-3 text-sm outline-none"><option value="">كل التصنيفات</option>{(storefront.data?.categories||[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
     <div><label className="mb-2 block text-sm font-semibold">مستوى الخبرة</label><select value={level} onChange={e=>setLevel(e.target.value)} className="w-full rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-3 py-3 text-sm outline-none"><option value="">كل المستويات</option>{[['beginner','مبتدئ'],['hobbyist','هاوٍ'],['professional','محترف']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
    <div><label className="mb-2 block text-sm font-semibold">السعر (د.ك)</label><div className="grid grid-cols-2 gap-2"><input type="number" min="0" value={minPrice} onChange={e=>setMinPrice(e.target.value)} placeholder="من" className="min-w-0 rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-3 py-3 text-sm"/><input type="number" min="0" value={maxPrice} onChange={e=>setMaxPrice(e.target.value)} placeholder="إلى" className="min-w-0 rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-3 py-3 text-sm"/></div></div>
    <button onClick={clear} className="w-full rounded-full border border-[#52765B] py-2.5 text-sm text-[#52765B]">مسح التصفية</button>
  </div>;
  return <><Header/><main className="page-wrap min-h-[60vh] py-10 md:py-16">
    <div className="mb-10 border-b border-[#ded7c3] pb-8"><p className="eyebrow mb-3 text-[#E68A6B]">كل ما تحتاجه لتنمو</p><h1 className="serif text-4xl text-[#314b39] md:text-6xl">{offersOnly?'هدايا وعروض':'متجر غراس'}</h1><p className="mt-3 text-sm text-[#777a64]">{offersOnly?'منتجات مختارة عليها عروض مميزة.':'اختيارات مدروسة لكل حديقة، مهما كان حجمها.'}</p></div>
    <div className="flex items-center justify-between gap-3 border-b border-[#ded7c3] pb-5"><span className="text-sm text-[#777a64]">{result.isLoading?'—':visibleProducts.length} منتج</span><div className="flex items-center gap-2"><button onClick={()=>setMobileFilters(!mobileFilters)} className="flex items-center gap-2 rounded-full border border-[#dcd5c3] px-4 py-2 text-sm lg:hidden"><SlidersHorizontal size={15}/> تصفية</button><label className="flex items-center gap-2 text-xs text-[#777a64]">ترتيب<select value={sort} onChange={e=>setSort(e.target.value)} className="rounded-full border border-[#dcd5c3] bg-transparent px-3 py-2 text-sm text-[#344a39]"><option value="featured">مميز</option><option value="price-asc">السعر: الأقل</option><option value="price-desc">السعر: الأعلى</option><option value="rating">الأعلى تقييماً</option></select></label></div></div>
    {mobileFilters&&<div className="my-5 rounded-2xl border border-[#ded7c3] p-5 lg:hidden">{filters}</div>}
      <div className="grid gap-9 pt-7 lg:grid-cols-[220px_1fr]"><aside className="hidden lg:block">{filters}</aside><div>{result.isLoading?<LoadingProducts/>:result.isError?<ErrorPanel retry={()=>result.refetch()}/>:visibleProducts.length?<div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3">{visibleProducts.map(p=><ProductCard key={p.id} product={p} showDescription/>)}</div>:<div className="rounded-3xl bg-[#eee8d7] px-6 py-16 text-center"><Sprout className="mx-auto mb-3 text-[#52765B]"/><h3 className="text-lg font-semibold">لم نجد ما تبحث عنه</h3><p className="mt-2 text-sm text-[#777a64]">جرّب تغيير كلمات البحث أو مسح خيارات التصفية.</p><button onClick={clear} className="mt-5 rounded-full bg-[#52765B] px-5 py-2.5 text-sm text-white">مسح التصفية</button></div>}</div></div>
  </main><Footer/></>;
}

function ProductPage() {
  const { id = '' } = useParams<{id:string}>();
  const { data:product,isLoading,isError,refetch } = useGetProduct(id,{query:{queryKey:getGetProductQueryKey(id)}});
  const { add, wish, toggleWish, setCartOpen } = useShopState();
  const [imageIndex,setImageIndex]=useState(0);
  if(isLoading) return <><Header/><main className="page-wrap grid gap-10 py-12 md:grid-cols-2"><div className="aspect-square animate-pulse rounded-[2rem] bg-[#e9e2d1]"/><div className="animate-pulse space-y-5"><div className="h-4 w-1/3 rounded bg-[#e9e2d1]"/><div className="h-10 w-3/4 rounded bg-[#e9e2d1]"/></div></main><Footer/></>;
  if(isError||!product) return <><Header/><main className="page-wrap py-20"><ErrorPanel retry={()=>refetch()}/></main><Footer/></>;
  const gallery=product.images?.length?product.images:[product.image];
  const levelName=({beginner:'مبتدئ',hobbyist:'هاوٍ',professional:'محترف'} as Record<string,string>)[product.level]||product.level;
  const discountPercent=product.oldPrice&&product.oldPrice>product.price?Math.round((1-product.price/product.oldPrice)*100):null;
  return <><Header/><main className="page-wrap py-8 md:py-14">
    <div className="mb-8 flex flex-wrap items-center gap-3"><Link href="/shop" className="inline-flex items-center gap-2 rounded-full border border-[#52765B]/25 bg-white px-4 py-2.5 text-sm text-[#52765B] no-underline transition-colors hover:bg-[#D5DF79]/45"><ArrowLeft size={16}/> العودة إلى المتجر</Link><span className="text-xs text-[#777a64]">{product.categoryName}</span></div>
    <div className="grid gap-9 md:grid-cols-[1.05fr_.95fr] md:gap-16">
      <div><div className="relative overflow-hidden rounded-[2rem] bg-[#e9e2d1]"><img src={gallery[imageIndex]} alt={product.name} className="aspect-square w-full object-cover"/>{gallery.length>1&&<div className="absolute bottom-4 left-4 flex gap-2"><button onClick={()=>setImageIndex(i=>(i-1+gallery.length)%gallery.length)} aria-label="الصورة السابقة" className="grid h-10 w-10 place-items-center rounded-full bg-[#F6F0DC]/90"><ChevronLeft size={19}/></button><button onClick={()=>setImageIndex(i=>(i+1)%gallery.length)} aria-label="الصورة التالية" className="grid h-10 w-10 place-items-center rounded-full bg-[#F6F0DC]/90"><ChevronRight size={19}/></button></div>}</div>{gallery.length>1&&<div className="mt-3 flex gap-3">{gallery.map((img,i)=><button key={img+i} onClick={()=>setImageIndex(i)} className={`h-16 w-16 overflow-hidden rounded-xl border-2 ${i===imageIndex?'border-[#52765B]':'border-transparent'}`}><img src={img} alt="" className="h-full w-full object-cover"/></button>)}</div>}</div>
      <div className="py-1 md:py-6"><p className="eyebrow text-[#E68A6B]">{product.categoryName}</p><h1 className="serif mt-3 text-4xl leading-tight text-[#314b39] md:text-5xl">{product.name}</h1><div className="mt-4 flex items-center gap-3 text-sm text-[#777a64]"><span className="h-1 w-1 rounded-full bg-[#E68A6B]"/><span>{levelName}</span></div>
         <div className="mt-7 flex flex-wrap items-center gap-3"><span className="text-2xl font-semibold text-[#52765B]">{money(product.price)}</span>{product.oldPrice&&<del className="text-sm text-[#9c9886]">{money(product.oldPrice)}</del>}{discountPercent&&<span className="rounded-full bg-[#E68A6B] px-3 py-1 text-xs font-semibold text-[#314b39]">خصم {discountPercent}%</span>}</div>
        <p className="mt-6 border-y border-[#ded7c3] py-6 text-base leading-8 text-[#68705b]">{product.description}</p>
        <div className="mt-5 flex items-center gap-2 text-sm"><span className={`h-2 w-2 rounded-full ${product.stock>0?'bg-[#52765B]':'bg-[#E68A6B]'}`}/>{product.stock>0?`متوفر — ${product.stock} قطع`:'غير متوفر حالياً'}</div>
        <div className="mt-7 flex gap-3"><button disabled={product.stock<=0} onClick={()=>{add(product);setCartOpen(true);}} className="flex flex-1 items-center justify-center gap-3 rounded-full bg-[#52765B] px-6 py-4 text-sm font-semibold text-white transition-colors hover:bg-[#405e48] disabled:cursor-not-allowed disabled:bg-[#9aa69a]"><ShoppingBag size={18}/> {product.stock>0?'أضف للسلة':'نفد المخزون'}</button><button onClick={()=>toggleWish(product.id)} aria-label="أضف للمفضلة" className={`grid h-14 w-14 place-items-center rounded-full border border-[#d7d0bc] ${wish.includes(product.id)?'text-[#E68A6B]':'text-[#52765B]'}`}><Heart fill={wish.includes(product.id)?'currentColor':'none'}/></button></div>
        <div className="mt-6 grid grid-cols-2 gap-3 text-xs text-[#68705b]"><span className="flex items-center gap-2 rounded-xl bg-[#eee9d8] p-3"><Truck size={16}/> توصيل لجميع مناطق الكويت</span><span className="flex items-center gap-2 rounded-xl bg-[#eee9d8] p-3"><PackageCheck size={16}/> الدفع عند الاستلام</span></div>
        <div className="mt-9 rounded-2xl bg-[#e8ead2] p-5"><div className="flex items-center gap-2 font-semibold"><Sprout size={17}/> نصيحة غراس</div><p className="mt-2 text-sm leading-7 text-[#68705b]">ابدأ بخطوات صغيرة وراقب نباتك؛ ستخبرك أوراقه بما يحتاجه.</p></div>
      </div>
    </div>
    <section className="mt-20 border-t border-[#ded7c3] pt-10"><SectionTitle eyebrow="بكل بساطة" title="تفاصيل المنتج"/><p className="max-w-3xl leading-8 text-[#68705b]">{product.description}</p></section>
  </main><Footer/></>;
}

const guideArticles = [
  {
    slug: 'first-plant',
    eyebrow: 'النبتة الأولى',
    title: 'كيف تختار نباتاً يناسب مساحتك؟',
    intro: 'ابدأ بملاحظة المكان الذي تريد أن ينمو فيه النبات، ثم اختر ما يلائم ضوءه ووقتك.',
    sections: [
      ['راقب الضوء أولاً', 'قرب النافذة لا يعني دائماً شمساً مباشرة. لاحظ المكان خلال اليوم واختر نباتاً يناسب مقدار الضوء الذي يصل إليه.'],
      ['ابدأ بنبات مرن', 'النباتات سهلة العناية مثل البوتس تمنح المبتدئ فرصة للتعلم من دون خطوات معقدة.'],
      ['اختر أصيصاً بتصريف جيد', 'فتحة التصريف تساعد على خروج الماء الزائد وتحافظ على صحة الجذور. اسقِ عندما تجف الطبقة العليا من التربة.'],
    ],
    category: 'plants',
  },
  {
    slug: 'balcony-light',
    eyebrow: 'ضوء شرفتك',
    title: 'افهم الضوء قبل أن تزرع',
    intro: 'مكان النبات وكمية الضوء فيه يحددان خياراتك أكثر من مساحة الشرفة نفسها.',
    sections: [
      ['ضوء الصباح ألطف', 'الشمس الصباحية غالباً أقل حرارة من شمس الظهيرة. راقب الظلال قبل تثبيت مكان الأصص.'],
      ['ابدأ بالتدرج', 'إذا نقلت نباتاً إلى مكان أكثر إشراقاً، عرّضه للضوء الجديد تدريجياً لتمنحه فرصة للتأقلم.'],
      ['استفد من المساحة الرأسية', 'الأرفف وحوامل النباتات تساعدك على توزيع الأصص بحسب احتياج كل نبات للضوء.'],
    ],
    category: 'plants',
  },
  {
    slug: 'watering-basics',
    eyebrow: 'ريّ بلا قلق',
    title: 'متى تحتاج نباتاتك للماء؟',
    intro: 'لا يوجد جدول واحد يناسب جميع النباتات؛ افحص التربة واستجب لحاجة كل نبتة.',
    sections: [
      ['افحص التربة بيدك', 'المس الطبقة العليا من التربة. إذا كانت ما تزال رطبة، انتظر قليلاً قبل الري مرة أخرى.'],
      ['اسقِ ببطء', 'وزع الماء على سطح التربة حتى يبدأ الفائض بالخروج من فتحات التصريف. أفرغ الماء المتجمع في الصحن.'],
      ['عدّل حسب الموسم', 'تتغير سرعة جفاف التربة مع الحرارة والضوء. افحص نباتاتك بانتظام بدلاً من الاعتماد على يوم ثابت.'],
    ],
    category: 'irrigation',
  },
] as const;

function GuideArticlePage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const article = guideArticles.find((item) => item.slug === slug);
  if (!article) {
    return <><Header/><main className="page-wrap py-20 text-center"><h1 className="serif text-4xl text-[#314b39]">المقال غير موجود</h1><Link href="/#journal" className="mt-5 inline-flex rounded-full bg-[#52765B] px-6 py-3 text-sm text-white no-underline">العودة إلى دليل الزراعة</Link></main><Footer/></>;
  }
  return <><Header/><main className="page-wrap py-8 md:py-14">
    <div className="mb-8 flex flex-wrap items-center gap-3"><Link href="/#journal" className="inline-flex items-center gap-2 rounded-full border border-[#52765B]/25 bg-white px-4 py-2.5 text-sm text-[#52765B] no-underline transition-colors hover:bg-[#D5DF79]/45"><ArrowLeft size={16}/> العودة إلى دليل الزراعة</Link><span className="text-xs text-[#777a64]">{article.eyebrow}</span></div>
    <section className="grid gap-8 overflow-hidden rounded-[2rem] bg-[#f7f5ed] md:grid-cols-2 md:items-center">
      <div className="px-7 py-10 md:px-12"><p className="eyebrow mb-4 text-[#E68A6B]">{article.eyebrow}</p><h1 className="serif text-4xl leading-tight text-[#314b39] md:text-5xl">{article.title}</h1><p className="mt-5 max-w-lg text-base leading-8 text-[#68705b]">{article.intro}</p></div>
      <img src="/garden-hero.jpg" alt="نباتات خضراء في مساحة مضاءة" className="h-full min-h-[260px] w-full object-cover md:max-h-[430px]"/>
    </section>
    <article className="mx-auto max-w-3xl py-10 md:py-16">
      {article.sections.map(([heading, body], index) => <section key={heading} className="mb-9 border-b border-[#ded7c3] pb-8"><span className="serif text-3xl text-[#E68A6B]">0{index + 1}</span><h2 className="serif mt-3 text-2xl text-[#314b39]">{heading}</h2><p className="mt-3 text-base leading-8 text-[#68705b]">{body}</p></section>)}
      <Link href={`/shop?category=${article.category}`} className="inline-flex items-center gap-2 rounded-full bg-[#52765B] px-6 py-3 text-sm text-[#FCFBF7] no-underline">تسوّق ما يناسبك <ArrowLeft size={16}/></Link>
    </article>
  </main><Footer/></>;
}

function WishlistPage() {
  const {wish}=useShopState();
  const products=useListProducts(undefined,{query:{queryKey:getListProductsQueryKey(undefined)}});
  const saved=(products.data||[]).filter(p=>wish.includes(p.id));
  return <><Header/><main className="page-wrap min-h-[55vh] py-12 md:py-16"><p className="eyebrow mb-3 text-[#E68A6B]">احتفظ بما تحب</p><h1 className="serif text-4xl text-[#314b39] md:text-5xl">قائمة أمنياتك</h1><p className="mt-3 text-sm text-[#777a64]">كل ما أعجبك، في مكان واحد.</p><div className="mt-9">{products.isLoading?<LoadingProducts/>:products.isError?<ErrorPanel retry={()=>products.refetch()}/>:saved.length?<div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">{saved.map(p=><ProductCard key={p.id} product={p}/>)}</div>:<div className="rounded-[2rem] bg-[#eee8d7] px-6 py-16 text-center"><Heart className="mx-auto mb-4 text-[#E68A6B]" size={28}/><h2 className="serif text-3xl text-[#314b39]">لا شيء هنا بعد</h2><p className="mt-2 text-sm text-[#777a64]">احفظ المنتجات التي لفتت انتباهك لتعود إليها بسهولة.</p><Link href="/shop" className="mt-6 inline-flex rounded-full bg-[#52765B] px-6 py-3 text-sm text-white no-underline">تصفّح المتجر</Link></div>}</div></main><Footer/></>;
}

function AccountPage() {
  const {user,isLoaded}=useUser();
  const {signOut}=useClerk();
  const orders=useListOrders({query:{queryKey:getListOrdersQueryKey(),enabled:!!user}});
  const [selected,setSelected]=useState<number|null>(null);
  const detail=useGetOrder(selected ?? 0,{query:{queryKey:getGetOrderQueryKey(selected ?? 0),enabled:!!selected}});
  if(!isLoaded) return <><Header/><main className="page-wrap py-20"><div className="h-36 animate-pulse rounded-3xl bg-[#e9e2d1]"/></main><Footer/></>;
  if(!user) return <><Header/><main className="page-wrap py-20 text-center"><CircleUserRound className="mx-auto mb-4 text-[#52765B]" size={34}/><h1 className="serif text-4xl">ملفك ينمو هنا</h1><p className="mt-3 text-sm text-[#777a64]">سجّل الدخول لمتابعة طلباتك وبيانات حسابك.</p><Link href="/sign-in" className="mt-6 inline-flex rounded-full bg-[#52765B] px-7 py-3 text-sm text-white no-underline">تسجيل الدخول</Link></main><Footer/></>;
  return <><Header/><main className="page-wrap min-h-[60vh] py-12 md:py-16">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#ded7c3] pb-8"><div><p className="eyebrow mb-2 text-[#E68A6B]">مساحتك في غراس</p><h1 className="serif text-4xl text-[#314b39] md:text-5xl">أهلاً، {user.firstName||'بك'}</h1><p className="mt-2 text-sm text-[#777a64]">{user.primaryEmailAddress?.emailAddress}</p></div><button onClick={()=>signOut({redirectUrl:basePath||'/'})} className="flex items-center gap-2 rounded-full border border-[#d7d0bc] px-5 py-2.5 text-sm text-[#52765B]"><LogOut size={16}/> تسجيل الخروج</button></div>
    <div className="mt-9 grid gap-8 md:grid-cols-[.7fr_1.3fr]"><aside className="h-fit rounded-3xl bg-[#e8ead2] p-6"><UserRound className="mb-4 text-[#52765B]" size={25}/><h2 className="font-semibold">بيانات الحساب</h2><p className="mt-3 text-sm leading-7 text-[#68705b]">{user.fullName}</p><p className="text-sm text-[#68705b]">{user.primaryEmailAddress?.emailAddress}</p></aside><section><h2 className="serif mb-5 text-3xl text-[#314b39]">سجل الطلبات</h2>{orders.isLoading?<div className="h-40 animate-pulse rounded-3xl bg-[#e9e2d1]"/>:orders.isError?<ErrorPanel retry={()=>orders.refetch()}/>:orders.data?.length?<div className="space-y-3">{orders.data.map(order=><div key={order.id} className="rounded-2xl border border-[#ded7c3] bg-[#f9f5e9] p-5"><button onClick={()=>setSelected(selected===order.id?null:order.id)} className="flex w-full items-center justify-between gap-3 text-right"><div><span className="block font-semibold">طلب رقم {order.id}</span><span className="mt-1 block text-xs text-[#777a64]">{new Date(order.createdAt).toLocaleDateString('ar-KW')} · {order.items.length} منتجات</span></div><div className="flex items-center gap-3"><span className="text-sm font-semibold text-[#52765B]">{money(order.total)}</span><ChevronDown size={17}/></div></button>{selected===order.id&&<div className="mt-4 border-t border-[#ded7c3] pt-4 text-sm">{detail.isLoading?<p>جارٍ تحميل تفاصيل الطلب...</p>:detail.isError?<p className="text-[#9c604a]">تعذر تحميل التفاصيل.</p>:detail.data&&<><p className="mb-3 text-[#68705b]">الحالة: {orderStatusLabel(detail.data.status)}</p>{detail.data.items.map(item=><div key={item.productId} className="flex justify-between py-2"><span>{item.name} × {item.quantity}</span><span>{money(item.unitPrice*item.quantity)}</span></div>)}<p className="mt-3 border-t border-[#ded7c3] pt-3 font-semibold">قيمة المنتجات: {money(detail.data.total)}</p></>}</div>}</div>)}</div>:<div className="rounded-3xl bg-[#eee8d7] p-10 text-center"><PackageCheck className="mx-auto mb-3 text-[#52765B]"/><p className="font-semibold">لا توجد طلبات بعد</p><p className="mt-2 text-sm text-[#777a64]">ستجد طلباتك هنا بعد أول جولة تسوق.</p><Link href="/shop" className="mt-5 inline-flex text-sm text-[#52765B] no-underline">تسوّق الآن <ArrowLeft size={15}/></Link></div>}</section></div>
  </main><Footer/></>;
}

function CartAndCheckout() {
  const {cart,cartOpen,setCartOpen,checkoutOpen,setCheckoutOpen,quantity,setCart}=useShopState();
  const {isLoaded,isSignedIn,user}=useUser();
  const createOrder=useCreateOrder();
  const client=useQueryClient();
  const [location,setLocation]=useLocation();
  const search=useSearch();
  const total=cart.reduce((sum,line)=>sum+line.product.price*line.quantity,0);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState<Order|null>(null);
  const [checkoutMode,setCheckoutMode]=useState<'choice'|'guest'|'account'>('choice');
  useEffect(()=>{
    if(isLoaded)setCheckoutMode(isSignedIn?'account':'choice');
  },[isLoaded,isSignedIn]);
  useEffect(()=>{
    if(location!=='/'||new URLSearchParams(search).get('resumeCheckout')!=='1')return;
    setCheckoutOpen(true);
    setCartOpen(false);
    setLocation('/',{replace:true});
  },[location,search,setCheckoutOpen,setCartOpen,setLocation]);
  const beginAuthentication=()=>{setCheckoutOpen(false);setCartOpen(false);};
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setError('');
    const form=new FormData(event.currentTarget);
    createOrder.mutate({data:{
      customerName:String(form.get('customerName')),email:String(form.get('email')),phone:String(form.get('phone')),
      city:String(form.get('city')),address:String(form.get('address')),notes:String(form.get('notes')||''),
      paymentMethod:'cash-on-delivery',items:cart.map(line=>({productId:line.product.id,quantity:line.quantity})),
       }},{onSuccess:order=>{setSuccess(order);setCart([]);setCartOpen(false);client.invalidateQueries({queryKey:getListOrdersQueryKey()});},onError:()=>setError('تعذر حفظ طلبك الآن. يرجى المحاولة مجدداً.')});
  };
  const showCheckoutForm=isLoaded&&(isSignedIn||checkoutMode==='guest');
  return <>
    {cartOpen&&<div className="fixed inset-0 z-50 bg-[#1d3025]/35" onMouseDown={e=>{if(e.target===e.currentTarget)setCartOpen(false)}}><aside className="absolute bottom-0 left-0 top-0 flex w-full max-w-[460px] flex-col bg-[#FCFBF7] p-6 shadow-xl" dir="rtl"><div className="flex items-center justify-between border-b border-[#ded7c3] pb-5"><div><h2 className="serif text-3xl">سلتك</h2><p className="mt-1 text-xs text-[#777a64]">{cart.reduce((n,l)=>n+l.quantity,0)} منتجات مختارة</p></div><button onClick={()=>setCartOpen(false)} aria-label="إغلاق السلة" className="rounded-full p-2 hover:bg-[#e9e2d1]"><X/></button></div>
      <div className="flex-1 overflow-y-auto py-5">{cart.length?cart.map(line=><div key={line.product.id} className="flex gap-4 border-b border-[#e4dcc9] py-4"><img src={line.product.image} alt={line.product.name} className="h-24 w-20 rounded-xl object-cover"/><div className="flex flex-1 flex-col"><p className="font-semibold">{line.product.name}</p><p className="mt-1 text-sm text-[#777a64]">{money(line.product.price)}</p><div className="mt-auto flex items-center justify-between"><div className="flex items-center gap-3 rounded-full border border-[#d7d0bc] px-2 py-1"><button onClick={()=>quantity(line.product.id,-1)} aria-label="تقليل الكمية"><Minus size={13}/></button><span className="text-sm">{line.quantity}</span><button onClick={()=>quantity(line.product.id,1)} aria-label="زيادة الكمية"><Plus size={13}/></button></div><span className="text-sm font-semibold">{money(line.product.price*line.quantity)}</span></div></div></div>):<div className="grid h-full place-items-center text-center"><div><ShoppingBag className="mx-auto mb-3 text-[#52765B]" size={28}/><p className="font-semibold">سلتك تنتظر أول اختيار</p><button onClick={()=>setCartOpen(false)} className="mt-4 text-sm text-[#52765B]">تابع التسوق</button></div></div>}</div>
      {cart.length>0&&<div className="border-t border-[#ded7c3] pt-5"><div className="mb-1 flex justify-between text-sm"><span>قيمة المنتجات</span><b className="text-[#52765B]">{money(total)}</b></div><p className="mb-4 text-xs text-[#777a64]">تُؤكد رسوم التوصيل بعد إرسال الطلب.</p><button onClick={()=>{setCartOpen(false);setCheckoutOpen(true)}} className="w-full rounded-full bg-[#52765B] py-4 text-sm font-semibold text-[#F6F0DC]">متابعة إلى إتمام الطلب</button><p className="mt-3 text-center text-xs text-[#777a64]">الدفع نقداً عند الاستلام · التوصيل داخل الكويت</p></div>}</aside></div>}
    {checkoutOpen&&<div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-[#1d3025]/45 p-4" onMouseDown={e=>{if(e.target===e.currentTarget)setCheckoutOpen(false)}}><section className="my-6 w-full max-w-[650px] rounded-[2rem] bg-[#FCFBF7] p-6 md:p-9" dir="rtl"><div className="flex items-center justify-between border-b border-[#ded7c3] pb-4"><div><p className="eyebrow text-[#E68A6B]">خطوة أخيرة</p><h2 className="serif mt-1 text-3xl">إتمام الطلب</h2></div><button aria-label="إغلاق" onClick={()=>setCheckoutOpen(false)}><X/></button></div>
        {success?<div className="py-10 text-center"><Check className="mx-auto mb-4 rounded-full bg-[#D5DF79] p-2 text-[#314b39]" size={48}/><h3 className="serif text-3xl">شكراً لطلبك</h3><p className="mt-2 text-sm text-[#777a64]">رقم طلبك {success.id} · قيمة المنتجات {money(success.total)}</p><p className="mx-auto mt-3 max-w-md text-sm leading-7 text-[#68705b]">{success.confirmationEmailStatus==='sent'?'أرسلنا رسالة تأكيد الطلب إلى بريدك الإلكتروني.':'تم حفظ طلبك، لكن تعذر إرسال رسالة التأكيد بالبريد حالياً.'}</p></div>:<>
          {!isLoaded?<div className="mt-5 rounded-2xl bg-[#f6f0dc] p-5 text-center text-sm text-[#68705b]" role="status">جارٍ تحميل خيارات الحساب...</div>:isSignedIn?<div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#e9e7d2] p-4 text-sm"><span className="font-semibold text-[#314b39]">المتابعة بحسابك</span><span className="text-[#68705b]" dir="ltr">{user?.primaryEmailAddress?.emailAddress}</span></div>:<div className="mt-5 rounded-2xl border border-[#ded7c3] bg-[#f8f5eb] p-4"><p className="text-sm font-semibold text-[#314b39]">اختر طريقة إتمام الطلب</p>{checkoutMode==='guest'?<div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs leading-6 text-[#68705b]">تتابع كضيف، ويمكنك تسجيل الدخول أو إنشاء حساب بدلاً من ذلك.</p><button type="button" onClick={()=>setCheckoutMode('choice')} className="text-xs font-semibold text-[#52765B] underline underline-offset-4">تغيير الطريقة</button></div>:<div className="mt-3 grid gap-2 sm:grid-cols-3"><button type="button" onClick={()=>setCheckoutMode('guest')} className="rounded-xl bg-[#52765B] px-3 py-3 text-sm font-semibold text-white transition hover:bg-[#405e48]">المتابعة كضيف</button><Link href="/sign-in?resumeCheckout=1" onClick={beginAuthentication} className="rounded-xl border border-[#52765B] px-3 py-3 text-center text-sm font-semibold text-[#52765B] no-underline transition hover:bg-[#e9e7d2]">تسجيل الدخول</Link><Link href="/sign-up?resumeCheckout=1" onClick={beginAuthentication} className="rounded-xl border border-[#d8a08c] px-3 py-3 text-center text-sm font-semibold text-[#9c604a] no-underline transition hover:bg-[#fbede7]">إنشاء حساب</Link></div>}{checkoutMode==='guest'&&<div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs"><Link href="/sign-in?resumeCheckout=1" onClick={beginAuthentication} className="text-[#52765B] underline underline-offset-4">تسجيل الدخول</Link><Link href="/sign-up?resumeCheckout=1" onClick={beginAuthentication} className="text-[#9c604a] underline underline-offset-4">إنشاء حساب جديد</Link></div>}</div>}
          {showCheckoutForm&&<form onSubmit={submit} className="mt-5"><div className="mb-5 rounded-2xl bg-[#e9e7d2] p-4"><div className="flex justify-between text-sm"><span>عدد المنتجات: {cart.reduce((n,l)=>n+l.quantity,0)}</span><b>{money(total)}</b></div><p className="mt-2 text-xs text-[#68705b]">قيمة المنتجات قبل رسوم التوصيل · الدفع نقداً عند الاستلام فقط</p></div><div className="grid gap-4 sm:grid-cols-2">{[['customerName','الاسم الكامل','text'],['email','البريد الإلكتروني','email'],['phone','رقم الهاتف','tel'],['city','المدينة','text']].map(([name,label,type])=><label key={name} className="text-xs font-semibold">{label}<input required name={name} type={type} defaultValue={name==='customerName'?user?.fullName||'':name==='email'?user?.primaryEmailAddress?.emailAddress||'':undefined} className="mt-2 w-full rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-4 py-3 text-sm font-normal outline-none focus:border-[#52765B]"/></label>)}</div><label className="mt-4 block text-xs font-semibold">العنوان بالتفصيل<textarea required name="address" minLength={5} rows={3} className="mt-2 w-full resize-none rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-4 py-3 text-sm font-normal outline-none focus:border-[#52765B]"/></label><label className="mt-4 block text-xs font-semibold">ملاحظات (اختياري)<textarea name="notes" rows={2} className="mt-2 w-full resize-none rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-4 py-3 text-sm font-normal outline-none focus:border-[#52765B]"/></label>{error&&<p role="alert" className="mt-4 text-sm text-[#b45c45]">{error}</p>}<button disabled={createOrder.isPending||cart.length===0} className="mt-6 w-full rounded-full bg-[#52765B] py-4 text-sm font-semibold text-[#F6F0DC] disabled:opacity-60">{createOrder.isPending?'جارٍ تأكيد الطلب...':'تأكيد الطلب'}</button></form>}
        </>}
    </section></div>}
  </>;
}

function SignInPage() {
  const resumeCheckout=new URLSearchParams(useSearch()).get('resumeCheckout')==='1';
  const resumeQuery=resumeCheckout?'?resumeCheckout=1':'';
  return <div className="auth-bg flex min-h-[100dvh] flex-col items-center justify-center px-4 py-10"><Link href="/" className="serif mb-6 text-4xl text-[#52765B] no-underline">غراس</Link><p className="mb-5 text-sm text-[#68705b]">مرحباً بعودتك إلى مساحتك الخضراء</p><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up${resumeQuery}`} forceRedirectUrl={resumeCheckout?checkoutReturnUrl:undefined}/></div>;
}
function SignUpPage() {
  const resumeCheckout=new URLSearchParams(useSearch()).get('resumeCheckout')==='1';
  const resumeQuery=resumeCheckout?'?resumeCheckout=1':'';
  return <div className="auth-bg flex min-h-[100dvh] flex-col items-center justify-center px-4 py-10"><Link href="/" className="serif mb-6 text-4xl text-[#52765B] no-underline">غراس</Link><p className="mb-5 text-sm text-[#68705b]">ابدأ رحلتك الصغيرة مع غراس</p><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in${resumeQuery}`} forceRedirectUrl={resumeCheckout?checkoutReturnUrl:undefined}/></div>;
}
function ProtectedAccount() { const {isLoaded,isSignedIn}=useUser(); if(!isLoaded)return <div className="min-h-[60vh] animate-pulse bg-[#eee8d7]"/>; return isSignedIn?<AccountPage/>:<SignInPrompt/>; }
function SignInPrompt(){return <><Header/><main className="page-wrap py-24 text-center"><h1 className="serif text-4xl">هذه المساحة لك</h1><p className="mt-3 text-sm text-[#777a64]">سجّل الدخول للاطلاع على طلباتك.</p><Link href="/sign-in" className="mt-6 inline-flex rounded-full bg-[#52765B] px-6 py-3 text-sm text-white no-underline">تسجيل الدخول</Link></main><Footer/></>}

function HomeRedirect(){return <HomePage/>;}
function RouterContent(){
  const [location,setLocation]=useLocation();
  return <ErrorBoundary resetKey={location}><StoreProvider><Switch>
    <Route path="/" component={HomeRedirect}/>
    <Route path="/shop" component={ShopPage}/>
    <Route path="/product/:id" component={ProductPage}/>
    <Route path="/guide/:slug" component={GuideArticlePage}/>
    <Route path="/wishlist" component={WishlistPage}/>
    <Route path="/account" component={ProtectedAccount}/>
    <Route path="/sign-in/*?" component={SignInPage}/>
    <Route path="/sign-up/*?" component={SignUpPage}/>
    <Route component={NotFound}/>
  </Switch><CartAndCheckout/></StoreProvider></ErrorBoundary>;
}
function ClerkRoutes(){
  const [,setLocation]=useLocation();
  return <ClerkProvider publishableKey={clerkPubKey} proxyUrl={clerkProxyUrl} appearance={{
    options:{logoPlacement:'inside',logoLinkUrl:basePath||'/',logoImageUrl:`${window.location.origin}${basePath}/logo.svg`},
    variables:{colorPrimary:'#52765B',colorForeground:'#314b39',colorMutedForeground:'#68705b',colorDanger:'#b95e48',colorBackground:'#FCFBF7',colorInput:'#fbf7e9',colorInputForeground:'#314b39',colorNeutral:'#314b39',fontFamily:"'IBM Plex Sans Arabic', sans-serif",borderRadius:'1rem'},
    elements:{rootBox:'w-full flex justify-center',cardBox:'bg-[#FCFBF7] rounded-[1.5rem] w-[440px] max-w-full overflow-hidden',card:'!shadow-none !border border-[#ded7c3] !bg-transparent',footer:'!shadow-none !bg-transparent',headerTitle:'text-[#314b39]',headerSubtitle:'text-[#68705b]',formFieldLabel:'text-[#314b39]',formFieldInput:'bg-[#fbf7e9] border-[#ded7c3]',formButtonPrimary:'bg-[#52765B] hover:bg-[#405e48]',footerActionLink:'text-[#52765B]',footerActionText:'text-[#68705b]'}
   }} signInUrl={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`}
  localization={ghirasClerkLocalization}
  routerPush={to=>setLocation(stripBase(to))} routerReplace={to=>setLocation(stripBase(to),{replace:true})}>
    <div dir="rtl" className="min-h-[100dvh]">
      <ClerkQueryClientCacheInvalidator/>
      <RouterContent/>
    </div>
  </ClerkProvider>;
}
function ClerkQueryClientCacheInvalidator(){
  const {addListener}=useClerk();
  const client=useQueryClient();
  const previousUserId=useRef<string|null|undefined>(undefined);
  useEffect(()=>{
    const unsubscribe=addListener(({user})=>{
      const userId=user?.id??null;
      if(previousUserId.current!==undefined&&previousUserId.current!==userId)client.clear();
      previousUserId.current=userId;
    });
    return unsubscribe;
  },[addListener,client]);
  return null;
}
function App(){
  if(!clerkPubKey) return <div className="grid min-h-[100dvh] place-items-center bg-[#FCFBF7] p-6 text-center" dir="rtl"><div><p className="serif text-4xl text-[#52765B]">غراس</p><p className="mt-3 text-sm text-[#68705b]">تعذر تحميل إعداد تسجيل الدخول. يرجى المحاولة لاحقاً.</p></div></div>;
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={basePath}><ClerkRoutes/></WouterRouter><Toaster/></TooltipProvider></QueryClientProvider>;
}
export default App;
