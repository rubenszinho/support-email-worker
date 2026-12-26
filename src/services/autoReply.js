/**
 * Send a courtesy auto-reply to the form submitter through Cloudflare Email
 * Service (the `EMAIL` binding). Every site replies from an address on
 * rubrion.ai, the sending domain; the display name varies per site.
 */
export async function sendAutoReply(toEmail, toName, subject, site, env, message = '') {
    const fromName = site?.fromName || env.FROM_NAME || 'Support';
    await env.EMAIL.send({
        // A site can reply from a real mailbox (`replyFrom` in DOMAIN_CONFIG) so
        // Gmail can show that Google account's photo.
        from: { name: fromName, email: site?.replyFrom || env.FROM_EMAIL },
        to: toEmail,
        // noreply@ has no mailbox: "just reply" reaches the site's inbox.
        ...(site?.supportEmail ? { replyTo: site.supportEmail } : {}),
        subject: `Re: ${subject || 'Your contact form submission'}`.replace(/[\r\n]+/g, ' '),
        text: getPlainTextContent(toName, fromName, site, message),
        html: getHtmlContent(toName, fromName, site, message),
    });
}

// Auto-reply copy per language. A site picks one with `lang` in DOMAIN_CONFIG.
const COPY = {
    en: {
        hi: (n) => `Hi ${n},`,
        body: 'Thanks for writing. Your message reached us and a person will reply within 24 hours, usually sooner.',
        yours: 'Your message',
        sign: 'Best regards,',
        auto: 'This is an automatic confirmation. Just reply to this email to add anything.',
    },
    pt: {
        hi: (n) => `Olá, ${n},`,
        body: 'Obrigado pelo contato. Sua mensagem chegou até nós e uma pessoa vai responder em até 24 horas, normalmente antes.',
        yours: 'Sua mensagem',
        sign: 'Abraços,',
        auto: 'Esta é uma confirmação automática. Para acrescentar algo, é só responder este e-mail.',
    },
};

function copyFor(site) {
    return COPY[site?.lang] || COPY.en;
}

function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function getPlainTextContent(name, fromName, site, message) {
    const t = copyFor(site);
    return [
        t.hi(name),
        '',
        t.body,
        ...(message ? ['', `${t.yours}:`, message] : []),
        '',
        t.sign,
        fromName,
        ...(site?.url ? [site.url] : []),
        '',
        t.auto,
    ].join('\n');
}

/**
 * Branded, table-based HTML (what email clients reliably render): the site's
 * logo and name when `logo` is set in DOMAIN_CONFIG, the note, a quote of
 * what they sent, and the sign-off.
 */
function getHtmlContent(name, fromName, site, message) {
    const t = copyFor(site);
    const accent = site?.accent || '#c8303f';
    const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
    const brand = escapeHtml(fromName);
    const header = site?.logo
        ? `<img src="${escapeHtml(site.logo)}" width="40" height="40" alt="" style="display:block;border:0;width:40px;height:40px;">`
        : '';
    const link = site?.url
        ? `<a href="${escapeHtml(site.url)}" style="color:${accent};text-decoration:none;">${escapeHtml(site.url.replace(/^https?:\/\//, ''))}</a>`
        : '';
    const quote = message
        ? `<tr><td style="padding:0 40px 8px;">
            <p style="margin:0 0 8px;font:700 11px/1.4 ${font};letter-spacing:.14em;text-transform:uppercase;color:#8a8984;">${t.yours}</p>
            <div style="border-left:2px solid ${accent};padding:4px 0 4px 16px;font:15px/1.6 ${font};color:#57564f;white-space:pre-wrap;">${escapeHtml(message)}</div>
          </td></tr>`
        : '';
    return `<!doctype html>
<html lang="${site?.lang === 'pt' ? 'pt-BR' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f3f2ee;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f2ee;">
  <tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e1da;border-radius:12px;">
      <tr><td style="padding:32px 40px 8px;">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr>
          ${header ? `<td style="padding-right:12px;vertical-align:middle;">${header}</td>` : ''}
          <td style="vertical-align:middle;font:700 18px/1.2 ${font};letter-spacing:-.02em;color:#141413;">${brand}</td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:16px 40px 0;"><div style="height:1px;background:${accent};width:48px;line-height:1px;font-size:0;">&nbsp;</div></td></tr>
      <tr><td style="padding:24px 40px 24px;font:16px/1.65 ${font};color:#141413;">
        <p style="margin:0 0 16px;">${escapeHtml(t.hi(name))}</p>
        <p style="margin:0;">${t.body}</p>
      </td></tr>
      ${quote}
      <tr><td style="padding:24px 40px 32px;font:16px/1.65 ${font};color:#141413;">
        <p style="margin:0;">${t.sign}<br><strong>${brand}</strong>${link ? `<br>${link}` : ''}</p>
      </td></tr>
    </table>
    <p style="max-width:560px;margin:16px auto 0;font:12px/1.5 ${font};color:#8a8984;">${t.auto}</p>
  </td></tr>
</table>
</body></html>`;
}
