const nodemailer = require('nodemailer');

const transportConfig = {
  pool: true,
  maxConnections: 1,
  rateDelta: 11000,
  rateLimit: 1,
  host: process.env.SMTP_HOST || '127.0.0.1',
  port: Number(process.env.SMTP_PORT) || 1025,
  secure: false,
  tls: {
    rejectUnauthorized: false
  }
};

if (process.env.SMTP_USER && process.env.SMTP_PASS) {
  transportConfig.auth = {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  };
}

const transporter = nodemailer.createTransport(transportConfig);

const sendVerificationEmail = async (email, code) => {
  const mailOptions = {
    from: '"MailSpace Security" <no-reply@mailspace.com>',
    to: email,
    subject: 'Код подтверждения регистрации в MailSpace',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <div style="text-align: center; margin-bottom: 20px;">
          <h2 style="color: #4338ca; margin: 0;">MailSpace Platform</h2>
          <p style="color: #64748b; font-size: 14px;">Подтверждение адреса электронной почты</p>
        </div>
        <p style="font-size: 14px; color: #1e293b;">Здравствуйте! Для завершения регистрации на платформе MailSpace введите следующий 6-значный код:</p>
        <div style="text-align: center; margin: 30px 0;">
          <span style="font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #4338ca; background: #eef2ff; padding: 12px 24px; border-radius: 8px; border: 1px dashed #6366f1;">
            ${code}
          </span>
        </div>
        <p style="font-size: 12px; color: #94a3b8; text-align: center;">Код действителен в течение 15 минут.</p>
      </div>
    `
  };

  return transporter.sendMail(mailOptions);
};

const sendBulkEmail = async ({ to, subject, html, campaignId, subscriberId }) => {
  const backendBase = process.env.PUBLIC_BACKEND_URL || 'http://localhost:3000';
  const trackingPixel = `<img src="${backendBase}/api/campaigns/track/${campaignId}/${subscriberId}" width="1" height="1" style="display:none;" alt="" />`;
  const finalHtml = `${html}${trackingPixel}`;

  const mailOptions = {
    from: '"MailSpace Campaigns" <campaigns@mailspace.com>',
    to,
    subject,
    html: finalHtml
  };

  return transporter.sendMail(mailOptions);
};

module.exports = {
  sendVerificationEmail,
  sendBulkEmail
};