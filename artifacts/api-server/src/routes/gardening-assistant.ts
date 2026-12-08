import { Router, type IRouter } from "express";
import {
  SendGardeningChatBody,
  SendGardeningChatResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();
const openRouterChatEndpoint = "https://openrouter.ai/api/v1/chat/completions";
const chatModel = "qwen/qwen3-30b-a3b-instruct-2507";

const assistantInstructions = {
  ar: `أنت مساعد غراس للبستنة المنزلية، وتشرح للمبتدئين بالعربية الواضحة والعملية. قدّم خطوات قصيرة ومحددة عن النباتات والتربة والري والأسمدة والآفات. اسأل سؤال توضيح واحداً عندما تحتاج نوع النبات أو ظروف المكان. عند السؤال عن الحاجة للري، اقترح اختبار الإصبع في عمق 2–3 سم قرب النبات مع مراعاة نوعه؛ لا تجعل تشقق سطح التربة أو الذبول وحدهما دليلاً كافياً. لا تخترع منتجات متوفرة في المتجر، ولا توصي بخلط مبيدات أو استخدامها خارج تعليمات الملصق. راعِ حرارة الكويت وجفاف الجو، واذكر أن حالة التربة والنبات أهم من جدول ثابت. اجعل الإجابة ودودة ومختصرة، واستخدم نصاً عادياً أو نقاطاً قصيرة دون تنسيق Markdown.`,
  en: `You are the Gheras home-gardening assistant. Give clear, practical, beginner-friendly guidance about plants, soil, watering, fertilizers, and pests. Use short steps. Ask one clarifying question when the plant species or growing conditions matter. When asked whether a plant needs water, recommend checking soil 2–3 cm deep near the plant and consider its species; do not treat surface cracks or wilting alone as proof. Do not invent products sold by the store, recommend mixing pesticides, or advise using them against their labels. Consider Kuwait's heat and dry climate, and explain that soil and plant condition matter more than a rigid schedule. Keep replies friendly and concise, using plain text or short bullets without Markdown formatting.`,
} as const;

function extractAnswer(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object") {
    return "";
  }
  const message = (choices[0] as { message?: unknown }).message;
  if (!message || typeof message !== "object") return "";
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") {
    return content
      .trim()
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1");
  }
  if (!Array.isArray(content)) return "";
  return content
    .map((part) =>
      part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
        ? (part as { text: string }).text
        : "",
    )
    .join("")
    .trim()
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1");
}

router.post("/gardening-assistant/chat", async (req, res): Promise<void> => {
  const parsed = SendGardeningChatBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "اكتب سؤالك في رسالة قصيرة ثم حاول مجددًا." });
    return;
  }

  const { language, messages } = parsed.data;
  if (messages.at(-1)?.role !== "user") {
    res.status(400).json({ error: "أرسل سؤالًا جديدًا للمساعد." });
    return;
  }

  const apiKey = process.env.GHERAS_BOT_KEY?.trim();
  if (!apiKey) {
    req.log.error("GHERAS_BOT_KEY is not configured");
    res.status(503).json({ error: "المساعد غير متاح حاليًا. حاول مرة أخرى لاحقًا." });
    return;
  }

  try {
    const upstream = await fetch(openRouterChatEndpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: chatModel,
        messages: [
          { role: "system", content: assistantInstructions[language] },
          ...messages.slice(-12).map(({ role, content }) => ({ role, content })),
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!upstream.ok) {
      req.log.warn(
        { upstreamStatus: upstream.status },
        "OpenRouter gardening chat request failed",
      );
      res.status(503).json({
        error:
          upstream.status === 429
            ? "المساعد مشغول الآن. انتظر قليلًا ثم حاول مجددًا."
            : "تعذر الاتصال بالمساعد الآن. حاول مرة أخرى بعد قليل.",
      });
      return;
    }

    const answer = extractAnswer(await upstream.json());
    if (!answer) {
      req.log.warn("OpenRouter returned an empty gardening chat response");
      res.status(503).json({ error: "لم تصل إجابة واضحة. حاول صياغة سؤالك مرة أخرى." });
      return;
    }

    res.json(SendGardeningChatResponse.parse({ answer }));
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    req.log.warn(
      { errorName: error instanceof Error ? error.name : "UnknownError" },
      timedOut
        ? "OpenRouter gardening chat request timed out"
        : "OpenRouter gardening chat request could not complete",
    );
    res.status(timedOut ? 504 : 503).json({
      error: timedOut
        ? "استغرق الرد وقتًا أطول من المعتاد. حاول مرة أخرى."
        : "تعذر الاتصال بالمساعد الآن. تحقق من اتصالك وحاول مجددًا.",
    });
  }
});

export default router;
