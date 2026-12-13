export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapBrandedLayout(opts: {
  preheader: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `
      <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
        <tr>
          <td style="border-radius:10px;background:linear-gradient(135deg,#4f46e5,#0d9488);">
            <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;padding:12px 24px;color:#ffffff;font-weight:600;font-size:14px;text-decoration:none;border-radius:10px;">
              ${escapeHtml(opts.ctaLabel)}
            </a>
          </td>
        </tr>
      </table>
      <p style="margin:0 0 16px;font-size:12px;color:#64748b;word-break:break-all;">
        Or copy and paste this link: <a href="${escapeHtml(opts.ctaUrl)}" style="color:#4f46e5;">${escapeHtml(opts.ctaUrl)}</a>
      </p>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader)}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
          <tr>
            <td style="padding:20px 28px;background:linear-gradient(135deg,#0f172a,#1e1b4b);">
              <span style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#ffffff;">DEPIORO</span>
              <span style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:rgba(20,184,166,0.2);color:#5eead4;font-size:11px;font-weight:700;">AI</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(opts.title)}</h1>
              <div style="font-size:14px;line-height:1.6;color:#334155;">${opts.bodyHtml}</div>
              ${ctaBlock}
              <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #f1f5f9;font-size:12px;line-height:1.5;color:#94a3b8;">
                ${escapeHtml(opts.footerNote ?? "You received this email because of activity on your DEPIORO AI workspace.")}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function verifyEmailTemplate(params: { name?: string | null; verifyUrl: string }): RenderedEmail {
  const greeting = params.name ? `Hi ${params.name},` : "Hi there,";
  const subject = "Verify your email for DEPIORO AI";
  const bodyHtml = `<p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 12px;">Welcome to <strong>DEPIORO AI</strong>. Please confirm your email address so we can secure your workspace and deliver growth alerts.</p>
    <p style="margin:0;">This link expires in 24 hours.</p>`;
  return {
    subject,
    html: wrapBrandedLayout({
      preheader: "Confirm your email address to activate full DEPIORO AI security.",
      title: "Verify your email address",
      bodyHtml,
      ctaLabel: "Verify Email Address",
      ctaUrl: params.verifyUrl,
    }),
    text: `${greeting}\n\nWelcome to DEPIORO AI. Verify your email address (valid 24 hours):\n${params.verifyUrl}\n`,
  };
}

export function passwordResetTemplate(params: { name?: string | null; resetUrl: string }): RenderedEmail {
  const greeting = params.name ? `Hi ${params.name},` : "Hi there,";
  const subject = "Reset your DEPIORO AI password";
  const bodyHtml = `<p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 12px;">We received a request to reset your DEPIORO AI password. Click the button below to choose a new password.</p>
    <p style="margin:0;">This link expires in <strong>1 hour</strong>. If you didn't request this, you can safely ignore this email.</p>`;
  return {
    subject,
    html: wrapBrandedLayout({
      preheader: "Reset your DEPIORO AI password (link valid for 1 hour).",
      title: "Reset your password",
      bodyHtml,
      ctaLabel: "Reset Password",
      ctaUrl: params.resetUrl,
    }),
    text: `${greeting}\n\nReset your DEPIORO AI password (valid 1 hour):\n${params.resetUrl}\n\nIf you did not request this, ignore this email.\n`,
  };
}

export function passwordChangedTemplate(params: { name?: string | null; ip?: string | null; settingsUrl: string }): RenderedEmail {
  const greeting = params.name ? `Hi ${params.name},` : "Hi there,";
  const subject = "Your DEPIORO AI password was changed";
  const ipLine = params.ip ? ` from IP <strong>${escapeHtml(params.ip)}</strong>` : "";
  const bodyHtml = `<p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 12px;">Your DEPIORO AI password was just updated${ipLine}. For your security, all previously signed-in devices have been signed out automatically.</p>
    <p style="margin:0;">If this wasn't you, reset your password immediately and contact support.</p>`;
  return {
    subject,
    html: wrapBrandedLayout({
      preheader: "Your password was updated and all active sessions were signed out.",
      title: "Password updated",
      bodyHtml,
      ctaLabel: "Review Security Settings",
      ctaUrl: params.settingsUrl,
    }),
    text: `${greeting}\n\nYour DEPIORO AI password was updated${params.ip ? ` from IP ${params.ip}` : ""}. All active sessions were signed out.\nReview settings: ${params.settingsUrl}\n`,
  };
}

export function securityAlertTemplate(params: {
  name?: string | null;
  eventTitle: string;
  deviceLabel?: string | null;
  ip?: string | null;
  settingsUrl: string;
}): RenderedEmail {
  const greeting = params.name ? `Hi ${params.name},` : "Hi there,";
  const subject = `Security Alert: ${params.eventTitle} — DEPIORO AI`;
  const details = [
    params.deviceLabel ? `Device: <strong>${escapeHtml(params.deviceLabel)}</strong>` : null,
    params.ip ? `IP: <strong>${escapeHtml(params.ip)}</strong>` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const bodyHtml = `<p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 12px;">We detected suspicious session activity (<strong>${escapeHtml(params.eventTitle)}</strong>) and automatically revoked the affected session family to protect your account.</p>
    ${details ? `<p style="margin:0 0 12px;padding:12px 14px;background:#fef2f2;border:1px solid #fecaca;border-radius:10px;color:#991b1b;">${details}</p>` : ""}
    <p style="margin:0;">Sign in again and review your active devices in Settings.</p>`;
  return {
    subject,
    html: wrapBrandedLayout({
      preheader: `Security alert on your DEPIORO AI account: ${params.eventTitle}`,
      title: params.eventTitle,
      bodyHtml,
      ctaLabel: "Check Active Devices",
      ctaUrl: params.settingsUrl,
    }),
    text: `${greeting}\n\nSecurity Alert: ${params.eventTitle}.\n${params.deviceLabel ? `Device: ${params.deviceLabel}\n` : ""}${params.ip ? `IP: ${params.ip}\n` : ""}Affected sessions were automatically revoked. Review devices: ${params.settingsUrl}\n`,
  };
}

export function workspaceInviteTemplate(params: {
  businessName: string;
  inviterName?: string | null;
  role: string;
  inviteUrl: string;
  expiresDays?: number;
}): RenderedEmail {
  const inviter = params.inviterName?.trim() || "A workspace admin";
  const days = params.expiresDays ?? 7;
  const subject = `${inviter} invited you to join ${params.businessName} on DEPIORO AI`;
  const bodyHtml = `<p style="margin:0 0 12px;">Hi there,</p>
    <p style="margin:0 0 12px;"><strong>${escapeHtml(inviter)}</strong> invited you to collaborate on <strong>${escapeHtml(params.businessName)}</strong> as <strong>${escapeHtml(params.role)}</strong>.</p>
    <p style="margin:0;">Click below to accept your invitation. This invite link expires in <strong>${days} days</strong>.</p>`;
  return {
    subject,
    html: wrapBrandedLayout({
      preheader: `Join ${params.businessName} on DEPIORO AI as ${params.role}.`,
      title: `You're invited to ${params.businessName}`,
      bodyHtml,
      ctaLabel: "Accept Invitation",
      ctaUrl: params.inviteUrl,
      footerNote: "If you weren't expecting this invitation, you can safely ignore this email.",
    }),
    text: `${inviter} invited you to join ${params.businessName} on DEPIORO AI as ${params.role}.\nAccept within ${days} days:\n${params.inviteUrl}\n`,
  };
}
