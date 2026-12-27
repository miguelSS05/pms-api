import nodemailer, { SentMessageInfo, Transporter } from 'nodemailer';
import { BookingEmailJobData } from '../queues/queue.types';

export interface EmailDispatchResult {
  messageId: string;
  previewUrl: string | null;
  smtpDurationMs: number;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatReadableDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

/**
 * Renderiza una plantilla HTML responsiva de confirmación de reserva con logotipo
 * del hotel, fechas de check-in/check-out, habitación y monto total.
 */
export function renderBookingConfirmationHtml(data: BookingEmailJobData): string {
  const hotelName = escapeHtml(data.hotelName);
  const guestName = escapeHtml(data.guestName);
  const bookingId = escapeHtml(data.bookingId);
  const roomNumber = escapeHtml(data.roomNumber);
  const checkIn = escapeHtml(formatReadableDate(data.checkInDate));
  const checkOut = escapeHtml(formatReadableDate(data.checkOutDate));
  const amount = `${data.totalAmount.toFixed(2)} ${escapeHtml(data.currency)}`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Confirmación de Reserva - ${hotelName}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #cbd5e1;">
          <tr>
            <td style="background-color:#1b365d;padding:24px 28px;text-align:center;">
              <div style="display:inline-block;background-color:#ffffff;color:#1b365d;font-weight:bold;font-size:18px;letter-spacing:1.5px;padding:8px 16px;border-radius:6px;margin-bottom:10px;">
                ★ PMS GRAND HOTEL
              </div>
              <h1 style="margin:6px 0 0;color:#ffffff;font-size:20px;font-weight:bold;">
                ${hotelName}
              </h1>
              <p style="margin:4px 0 0;color:#cbd5e1;font-size:13px;">
                Confirmación Oficial de Reserva
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px;">
              <p style="margin:0 0 12px;font-size:15px;">Estimado(a) <strong>${guestName}</strong>,</p>
              <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#334155;">
                Nos complace confirmar su reserva en <strong>${hotelName}</strong>. A continuación encontrará el resumen detallado de su estancia:
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="10" style="border-collapse:collapse;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">
                <tr>
                  <td style="font-size:13px;color:#475569;border-bottom:1px solid #e2e8f0;">Código de Reserva</td>
                  <td style="font-size:13px;font-weight:bold;text-align:right;border-bottom:1px solid #e2e8f0;">${bookingId}</td>
                </tr>
                <tr>
                  <td style="font-size:13px;color:#475569;border-bottom:1px solid #e2e8f0;">Habitación</td>
                  <td style="font-size:13px;font-weight:bold;text-align:right;border-bottom:1px solid #e2e8f0;">#${roomNumber}</td>
                </tr>
                <tr>
                  <td style="font-size:13px;color:#475569;border-bottom:1px solid #e2e8f0;">Check-In</td>
                  <td style="font-size:13px;font-weight:bold;text-align:right;border-bottom:1px solid #e2e8f0;">${checkIn}</td>
                </tr>
                <tr>
                  <td style="font-size:13px;color:#475569;border-bottom:1px solid #e2e8f0;">Check-Out</td>
                  <td style="font-size:13px;font-weight:bold;text-align:right;border-bottom:1px solid #e2e8f0;">${checkOut}</td>
                </tr>
                <tr>
                  <td style="font-size:14px;font-weight:bold;color:#1b365d;">Monto Total</td>
                  <td style="font-size:16px;font-weight:bold;color:#0f766e;text-align:right;">$${amount}</td>
                </tr>
              </table>
              <p style="margin:18px 0 0;font-size:12px;color:#64748b;line-height:1.5;">
                Este correo fue despachado de forma asíncrona mediante BullMQ, Redis y Nodemailer (Ethereal Email).
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:14px 28px;text-align:center;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
              © 2026 ${hotelName} · Property Management System API v3.1.0
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Servicio transaccional de correo electrónico con Nodemailer y cuentas temporales Ethereal Email.
 */
export class EmailService {
  private transporter: Transporter<SentMessageInfo> | null = null;
  private accountEmail: string | null = null;

  private async ensureTransporter(): Promise<Transporter<SentMessageInfo>> {
    if (this.transporter) {
      return this.transporter;
    }

    const envUser = process.env['ETHEREAL_USER'];
    const envPass = process.env['ETHEREAL_PASS'];

    if (envUser && envPass) {
      this.accountEmail = envUser;
      this.transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: { user: envUser, pass: envPass },
      });
      return this.transporter;
    }

    const testAccount = await nodemailer.createTestAccount();
    this.accountEmail = testAccount.user;
    console.log(
      `[EmailService] Ethereal test account created -> user=${testAccount.user} pass=${testAccount.pass}`,
    );

    this.transporter = nodemailer.createTransport({
      host: testAccount.smtp.host,
      port: testAccount.smtp.port,
      secure: testAccount.smtp.secure,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });

    return this.transporter;
  }

  public async sendBookingConfirmation(
    data: BookingEmailJobData,
  ): Promise<EmailDispatchResult> {
    const start = process.hrtime.bigint();
    const transporter = await this.ensureTransporter();
    const html = renderBookingConfirmationHtml(data);

    const info = await transporter.sendMail({
      from: `"${data.hotelName}" <${this.accountEmail ?? 'reservations@pms.local'}>`,
      to: data.guestEmail,
      subject: `Confirmación de Reserva #${data.bookingId.slice(0, 8).toUpperCase()} - ${data.hotelName}`,
      html,
    });

    const smtpDurationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    const rawPreviewUrl = nodemailer.getTestMessageUrl(info);
    const previewUrl = typeof rawPreviewUrl === 'string' ? rawPreviewUrl : null;

    return {
      messageId: String(info.messageId),
      previewUrl,
      smtpDurationMs: Math.round(smtpDurationMs * 100) / 100,
    };
  }
}
