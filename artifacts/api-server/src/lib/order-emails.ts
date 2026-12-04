import { ReplitConnectors } from "@replit/connectors-sdk";

export type OrderEmailData = {
  id: number;
  customerName: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  notes?: string | null;
  total: number;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
  }>;
};

export type OrderEmailMessage = {
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
};

const colors = {
  green: "#52765B",
  darkGreen: "#314b39",
  ivory: "#FCFBF7",
  cream: "#F6F0DC",
  lime: "#D5DF79",
  coral: "#E68A6B",
  muted: "#68705b",
  border: "#e5decd",
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);

const formatMoney = (value: number) => `${Number(value || 0).toFixed(3)} د.ك`;

function renderOrderEmail(
  order: OrderEmailData,
  audience: "customer" | "store",
): OrderEmailMessage {
  const isCustomer = audience === "customer";
  const greeting = isCustomer
    ? `شكراً لثقتك بغراس يا ${order.customerName}`
    : "وصل طلب جديد إلى متجر غراس";
  const subject = isCustomer
    ? `تم استلام طلبك في غراس — رقم ${order.id}`
    : `طلب جديد في غراس — رقم ${order.id}`;
  const itemRows = order.items.map((item) => {
    const lineTotal = item.unitPrice * item.quantity;
    return {
      name: item.name,
      quantity: item.quantity,
      unitPrice: formatMoney(item.unitPrice),
      lineTotal: formatMoney(lineTotal),
      html: `<tr>
        <td style="padding:14px 10px;border-bottom:1px solid ${colors.border};color:${colors.darkGreen};font-size:14px">${escapeHtml(item.name)}</td>
        <td align="center" style="padding:14px 8px;border-bottom:1px solid ${colors.border};color:${colors.muted};font-size:14px">${item.quantity}</td>
        <td align="left" style="padding:14px 8px;border-bottom:1px solid ${colors.border};color:${colors.muted};font-size:14px;white-space:nowrap">${formatMoney(item.unitPrice)}</td>
        <td align="left" style="padding:14px 10px;border-bottom:1px solid ${colors.border};color:${colors.darkGreen};font-size:14px;font-weight:700;white-space:nowrap">${formatMoney(lineTotal)}</td>
      </tr>`,
    };
  });
  const itemTable = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
    <thead><tr>
      <th align="right" style="padding:10px;color:${colors.muted};font-size:12px;font-weight:600">المنتج</th>
      <th style="padding:10px;color:${colors.muted};font-size:12px;font-weight:600">الكمية</th>
      <th align="left" style="padding:10px;color:${colors.muted};font-size:12px;font-weight:600">سعر القطعة</th>
      <th align="left" style="padding:10px;color:${colors.muted};font-size:12px;font-weight:600">الإجمالي</th>
    </tr></thead><tbody>${itemRows.map((item) => item.html).join("")}</tbody>
  </table>`;
  const address = `${order.city}، ${order.address}`;
  const customerContact = [
    `<p style="margin:5px 0;color:${colors.muted};font-size:14px">${escapeHtml(order.customerName)}</p>`,
    `<p style="margin:5px 0;color:${colors.muted};font-size:14px" dir="ltr">${escapeHtml(order.email)}</p>`,
    `<p style="margin:5px 0;color:${colors.muted};font-size:14px" dir="ltr">${escapeHtml(order.phone)}</p>`,
  ].join("");
  const notes = order.notes?.trim()
    ? `<p style="margin:12px 0 0;color:${colors.muted};font-size:13px;line-height:1.8"><strong>ملاحظات:</strong> ${escapeHtml(order.notes.trim())}</p>`
    : "";
  const text = [
    "غراس — متجر المستلزمات الزراعية",
    greeting,
    `رقم الطلب: ${order.id}`,
    "",
    "ملخص المنتجات:",
    ...itemRows.map((item) => `• ${item.name} — الكمية ${item.quantity} × ${item.unitPrice} = ${item.lineTotal}`),
    `الإجمالي: ${formatMoney(order.total)}`,
    "",
    `عنوان التوصيل: ${address}`,
    ...(isCustomer ? [] : [`العميل: ${order.customerName}`, `البريد: ${order.email}`, `الهاتف: ${order.phone}`]),
    ...(order.notes?.trim() ? [`ملاحظات: ${order.notes.trim()}`] : []),
    "",
    "الدفع عند الاستلام. تُؤكد رسوم التوصيل بعد إرسال الطلب.",
    "مع عناية، فريق غراس",
  ].join("\n");

  const html = `<!doctype html>
  <html lang="ar" dir="rtl">
    <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body style="margin:0;background:${colors.cream};font-family:Arial,'Helvetica Neue',sans-serif;color:${colors.darkGreen}">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${colors.cream};padding:28px 12px">
        <tr><td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:${colors.ivory};border-radius:20px;overflow:hidden">
            <tr><td style="background:${colors.green};padding:24px 30px;color:#fff">
              <div style="font-family:Georgia,serif;font-size:30px;letter-spacing:.2px">غراس</div>
              <div style="margin-top:5px;color:#e7ebdf;font-size:12px">كل ما تحتاجه لتنمو حديقتك</div>
            </td></tr>
            <tr><td style="padding:30px">
              <div style="display:inline-block;border-radius:999px;background:${colors.lime};padding:7px 13px;color:${colors.darkGreen};font-size:12px;font-weight:700">طلب رقم ${order.id}</div>
              <h1 style="margin:18px 0 8px;color:${colors.darkGreen};font-family:Georgia,serif;font-size:26px;font-weight:600;line-height:1.5">${escapeHtml(greeting)}</h1>
              <p style="margin:0 0 24px;color:${colors.muted};font-size:14px;line-height:1.9">${isCustomer ? "تم استلام طلبك بنجاح، وهذا ملخص المنتجات والعنوان للرجوع إليه." : "يرجى مراجعة تفاصيل الطلب والتواصل مع العميل لتنسيق التوصيل."}</p>
              <div style="border:1px solid ${colors.border};border-radius:14px;padding:8px 12px;margin-bottom:20px">${itemTable}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:#f8f5eb;border-radius:14px">
                <tr><td style="padding:16px 18px;color:${colors.muted};font-size:14px">إجمالي المنتجات</td>
                  <td align="left" style="padding:16px 18px;color:${colors.coral};font-size:18px;font-weight:700;white-space:nowrap">${formatMoney(order.total)}</td></tr>
              </table>
              <div style="border-right:3px solid ${colors.coral};background:#f8f5eb;border-radius:10px;padding:15px 17px;margin-bottom:18px">
                <div style="margin-bottom:7px;color:${colors.darkGreen};font-size:13px;font-weight:700">عنوان التوصيل</div>
                <div style="color:${colors.muted};font-size:14px;line-height:1.9">${escapeHtml(address)}</div>
              </div>
              ${isCustomer ? "" : `<div style="border:1px solid ${colors.border};border-radius:12px;padding:14px 16px;margin-bottom:18px">${customerContact}</div>`}
              ${notes}
              <div style="border-top:1px solid ${colors.border};padding-top:18px;margin-top:22px;color:${colors.muted};font-size:12px;line-height:1.9">
                الدفع نقداً عند الاستلام. تُؤكد رسوم التوصيل بعد إرسال الطلب.
              </div>
            </td></tr>
            <tr><td style="padding:18px 30px;background:#f3f0e5;color:${colors.muted};font-size:12px;text-align:center">
              مع عناية، فريق غراس · متجر المستلزمات الزراعية
            </td></tr>
          </table>
        </td></tr>
      </table>
    </body>
  </html>`;

  return {
    subject,
    text,
    html,
    idempotencyKey: `ghiras-order-${order.id}-${audience === "customer" ? "customer-confirmation" : "store-notification"}`,
  };
}

export const buildCustomerOrderEmail = (order: OrderEmailData) =>
  renderOrderEmail(order, "customer");

export const buildStoreOrderEmail = (order: OrderEmailData) =>
  renderOrderEmail(order, "store");

type ResendClient = Pick<ReplitConnectors, "proxy">;

export async function sendOrderEmail(
  message: OrderEmailMessage,
  recipient: string,
  senderEmail: string,
  connectors: ResendClient = new ReplitConnectors(),
): Promise<void> {
  const from = senderEmail.includes("<")
    ? senderEmail
    : `غراس <${senderEmail}>`;
  const response = await connectors.proxy("resend", "/emails", {
    method: "POST",
    headers: { "Idempotency-Key": message.idempotencyKey },
    signal: AbortSignal.timeout(12_000),
    body: {
      from,
      to: [recipient],
      subject: message.subject,
      html: message.html,
      text: message.text,
    },
  });
  if (!response.ok) {
    throw new Error(`Resend returned status ${response.status}`);
  }
}
