import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  getGetProductQueryKey, getGetStorefrontQueryKey, getListOrdersQueryKey, getListProductsQueryKey,
  useCancelStripeCheckoutSession, useCreateOrder, useCreateStripeCheckoutSession, useGetStripeCheckoutStatus,
  useGetProduct, useGetStorefront, useListOrders, useListProducts, useTrackGuestOrder,
  type GuestTrackedOrder, type ListProductsParams, type Order, type Product, type StripeCheckoutStatus,
} from '@workspace/api-client-react';
import { useAuth, getUserFullName, SupabaseAuthProvider } from '@/lib/auth-context';
import { loginWithSession, registerWithSession } from '@/lib/auth-flows';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';
import { Link, Route, Router as WouterRouter, Switch, useLocation, useParams, useSearch } from 'wouter';
import {
  ArrowLeft, ArrowUpLeft, Check, ChevronDown, ChevronLeft, ChevronRight, Flower2, Gift, Heart, Leaf, Menu, Minus,
  PackageCheck, Plus, Search, ShoppingBag, SlidersHorizontal, Sprout, UserRound, X, Truck,
  Mail, MapPin, LogOut, CircleUserRound,
} from 'lucide-react';
import NotFound from '@/pages/not-found';
import GardeningAssistantPage from '@/pages/gardening-assistant';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';

import {
  experienceLevels,
  getExperienceLevelHref,
  getShopLevelFilter,
} from '@/lib/experience-level-routing';

type CartLine = { product: Product; quantity: number };
const queryClient = new QueryClient();
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const isOffer = (product: Product) => product.tag === 'عرض خاص' || (product.oldPrice != null && product.oldPrice > product.price);
const money = (value: number) => `${Number(value || 0).toFixed(3)} د.ك`;
const guestTrackingHref = (token: string) => `/order-tracking#token=${encodeURIComponent(token)}`;
function authErrorMessage(message: string, action: 'login' | 'signup') {
  const normalized = message.toLowerCase();
  if (
    action === 'signup' &&
    (normalized.includes('already registered') ||
      normalized.includes('already exists') ||
      normalized.includes('user exists'))
  ) {
    return 'هذا البريد مرتبط بحساب موجود. جرّب تسجيل الدخول بدلاً من إنشاء حساب جديد.';
  }
  if (action === 'login' && normalized.includes('invalid login credentials')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (
    normalized.includes('email not confirmed') ||
    normalized.includes('email confirmation required')
  ) {
    return 'تعذّر تسجيل الدخول فوراً لأن تأكيد البريد ما زال مفعّلاً في Supabase. عطّل Confirm email من Authentication > Providers > Email.';
  }
  if (
    normalized.includes('error sending confirmation email') ||
    normalized.includes('failed to send email') ||
    normalized.includes('unable to send email') ||
    normalized.includes('smtp')
  ) {
    return 'تعذّر على Supabase إرسال رسالة التفعيل. تحقّق من إعداد البريد، أو عطّل Confirm email إذا كنت تريد التسجيل الفوري.';
  }
  if (normalized.includes('password')) {
    return `تعذر إتمام العملية بسبب كلمة المرور: ${message}`;
  }
  return `${action === 'login' ? 'تعذر تسجيل الدخول' : 'تعذر إنشاء الحساب'}: ${message}`;
}
const authExceptionMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
function checkoutErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'data' in error) {
    const data=(error as {data?:unknown}).data;
    if(data&&typeof data==='object'&&'error' in data&&typeof (data as {error?:unknown}).error==='string') {
      return (data as {error:string}).error;
    }
  }
  return 'تعذر إتمام الطلب. لم يتم تحصيل أي مبلغ؛ تحقق من اتصالك أو اختر الدفع عند الاستلام.';
}
const orderStatusLabel = (status: string) => ({
  awaiting_payment: 'بانتظار الدفع',
  received: 'تم استلام الطلب',
  confirmed: 'تم تأكيد الطلب',
  preparing: 'قيد التجهيز',
  shipped: 'تم شحن الطلب',
  delivered: 'تم التوصيل',
  cancelled: 'ملغي',
}[status] || status);
const paymentStatusLabel = (status: string) => ({
  'not-required': 'الدفع عند الاستلام',
  pending: 'بانتظار الدفع الإلكتروني',
  paid: 'تم الدفع إلكترونياً',
  failed: 'تعذر الدفع',
}[status] || status);
const experienceLevelIcons = {
  beginner: Sprout,
  hobbyist: Leaf,
  professional: Flower2,
};
const cartKey = 'ghiras-cart-v1';
const wishKey = 'ghiras-wishlist-v1';
function readStorage<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}

