/**
 * Forward a contact-form submission to the internal inbox(es) listed in
 * env.FORWARD_EMAIL_LIST, through Cloudflare Email Service (the `EMAIL`
 * binding). Each must be a verified destination address of the account: mail
 * to those is free on every plan.
 */
export async function forwardSubmission(formData, site, env) {
    const recipients = (env.FORWARD_EMAIL_LIST || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    if (recipients.length === 0) {
        console.log('Forward skipped: FORWARD_EMAIL_LIST is empty.');
        return false;
    }
    const fromEmail = site?.supportEmail || env.SUPPORT_EMAIL;
    if (!fromEmail) {
        console.log('Forward skipped: no from-address resolved.');
        return false;
    }
    const fromName = site?.fromName || env.FROM_NAME || 'Support';
    const siteName = site?.siteName || site?.host || 'Contact form';

    const subject = `[${siteName}] ${formData.subject || 'New contact form submission'}`;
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

    // One send per inbox, all at once. The message is delivered once any of them has it.
    const sent = await Promise.all(
        recipients.map(async (to) => {
            const mail = { from: { name: fromName, email: fromEmail }, to, subject, text: body };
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
    return sent.some(Boolean);
}
