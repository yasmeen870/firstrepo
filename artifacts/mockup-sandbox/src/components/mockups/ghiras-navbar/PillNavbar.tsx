import './_group.css';
import { useState } from 'react';
import { Heart, Menu, Search, ShoppingBag, UserRound, X } from 'lucide-react';

const links = [
  { label: 'الرئيسية', href: '/', key: 'home' },
  { label: 'المتجر', href: '/shop', key: 'shop' },
  { label: 'دليل الزراعة', href: '/#journal', key: 'guide' },
  { label: 'عن غراس', href: '/#about', key: 'about' },
];

export function PillNavbar() {
  const [mobileNav, setMobileNav] = useState(false);

  return (
    <main dir="rtl" className="min-h-screen bg-[#FCFBF7]">
      <div className="bg-[#52765B] px-4 py-2 text-center text-xs text-[#F6F0DC]">
        توصيل داخل الكويت <span className="mx-2 text-[#F2B84B]">·</span> الدفع عند الاستلام
      </div>
      <header className="sticky top-0 z-40 bg-transparent px-3 pt-3 md:px-5 md:pt-4">
        <div className="mx-auto max-w-[1180px]">
          <nav aria-label="التنقل الرئيسي" className="flex min-h-[68px] items-center justify-between gap-2 rounded-full bg-white px-4 py-2 shadow-[0_12px_34px_rgba(49,75,57,0.12)] ring-1 ring-[#52765B]/10 md:min-h-[76px] md:px-7">
            <a href="/" className="flex shrink-0 items-center gap-2 text-[#52765B] no-underline">
              <span className="serif text-[30px] font-semibold leading-none md:text-[34px]">غراس</span>
              <span className="hidden border-r border-[#d7dfd3] pr-2 text-[10px] leading-4 text-[#777a64] sm:block">مساحة تنمو<br />معك</span>
            </a>

            <div className="hidden items-center gap-1 md:flex">
              {links.map((link) => {
                const active = link.key === 'home';
                return (
                  <a key={link.key} href={link.href} aria-current={active ? 'page' : undefined}
                    className={`rounded-full px-4 py-2.5 text-sm no-underline transition-colors ${active ? 'bg-[#D5DF79] font-semibold text-[#52765B]' : 'text-[#52765B] hover:bg-[#D5DF79]/45'}`}>
                    {link.label}
                  </a>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-0.5 text-[#52765B] sm:gap-1">
              <a href="/shop" aria-label="بحث في المتجر" className="grid h-10 w-10 place-items-center rounded-full transition hover:bg-[#D5DF79]/45"><Search size={19} /></a>
              <a href="/wishlist" aria-label="المفضلة" className="relative grid h-10 w-10 place-items-center rounded-full transition hover:bg-[#D5DF79]/45"><Heart size={19} /></a>
              <a href="/sign-in" aria-label="حسابي" className="hidden h-10 w-10 place-items-center rounded-full transition hover:bg-[#D5DF79]/45 sm:grid"><UserRound size={19} /></a>
              <button aria-label="فتح السلة" className="grid h-10 w-10 place-items-center rounded-full bg-[#52765B] text-white transition hover:bg-[#405e48]"><ShoppingBag size={18} /></button>
              <button className="grid h-10 w-10 place-items-center rounded-full transition hover:bg-[#D5DF79]/45 md:hidden" aria-label={mobileNav ? 'إغلاق القائمة' : 'فتح القائمة'} aria-expanded={mobileNav} onClick={() => setMobileNav(!mobileNav)}>
                {mobileNav ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </nav>

          {mobileNav && (
            <nav aria-label="التنقل على الهاتف" className="mt-2 rounded-[1.75rem] bg-white p-2 shadow-[0_12px_34px_rgba(49,75,57,0.12)] ring-1 ring-[#52765B]/10 md:hidden">
              {links.map((link) => {
                const active = link.key === 'home';
                return (
                  <a key={link.key} href={link.href} aria-current={active ? 'page' : undefined} onClick={() => setMobileNav(false)}
                    className={`mb-1 block rounded-full px-5 py-3 text-sm no-underline last:mb-0 ${active ? 'bg-[#D5DF79] font-semibold text-[#52765B]' : 'text-[#52765B] hover:bg-[#D5DF79]/45'}`}>
                    {link.label}
                  </a>
                );
              })}
              <a href="/sign-in" className="block rounded-full px-5 py-3 text-sm text-[#52765B] no-underline hover:bg-[#D5DF79]/45">حسابي</a>
            </nav>
          )}
        </div>
      </header>
      <div className="mx-auto max-w-[1180px] px-6 py-8 text-xs text-[#777a64]">شريط عائم واضح ومتجاوب، مع تمييز الصفحة الحالية بالليموني.</div>
    </main>
  );
}
