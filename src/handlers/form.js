import { jsonResponse } from '../utils/cors.js';
import { validateFormData } from '../utils/validation.js';
import { resolveSiteConfig } from '../utils/domain.js';
import { verifyTurnstile } from '../services/turnstile.js';
import { sendFormNotification } from '../services/slack.js';
import { forwardSubmission } from '../services/forward.js';

/**
 * Handle contact form submission.
 *
 * forwardSubmission() emails it to the internal inbox(es) in
 * env.FORWARD_EMAIL_LIST through Cloudflare Email Service. The author gets no
 * automatic reply: that needs the Workers Paid plan.
 *
 * The Slack notification stays optional and never fails the request.
 */
export async function handleFormSubmission(request, env) {
    try {
        const data = await request.json();
        const { name, email, subject, message, turnstileToken, honeypot } = data;

        if (honeypot) {
            return jsonResponse({ success: true }, 200, env, request); // Silently accept but don't process
        }

        const validation = validateFormData({ name, email, subject, message });
        if (!validation.valid) {
            return jsonResponse({ error: validation.error }, 400, env, request);
        }

        if (env.TURNSTILE_SECRET_KEY) {
            const ip = request.headers.get('CF-Connecting-IP') || '';
            const isValid = await verifyTurnstile(turnstileToken, ip, env);
            if (!isValid) {
                return jsonResponse({ error: 'Invalid captcha verification' }, 403, env, request);
            }
        }

        const site = resolveSiteConfig(request, env);

        // Slack ping (no-ops if SLACK_WEBHOOK_URL is unset).
        await sendFormNotification(data, site, env);

        // The only delivery: if it fails, the author must know to try again.
        if (!(await forwardSubmission(data, site, env))) {
            return jsonResponse({ error: 'Message could not be delivered' }, 502, env, request);
        }

        return jsonResponse({ success: true, message: 'Form submitted successfully' }, 200, env, request);
    } catch (e) {
        console.log(`Form submission error: ${e.message}`);
        return jsonResponse({ error: 'Internal server error' }, 500, env, request);
    }
}
