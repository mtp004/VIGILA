/**
 * Emails for gift card orders (the purchase_requests collection):
 * - a new order emails the admin
 * - a fulfilled or declined order emails the user who placed it
 *
 * Sends through the same Gmail account as the scraper backend. The app
 * password is a Firebase secret (GMAIL_APP_PASSWORD); the sender address
 * is the SENDER_EMAIL param, set in functions/.env.
 */
import {onDocumentCreated, onDocumentUpdated} from
  "firebase-functions/v2/firestore";
import {defineSecret, defineString} from "firebase-functions/params";
import {logger} from "firebase-functions";
import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";
import nodemailer from "nodemailer";

const GMAIL_APP_PASSWORD = defineSecret("GMAIL_APP_PASSWORD");
const SENDER_EMAIL = defineString("SENDER_EMAIL");

const APP_URL = "https://vigilasolutions.web.app";

interface Order {
  uid: string;
  brand: string;
  faceValue: number;
  discountPercent: number;
  quantity: number;
  platform?: string;
  status: "open" | "fulfilled" | "declined";
  adminNote?: string;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[c] as string);

const PLATFORM_LABELS: Record<string, string> = {
  gcx: "GCX", cardcash: "CardCash", carddepot: "CardDepot",
};

const summary = (o: Order) =>
  `${o.quantity} × $${o.faceValue} ${escapeHtml(o.brand)} ` +
  `gift card${o.quantity === 1 ? "" : "s"} at ` +
  `${o.discountPercent}% off or better` +
  (o.platform ? ` on ${PLATFORM_LABELS[o.platform] ?? escapeHtml(o.platform)}` : "");

const layout = (title: string, body: string) => `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;">
    <h2 style="color:#212529;">${title}</h2>
    ${body}
    <p style="color:#6c757d;margin-top:24px;">Vigila Team</p>
  </div>`;

const button = (href: string, label: string) =>
  `<p><a href="${href}" style="display:inline-block;background:#0d6efd;` +
  "color:#fff;padding:8px 16px;border-radius:6px;text-decoration:none;\">" +
  `${label}</a></p>`;

/**
 * Sends one HTML email from the Vigila Gmail account.
 * @param {string} to recipient address
 * @param {string} subject subject line
 * @param {string} html HTML body
 */
async function send(to: string, subject: string, html: string) {
  const transport = nodemailer.createTransport({
    service: "gmail",
    auth: {user: SENDER_EMAIL.value(), pass: GMAIL_APP_PASSWORD.value()},
  });
  await transport.sendMail({
    from: `Vigila <${SENDER_EMAIL.value()}>`, to, subject, html,
  });
  logger.info(`Sent "${subject}" to ${to}`);
}

export const emailAdminOnNewOrder = onDocumentCreated(
  {document: "purchase_requests/{orderId}", secrets: [GMAIL_APP_PASSWORD]},
  async (event) => {
    const order = event.data?.data() as Order | undefined;
    if (!order) return;

    const adminDoc = await getFirestore()
      .collection("app_config").doc("admin").get();
    const adminEmail = adminDoc.data()?.admin_email;
    if (!adminEmail) {
      logger.warn("No admin_email in app_config/admin; skipping email.");
      return;
    }

    const user = await getAuth().getUser(order.uid).catch(() => null);
    await send(
      adminEmail,
      `New gift card order: ${order.brand}`,
      layout("New gift card order", `
        <p>${escapeHtml(user?.email ?? order.uid)} ordered
        ${summary(order)}.</p>
        <p>Up to <b>$${(order.faceValue *
          (1 - order.discountPercent / 100)).toFixed(2)}</b> per card.</p>
        ${button(`${APP_URL}/admin/requests`, "Open admin console")}`),
    );
  },
);

export const emailUserOnOrderResolved = onDocumentUpdated(
  {document: "purchase_requests/{orderId}", secrets: [GMAIL_APP_PASSWORD]},
  async (event) => {
    const before = event.data?.before.data() as Order | undefined;
    const after = event.data?.after.data() as Order | undefined;
    if (!before || !after || before.status !== "open") return;
    if (after.status !== "fulfilled" && after.status !== "declined") return;

    // The address on the account, not the one the client wrote on the order
    const user = await getAuth().getUser(after.uid).catch(() => null);
    if (!user?.email) {
      logger.warn(`No email for user ${after.uid}; skipping email.`);
      return;
    }

    const ordersLink = button(`${APP_URL}/dashboard/requests`,
      "View your orders");

    if (after.status === "fulfilled") {
      // The card numbers stay in the app, never in the email
      await send(
        user.email,
        `Your ${after.brand} gift cards are ready`,
        layout("Your gift cards are ready", `
          <p>We bought your order of ${summary(after)}.</p>
          <p>Sign in to Vigila to see the card numbers and PINs.</p>
          ${ordersLink}`),
      );
    } else {
      // The admin's note is only ever sent with a declined order
      const note = after.adminNote?.trim();
      await send(
        user.email,
        `Your ${after.brand} gift card order was cancelled`,
        layout("Your order was cancelled", `
          <p>We couldn't fill your order of ${summary(after)}.</p>
          ${note ? `<p style="background:#f8f9fa;border-radius:6px;` +
            `padding:8px 12px;">${escapeHtml(note)}</p>` : ""}
          ${ordersLink}`),
      );
    }
  },
);
