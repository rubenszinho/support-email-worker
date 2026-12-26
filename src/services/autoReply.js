/**
 * Send a courtesy auto-reply to the form submitter through Cloudflare Email
 * Service (the `EMAIL` binding), from env.FROM_EMAIL.
 *
 * Writing to any address needs the Workers Paid plan. On the free plan the
 * binding only reaches the account's verified addresses, so this send fails
 * with E_RECIPIENT_PLAN_RESTRICTED: logged, and the form still succeeds.
 */
export async function sendAutoReply(toEmail, toName, subject, site, env) {
    const fromName = site?.fromName || env.FROM_NAME || 'Support';
    await env.EMAIL.send({
        from: { name: fromName, email: env.FROM_EMAIL },
        to: toEmail,
        subject: `Re: ${subject || 'Your contact form submission'}`,
        text: getPlainTextContent(toName, fromName),
        html: getHtmlContent(toName, fromName),
    });
}

const escapeHtml = (s) =>
    s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function getPlainTextContent(name, fromName) {
    return `Hi ${name},

Thank you for contacting us. We have received your message and will get back to you as soon as possible.

Best regards,
${fromName}`;
}

function getHtmlContent(name, fromName) {
    return `
    <p>Hi ${escapeHtml(name)},</p>
    <p>Thank you for contacting us. We have received your message and will get back to you as soon as possible.</p>
    <p>Best regards,<br>${fromName}</p>
  `;
}
