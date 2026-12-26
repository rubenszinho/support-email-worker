import { jsonResponse } from '../utils/cors.js';
import { validateFormData } from '../utils/validation.js';
import { resolveSiteConfig } from '../utils/domain.js';
import { verifyTurnstile } from '../services/turnstile.js';
import { forwardSubmission } from '../services/forward.js';
import { sendAutoReply } from '../services/autoReply.js';

/**
 * Handle contact form submission.
 *
 * Both emails go through Cloudflare Email Service; one can fail without
 * breaking the other:
 *   1. forwardSubmission(): the site's internal inbox(es).
 *   2. sendAutoReply(): the form submitter.
 *
 * The visitor gets a 200 as soon as
 * validation + Turnstile pass; both sends then run in parallel
 * after the response (ctx.waitUntil), so a slow mail API never holds the form.
 */
export async function handleFormSubmission(request, env, ctx) {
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

        const deliver = Promise.allSettled([
            forwardSubmission(data, site, env),
            sendAutoReply(email, name, subject, site, env, message),
        ]).then((results) => {
            const labels = ['Forward', 'Auto-reply'];
            results.forEach((r, i) => {
                if (r.status === 'rejected') console.error(`${labels[i]} failed: ${r.reason?.code ?? ''} ${r.reason?.message ?? r.reason}`);
            });
        });
        if (ctx?.waitUntil) ctx.waitUntil(deliver);
        else await deliver;

        return jsonResponse({ success: true, message: 'Form submitted successfully' }, 200, env, request);
    } catch (e) {
        console.log(`Form submission error: ${e.message}`);
        return jsonResponse({ error: 'Internal server error' }, 500, env, request);
    }
}
