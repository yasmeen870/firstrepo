import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSendGardeningChat } from "@workspace/api-client-react";
import { Leaf, LoaderCircle, Send, Sparkles } from "lucide-react";

type Language = "ar" | "en";
type ChatMessage = { role: "user" | "assistant"; content: string };

const welcomeMessage: ChatMessage = {
  role: "assistant",
  content:
    "أهلاً بك في المزارع الذكي! اسألني عن نباتاتك أو التربة أو الري، وسأقترح لك خطوات بسيطة تناسبك.",
};

const suggestedQuestions: Record<Language, string[]> = {
  ar: [
    "كيف أعرف أن نباتي يحتاج إلى الماء؟",
    "ما التربة المناسبة لنباتات المنزل؟",
    "كيف أتعامل مع الحشرات على أوراق النبتة؟",
    "ما النباتات المناسبة للمبتدئين؟",
  ],
  en: [
    "How can I tell if my plant needs water?",
    "What soil is best for houseplants?",
    "How should I handle pests on leaves?",
    "Which plants are good for beginners?",
  ],
};

function getErrorMessage(error: unknown, language: Language): string {
  if (error && typeof error === "object" && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === "object" && "error" in data) {
      const message = (data as { error?: unknown }).error;
      if (typeof message === "string") return message;
    }
  }
  return language === "ar"
    ? "تعذر إرسال سؤالك الآن. تحقق من اتصالك وحاول مرة أخرى."
    : "Your question could not be sent. Check your connection and try again.";
}

