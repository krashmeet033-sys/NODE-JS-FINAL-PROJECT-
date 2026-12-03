const nodemailer = require("nodemailer");

const isEmailConfigured = () => {
  if (process.env.SMTP_URL) return true;
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
};

const createTransporter = () => {
  if (process.env.SMTP_URL) {
    return nodemailer.createTransport(process.env.SMTP_URL);
  }

  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

let customEmailSender = null;

// Allows unit/integration tests to verify email dispatch without sending real emails
const setEmailSenderForTest = (fn) => {
  customEmailSender = typeof fn === "function" ? fn : null;
};

const sendPasswordResetEmail = async ({ to, name, resetUrl, expiresMinutes = 15 }) => {
  if (customEmailSender) {
    return customEmailSender({ to, name, resetUrl, expiresMinutes });
  }

  if (!isEmailConfigured()) {
    const err = new Error("Email service is not configured.");
    err.code = "EMAIL_NOT_CONFIGURED";
    throw err;
  }

  const transporter = createTransporter();
  const fromAddress =
    process.env.EMAIL_FROM || process.env.SMTP_FROM || `"CodeArena Security" <${process.env.SMTP_USER}>`;

  await transporter.sendMail({
    from: fromAddress,
    to,
    subject: "CodeArena — Password Reset Request",
    text: [
      `Hello ${name || "User"},`,
      "",
      "We received a request to reset your CodeArena account password.",
      `Use the link below within ${expiresMinutes} minutes to set a new password:`,
      resetUrl,
      "",
      "If you did not request a password reset, you can safely ignore this email.",
    ].join("\n"),
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
        <h2 style="color: #4f46e5;">CodeArena Password Reset</h2>
        <p>Hello ${name || "Participant"},</p>
        <p>We received a request to reset the password for your CodeArena account.</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background: #4f46e5; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: bold;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #475569;">
          This single-use link expires in ${expiresMinutes} minutes. If you did not request this reset, please ignore this email.
        </p>
      </div>
    `,
  });

  return { sent: true };
};

module.exports = {
  isEmailConfigured,
  sendPasswordResetEmail,
  setEmailSenderForTest,
};
