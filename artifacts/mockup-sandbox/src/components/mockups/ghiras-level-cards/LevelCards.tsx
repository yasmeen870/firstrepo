import './_group.css';
import { ArrowLeft, Flower2, Leaf, Sprout } from 'lucide-react';

const levels = [
  { title: 'مبتدئ', level: 'beginner', Icon: Sprout },
  { title: 'هاوي', level: 'hobbyist', Icon: Leaf },
  { title: 'محترف', level: 'professional', Icon: Flower2 },
];

export function LevelCards() {
  return (
    <section dir="rtl" className="page-wrap relative isolate mt-8 overflow-hidden rounded-[1.8rem] bg-[#D5DF79] px-4 py-7 text-[#314b39] md:mt-10 md:px-9 md:py-8">
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full opacity-30" viewBox="0 0 1440 640" preserveAspectRatio="none">
        <path d="M-40 510 C210 430 300 570 520 480 S830 360 1030 475 S1290 580 1480 420" fill="none" stroke="#E68A6B" strokeWidth="1.5" />
        <path d="M70 150 C310 235 410 70 655 152 S1000 245 1370 95" fill="none" stroke="#E68A6B" strokeWidth="1" />
        <circle cx="255" cy="204" r="4" fill="#E68A6B" />
        <circle cx="1165" cy="476" r="4" fill="#E68A6B" />
      </svg>

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col justify-center gap-5 sm:flex-row sm:items-center sm:justify-between">
        <header className="text-center sm:text-right">
          <h2 className="serif text-2xl font-medium leading-tight text-[#314b39] md:text-3xl">
            لكل مستوى، غراس يعرفك.
          </h2>
          <p className="mt-2 text-sm font-medium text-[#52765B]">اختر طريقك معنا</p>
          <span aria-hidden="true" className="mx-auto mt-3 block h-px w-12 bg-[#E68A6B] sm:mr-0" />
        </header>

        <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:justify-end sm:gap-2.5">
          {levels.map(({ title, level, Icon }) => (
            <a
              key={level}
              href={`/shop?level=${level}`}
              aria-label={`تصفح منتجات مستوى ${title}`}
              className="group inline-flex min-w-0 min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#52765B]/35 bg-[#FCFBF7]/90 px-2 py-2.5 text-[13px] font-semibold text-[#314b39] no-underline shadow-[0_4px_10px_rgba(31,53,39,0.08)] transition duration-300 ease-out hover:-translate-y-0.5 hover:border-[#52765B] hover:bg-[#52765B] hover:text-white hover:shadow-[0_8px_16px_rgba(31,53,39,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E68A6B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#D5DF79] sm:gap-2 sm:px-4 sm:py-3 sm:text-sm"
            >
              <Icon aria-hidden="true" size={17} strokeWidth={1.8} className="shrink-0 transition-transform duration-300 group-hover:scale-110" />
              <span className="whitespace-nowrap">{title}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