export default function GardeningAssistantPage() {
  const [language, setLanguage] = useState<Language>("ar");
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const messageListRef = useRef<HTMLDivElement>(null);
  const chat = useSendGardeningChat();

  useEffect(() => {
    messageListRef.current?.scrollTo({
      top: messageListRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, chat.isPending]);

  const sendQuestion = async (question: string) => {
    const content = question.trim();
    if (!content || chat.isPending) return;

    const priorMessages = messages;
    const nextMessages = [...priorMessages, { role: "user" as const, content }];
    const requestMessages = nextMessages
      .filter((_, index) => index !== 0)
      .slice(-12)
      .map(({ role, content: messageContent }) => ({
        role,
        content: messageContent,
      }));

    setMessages(nextMessages);
    setError("");
    try {
      const response = await chat.mutateAsync({
        data: { language, messages: requestMessages },
      });
      setMessages((current) => [
        ...current,
        { role: "assistant", content: response.answer },
      ]);
      setDraft("");
    } catch (requestError) {
      setMessages(priorMessages);
      setDraft(content);
      setError(getErrorMessage(requestError, language));
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendQuestion(draft);
  };

  const changeLanguage = (nextLanguage: Language) => {
    setLanguage(nextLanguage);
    if (messages.length === 1) {
      setMessages([
        {
          role: "assistant",
          content:
            nextLanguage === "ar"
              ? "أهلاً بك في المزارع الذكي! اسألني عن نباتاتك أو التربة أو الري، وسأقترح لك خطوات بسيطة تناسبك."
              : "Welcome to Smart Farmer! Ask about your plants, soil, or watering, and I’ll suggest simple next steps.",
        },
      ]);
    }
  };

  const isArabic = language === "ar";

  return (
    <main className="page-wrap py-8 sm:py-12">
      <section
        dir={isArabic ? "rtl" : "ltr"}
        className="mx-auto max-w-4xl overflow-hidden rounded-[2rem] border border-[#52765B]/10 bg-white shadow-[0_18px_50px_rgba(49,75,57,0.10)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#52765B]/10 bg-[#F6F0DC]/65 px-5 py-5 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#52765B] text-white">
              <Leaf aria-hidden="true" size={23} />
            </span>
            <div>
              <p className="eyebrow text-[#9E523F]">
                {isArabic ? "رفيقك الأخضر" : "YOUR GARDENING COMPANION"}
              </p>
              <h1 className="serif mt-1 text-2xl text-[#314b39] sm:text-3xl">
                {isArabic ? "المزارع الذكي" : "Smart Farmer"}
              </h1>
            </div>
          </div>
          <div
            className="flex rounded-full border border-[#52765B]/15 bg-white p-1"
            aria-label={isArabic ? "لغة الرد" : "Reply language"}
          >
            {(["ar", "en"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => changeLanguage(option)}
                aria-pressed={language === option}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  language === option
                    ? "bg-[#52765B] text-white"
                    : "text-[#52765B] hover:bg-[#D5DF79]/40"
                }`}
              >
                {option === "ar" ? "العربية" : "English"}
              </button>
            ))}
          </div>
        </div>

        <div
          ref={messageListRef}
          aria-live="polite"
          className="flex max-h-[58vh] min-h-[390px] flex-col gap-4 overflow-y-auto bg-[#FCFBF7] px-4 py-6 sm:px-8"
        >
          {messages.map((message, index) => {
            const fromAssistant = message.role === "assistant";
            return (
              <div
                key={`${index}-${message.role}`}
                className={`flex items-end gap-2 ${
                  fromAssistant ? "justify-start" : "justify-end"
                }`}
              >
                {fromAssistant && (
                  <span className="mb-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#D5DF79]/55 text-[#52765B]">
                    <Leaf aria-hidden="true" size={15} />
                  </span>
                )}
                <p
                  dir={isArabic ? "rtl" : "ltr"}
                  className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-7 sm:max-w-[78%] ${
                    fromAssistant
                      ? "rounded-bl-md border border-[#52765B]/10 bg-white text-[#314b39] shadow-sm"
                      : "rounded-br-md bg-[#52765B] text-white"
                  }`}
                >
                  {message.content}
                </p>
              </div>
            );
          })}

          {messages.length === 1 && !chat.isPending && (
            <div className="mt-2">
              <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-[#777a64]">
                <Sparkles aria-hidden="true" size={15} className="text-[#D87558]" />
                {isArabic ? "جرّب أن تسألني" : "Try asking"}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {suggestedQuestions[language].map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => void sendQuestion(question)}
                    className="rounded-2xl border border-[#52765B]/15 bg-white px-4 py-3 text-start text-sm leading-6 text-[#52765B] transition hover:-translate-y-0.5 hover:border-[#52765B]/35 hover:bg-[#F6F0DC]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52765B]"
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
          )}

          {chat.isPending && (
            <div
              role="status"
              className="flex items-center gap-2 self-start rounded-2xl border border-[#52765B]/10 bg-white px-4 py-3 text-sm text-[#68705b]"
            >
              <LoaderCircle aria-hidden="true" size={16} className="animate-spin" />
              {isArabic ? "أرتب لك إجابة عملية..." : "Preparing a practical answer..."}
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-xl bg-[#E68A6B]/10 px-4 py-3 text-sm text-[#9E523F]">
              {error}
            </p>
          )}
        </div>

        <form onSubmit={submit} className="border-t border-[#52765B]/10 bg-white p-4 sm:px-8 sm:py-5">
          <label htmlFor="gardening-question" className="sr-only">
            {isArabic ? "اكتب سؤالك عن الزراعة" : "Ask a gardening question"}
          </label>
          <div className="flex items-end gap-2 rounded-2xl border border-[#dcd5c3] bg-[#FCFBF7] p-2 focus-within:border-[#52765B] focus-within:ring-2 focus-within:ring-[#52765B]/10">
            <textarea
              id="gardening-question"
              rows={2}
              maxLength={2000}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={
                isArabic
                  ? "اكتب سؤالك عن نباتاتك..."
                  : "Ask about your plants..."
              }
              disabled={chat.isPending}
              className="max-h-32 min-h-12 flex-1 resize-y bg-transparent px-3 py-2 text-sm leading-6 text-[#314b39] outline-none placeholder:text-[#92927f] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!draft.trim() || chat.isPending}
              aria-label={isArabic ? "إرسال السؤال" : "Send question"}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#52765B] text-white transition hover:bg-[#405e48] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {chat.isPending ? (
                <LoaderCircle aria-hidden="true" size={18} className="animate-spin" />
              ) : (
                <Send aria-hidden="true" size={17} className={isArabic ? "rotate-180" : ""} />
              )}
            </button>
          </div>
          <p className="mt-3 text-center text-[11px] leading-5 text-[#858672]">
            {isArabic
              ? "إرشادات المساعد عامة؛ تحقّق من حالة النبات وملصق أي منتج قبل استخدامه."
              : "Guidance is general. Check your plant and read product labels before use."}
          </p>
        </form>
      </section>
    </main>
  );
}
