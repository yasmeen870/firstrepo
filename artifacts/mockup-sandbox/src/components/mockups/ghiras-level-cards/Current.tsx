import './_group.css';

const levels = [
  ['بدايتي الأولى', 'beginner'],
  ['أزرع كهواية', 'hobbyist'],
  ['أعرف دربي', 'professional'],
];

export function Current() {
  return (
    <main dir="rtl" className="flex min-h-[420px] items-center bg-[#FCFBF7] py-8">
      <section className="page-wrap">
        <div className="flex flex-col gap-4 rounded-[1.6rem] bg-[#D5DF79] p-6 md:flex-row md:items-center md:justify-between md:px-9 md:py-7">
          <div>
            <p className="eyebrow mb-2 text-[#52765B]">اختر طريقك</p>
            <h2 className="serif text-2xl text-[#314b39]">لكل مستوى، غراس يعرفك.</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {levels.map(([label, level]) => (
              <a
                key={level}
                href={`/shop?level=${level}`}
                className="rounded-full border border-[#52765B]/40 bg-[#FCFBF7]/75 px-5 py-2.5 text-sm text-[#405e48] no-underline transition hover:bg-[#FCFBF7]"
              >
                {label}
              </a>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
