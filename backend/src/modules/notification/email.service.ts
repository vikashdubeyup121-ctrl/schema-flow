import { config } from '../../config/app';

export interface ProjectInviteEmailPayload {
  to: string;
  projectName: string;
  role: 'EDITOR' | 'VIEWER';
  inviterName: string;
  projectUrl: string;
  isNewUser: boolean;
}

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
}

export class EmailService {
  async sendProjectInvite(payload: ProjectInviteEmailPayload): Promise<EmailSendResult> {
    if (!config.email.resendApiKey) {
      console.warn(
        `[EmailService] RESEND_API_KEY not configured; skipping invite email to ${payload.to} for project "${payload.projectName}".`
      );
      return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
    }

    const roleLabel = payload.role === 'EDITOR' ? 'Editor' : 'Viewer';
    const actionText = payload.isNewUser
      ? 'Sign in with Google using this email address to access the project automatically.'
      : 'Open the project using the link below.';

    const subject = `${payload.inviterName} invited you to "${payload.projectName}" on SchemaFlow`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #18181b;">
        <h2 style="margin: 0 0 12px; font-size: 20px; font-weight: 600;">You've been invited to collaborate</h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #3f3f46;">
          <strong>${escapeHtml(payload.inviterName)}</strong> shared the project
          <strong>${escapeHtml(payload.projectName)}</strong> with you as an <strong>${roleLabel}</strong>.
        </p>
        <p style="margin: 0 0 24px; font-size: 14px; line-height: 1.6; color: #52525b;">
          ${actionText}
        </p>
        <a href="${escapeHtml(payload.projectUrl)}"
           style="display: inline-block; background: #18181b; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-size: 14px; font-weight: 500;">
          Open project
        </a>
        <p style="margin: 24px 0 0; font-size: 12px; color: #a1a1aa;">
          If the button doesn't work, copy this link: ${escapeHtml(payload.projectUrl)}
        </p>
      </div>
    `;

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.email.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: config.email.from,
          to: [payload.to],
          subject,
          html,
        }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        console.error(`[EmailService] Failed to send email (${response.status}): ${text}`);
        return { sent: false, reason: `HTTP_${response.status}` };
      }

      return { sent: true };
    } catch (err: any) {
      console.error('[EmailService] Error sending invite email:', err?.message || err);
      return { sent: false, reason: 'NETWORK_ERROR' };
    }
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
