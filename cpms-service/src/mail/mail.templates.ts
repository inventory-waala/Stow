export interface EmailTemplate {
  brand: string;
  title: string;
  /** Body copy, one entry per paragraph. */
  paragraphs: string[];
  /** Optional call to action. Both are needed for a button to render. */
  cta?: string;
  link?: string;
  footer?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * One transactional template: table layout + inline styles so it renders
 * consistently in Gmail and Outlook.
 *
 * This is deliberately a near-copy of auth-service's template rather than a
 * shared package — auth owns identity mail (verify, reset, invite) and this
 * service owns business mail. A shared library would couple two services that
 * should be able to change their look independently. If a third caller ever
 * needs it, that is the moment to extract a package.
 *
 * Unlike auth's version the call to action is optional: plenty of business
 * mail ("your order shipped") has nothing to click.
 */
export function renderEmail(t: EmailTemplate): string {
  const brand = escapeHtml(t.brand);
  const title = escapeHtml(t.title);
  const link = t.link ? escapeHtml(t.link) : '';
  const hasCta = Boolean(t.cta && t.link);

  const body = t.paragraphs
    .map(
      (p) =>
        `          <tr>
            <td style="padding:12px 32px 0;font-size:15px;line-height:1.6;color:#374151;">${escapeHtml(p)}</td>
          </tr>`,
    )
    .join('\n');

  const ctaBlock = hasCta
    ? `          <tr>
            <td style="padding:28px 32px;">
              <a href="${link}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:8px;">${escapeHtml(t.cta!)}</a>
            </td>
          </tr>
          <tr>
            <td style="padding:0 32px 8px;font-size:13px;line-height:1.6;color:#6b7280;">
              If the button doesn't work, copy this link into your browser:<br>
              <a href="${link}" style="color:#4f46e5;word-break:break-all;">${link}</a>
            </td>
          </tr>`
    : '';

  const footerBlock = t.footer
    ? `          <tr>
            <td style="padding:${hasCta ? '8px' : '24px'} 32px 28px;font-size:13px;line-height:1.6;color:#6b7280;">${escapeHtml(t.footer)}</td>
          </tr>`
    : `          <tr><td style="padding-bottom:28px;"></td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f5f7;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border-radius:12px;border:1px solid #e5e7eb;">
          <tr>
            <td style="padding:28px 32px 0;font-size:20px;font-weight:700;color:#4f46e5;">${brand}</td>
          </tr>
          <tr>
            <td style="padding:24px 32px 0;font-size:22px;font-weight:700;line-height:1.3;">${title}</td>
          </tr>
${body}
${ctaBlock}
${footerBlock}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Plain-text alternative. Sending multipart/alternative rather than HTML alone
 * keeps spam scores down and is the only version some clients will show.
 */
export function renderText(t: EmailTemplate): string {
  const parts = [t.title, '', ...t.paragraphs];
  if (t.cta && t.link) parts.push('', `${t.cta}: ${t.link}`);
  if (t.footer) parts.push('', t.footer);
  return parts.join('\n');
}
