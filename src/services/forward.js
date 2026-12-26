// Errors that say nothing about the message itself: worth the same send again.
const TEMPORARY = ['E_INTERNAL_SERVER_ERROR', 'E_RATE_LIMIT_EXCEEDED', 'E_DELIVERY_FAILED'];

const addresses = (list) =>
    (list || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

/**
 * Forward a contact-form submission to the site's internal inbox(es) through
 * Cloudflare Email Service (the `EMAIL` binding). Each should be a verified
 * destination address of the account: mail to those is free and doesn't count
 * toward the daily quota.
 *
 * The visitor has already been told the message was sent, so it must not get
 * lost: when a site's own inbox refuses it, FORWARD_EMAIL_LIST gets it, and when
 * that fails too it is written to the logs.
 */
export async function forwardSubmission(formData, site, env) {
    // A site can name its own inbox(es) (`forwardTo` in DOMAIN_CONFIG), so one
    // copy lands in one place; otherwise the global FORWARD_EMAIL_LIST.
    const recipients = addresses(site?.forwardTo || env.FORWARD_EMAIL_LIST);

    if (recipients.length === 0) {
        console.log('Forward skipped: FORWARD_EMAIL_LIST is empty.');
        return false;
    }

    const fromName = site?.fromName || env.FROM_NAME || 'Support';
    const siteName = site?.siteName || site?.host || 'Contact form';

    const subject = `[${siteName}] ${formData.subject || 'New contact form submission'}`.replace(/[\r\n]+/g, ' ');
    const body = [
        `New submission from ${siteName}`,
        '',
        `Name:    ${formData.name}`,
        `Email:   ${formData.email}`,
        `Subject: ${formData.subject || '(none)'}`,
        '',
        'Message:',
        formData.message,
    ].join('\n');

    const send = async (to, email) => {
        const mail = { from: { name: fromName, email }, to, subject, text: body };
        const withReply = { ...mail, replyTo: formData.email };
        try {
            await env.EMAIL.send(withReply).catch((e) => {
                console.error(`Forward to ${to}, first try: ${e.code ?? e.name} ${e.message}`);
                // An address refused as Reply-To must not lose the message: it is in the body too.
                return env.EMAIL.send(TEMPORARY.includes(e.code) ? withReply : mail);
            });
            return true;
        } catch (e) {
            console.error(`Forward to ${to} failed: ${e.code ?? e.name} ${e.message}`);
            return false;
        }
    };

    // One send per inbox, all at once.
    const sent = await Promise.all(recipients.map((to) => send(to, site?.replyFrom || env.FROM_EMAIL)));
    if (sent.some(Boolean)) return true;

    const others = addresses(env.FORWARD_EMAIL_LIST).filter((to) => !recipients.includes(to));
    const rescued = await Promise.all(others.map((to) => send(to, env.FROM_EMAIL)));
    if (rescued.some(Boolean)) return true;

    console.error(`Undelivered submission: ${subject}\n${body}`);
    return false;
}
