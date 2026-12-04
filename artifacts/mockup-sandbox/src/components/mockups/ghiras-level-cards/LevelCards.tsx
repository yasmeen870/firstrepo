import './_group.css';
import { ArrowLeft, Flower2, Leaf, Sprout } from 'lucide-react';

const levels = [
  {
    title: 'مبتدئ',
    level: 'beginner',
    description: 'خطوات بسيطة لبداية زراعية موفقة.',
    Icon: Sprout,
  },
  {
    title: 'هاوي',
    level: 'hobbyist',
    description: 'خيارات تلهم شغفك وتوسّع تجربتك.',
    Icon: Leaf,
  },
  {
    title: 'محترف',
    level: 'professional',
    description: 'مستلزمات متقدمة لنمو مستمر.',
    Icon: Flower2,
  },
];

export function LevelCards() {
  return (
    <section dir="rtl" className="relative isolate overflow-hidden bg-[#52765B] px-5 py-10 text-[#FCFBF7] md:px-10 md:py-16">
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 h-full w-full opacity-25" viewBox="0 0 1440 640" preserveAspectRatio="none">
        <path d="M-40 510 C210 430 300 570 520 480 S830 360 1030 475 S1290 580 1480 420" fill="none" stroke="#E68A6B" strokeWidth="1.5" />
        <path d="M70 150 C310 235 410 70 655 152 S1000 245 1370 95" fill="none" stroke="#E68A6B" strokeWidth="1" />
        <circle cx="255" cy="204" r="4" fill="#E68A6B" />
        <circle cx="1165" cy="476" r="4" fill="#E68A6B" />
      </svg>

      <div className="mx-auto max-w-6xl">
        <header className="mb-7 text-center md:mb-10">
          <h2 className="serif text-3xl font-medium leading-tight text-[#FCFBF7] md:text-4xl">
            لكل مستوى، غراس يعرفك.
          </h2>
          <p className="mt-3 text-sm font-medium text-[#F4B19A]">اختر طريقك معنا</p>
          <span aria-hidden="true" className="mx-auto mt-4 block h-px w-14 bg-[#E68A6B]" />
        </header>

        <div className="grid gap-3 md:grid-cols-3 md:gap-5">
          {levels.map(({ title, level, description, Icon }) => (
            <a
              key={level}
              href={`/shop?level=${level}`}
              className="group relative flex min-h-[112px] items-center gap-4 overflow-hidden rounded-[1.4rem] border border-[#52765B]/10 bg-[#FCFBF7] p-4 text-[#314b39] no-underline shadow-[0_10px_24px_rgba(31,53,39,0.14)] transition duration-300 ease-out hover:-translate-y-1 hover:border-[#E68A6B]/65 hover:shadow-[0_18px_34px_rgba(31,53,39,0.23)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E68A6B] focus-visible:ring-offset-4 focus-visible:ring-offset-[#52765B] md:min-h-[250px] md:flex-col md:justify-center md:gap-5 md:p-7 md:text-center"
            >
              <span aria-hidden="true" className="absolute right-0 top-0 h-1 w-full bg-gradient-to-l from-[#E68A6B]/80 via-[#E68A6B]/25 to-transparent md:h-1.5" />
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#52765B]/10 text-[#52765B] transition duration-300 group-hover:scale-105 group-hover:bg-[#E68A6B]/15 group-hover:text-[#405e48] md:h-[76px] md:w-[76px] md:rounded-[1.6rem]">
                <Icon size={32} strokeWidth={1.55} />
              </span>
              <span className="min-w-0 flex-1 md:flex-none">
                <span className="block text-xl font-semibold md:text-2xl">{title}</span>
                <span className="mt-1 block text-sm leading-6 text-[#68705b]">{description}</span>
                <span className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#52765B]">
                  اكتشف المنتجات
                  <ArrowLeft size={15} className="transition-transform duration-300 group-hover:-translate-x-1" />
                </span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
