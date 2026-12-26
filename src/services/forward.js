/**
 * Forward a contact-form submission to the site's internal inbox(es) through
 * Cloudflare Email Service (the `EMAIL` binding). Each should be a verified
 * destination address of the account: mail to those is free and doesn't count
 * toward the daily quota.
 */
export async function forwardSubmission(formData, site, env) {
    // A site can name its own inbox(es) (`forwardTo` in DOMAIN_CONFIG), so one
    // copy lands in one place; otherwise the global FORWARD_EMAIL_LIST.
    const recipients = (site?.forwardTo || env.FORWARD_EMAIL_LIST || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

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
    const from = { name: fromName, email: site?.replyFrom || env.FROM_EMAIL };

    // One send per inbox, all at once.
    const sent = await Promise.all(
        recipients.map(async (to) => {
            const mail = { from, to, subject, text: body };
            try {
                // An address refused as Reply-To must not lose the message: it is in the body too.
                await env.EMAIL.send({ ...mail, replyTo: formData.email }).catch(() => env.EMAIL.send(mail));
                return true;
            } catch (e) {
                console.error(`Forward to ${to} failed: ${e.code ?? e.name} ${e.message}`);
                return false;
            }
        }),
    );
    return sent.every(Boolean);
}