function useStore() {
  const { user, isLoaded } = useAuth();
  const { toast } = useToast();
  const [cart, setCart] = useState<CartLine[]>(() => readStorage<CartLine[]>(cartKey, []));
  const [guestWish, setGuestWish] = useState<string[]>(() => readStorage<string[]>(wishKey, []));
  const [accountWish, setAccountWish] = useState<{ userId: string; ids: string[] } | null>(null);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  useEffect(() => { localStorage.setItem(cartKey, JSON.stringify(cart)); }, [cart]);
  useEffect(() => {
    if (user) return;
    if (guestWish.length) localStorage.setItem(wishKey, JSON.stringify(guestWish));
    else localStorage.removeItem(wishKey);
  }, [guestWish, user]);
  useEffect(() => {
    if (!isLoaded) return;
    if (!user) {
      setAccountWish(null);
      setFavoritesLoading(false);
      return;
    }

    let active = true;
    const userId = user.id;
    const guestFavorites = [...guestWish];
    setFavoritesLoading(true);
    void (async () => {
      const { data, error } = await supabase
        .from('favorites')
        .select('product_id')
        .eq('user_id', userId);
      if (error) throw error;

      const savedIds = (data ?? []).map((favorite) => favorite.product_id);
      const savedSet = new Set(savedIds);
      const favoritesToCopy = guestFavorites.filter((id) => !savedSet.has(id));
      if (favoritesToCopy.length) {
        const { error: insertError } = await supabase
          .from('favorites')
          .upsert(
            favoritesToCopy.map((productId) => ({ user_id: userId, product_id: productId })),
            { onConflict: 'user_id,product_id', ignoreDuplicates: true },
          );
        if (insertError) throw insertError;
      }

      if (!active) return;
      setAccountWish({ userId, ids: [...new Set([...savedIds, ...guestFavorites])] });
      if (guestFavorites.length) {
        setGuestWish([]);
        localStorage.removeItem(wishKey);
      }
      setFavoritesLoading(false);
    })().catch(() => {
      if (!active) return;
      setFavoritesLoading(false);
      toast({
        title: 'تعذر تحميل المفضلة',
        description: 'حاول مجدداً بعد التحقق من اتصالك.',
        variant: 'destructive',
      });
    });

    return () => { active = false; };
  }, [guestWish, isLoaded, toast, user]);

  const wish = user
    ? accountWish?.userId === user.id ? accountWish.ids : []
    : guestWish;
  const add = (product: Product) => setCart(old => {
    const found = old.find(line => line.product.id === product.id);
    return found ? old.map(line => line.product.id === product.id ? { ...line, quantity: Math.min(99, line.quantity + 1) } : line) : [...old, { product, quantity: 1 }];
  });
  const quantity = (id: string, amount: number) => setCart(old => old.map(line => line.product.id === id ? { ...line, quantity: Math.min(99, line.quantity + amount) } : line).filter(line => line.quantity > 0));
  const toggleWish = (id: string) => {
    if (!user) {
      setGuestWish((old) => old.includes(id) ? old.filter((value) => value !== id) : [...old, id]);
      return;
    }
    if (favoritesLoading) return;

    const current = accountWish?.userId === user.id ? accountWish.ids : [];
    const wasSaved = current.includes(id);
    const next = wasSaved ? current.filter((value) => value !== id) : [...current, id];
    setAccountWish({ userId: user.id, ids: next });
    const write = wasSaved
      ? supabase.from('favorites').delete().eq('user_id', user.id).eq('product_id', id)
      : supabase.from('favorites').insert({ user_id: user.id, product_id: id });
    void write.then(({ error }) => {
      if (!error) return;
      setAccountWish((saved) => {
        if (!saved || saved.userId !== user.id) return saved;
        const ids = wasSaved
          ? [...new Set([...saved.ids, id])]
          : saved.ids.filter((value) => value !== id);
        return { userId: user.id, ids };
      });
      toast({
        title: 'تعذر تحديث المفضلة',
        description: 'حاول مجدداً بعد التحقق من اتصالك.',
        variant: 'destructive',
      });
    });
  };
  return { cart, wish, cartOpen, setCartOpen, checkoutOpen, setCheckoutOpen, add, quantity, toggleWish, setCart, favoritesLoading };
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
  const { user, isLoaded, isSignedIn, signOut } = useAuth();
  const { toast } = useToast();
  const displayName = getUserFullName(user);
  const [location, setLocation] = useLocation();
  const search = useSearch();
  const [hash, setHash] = useState(() => window.location.hash);
  const [navVisible, setNavVisible] = useState(true);
  const navRef = useRef<HTMLElement | null>(null);
  const storeMenuRef = useRef<HTMLDivElement | null>(null);
  const storeMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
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
    if (!accountMenuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!accountMenuRef.current?.contains(event.target as Node)) setAccountMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [accountMenuOpen]);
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
  const links = [['الرئيسية', '/'], ['المتجر', '/shop'], ['المزارع الذكي', '/gardening-assistant']];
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
  const handleSignOut = () => {
    void signOut().then(() => {
      setAccountMenuOpen(false);
      setMobileNav(false);
      setLocation('/');
    }).catch(() => {
      toast({ title: 'تعذر تسجيل الخروج', description: 'حاول مرة أخرى.', variant: 'destructive' });
    });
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
    <div className="bg-[#52765B] px-4 py-2 text-center text-xs text-[#F6F0DC]">توصيل داخل الكويت <span className="mx-2 text-[#F2B84B]">·</span> الدفع عند الاستلام أو بالبطاقة</div>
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
          {isLoaded && isSignedIn ? <div className="relative hidden sm:block" ref={accountMenuRef}>
            <button type="button" aria-expanded={accountMenuOpen} aria-label={`قائمة حساب ${displayName || 'المستخدم'}`} onClick={() => setAccountMenuOpen((open) => !open)} className="flex h-10 items-center gap-2 rounded-full px-3 text-sm text-[#52765B] transition hover:bg-[#D5DF79]/45">
              <UserRound size={18}/><span className="hidden max-w-32 truncate md:inline">{displayName || 'حسابي'}</span><ChevronDown size={14} className="hidden md:block"/>
            </button>
            {accountMenuOpen && <div className="absolute left-0 top-full z-50 mt-2 w-48 rounded-2xl border border-[#52765B]/10 bg-white p-2 shadow-[0_14px_38px_rgba(49,75,57,0.16)]">
              <Link href="/account" onClick={() => setAccountMenuOpen(false)} className="block rounded-xl px-3 py-2.5 text-sm text-[#52765B] no-underline hover:bg-[#D5DF79]/45">حسابي</Link>
              <button type="button" onClick={handleSignOut} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-[#9c604a] transition hover:bg-[#E68A6B]/10"><LogOut size={15}/> تسجيل الخروج</button>
            </div>}
          </div> : isLoaded ? <div className="hidden items-center gap-1 sm:flex">
            <Link href="/sign-in" className="hidden rounded-full px-2 py-2 text-[11px] text-[#52765B] no-underline transition hover:bg-[#D5DF79]/45 md:inline-flex">تسجيل الدخول</Link>
            <Link href="/sign-up" className="hidden rounded-full bg-[#52765B] px-2.5 py-2 text-[11px] font-semibold text-white no-underline transition hover:bg-[#405e48] md:inline-flex">إنشاء حساب</Link>
            <Link href="/sign-in" aria-label="تسجيل الدخول" className="grid h-10 w-10 place-items-center rounded-full transition hover:bg-[#D5DF79]/45 md:hidden"><UserRound size={19}/></Link>
          </div> : <span aria-label="جارٍ تحميل الحساب" className="grid h-10 w-10 place-items-center text-[#52765B]"><UserRound size={19}/></span>}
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
          {isLoaded && isSignedIn ? <>
            <Link onClick={() => { setMobileNav(false); setMobileStoreOpen(false); }} href="/account" className="block rounded-full px-5 py-3 text-sm font-semibold text-[#52765B] no-underline hover:bg-[#D5DF79]/45">أهلاً، {displayName || 'حسابي'}</Link>
            <button type="button" onClick={handleSignOut} className="flex w-full items-center gap-2 rounded-full px-5 py-3 text-right text-sm text-[#9c604a] hover:bg-[#E68A6B]/10"><LogOut size={16}/> تسجيل الخروج</button>
          </> : isLoaded ? <>
            <Link onClick={() => { setMobileNav(false); setMobileStoreOpen(false); }} href="/sign-in" className="block rounded-full px-5 py-3 text-sm text-[#52765B] no-underline hover:bg-[#D5DF79]/45">تسجيل الدخول</Link>
            <Link onClick={() => { setMobileNav(false); setMobileStoreOpen(false); }} href="/sign-up" className="block rounded-full px-5 py-3 text-sm font-semibold text-[#9c604a] no-underline hover:bg-[#E68A6B]/10">إنشاء حساب</Link>
          </> : <p className="px-5 py-3 text-sm text-[#777a64]" role="status">جارٍ تحميل الحساب...</p>}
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
  const { add, wish, toggleWish, setCartOpen, favoritesLoading } = useShopState();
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
      <button disabled={favoritesLoading} onClick={()=>toggleWish(product.id)} aria-label={saved?'إزالة من المفضلة':'أضف للمفضلة'} className={`absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-[#F6F0DC]/90 transition disabled:cursor-wait disabled:opacity-60 ${saved?'text-[#E68A6B]':'text-[#52765B]'}`}><Heart size={17} fill={saved?'currentColor':'none'}/></button>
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
  const [, setLocation] = useLocation();
  const showSignupWelcome = new URLSearchParams(useSearch()).get('welcome') === 'signup';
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
    {showSignupWelcome&&<section role="status" aria-live="polite" className="page-wrap mt-5 rounded-3xl border border-[#52765B]/15 bg-[#e8ead2] px-5 py-5 text-[#314b39] shadow-sm sm:px-7">
      <div className="flex items-start justify-between gap-4">
        <div><h2 className="serif text-2xl">أهلاً بك في غراس 🌱</h2><p className="mt-2 text-sm leading-7">تم إنشاء حسابك بنجاح! يسعدنا انضمامك إلينا، ونتمنى لك تجربة ممتعة في عالم الزراعة.</p></div>
        <button type="button" aria-label="إغلاق رسالة الترحيب" onClick={()=>setLocation('/')} className="rounded-full px-3 py-1 text-sm text-[#52765B] hover:bg-white/60">إغلاق</button>
      </div>
    </section>}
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
            {experienceLevels.map(({ title, level }) => {
              const Icon = experienceLevelIcons[level];
              return (
              <Link
                key={level}
                href={getExperienceLevelHref(level)}
                aria-label={`تصفح منتجات مستوى ${title}`}
                className="group inline-flex min-w-0 min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#52765B]/35 bg-[#FCFBF7]/90 px-2 py-2.5 text-[13px] font-semibold text-[#314b39] no-underline shadow-[0_4px_10px_rgba(31,53,39,0.08)] transition duration-300 ease-out hover:-translate-y-0.5 hover:border-[#52765B] hover:bg-[#52765B] hover:text-white hover:shadow-[0_8px_16px_rgba(31,53,39,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E68A6B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#D5DF79] sm:gap-2 sm:px-4 sm:py-3 sm:text-sm"
              >
                <Icon aria-hidden="true" size={17} strokeWidth={1.8} className="shrink-0 transition-transform duration-300 group-hover:scale-110"/>
                <span className="whitespace-nowrap">{title}</span>
              </Link>
              );
            })}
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
      <section className="relative isolate overflow-hidden bg-[#52765B] py-16 text-[#F6F0DC] md:py-20">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
          <svg focusable="false" className="hidden h-full w-full opacity-[0.10] md:block" viewBox="0 0 1440 520" preserveAspectRatio="none" fill="none">
            <g stroke="#D5DF79" strokeLinecap="round" strokeLinejoin="round">
              <path d="M76 18C95 29 108 43 117 60M117 60C120 45 132 34 151 28M117 60C101 53 91 42 88 29M117 60C118 44 113 31 103 20" strokeWidth="1.6"/>
              <path d="M88 29C98 37 107 47 117 60M151 28C139 39 127 49 117 60M103 20C110 34 114 46 117 60" strokeWidth="1.1"/>
              <path d="M1364 18C1345 29 1332 43 1323 60M1323 60C1320 45 1308 34 1289 28M1323 60C1339 53 1349 42 1352 29M1323 60C1322 44 1327 31 1337 20" strokeWidth="1.6"/>
              <path d="M1352 29C1342 37 1333 47 1323 60M1289 28C1301 39 1313 49 1323 60M1337 20C1330 34 1326 46 1323 60" strokeWidth="1.1"/>
              <path d="M76 502C95 491 108 477 117 460M117 460C120 475 132 486 151 492M117 460C101 467 91 478 88 491M117 460C118 476 113 489 103 500" strokeWidth="1.6"/>
              <path d="M88 491C98 483 107 473 117 460M151 492C139 481 127 471 117 460M103 500C110 486 114 474 117 460" strokeWidth="1.1"/>
              <path d="M1364 502C1345 491 1332 477 1323 460M1323 460C1320 475 1308 486 1289 492M1323 460C1339 467 1349 478 1352 491M1323 460C1322 476 1327 489 1337 500" strokeWidth="1.6"/>
              <path d="M1352 491C1342 483 1333 473 1323 460M1289 492C1301 481 1313 471 1323 460M1337 500C1330 486 1326 474 1323 460" strokeWidth="1.1"/>
            </g>
          </svg>
          <svg focusable="false" className="h-full w-full opacity-[0.10] md:hidden" viewBox="0 0 400 1600" preserveAspectRatio="none" fill="none">
            <g stroke="#D5DF79" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 14C35 23 45 36 52 53M52 53C55 40 65 31 81 26M52 53C39 47 31 38 28 27M52 53C53 41 49 30 41 21" strokeWidth="1.5"/>
              <path d="M28 27C36 34 44 43 52 53M81 26C72 35 62 44 52 53M41 21C47 32 50 42 52 53" strokeWidth="1"/>
              <path d="M380 14C365 23 355 36 348 53M348 53C345 40 335 31 319 26M348 53C361 47 369 38 372 27M348 53C347 41 351 30 359 21" strokeWidth="1.5"/>
              <path d="M372 27C364 34 356 43 348 53M319 26C328 35 338 44 348 53M359 21C353 32 350 42 348 53" strokeWidth="1"/>
              <path d="M20 1586C35 1577 45 1564 52 1547M52 1547C55 1560 65 1569 81 1574M52 1547C39 1553 31 1562 28 1573M52 1547C53 1559 49 1570 41 1579" strokeWidth="1.5"/>
              <path d="M28 1573C36 1566 44 1557 52 1547M81 1574C72 1565 62 1556 52 1547M41 1579C47 1568 50 1558 52 1547" strokeWidth="1"/>
              <path d="M380 1586C365 1577 355 1564 348 1547M348 1547C345 1560 335 1569 319 1574M348 1547C361 1553 369 1562 372 1573M348 1547C347 1559 351 1570 359 1579" strokeWidth="1.5"/>
              <path d="M372 1573C364 1566 356 1557 348 1547M319 1574C328 1565 338 1556 348 1547M359 1579C353 1568 350 1558 348 1547" strokeWidth="1"/>
            </g>
          </svg>
        </div>
        <div className="page-wrap relative z-10 grid gap-10 md:grid-cols-[.8fr_1.2fr] md:items-center"><div><p className="eyebrow mb-4 text-[#F2B84B]">تعلم، جرّب، انمُ</p><h2 className="serif text-4xl leading-tight md:text-5xl">بدايتك لا تحتاج<br/>إلى خبرة.</h2><p className="mt-5 max-w-sm text-sm leading-7 text-[#e0e6d1]">أدلة بسيطة من خبراء الزراعة لتتعرف على الضوء والري واختيار نباتك الأول.</p><a href="#journal" className="mt-6 inline-flex items-center gap-2 border-b border-[#F2B84B] pb-2 text-sm text-[#F2B84B] no-underline">اقرأ الدليل <ArrowLeft size={15}/></a></div>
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
  const [level,setLevel] = useState<string>(()=>getShopLevelFilter(window.location.search));
  const [minPrice,setMinPrice] = useState('');
  const [maxPrice,setMaxPrice] = useState('');
  const [sort,setSort] = useState('featured');
  const [mobileFilters,setMobileFilters] = useState(false);
  useEffect(() => {
    const searchParams = new URLSearchParams(search);
    setQueryText(searchParams.get('q') || '');
    setCategory(searchParams.get('category') || '');
    setOffersOnly(searchParams.get('collection') === 'offers');
    setLevel(getShopLevelFilter(search));
  }, [search]);
  useEffect(() => {
    const refreshCatalog = () => {
      void queryClient.invalidateQueries({ queryKey: getListProductsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetStorefrontQueryKey() });
    };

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

    return () => { void supabase.removeChannel(channel).catch(() => undefined); };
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
  const { add, wish, toggleWish, setCartOpen, favoritesLoading } = useShopState();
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
        <div className="mt-7 flex gap-3"><button disabled={product.stock<=0} onClick={()=>{add(product);setCartOpen(true);}} className="flex flex-1 items-center justify-center gap-3 rounded-full bg-[#52765B] px-6 py-4 text-sm font-semibold text-white transition-colors hover:bg-[#405e48] disabled:cursor-not-allowed disabled:bg-[#9aa69a]"><ShoppingBag size={18}/> {product.stock>0?'أضف للسلة':'نفد المخزون'}</button><button disabled={favoritesLoading} onClick={()=>toggleWish(product.id)} aria-label={wish.includes(product.id)?'إزالة من المفضلة':'أضف للمفضلة'} className={`grid h-14 w-14 place-items-center rounded-full border border-[#d7d0bc] disabled:cursor-wait disabled:opacity-60 ${wish.includes(product.id)?'text-[#E68A6B]':'text-[#52765B]'}`}><Heart fill={wish.includes(product.id)?'currentColor':'none'}/></button></div>
        <div className="mt-6 grid grid-cols-2 gap-3 text-xs text-[#68705b]"><span className="flex items-center gap-2 rounded-xl bg-[#eee9d8] p-3"><Truck size={16}/> توصيل لجميع مناطق الكويت</span><span className="flex items-center gap-2 rounded-xl bg-[#eee9d8] p-3"><PackageCheck size={16}/> الدفع عند الاستلام أو بالبطاقة</span></div>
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
  const {wish,favoritesLoading}=useShopState();
  const products=useListProducts(undefined,{query:{queryKey:getListProductsQueryKey(undefined)}});
  const saved=(products.data||[]).filter(p=>wish.includes(p.id));
  return <><Header/><main className="page-wrap min-h-[55vh] py-12 md:py-16"><p className="eyebrow mb-3 text-[#E68A6B]">احتفظ بما تحب</p><h1 className="serif text-4xl text-[#314b39] md:text-5xl">قائمة أمنياتك</h1><p className="mt-3 text-sm text-[#777a64]">كل ما أعجبك، في مكان واحد.</p><div className="mt-9">{products.isLoading||favoritesLoading?<LoadingProducts/>:products.isError?<ErrorPanel retry={()=>products.refetch()}/>:saved.length?<div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">{saved.map(p=><ProductCard key={p.id} product={p}/>)}</div>:<div className="rounded-[2rem] bg-[#eee8d7] px-6 py-16 text-center"><Heart className="mx-auto mb-4 text-[#E68A6B]" size={28}/><h2 className="serif text-3xl text-[#314b39]">لا شيء هنا بعد</h2><p className="mt-2 text-sm text-[#777a64]">احفظ المنتجات التي لفتت انتباهك لتعود إليها بسهولة.</p><Link href="/shop" className="mt-6 inline-flex rounded-full bg-[#52765B] px-6 py-3 text-sm text-white no-underline">تصفّح المتجر</Link></div>}</div></main><Footer/></>;
}

type AccountOrderItemRow = {
  id:number;
  product_id:string|null;
  product_name:string;
  image:string|null;
  quantity:number;
  unit_price:number|string;
};
type AccountOrderRow = {
  id:number;
  status:string;
  payment_status:string;
  total:number|string;
  original_total:number|string;
  discount_amount:number|string;
  final_total:number|string;
  created_at:string;
  city:string;
  address:string;
  order_items:AccountOrderItemRow[];
};

function AccountPage() {
  const {user,isLoaded,signOut}=useAuth();
  const {toast}=useToast();
  const {wish,favoritesLoading}=useShopState();
  const products=useListProducts(undefined,{query:{queryKey:getListProductsQueryKey(undefined)}});
  const [orders,setOrders]=useState<AccountOrderRow[]>([]);
  const [profileLoading,setProfileLoading]=useState(true);
  const [ordersLoading,setOrdersLoading]=useState(true);
  const [profileError,setProfileError]=useState('');
  const [ordersError,setOrdersError]=useState('');
  const [profileRevision,setProfileRevision]=useState(0);
  const [fullName,setFullName]=useState('');
  const [email,setEmail]=useState('');
  const [phone,setPhone]=useState('');
  const [savingProfile,setSavingProfile]=useState(false);
  const [profileMessage,setProfileMessage]=useState('');
  const [selected,setSelected]=useState<number|null>(null);
  const authDisplayName=getUserFullName(user);
  const handleSignOut=()=>{void signOut().catch(()=>toast({title:'تعذر تسجيل الخروج',description:'حاول مرة أخرى.',variant:'destructive'}));};
  useEffect(()=>{
    if(!isLoaded)return;
    if(!user){
      setOrders([]);setProfileLoading(false);setOrdersLoading(false);
      return;
    }
    let active=true;
    setProfileLoading(true);setOrdersLoading(true);setProfileError('');setOrdersError('');
    void (async()=>{
      const [profileResult,ordersResult]=await Promise.all([
        supabase.from('profiles').select('full_name,email,phone').eq('user_id',user.id).maybeSingle(),
        supabase.from('orders').select('id,user_id,customer_name,email,phone,city,address,notes,payment_method,status,payment_status,total,original_total,discount_amount,final_total,created_at,order_items(id,item_index,product_id,product_name,image,quantity,unit_price)').eq('user_id',user.id).order('created_at',{ascending:false}),
      ]);
      if(!active)return;
      if(profileResult.error){
        setProfileError('تعذر تحميل بيانات الحساب. حاول تحديث الصفحة.');
      }else if(!profileResult.data){
        setProfileError('لم يتم العثور على ملفك الشخصي في قاعدة البيانات.');
      }else{
        const nextProfile=profileResult.data as {full_name:string|null;email:string|null;phone:string|null};
        setFullName(nextProfile.full_name||authDisplayName);
        setEmail(nextProfile.email||user.email||'');
        setPhone(nextProfile.phone||'');
      }
      setProfileLoading(false);
      if(ordersResult.error){
        setOrdersError('تعذر تحميل سجل الطلبات. حاول مرة أخرى.');
      }else{
        setOrders((ordersResult.data||[]) as AccountOrderRow[]);
      }
      setOrdersLoading(false);
    })().catch(()=>{
      if(!active)return;
      setProfileError('تعذر تحميل بيانات الحساب. حاول تحديث الصفحة.');
      setOrdersError('تعذر تحميل سجل الطلبات. حاول مرة أخرى.');
      setProfileLoading(false);setOrdersLoading(false);
    });
    return()=>{active=false;};
  },[authDisplayName,isLoaded,profileRevision,user?.email,user?.id]);
  const handleProfileSave=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(!user)return;
    setSavingProfile(true);setProfileMessage('');setProfileError('');
    const requestedEmail=email.trim();
    try{
      const {data:authResult,error:authError}=await supabase.auth.updateUser({
        ...(requestedEmail.toLowerCase()!==(user.email||'').toLowerCase()?{email:requestedEmail}:{}),
        data:{full_name:fullName.trim()},
      });
      if(authError)throw authError;
      const {data:updatedProfile,error:phoneError}=await supabase.from('profiles')
        .update({phone:phone.trim()||null})
        .eq('user_id',user.id)
        .select('user_id')
        .maybeSingle();
      if(phoneError)throw phoneError;
      if(!updatedProfile)throw new Error('Profile update did not return a row.');
      const actualEmail=authResult.user?.email||user.email||'';
      const emailNeedsConfirmation=requestedEmail.toLowerCase()!==actualEmail.toLowerCase();
      setEmail(actualEmail);
      setProfileMessage(emailNeedsConfirmation
        ?'تم تحديث بياناتك. طلب تغيير البريد الإلكتروني بانتظار إجراء التأكيد من Supabase.'
        :'تم حفظ بيانات حسابك بنجاح.');
      setProfileRevision(value=>value+1);
    }catch{
      setProfileError('تعذر حفظ بيانات الحساب. تحقق من البريد وحاول مرة أخرى.');
    }finally{
      setSavingProfile(false);
    }
  };
  const savedProducts=(products.data||[]).filter(product=>wish.includes(product.id));
  if(!isLoaded) return <><Header/><main className="page-wrap py-20"><div className="h-36 animate-pulse rounded-3xl bg-[#e9e2d1]"/></main><Footer/></>;
  if(!user) return <><Header/><main className="page-wrap py-20 text-center"><CircleUserRound className="mx-auto mb-4 text-[#52765B]" size={34}/><h1 className="serif text-4xl">ملفك ينمو هنا</h1><p className="mt-3 text-sm text-[#777a64]">سجّل الدخول لمتابعة طلباتك وبيانات حسابك.</p><Link href="/sign-in" className="mt-6 inline-flex rounded-full bg-[#52765B] px-7 py-3 text-sm text-white no-underline">تسجيل الدخول</Link></main><Footer/></>;
  return <><Header/><main className="page-wrap min-h-[60vh] py-12 md:py-16">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#ded7c3] pb-8"><div><p className="eyebrow mb-2 text-[#E68A6B]">مساحتك في غراس</p><h1 className="serif text-4xl text-[#314b39] md:text-5xl">أهلاً، {fullName||authDisplayName||'بك'}</h1><p className="mt-2 text-sm text-[#777a64]">{user.email}</p></div><button onClick={handleSignOut} className="flex items-center gap-2 rounded-full border border-[#d7d0bc] px-5 py-2.5 text-sm text-[#52765B]"><LogOut size={16}/> تسجيل الخروج</button></div>
    <section className="relative isolate mt-8 rounded-3xl bg-[#e8ead2] p-5 sm:p-7">
      <svg aria-hidden="true" focusable="false" viewBox="0 0 76 92" fill="none" className="pointer-events-none absolute left-3 top-3 z-0 h-[62px] w-[48px] opacity-[0.16] sm:left-5 sm:top-4 sm:h-[82px] sm:w-[68px]">
        <path d="M14 86C19 68 23 50 22 28C21 19 22 11 26 5" stroke="#52765B" strokeWidth="1.35" strokeLinecap="round"/>
        <path d="M22 66C12 62 7 55 8 47C16 48 22 54 22 62M22 52C31 47 35 40 33 32C25 35 21 41 22 49M22 38C14 34 11 28 13 21C20 24 23 29 22 36M24 25C32 21 36 15 34 9C28 11 24 16 24 23" stroke="#52765B" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M8 47C12 52 16 57 22 62M33 32C29 38 25 43 22 49M13 21C17 27 20 31 22 36M34 9C30 14 27 18 24 23" stroke="#52765B" strokeWidth="1" strokeLinecap="round"/>
      </svg>
      <div className="relative z-10">
      <div className="mb-5 flex items-center gap-3"><UserRound className="text-[#52765B]" size={24}/><div><h2 className="serif text-2xl text-[#314b39]">بياناتك الشخصية</h2><p className="mt-1 text-xs text-[#68705b]">حدّث معلوماتك لتبقى تفاصيل حسابك محدثة.</p></div></div>
      {profileLoading?<div className="h-32 animate-pulse rounded-2xl bg-white/60"/>:profileError?<div role="alert" className="rounded-2xl bg-white/70 p-4 text-sm text-[#9c604a]">{profileError}<button type="button" onClick={()=>setProfileRevision(value=>value+1)} className="mr-3 underline">إعادة المحاولة</button></div>:<form onSubmit={handleProfileSave} className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-2 text-sm text-[#405844]">الاسم الكامل<input required value={fullName} onChange={event=>setFullName(event.target.value)} autoComplete="name" className="min-w-0 rounded-xl border border-[#d7d0bc] bg-[#fffdf7] px-4 py-3 text-[#314b39] outline-none focus:border-[#52765B]"/></label>
        <label className="grid gap-2 text-sm text-[#405844]">البريد الإلكتروني<input required type="email" value={email} onChange={event=>setEmail(event.target.value)} autoComplete="email" className="min-w-0 rounded-xl border border-[#d7d0bc] bg-[#fffdf7] px-4 py-3 text-[#314b39] outline-none focus:border-[#52765B]"/></label>
        <label className="grid gap-2 text-sm text-[#405844] sm:col-span-2">رقم الهاتف<input type="tel" value={phone} onChange={event=>setPhone(event.target.value)} autoComplete="tel" className="min-w-0 rounded-xl border border-[#d7d0bc] bg-[#fffdf7] px-4 py-3 text-[#314b39] outline-none focus:border-[#52765B]"/></label>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2"><button disabled={savingProfile} type="submit" className="rounded-full bg-[#52765B] px-6 py-3 text-sm text-white transition hover:bg-[#405e48] disabled:opacity-60">{savingProfile?'جارٍ الحفظ…':'حفظ التغييرات'}</button>{profileMessage&&<p role="status" className="text-sm text-[#405844]">{profileMessage}</p>}{profileError&&<p role="alert" className="text-sm text-[#9c604a]">{profileError}</p>}</div>
      </form>}
      </div>
    </section>
    <section className="mt-10">
      <div className="mb-5 flex items-end justify-between gap-3"><div><p className="eyebrow mb-2 text-[#E68A6B]">اختياراتك المحفوظة</p><h2 className="serif text-3xl text-[#314b39]">مفضلتي</h2></div><Link href="/wishlist" className="text-sm text-[#52765B] no-underline">عرض القائمة كاملة</Link></div>
      {favoritesLoading||products.isLoading?<LoadingProducts/>:products.isError?<ErrorPanel retry={()=>products.refetch()}/>:savedProducts.length?<div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">{savedProducts.map(product=><ProductCard key={product.id} product={product}/>)}</div>:<div className="rounded-3xl bg-[#eee8d7] p-8 text-center"><Heart className="mx-auto mb-3 text-[#E68A6B]"/><p className="font-semibold text-[#314b39]">لم تحفظ منتجات بعد</p><p className="mt-2 text-sm text-[#777a64]">اضغط على القلب في أي منتج لإضافته إلى مفضلتك.</p><Link href="/shop" className="mt-5 inline-flex rounded-full bg-[#52765B] px-5 py-3 text-sm text-white no-underline">تصفّح المنتجات</Link></div>}
    </section>
    <section className="mt-12">
      <div className="mb-5"><p className="eyebrow mb-2 text-[#E68A6B]">مشترياتك في غراس</p><h2 className="serif text-3xl text-[#314b39]">سجل الطلبات</h2></div>
      {ordersLoading?<div className="h-40 animate-pulse rounded-3xl bg-[#e9e2d1]"/>:ordersError?<div role="alert" className="rounded-2xl bg-[#eee8d7] p-5 text-sm text-[#9c604a]">{ordersError}<button type="button" onClick={()=>setProfileRevision(value=>value+1)} className="mr-3 underline">إعادة المحاولة</button></div>:orders.length?<div className="space-y-3">{orders.map(order=>{
        const itemCount=order.order_items.reduce((total,item)=>total+item.quantity,0);
        const expanded=selected===order.id;
        return <article key={order.id} className="rounded-2xl border border-[#ded7c3] bg-[#f9f5e9] p-4 sm:p-5">
          <button type="button" aria-expanded={expanded} onClick={()=>setSelected(expanded?null:order.id)} className="flex w-full flex-wrap items-center justify-between gap-3 text-right">
            <span><span className="block font-semibold text-[#314b39]">طلب رقم {order.id}</span><span className="mt-1 block text-xs text-[#777a64]">{new Date(order.created_at).toLocaleDateString('ar-KW')} · {itemCount} قطعة</span></span>
            <span className="flex items-center gap-3"><span className="text-sm font-semibold text-[#52765B]">{money(Number(order.total))}</span><span className="rounded-full bg-[#e8ead2] px-3 py-1 text-xs text-[#405844]">{orderStatusLabel(order.status)}</span><ChevronDown className={`transition-transform ${expanded?'rotate-180':''}`} size={17}/></span>
          </button>
          {expanded&&<div className="mt-4 border-t border-[#ded7c3] pt-4 text-sm">
            <p className="mb-2 text-[#68705b]">عنوان التوصيل: {order.city}، {order.address}</p>
            <p className="mb-1 text-[#68705b]">حالة الطلب: {orderStatusLabel(order.status)}</p>
            <p className="mb-3 text-[#68705b]">حالة الدفع: {paymentStatusLabel(order.payment_status)}</p>
            {order.order_items.map(item=><div key={item.id} className="flex items-center justify-between gap-3 border-b border-[#ded7c3]/70 py-3 last:border-0"><span className="min-w-0">{item.product_name} × {item.quantity}</span><span className="shrink-0 text-[#52765B]">{money(Number(item.unit_price)*item.quantity)}</span></div>)}
            <div className="mt-3 space-y-2 border-t border-[#ded7c3] pt-3 text-sm">
              <p className="flex justify-between gap-3"><span>الإجمالي قبل الخصم</span><span>{money(Number(order.original_total))}</span></p>
              <p className="flex justify-between gap-3 text-[#9c604a]"><span>خصم الطلب الأول</span><span>−{money(Number(order.discount_amount))}</span></p>
              <p className="flex justify-between gap-3 border-t border-[#ded7c3] pt-3 font-semibold text-[#314b39]"><span>الإجمالي النهائي</span><span>{money(Number(order.final_total))}</span></p>
            </div>
          </div>}
        </article>;
      })}</div>:<div className="rounded-3xl bg-[#eee8d7] p-10 text-center"><PackageCheck className="mx-auto mb-3 text-[#52765B]"/><p className="font-semibold">لا توجد طلبات بعد</p><p className="mt-2 text-sm text-[#777a64]">ستجد طلباتك هنا بعد أول جولة تسوق.</p><Link href="/shop" className="mt-5 inline-flex text-sm text-[#52765B] no-underline">تسوّق الآن <ArrowLeft size={15}/></Link></div>}
    </section>
  </main><Footer/></>;
}

function CartAndCheckout() {
  const {cart,cartOpen,setCartOpen,checkoutOpen,setCheckoutOpen,quantity,setCart}=useShopState();
  const {isLoaded,isSignedIn,user}=useAuth();
  const createOrder=useCreateOrder();
  const createStripeCheckoutSession=useCreateStripeCheckoutSession();
  const client=useQueryClient();
  const priorOrders=useListOrders({query:{queryKey:getListOrdersQueryKey(),enabled:isLoaded&&isSignedIn,staleTime:0,refetchOnMount:'always'}});
  const pendingCheckoutOrder=priorOrders.data?.find(order=>order.paymentStatus==='pending'&&order.paymentMethod==='stripe');
  const [location,setLocation]=useLocation();
  const search=useSearch();
  const total=cart.reduce((sum,line)=>sum+line.product.price*line.quantity,0);
  const firstOrderEligible=isSignedIn&&priorOrders.isSuccess&&
    (priorOrders.data?.filter(order=>order.paymentStatus!=='failed').length||0)===0;
  const roundedTotal=Number(total.toFixed(3));
  const discountPreview=firstOrderEligible?Math.round(Math.round(roundedTotal*1000)*30/100)/1000:0;
  const finalPreview=Number((roundedTotal-discountPreview).toFixed(3));
  const [error,setError]=useState('');
  const [success,setSuccess]=useState<Order|null>(null);
  const [checkoutMode,setCheckoutMode]=useState<'choice'|'guest'|'account'>('choice');
  const [checkoutStep,setCheckoutStep]=useState<'details'|'payment'>('details');
  const [checkoutDetails,setCheckoutDetails]=useState<{
    customerName:string;email:string;phone:string;city:string;address:string;notes:string;
  }|null>(null);
  const [paymentMethod,setPaymentMethod]=useState<'cash-on-delivery'|'stripe'|null>(null);
  useEffect(()=>{
    if(isLoaded)setCheckoutMode(isSignedIn?'account':'choice');
  },[isLoaded,isSignedIn]);
  useEffect(()=>{
    if(checkoutOpen) {
      setCheckoutStep('details');
      setCheckoutDetails(null);
      setPaymentMethod(null);
      setError('');
    }
  },[checkoutOpen]);
  useEffect(()=>{
    if(cart.length>0)setSuccess(null);
  },[cart.length]);
  useEffect(()=>{
    const params=new URLSearchParams(search);
    if(location!=='/'||params.get('resumeCheckout')!=='1')return;
    setSuccess(null);
    setCheckoutOpen(true);
    setCartOpen(false);
    params.delete('resumeCheckout');
    const remainingQuery=params.toString();
    setLocation(remainingQuery?`/?${remainingQuery}`:'/',{replace:true});
  },[location,search,setCheckoutOpen,setCartOpen,setLocation]);
  const beginAuthentication=()=>{setCheckoutOpen(false);setCartOpen(false);};
  const continueToPayment=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setError('');setSuccess(null);
    const form=new FormData(event.currentTarget);
    setCheckoutDetails({
      customerName:String(form.get('customerName')||'').trim(),
      email:String(form.get('email')||'').trim(),
      phone:String(form.get('phone')||'').trim(),
      city:String(form.get('city')||'').trim(),
      address:String(form.get('address')||'').trim(),
      notes:String(form.get('notes')||'').trim(),
    });
    setPaymentMethod(null);
    setCheckoutStep('payment');
  };
  const submitOrder=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setError('');
    if(!checkoutDetails||!paymentMethod) {
      setError('أدخل بيانات التوصيل واختر طريقة الدفع للمتابعة.');
      return;
    }
    const orderInput={
      ...checkoutDetails,
      items:cart.map(line=>({productId:line.product.id,quantity:line.quantity})),
    };
    if(paymentMethod==='stripe') {
      createStripeCheckoutSession.mutate({data:orderInput},{
        onSuccess:session=>window.location.assign(session.checkoutUrl),
        onError:requestError=>setError(checkoutErrorMessage(requestError)),
      });
      return;
    }
    createOrder.mutate({data:{...orderInput,paymentMethod:'cash-on-delivery'}},{
      onSuccess:order=>{
        setSuccess(order);
        setCart([]);
        setCartOpen(false);
        void client.invalidateQueries({queryKey:getListOrdersQueryKey()});
      },
      onError:requestError=>setError(checkoutErrorMessage(requestError)),
    });
  };
  const showCheckoutForm=isLoaded&&(isSignedIn?(priorOrders.isSuccess||priorOrders.isError):checkoutMode==='guest');
  const checkoutFieldDefault=(name:string)=>{
    if(name==='customerName')return checkoutDetails?.customerName||pendingCheckoutOrder?.customerName||getUserFullName(user);
    if(name==='email')return checkoutDetails?.email||pendingCheckoutOrder?.email||user?.email||'';
    if(name==='phone')return checkoutDetails?.phone||pendingCheckoutOrder?.phone||'';
    return checkoutDetails?.city||pendingCheckoutOrder?.city||'';
  };
  return <>
    {cartOpen&&<div className="fixed inset-0 z-50 bg-[#1d3025]/35" onMouseDown={e=>{if(e.target===e.currentTarget)setCartOpen(false)}}><aside className="absolute bottom-0 left-0 top-0 flex w-full max-w-[460px] flex-col bg-[#FCFBF7] p-6 shadow-xl" dir="rtl"><div className="flex items-center justify-between border-b border-[#ded7c3] pb-5"><div><h2 className="serif text-3xl">سلتك</h2><p className="mt-1 text-xs text-[#777a64]">{cart.reduce((n,l)=>n+l.quantity,0)} منتجات مختارة</p></div><button onClick={()=>setCartOpen(false)} aria-label="إغلاق السلة" className="rounded-full p-2 hover:bg-[#e9e2d1]"><X/></button></div>
      <div className="flex-1 overflow-y-auto py-5">{cart.length?cart.map(line=><div key={line.product.id} className="flex gap-4 border-b border-[#e4dcc9] py-4"><img src={line.product.image} alt={line.product.name} className="h-24 w-20 rounded-xl object-cover"/><div className="flex flex-1 flex-col"><p className="font-semibold">{line.product.name}</p><p className="mt-1 text-sm text-[#777a64]">{money(line.product.price)}</p><div className="mt-auto flex items-center justify-between"><div className="flex items-center gap-3 rounded-full border border-[#d7d0bc] px-2 py-1"><button onClick={()=>quantity(line.product.id,-1)} aria-label="تقليل الكمية"><Minus size={13}/></button><span className="text-sm">{line.quantity}</span><button onClick={()=>quantity(line.product.id,1)} aria-label="زيادة الكمية"><Plus size={13}/></button></div><span className="text-sm font-semibold">{money(line.product.price*line.quantity)}</span></div></div></div>):<div className="grid h-full place-items-center text-center"><div><ShoppingBag className="mx-auto mb-3 text-[#52765B]" size={28}/><p className="font-semibold">سلتك تنتظر أول اختيار</p><button onClick={()=>setCartOpen(false)} className="mt-4 text-sm text-[#52765B]">تابع التسوق</button></div></div>}</div>
        {cart.length>0&&<div className="border-t border-[#ded7c3] pt-5"><div className="mb-1 flex justify-between text-sm"><span>قيمة المنتجات</span><b className="text-[#52765B]">{money(total)}</b></div><p className="mb-4 text-xs text-[#777a64]">تُؤكد رسوم التوصيل بعد إرسال الطلب.</p><button onClick={()=>{setCartOpen(false);setCheckoutOpen(true)}} className="w-full rounded-full bg-[#52765B] py-4 text-sm font-semibold text-[#F6F0DC]">متابعة لإدخال بيانات التوصيل</button><p className="mt-3 text-center text-xs text-[#777a64]">اختر الدفع عند الاستلام أو البطاقة بعد إدخال بيانات التوصيل.</p></div>}</aside></div>}
    {checkoutOpen&&<div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-[#1d3025]/45 p-4" onMouseDown={e=>{if(e.target===e.currentTarget)setCheckoutOpen(false)}}><section className="my-6 w-full max-w-[650px] rounded-[2rem] bg-[#FCFBF7] p-6 md:p-9" dir="rtl"><div className="flex items-center justify-between border-b border-[#ded7c3] pb-4"><div><p className="eyebrow text-[#E68A6B]">{checkoutStep==='details'?'الخطوة 1 من 2':'الخطوة 2 من 2'}</p><h2 className="serif mt-1 text-3xl">{success?'تم تأكيد الطلب':checkoutStep==='details'?'بيانات التوصيل':'طريقة الدفع'}</h2></div><button aria-label="إغلاق" onClick={()=>setCheckoutOpen(false)}><X/></button></div>
        {success?<div className="py-10 text-center"><Check className="mx-auto mb-4 rounded-full bg-[#D5DF79] p-2 text-[#314b39]" size={48}/><h3 className="serif text-3xl">شكراً لطلبك من غراس! 🌱</h3><p className="mt-3 text-sm leading-7 text-[#68705b]">تم استلام طلبك بنجاح.</p><p className="mx-auto mt-1 max-w-md text-sm leading-7 text-[#68705b]">سيتم توصيل طلبك خلال يومين إلى ثلاثة أيام، وسيتم التواصل معك لتأكيد تفاصيل التوصيل.</p><div className="mx-auto mt-5 max-w-md space-y-2 rounded-2xl bg-[#f6f0dc] p-4 text-sm"><p className="font-semibold text-[#314b39]">رقم الطلب {success.id}</p><p className="flex justify-between gap-3"><span>الإجمالي قبل الخصم</span><span>{money(success.originalTotal)}</span></p><p className="flex justify-between gap-3 text-[#9c604a]"><span>خصم الطلب الأول 30%</span><span>−{money(success.discountAmount)}</span></p><p className="flex justify-between gap-3 border-t border-[#ded7c3] pt-2 font-semibold text-[#314b39]"><span>الإجمالي النهائي</span><span>{money(success.finalTotal)}</span></p></div>{success.trackingToken&&<Link href={guestTrackingHref(success.trackingToken)} className="mt-5 inline-flex rounded-full bg-[#52765B] px-6 py-3 text-sm font-semibold text-white no-underline">احفظ رابط متابعة طلبك</Link>}<p className="mx-auto mt-3 max-w-md text-xs leading-6 text-[#68705b]">{success.confirmationEmailStatus==='sent'?'أرسلنا رسالة تأكيد الطلب إلى بريدك الإلكتروني.':'تم حفظ طلبك، لكن تعذر إرسال رسالة التأكيد بالبريد حالياً.'}</p></div>:<>
            {isLoaded&&isSignedIn&&checkoutStep==='details'&&priorOrders.isLoading&&<p role="status" className="mt-5 rounded-xl bg-[#f6f0dc] p-4 text-sm text-[#68705b]">جارٍ تحميل بيانات الطلب المعلّق إن وُجد…</p>}
            {showCheckoutForm&&checkoutStep==='details'&&<>
              <div className="mt-5 rounded-2xl border border-[#ded7c3] bg-[#f8f5eb] p-4">
                {isSignedIn?<div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-semibold text-[#314b39]">المتابعة بحسابك</span><span className="text-[#68705b]" dir="ltr">{user?.email}</span></div>:<>
                  <p className="text-sm font-semibold text-[#314b39]">طريقة المتابعة</p>
                  {checkoutMode==='guest'?<div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs leading-6 text-[#68705b]">تتابع كضيف، ويمكنك تسجيل الدخول أو إنشاء حساب بدلاً من ذلك.</p><button type="button" onClick={()=>setCheckoutMode('choice')} className="text-xs font-semibold text-[#52765B] underline underline-offset-4">تغيير الطريقة</button></div>:<div className="mt-3 grid gap-2 sm:grid-cols-3"><button type="button" onClick={()=>setCheckoutMode('guest')} className="rounded-xl bg-[#52765B] px-3 py-3 text-sm font-semibold text-white transition hover:bg-[#405e48]">المتابعة كضيف</button><Link href="/sign-in?resumeCheckout=1" onClick={beginAuthentication} className="rounded-xl border border-[#52765B] px-3 py-3 text-center text-sm font-semibold text-[#52765B] no-underline transition hover:bg-[#e9e7d2]">تسجيل الدخول</Link><Link href="/sign-up?resumeCheckout=1" onClick={beginAuthentication} className="rounded-xl border border-[#d8a08c] px-3 py-3 text-center text-sm font-semibold text-[#9c604a] no-underline transition hover:bg-[#fbede7]">إنشاء حساب</Link></div>}
                  {checkoutMode==='guest'&&<div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs"><Link href="/sign-in?resumeCheckout=1" onClick={beginAuthentication} className="text-[#52765B] underline underline-offset-4">تسجيل الدخول</Link><Link href="/sign-up?resumeCheckout=1" onClick={beginAuthentication} className="text-[#9c604a] underline underline-offset-4">إنشاء حساب جديد</Link></div>}
                </>}
              </div>
                 {pendingCheckoutOrder&&<p role="status" className="mb-4 rounded-xl bg-[#f6f0dc] px-3 py-2 text-xs leading-5 text-[#68705b]">يوجد طلب دفع غير مكتمل رقم {pendingCheckoutOrder.id}. سيتم التحقق من جلسته الحالية قبل المتابعة.</p>}
              <form onSubmit={continueToPayment} className="mt-5">
                <div className="mb-5 rounded-2xl bg-[#e9e7d2] p-4">
                  <div className="flex justify-between text-sm"><span>عدد المنتجات: {cart.reduce((n,line)=>n+line.quantity,0)}</span><b>{money(total)}</b></div>
                  <div className="mt-3 space-y-2 border-t border-[#d7d0bc] pt-3 text-sm">
                    <p className="flex justify-between gap-3"><span>الإجمالي قبل الخصم</span><span>{money(total)}</span></p>
                    {isSignedIn&&priorOrders.isLoading?<p role="status" className="text-xs text-[#68705b]">جارٍ التحقق من أهلية خصم الطلب الأول…</p>:isSignedIn&&priorOrders.isError?<p role="status" className="text-xs text-[#68705b]">سيتحقق الخادم من أهلية الخصم عند تأكيد الطلب.</p>:firstOrderEligible?<><p className="flex justify-between gap-3 font-semibold text-[#9c604a]"><span>خصم الطلب الأول 30%</span><span>−{money(discountPreview)}</span></p><p className="flex justify-between gap-3 border-t border-[#d7d0bc] pt-2 font-semibold text-[#314b39]"><span>الإجمالي بعد الخصم</span><span>{money(finalPreview)}</span></p></>:isSignedIn?<p className="text-xs text-[#68705b]">خصم 30% مخصص لأول طلب بالحساب، وقد استُخدم هذا العرض من قبل.</p>:<p className="text-xs leading-6 text-[#68705b]">خصم 30% لأول طلب متاح للعملاء المسجّلين فقط. سجّل الدخول أو أنشئ حساباً للاستفادة منه.</p>}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">{[['customerName','الاسم الكامل','text'],['email','البريد الإلكتروني','email'],['phone','رقم الهاتف','tel'],['city','المدينة','text']].map(([name,label,type])=><label key={name} className="text-xs font-semibold">{label}<input required name={name} type={type} defaultValue={checkoutFieldDefault(name)} maxLength={name==='email'?254:name==='phone'?32:name==='city'?100:120} minLength={name==='phone'?6:2} className="mt-2 w-full rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-4 py-3 text-sm font-normal outline-none focus:border-[#52765B]"/></label>)}</div>
                 <label className="mt-4 block text-xs font-semibold">العنوان بالتفصيل<textarea required name="address" minLength={5} maxLength={500} rows={3} defaultValue={checkoutDetails?.address||pendingCheckoutOrder?.address||''} className="mt-2 w-full resize-none rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-4 py-3 text-sm font-normal outline-none focus:border-[#52765B]"/></label>
                 <label className="mt-4 block text-xs font-semibold">ملاحظات (اختياري)<textarea name="notes" maxLength={1000} rows={2} defaultValue={checkoutDetails?.notes||pendingCheckoutOrder?.notes||''} className="mt-2 w-full resize-none rounded-xl border border-[#dcd5c3] bg-[#fbf7e9] px-4 py-3 text-sm font-normal outline-none focus:border-[#52765B]"/></label>
                {error&&<p role="alert" className="mt-4 text-sm text-[#b45c45]">{error}</p>}
                <button type="submit" disabled={cart.length===0||(isSignedIn&&priorOrders.isLoading)} className="mt-6 w-full rounded-full bg-[#52765B] py-4 text-sm font-semibold text-[#F6F0DC] disabled:opacity-60">{isSignedIn&&priorOrders.isLoading?'جارٍ التحقق من الخصم…':'متابعة إلى اختيار طريقة الدفع'}</button>
              </form>
            </>}
            {showCheckoutForm&&checkoutStep==='payment'&&checkoutDetails&&<form onSubmit={submitOrder} className="mt-5">
              <div className="rounded-2xl border border-[#ded7c3] bg-white p-4 text-sm">
                <p className="font-semibold text-[#314b39]">بيانات التوصيل</p>
                <p className="mt-2 text-[#68705b]">{checkoutDetails.customerName} · {checkoutDetails.phone}</p>
                <p className="mt-1 text-xs leading-5 text-[#68705b]">{checkoutDetails.city}، {checkoutDetails.address}</p>
              </div>
              <p className="mt-4 text-xs text-[#68705b]">راجع بيانات التوصيل، ثم اختر طريقة الدفع.</p>
              <div className="rounded-2xl bg-[#e9e7d2] p-4 text-sm">
                <div className="flex justify-between"><span>عدد المنتجات: {cart.reduce((count,line)=>count+line.quantity,0)}</span><b>{money(total)}</b></div>
                <p className="mt-3 flex justify-between border-t border-[#d7d0bc] pt-3"><span>الإجمالي قبل الخصم</span><span>{money(total)}</span></p>
                {firstOrderEligible&&<p className="mt-2 flex justify-between font-semibold text-[#9c604a]"><span>خصم الطلب الأول 30%</span><span>−{money(discountPreview)}</span></p>}
                <p className="mt-2 flex justify-between border-t border-[#d7d0bc] pt-2 font-semibold text-[#314b39]"><span>الإجمالي التقديري</span><span>{money(firstOrderEligible?finalPreview:roundedTotal)}</span></p>
                <p className="mt-2 text-xs text-[#68705b]">رسوم التوصيل النهائية تُؤكد بعد مراجعة الطلب.</p>
              </div>
              <div className="mt-5 space-y-3">
                <p className="text-sm font-semibold text-[#314b39]">اختر طريقة الدفع</p>
                <label className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition ${paymentMethod==='cash-on-delivery'?'border-[#52765B] bg-[#eef2e7]':'border-[#ded7c3] bg-white'}`}>
                  <input required type="radio" name="paymentMethod" value="cash-on-delivery" checked={paymentMethod==='cash-on-delivery'} onChange={()=>{setPaymentMethod('cash-on-delivery');setError('')}} className="mt-1 accent-[#52765B]"/>
                  <span><span className="block font-semibold text-[#314b39]">الدفع عند الاستلام</span><span className="mt-1 block text-xs leading-5 text-[#68705b]">ادفع للمندوب عند وصول طلبك.</span></span>
                </label>
                <label className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition ${paymentMethod==='stripe'?'border-[#52765B] bg-[#eef2e7]':'border-[#ded7c3] bg-white'}`}>
                  <input required type="radio" name="paymentMethod" value="stripe" checked={paymentMethod==='stripe'} onChange={()=>{setPaymentMethod('stripe');setError('')}} className="mt-1 accent-[#52765B]"/>
                  <span><span className="block font-semibold text-[#314b39]">الدفع بالبطاقة البنكية</span><span className="mt-1 block text-xs leading-5 text-[#68705b]">ستنتقل إلى صفحة Stripe الآمنة. إنشاء جلسة الدفع لا يعني تحصيلاً؛ يتأكد الطلب بعد إتمام الدفع هناك.</span></span>
                </label>
                {paymentMethod==='stripe'&&<p className="rounded-xl bg-[#f6f0dc] px-3 py-2 text-xs leading-5 text-[#68705b]">تنبيه: صفحة Stripe التجريبية تعرض المبلغ بالدرهم الإماراتي (AED)، بينما تبقى أسعار غراس معروضة بالدينار الكويتي.</p>}
              </div>
              {error&&<p role="alert" className="mt-4 rounded-xl bg-[#fbede7] p-3 text-sm text-[#9c604a]">{error}</p>}
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <button type="button" onClick={()=>{setCheckoutStep('details');setPaymentMethod(null);setError('')}} className="rounded-full border border-[#52765B] py-3.5 text-sm font-semibold text-[#52765B]">تعديل بيانات التوصيل</button>
                <button type="submit" disabled={!paymentMethod||cart.length===0||createOrder.isPending||createStripeCheckoutSession.isPending} className="rounded-full bg-[#52765B] py-3.5 text-sm font-semibold text-white disabled:opacity-60">
                  {createOrder.isPending?'جارٍ حفظ الطلب…':createStripeCheckoutSession.isPending?'جارٍ تجهيز الدفع…':paymentMethod==='stripe'?'المتابعة للدفع بالبطاقة':paymentMethod==='cash-on-delivery'?'تأكيد الطلب عند الاستلام':'اختر طريقة الدفع'}
                </button>
              </div>
            </form>}
        </>}
    </section></div>}
    <StripeReturnDialog/>
  </>;
}

function StripeReturnDialog() {
  const search=useSearch();
  const [location,setLocation]=useLocation();
  const {setCart,setCartOpen}=useShopState();
  const client=useQueryClient();
  const params=new URLSearchParams(search);
  const returnState=params.get('stripe_checkout');
  const orderId=Number(params.get('order_id'));
  const cancelToken=params.get('cancel_token')||'';
  const isStripeReturn=location==='/'&&returnState==='cancelled';
  const cancelMutation=useCancelStripeCheckoutSession();
  const [cancelResult,setCancelResult]=useState<{
    paymentStatus:'pending'|'paid'|'failed';
    order:{id:number;originalTotal:number;discountAmount:number;finalTotal:number};
  }|null>(null);
  const [cancelError,setCancelError]=useState('');
  const cancelRequest=useCallback(()=>{
    if(!Number.isInteger(orderId)||orderId<1||!cancelToken){
      setCancelError('لم نتمكن من التحقق من رابط إلغاء الدفع.');
      return;
    }
    setCancelError('');
    cancelMutation.mutate({data:{orderId,cancelToken}},{
      onSuccess:result=>setCancelResult(result),
      onError:()=>setCancelError('تعذر تحديث حالة الدفع. أعد المحاولة قبل المتابعة.'),
    });
  },[cancelMutation.mutate,cancelToken,orderId]);
  const handledSession=useRef<string|null>(null);

  useEffect(()=>{
    if(!isStripeReturn)return;
    setCartOpen(true);
    if(!cancelResult&&!cancelMutation.isPending&&!cancelError)cancelRequest();
  },[cancelError,cancelMutation.isPending,cancelRequest,cancelResult,isStripeReturn,setCartOpen]);

  useEffect(()=>{
    if(cancelResult?.paymentStatus==='paid'&&handledSession.current!==cancelToken){
      handledSession.current=cancelToken;
      setCart([]);
      setCartOpen(false);
      void client.invalidateQueries({queryKey:getListOrdersQueryKey()});
    }
  },[cancelResult, cancelToken, client, setCart, setCartOpen]);

  useEffect(()=>{
    if(returnState!=='cancelled'||cancelResult?.paymentStatus!=='pending')return;
    const timer=window.setTimeout(()=>{
      setCancelResult(null);
      cancelRequest();
    },2000);
    return()=>window.clearTimeout(timer);
  },[cancelRequest,cancelResult?.paymentStatus,returnState]);

  if(!isStripeReturn)return null;
  const close=()=>{
    params.delete('stripe_checkout');
    params.delete('session_id');
    params.delete('order_id');
    params.delete('cancel_token');
    const remaining=params.toString();
    setLocation(remaining?`/?${remaining}`:'/',{replace:true});
  };
  const confirmedOrder=cancelResult?.paymentStatus==='paid'?cancelResult.order:null;
  const failed=cancelResult?.paymentStatus==='failed';
  const hasError=Boolean(cancelError);
  return <div className="fixed inset-0 z-[80] grid place-items-center bg-[#1d3025]/50 p-4" dir="rtl">
    <section className="w-full max-w-[520px] rounded-[2rem] bg-[#FCFBF7] p-7 text-center shadow-xl md:p-10">
      {confirmedOrder?<><Check className="mx-auto mb-4 rounded-full bg-[#D5DF79] p-2 text-[#314b39]" size={48}/><h2 className="serif text-3xl text-[#314b39]">تم الدفع ✓</h2><p className="mt-4 text-sm leading-7 text-[#68705b]">تم تأكيد الدفع وحفظ الطلب.</p><div className="mx-auto mt-5 max-w-sm space-y-2 rounded-2xl bg-[#f6f0dc] p-4 text-sm"><p className="font-semibold text-[#314b39]">رقم الطلب {confirmedOrder.id}</p><p className="flex justify-between gap-3"><span>الإجمالي قبل الخصم</span><span>{money(confirmedOrder.originalTotal)}</span></p><p className="flex justify-between gap-3 text-[#9c604a]"><span>الخصم</span><span>−{money(confirmedOrder.discountAmount)}</span></p><p className="flex justify-between gap-3 border-t border-[#ded7c3] pt-2 font-semibold text-[#314b39]"><span>الإجمالي المدفوع</span><span>{money(confirmedOrder.finalTotal)}</span></p></div><button type="button" onClick={close} className="mt-6 w-full rounded-full bg-[#52765B] py-3.5 text-sm font-semibold text-white">متابعة التسوق</button></>:failed?<><X className="mx-auto mb-4 rounded-full bg-[#f6e5dc] p-2 text-[#9c604a]" size={48}/><h2 className="serif text-3xl text-[#314b39]">تم إلغاء الدفع</h2><p className="mt-3 text-sm leading-7 text-[#68705b]">لم يتم تحصيل أي مبلغ. أعدناك إلى سلتك لتتمكن من اختيار الدفع عند الاستلام أو المحاولة مرة أخرى.</p><button type="button" onClick={close} className="mt-6 w-full rounded-full bg-[#52765B] py-3.5 text-sm font-semibold text-white">العودة إلى السلة</button></>:hasError?<><X className="mx-auto mb-4 rounded-full bg-[#f6e5dc] p-2 text-[#9c604a]" size={48}/><h2 className="serif text-3xl text-[#314b39]">تعذر تحديث حالة الدفع</h2><p className="mt-3 text-sm leading-7 text-[#68705b]">{cancelError||'لم نتمكن من تحديث جلسة الدفع. أعد المحاولة قبل المتابعة.'}</p><button type="button" onClick={cancelRequest} className="mt-6 w-full rounded-full border border-[#52765B] py-3.5 text-sm font-semibold text-[#52765B]">إعادة التحقق</button><button type="button" onClick={close} className="mt-3 w-full rounded-full bg-[#52765B] py-3.5 text-sm font-semibold text-white">العودة إلى السلة</button></>:<><div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-[#d7d0bc] border-t-[#52765B]"/><h2 className="serif text-3xl text-[#314b39]">جارٍ إلغاء عملية الدفع</h2><p role="status" className="mt-3 text-sm leading-7 text-[#68705b]">نتأكد من إلغاء جلسة الدفع حتى تتمكن من المتابعة من السلة.</p></>}
    </section>
  </div>;
}

function StripeSuccessPage() {
  const search=useSearch();
  const successParams=new URLSearchParams(search);
  const sessionId=successParams.get('session_id')||'';
  const trackingTokenFromUrl=successParams.get('tracking_token')||'';
  const trackingToken=trackingTokenFromUrl||sessionStorage.getItem(`ghiras-guest-order-tracking:${sessionId}`)||'';
  const {setCart,setCartOpen}=useShopState();
  const client=useQueryClient();
  const [pendingTimedOut,setPendingTimedOut]=useState(false);
  const [statusCheckAttempt,setStatusCheckAttempt]=useState(0);
  const payment=useGetStripeCheckoutStatus(
    {sessionId:sessionId||'missing-session-id'},
    {
      query:{
        enabled:Boolean(sessionId),
        retry:1,
        refetchInterval:query=>query.state.data?.paymentStatus==='pending'?3000:false,
      },
    },
  );
  const handledSession=useRef<string|null>(null);
  const confirmed=payment.data?.paymentStatus==='paid';
  const failed=!sessionId||payment.isError||payment.data?.paymentStatus==='failed';
  const stillPending=pendingTimedOut&&payment.data?.paymentStatus==='pending';

  useEffect(()=>{
    if(!sessionId||payment.data?.paymentStatus!=='pending'){
      setPendingTimedOut(false);
      return;
    }
    const timer=window.setTimeout(()=>setPendingTimedOut(true),30000);
    return()=>window.clearTimeout(timer);
  },[payment.data?.paymentStatus,sessionId,statusCheckAttempt]);

  useEffect(()=>{
    if(!sessionId||!trackingTokenFromUrl)return;
    sessionStorage.setItem(`ghiras-guest-order-tracking:${sessionId}`,trackingTokenFromUrl);
    const params=new URLSearchParams(window.location.search);
    params.delete('tracking_token');
    const query=params.toString();
    window.history.replaceState(window.history.state,'',`${window.location.pathname}${query?`?${query}`:''}${window.location.hash}`);
  },[sessionId,trackingTokenFromUrl]);

  useEffect(()=>{
    if(!confirmed||!sessionId||handledSession.current===sessionId)return;
    handledSession.current=sessionId;
    setCart([]);
    setCartOpen(false);
    void client.invalidateQueries({queryKey:getListOrdersQueryKey()});
  },[client,confirmed,sessionId,setCart,setCartOpen]);

  return <>
    <Header/>
    <main className="page-wrap grid min-h-[60vh] place-items-center py-12" dir="rtl">
      <section className="w-full max-w-[560px] rounded-[2rem] bg-[#FCFBF7] p-7 text-center shadow-[0_12px_34px_rgba(49,75,57,0.08)] md:p-10">
        {confirmed&&payment.data?<><Check className="mx-auto mb-4 rounded-full bg-[#D5DF79] p-2 text-[#314b39]" size={48}/><h1 className="serif text-4xl text-[#314b39]">تم الدفع ✓</h1><p className="mt-3 text-sm leading-7 text-[#68705b]">تم تأكيد الدفع وحفظ طلبك بنجاح.</p><div className="mx-auto mt-5 max-w-sm space-y-2 rounded-2xl bg-[#f6f0dc] p-4 text-sm"><p className="font-semibold text-[#314b39]">رقم الطلب {payment.data.order.id}</p><p className="flex justify-between gap-3"><span>الإجمالي قبل الخصم</span><span>{money(payment.data.order.originalTotal)}</span></p><p className="flex justify-between gap-3 text-[#9c604a]"><span>الخصم</span><span>−{money(payment.data.order.discountAmount)}</span></p><p className="flex justify-between gap-3 border-t border-[#ded7c3] pt-2 font-semibold text-[#314b39]"><span>الإجمالي المدفوع</span><span>{money(payment.data.order.finalTotal)}</span></p></div>{trackingToken&&<Link href={guestTrackingHref(trackingToken)} onClick={()=>sessionStorage.removeItem(`ghiras-guest-order-tracking:${sessionId}`)} className="mt-5 inline-flex w-full justify-center rounded-full bg-[#52765B] px-5 py-3.5 text-sm font-semibold text-white no-underline">احفظ رابط متابعة طلبك</Link>}<Link href="/shop" className="mt-3 inline-flex w-full justify-center rounded-full border border-[#52765B] py-3.5 text-sm font-semibold text-[#52765B] no-underline">متابعة التسوق</Link></>:failed?<><X className="mx-auto mb-4 rounded-full bg-[#f6e5dc] p-2 text-[#9c604a]" size={48}/><h1 className="serif text-3xl text-[#314b39]">تعذر تأكيد الدفع</h1><p role="alert" className="mt-3 text-sm leading-7 text-[#68705b]">{!sessionId?'لم نجد رقم جلسة الدفع في الرابط. لم نعرض رسالة نجاح.':'لم نتمكن من تأكيد الدفع. لم يتم عرض رسالة نجاح، ويمكنك العودة إلى المتجر للتحقق.'}</p><Link href="/" className="mt-6 inline-flex w-full justify-center rounded-full border border-[#52765B] py-3.5 text-sm font-semibold text-[#52765B] no-underline">العودة إلى المتجر</Link></>:stillPending?<><div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-[#f6f0dc] text-[#9c604a]"><X size={24}/></div><h1 className="serif text-3xl text-[#314b39]">لم يصل تأكيد الدفع بعد</h1><p role="status" className="mt-3 text-sm leading-7 text-[#68705b]">لم يؤكد Stripe إتمام الطلب حتى الآن. يمكنك التحقق مجدداً أو العودة إلى المتجر لاستئناف جلسة الدفع الحالية.</p><button type="button" onClick={()=>{setPendingTimedOut(false);setStatusCheckAttempt(value=>value+1);void payment.refetch()}} className="mt-5 w-full rounded-full bg-[#52765B] py-3.5 text-sm font-semibold text-white">تحقق مجدداً</button><Link href="/shop" className="mt-3 inline-flex w-full justify-center rounded-full border border-[#52765B] py-3.5 text-sm font-semibold text-[#52765B] no-underline">العودة للمتجر واستئناف الدفع</Link></>:<><div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-[#d7d0bc] border-t-[#52765B]"/><h1 className="serif text-3xl text-[#314b39]">جارٍ تأكيد الدفع</h1><p role="status" className="mt-3 text-sm leading-7 text-[#68705b]">نتحقق من تأكيد Stripe وحفظ الطلب قبل عرض رسالة النجاح.</p></>}
      </section>
    </main>
    <Footer/>
  </>;
}

function GuestOrderTrackingPage() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token')||'';
  const tracking = useTrackGuestOrder(
    {token:token||'missing-token'},
    {query:{enabled:Boolean(token),retry:false,staleTime:0}},
  );

  return <><Header/><main className="page-wrap min-h-[60vh] py-12 md:py-16" dir="rtl">
    <section className="mx-auto max-w-[720px]">
      <p className="eyebrow mb-2 text-[#E68A6B]">متابعة طلب الضيف</p>
      <h1 className="serif text-4xl text-[#314b39]">حالة طلبك</h1>
      {!token?<div role="alert" className="mt-6 rounded-2xl bg-[#f6f0dc] p-6 text-sm leading-7 text-[#68705b]">أدخل رابط المتابعة الكامل الذي وصلك بعد إتمام الطلب.</div>
      :tracking.isLoading?<div role="status" className="mt-6 h-44 animate-pulse rounded-3xl bg-[#e9e2d1]"/>
      :tracking.isError||!tracking.data?<div role="alert" className="mt-6 rounded-2xl bg-[#f6f0dc] p-6 text-sm leading-7 text-[#9c604a]">رابط المتابعة غير صالح أو انتهت صلاحيته. استخدم الرابط الذي استلمته بعد إتمام الطلب.</div>
      :<GuestOrderDetails order={tracking.data}/>}
      <Link href="/shop" className="mt-6 inline-flex rounded-full border border-[#52765B] px-6 py-3 text-sm font-semibold text-[#52765B] no-underline">العودة إلى المتجر</Link>
    </section>
  </main><Footer/></>;
}

function GuestOrderDetails({order}:{order:GuestTrackedOrder}) {
  return <article className="mt-6 rounded-3xl border border-[#ded7c3] bg-[#f9f5e9] p-5 sm:p-7">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#ded7c3] pb-5">
      <div><p className="font-semibold text-[#314b39]">طلب رقم {order.id}</p><p className="mt-1 text-xs text-[#777a64]">{new Date(order.createdAt).toLocaleDateString('ar-KW')}</p></div>
      <span className="rounded-full bg-[#e8ead2] px-3 py-1.5 text-xs font-semibold text-[#405844]">{orderStatusLabel(order.status)}</span>
    </div>
    <p className="mt-4 text-sm text-[#68705b]">حالة الدفع: {paymentStatusLabel(order.paymentStatus)}</p>
    <div className="mt-5 border-t border-[#ded7c3] pt-4">
      <h2 className="font-semibold text-[#314b39]">عنوان التوصيل</h2>
      <p className="mt-2 text-sm leading-7 text-[#68705b]">{order.city}، {order.address}</p>
    </div>
    <div className="mt-5 border-t border-[#ded7c3] pt-4">
      <h2 className="font-semibold text-[#314b39]">المنتجات</h2>
      <div className="mt-2 divide-y divide-[#ded7c3]">
        {order.items.map((item,index)=><div key={`${item.productId}-${index}`} className="flex items-center justify-between gap-4 py-3 text-sm">
          <span className="min-w-0">{item.name} × {item.quantity}</span>
          <span className="shrink-0 text-[#52765B]">{money(item.unitPrice*item.quantity)}</span>
        </div>)}
      </div>
    </div>
  </article>;
}

function SignInPage() {
  const resumeCheckout=new URLSearchParams(useSearch()).get('resumeCheckout')==='1';
  const resumeQuery=resumeCheckout?'?resumeCheckout=1':'';
  const [location,setLocation]=useLocation();
  const {user,isLoaded,syncSession}=useAuth();
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const [submitting,setSubmitting]=useState(false);
  useEffect(()=>{if(isLoaded&&user)setLocation(resumeCheckout?'/?resumeCheckout=1':'/account');},[isLoaded,resumeCheckout,setLocation,user]);
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setError('');setSubmitting(true);
    try {
      const result=await loginWithSession(supabase.auth,{email:email.trim(),password});
      if(result.status==='error'){
        console.error('[Supabase Auth] Sign-in failed',result.error);
        setError(authErrorMessage(result.error.message,'login'));
        return;
      }
      if(result.status==='no-session'){
        const missingSessionError=new Error('Supabase sign-in returned no session.');
        console.error('[Supabase Auth] Sign-in returned no session',missingSessionError);
        setError('تم قبول بيانات الدخول، لكن لم يُرجع Supabase جلسة صالحة. لم يتم تحويلك؛ حاول تسجيل الدخول مرة أخرى.');
        return;
      }
      syncSession(result.session);
      setLocation(resumeCheckout?'/?resumeCheckout=1':'/account');
    } catch (authError) {
      console.error('[Supabase Auth] Sign-in or session persistence failed',authError);
      setError(`تعذر تسجيل الدخول: ${authExceptionMessage(authError)}`);
    } finally {
      setSubmitting(false);
    }
  };
  return <div className="auth-bg flex min-h-[100dvh] flex-col items-center justify-center px-4 py-10" dir="rtl"><Link href="/" className="serif mb-6 text-4xl text-[#52765B] no-underline">غراس</Link><p className="mb-5 text-sm text-[#68705b]">مرحباً بعودتك إلى مساحتك الخضراء</p><section className="w-full max-w-[440px] rounded-[1.5rem] border border-[#ded7c3] bg-[#FCFBF7] p-6 shadow-[0_12px_34px_rgba(49,75,57,0.08)] sm:p-8"><h1 className="serif text-2xl text-[#314b39]">تسجيل الدخول</h1><form onSubmit={submit} className="mt-6 space-y-4"><label className="block text-sm font-medium text-[#314b39]">البريد الإلكتروني<input required type="email" autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-[#ded7c3] bg-[#fbf7e9] px-4 py-3 text-sm outline-none focus:border-[#52765B]"/></label><label className="block text-sm font-medium text-[#314b39]">كلمة المرور<input required type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-[#ded7c3] bg-[#fbf7e9] px-4 py-3 text-sm outline-none focus:border-[#52765B]"/></label>{error&&<p role="alert" className="text-sm text-[#b45c45]">{error}</p>}<button disabled={submitting} className="w-full rounded-full bg-[#52765B] py-3.5 text-sm font-semibold text-white transition hover:bg-[#405e48] disabled:opacity-60">{submitting?'جارٍ تسجيل الدخول...':'تسجيل الدخول'}</button></form><p className="mt-5 text-center text-sm text-[#68705b]">ليس لديك حساب؟ <Link href={`/sign-up${resumeQuery}`} className="font-semibold text-[#52765B] underline underline-offset-4">إنشاء حساب</Link></p></section></div>;
}
function SignUpPage() {
  const resumeCheckout=new URLSearchParams(useSearch()).get('resumeCheckout')==='1';
  const resumeQuery=resumeCheckout?'?resumeCheckout=1':'';
  const [location,setLocation]=useLocation();
  const {user,isLoaded,syncSession}=useAuth();
  const [fullName,setFullName]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [error,setError]=useState('');
  const [submitting,setSubmitting]=useState(false);
  const [registrationStarted,setRegistrationStarted]=useState(false);
  useEffect(()=>{if(isLoaded&&user&&!registrationStarted)setLocation('/');},[isLoaded,registrationStarted,setLocation,user]);
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setError('');setRegistrationStarted(true);setSubmitting(true);
    try {
      const result=await registerWithSession(supabase.auth,{
        fullName:fullName.trim(),
        email:email.trim(),
        password,
      });
      if(result.status==='error'){
        console.error('[Supabase Auth] Sign-up failed',result.error);
        setError(authErrorMessage(result.error.message,'signup'));
        return;
      }
      if(result.status==='already-registered'){
        setError('هذا البريد مرتبط بحساب موجود. سجّل الدخول بدلاً من إنشاء حساب جديد.');
        return;
      }
      if(result.status==='no-session'){
        const missingSessionError=new Error('Supabase sign-up returned no session.');
        console.error('[Supabase Auth] Sign-up returned no session',missingSessionError);
        setError('لم يُرجع Supabase جلسة صالحة بعد التسجيل. تأكد من تعطيل Confirm email ثم حاول مرة أخرى.');
        return;
      }
      syncSession(result.session);
      setLocation(resumeCheckout?'/?welcome=signup&resumeCheckout=1':'/?welcome=signup');
    } catch (authError) {
      console.error('[Supabase Auth] Sign-up or session persistence failed',authError);
      setError(`تعذر إنشاء الحساب: ${authExceptionMessage(authError)}`);
    } finally {
      setSubmitting(false);
    }
  };
  return <div className="auth-bg flex min-h-[100dvh] flex-col items-center justify-center px-4 py-10" dir="rtl"><Link href="/" className="serif mb-6 text-4xl text-[#52765B] no-underline">غراس</Link><p className="mb-5 text-sm text-[#68705b]">ابدأ رحلتك الصغيرة مع غراس</p><section className="w-full max-w-[440px] rounded-[1.5rem] border border-[#ded7c3] bg-[#FCFBF7] p-6 shadow-[0_12px_34px_rgba(49,75,57,0.08)] sm:p-8"><h1 className="serif text-2xl text-[#314b39]">إنشاء حساب</h1><form onSubmit={submit} className="mt-6 space-y-4"><label className="block text-sm font-medium text-[#314b39]">الاسم الكامل<input required minLength={2} autoComplete="name" value={fullName} onChange={event=>setFullName(event.target.value)} className="mt-2 w-full rounded-xl border border-[#ded7c3] bg-[#fbf7e9] px-4 py-3 text-sm outline-none focus:border-[#52765B]"/></label><label className="block text-sm font-medium text-[#314b39]">البريد الإلكتروني<input required type="email" autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-[#ded7c3] bg-[#fbf7e9] px-4 py-3 text-sm outline-none focus:border-[#52765B]"/></label><label className="block text-sm font-medium text-[#314b39]">كلمة المرور<input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={event=>setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-[#ded7c3] bg-[#fbf7e9] px-4 py-3 text-sm outline-none focus:border-[#52765B]"/><span className="mt-1 block text-xs font-normal text-[#777a64]">استخدم 8 أحرف على الأقل.</span></label>{error&&<p role="alert" className="text-sm text-[#b45c45]">{error}</p>}<button disabled={submitting} className="w-full rounded-full bg-[#52765B] py-3.5 text-sm font-semibold text-white transition hover:bg-[#405e48] disabled:opacity-60">{submitting?'جارٍ إنشاء الحساب...':'إنشاء حساب'}</button></form><p className="mt-5 text-center text-sm text-[#68705b]">لديك حساب؟ <Link href={`/sign-in${resumeQuery}`} className="font-semibold text-[#52765B] underline underline-offset-4">تسجيل الدخول</Link></p></section></div>;
}
function ProtectedAccount() { const {isLoaded,isSignedIn}=useAuth(); if(!isLoaded)return <div className="min-h-[60vh] animate-pulse bg-[#eee8d7]"/>; return isSignedIn?<AccountPage/>:<SignInPrompt/>; }
function SignInPrompt(){return <><Header/><main className="page-wrap py-24 text-center"><h1 className="serif text-4xl">هذه المساحة لك</h1><p className="mt-3 text-sm text-[#777a64]">سجّل الدخول للاطلاع على طلباتك.</p><Link href="/sign-in" className="mt-6 inline-flex rounded-full bg-[#52765B] px-6 py-3 text-sm text-white no-underline">تسجيل الدخول</Link></main><Footer/></>}

function HomeRedirect(){return <HomePage/>;}
function GardeningAssistantRoute(){return <><Header/><GardeningAssistantPage/><Footer/></>;}
function RouterContent(){
  const [location,setLocation]=useLocation();
  return <ErrorBoundary resetKey={location}><StoreProvider><Switch>
    <Route path="/" component={HomeRedirect}/>
    <Route path="/success" component={StripeSuccessPage}/>
    <Route path="/order-tracking" component={GuestOrderTrackingPage}/>
    <Route path="/shop" component={ShopPage}/>
    <Route path="/product/:id" component={ProductPage}/>
    <Route path="/guide/:slug" component={GuideArticlePage}/>
    <Route path="/wishlist" component={WishlistPage}/>
    <Route path="/account" component={ProtectedAccount}/>
    <Route path="/gardening-assistant" component={GardeningAssistantRoute}/>
    <Route path="/sign-in/*?" component={SignInPage}/>
    <Route path="/sign-up/*?" component={SignUpPage}/>
    <Route component={NotFound}/>
  </Switch><CartAndCheckout/></StoreProvider></ErrorBoundary>;
}
function AuthenticatedRoutes(){
  return <SupabaseAuthProvider><div dir="rtl" className="min-h-[100dvh]"><RouterContent/></div></SupabaseAuthProvider>;
}
function App(){
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={basePath}><AuthenticatedRoutes/></WouterRouter><Toaster/></TooltipProvider></QueryClientProvider>;
}
export default App;
