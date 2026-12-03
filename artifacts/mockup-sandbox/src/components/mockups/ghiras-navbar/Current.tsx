import './_group.css';
import { useState } from 'react';
import { Heart, Menu, Search, ShoppingBag, UserRound } from 'lucide-react';

const links = [['الرئيسية', '/'], ['المتجر', '/shop'], ['دليل الزراعة', '/#journal'], ['عن غراس', '/#about']];

export function Current() {
  const [mobileNav, setMobileNav] = useState(false);
  return (
    <main dir="rtl" className="min-h-screen bg-[#FCFBF7]">
      <div className="bg-[#52765B] px-4 py-2 text-center text-xs text-[#F6F0DC]">
        توصيل داخل الكويت <span className="mx-2 text-[#F2B84B]">·</span> الدفع عند الاستلام
      </div>
      <header className="border-b border-[#ded7c3] bg-[#FCFBF7]/95">
        <div className="page-wrap flex h-[78px] items-center justify-between gap-5">
          <button className="rounded-full p-2 md:hidden" aria-label="فتح القائمة" onClick={() => setMobileNav(!mobileNav)}>
            <Menu size={22} />
          </button>
          <a href="/" className="flex items-center gap-2 text-[#52765B] no-underline">
            <span className="serif text-[34px] font-semibold leading-none">غراس</span>
            <span className="hidden border-r border-[#cfc7b1] pr-2 text-[10px] leading-4 text-[#777a64] sm:block">مساحة تنمو<br />معك</span>
          </a>
          <nav className="hidden items-center gap-8 md:flex">
            {links.map(([label, href]) => <a key={href} href={href} className="text-sm text-[#455849] no-underline transition-colors hover:text-[#E68A6B]">{label}</a>)}
          </nav>
          <div className="flex items-center gap-1.5">
            <a href="/shop" aria-label="بحث في المتجر" className="rounded-full p-2.5 text-[#415545] hover:bg-[#ece6d4]"><Search size={19} /></a>
            <a href="/wishlist" aria-label="المفضلة" className="rounded-full p-2.5 text-[#415545] hover:bg-[#ece6d4]"><Heart size={19} /></a>
            <a href="/sign-in" aria-label="حسابي" className="hidden rounded-full p-2.5 text-[#415545] hover:bg-[#ece6d4] sm:block"><UserRound size={19} /></a>
            <button aria-label="فتح السلة" className="rounded-full bg-[#52765B] p-3 text-[#F6F0DC] transition hover:bg-[#405e48]"><ShoppingBag size={18} /></button>
          </div>
        </div>
        {mobileNav && <nav className="border-t border-[#ded7c3] bg-[#F6F0DC] px-5 py-4 md:hidden">{links.map(([label, href]) => <a onClick={() => setMobileNav(false)} key={href} href={href} className="block border-b border-[#e7e0ce] py-3 text-sm text-[#455849] no-underline">{label}</a>)}<a href="/sign-in" className="block py-3 text-sm text-[#455849] no-underline">حسابي</a></nav>}
      </header>
      <div className="page-wrap py-8 text-xs text-[#777a64]">معاينة الشريط الحالي كما يظهر أعلى المتجر.</div>
    </main>
  );
}
