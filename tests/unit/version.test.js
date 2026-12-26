/**
 * Tests for api/version.js, the page the release workflow polls.
 *
 * @jest-environment node
 */

const handler = require('../../api/version.js');
const vercelConfig = require('../../vercel.json');

const SHA = 'ed75ef77f232b765b7f73b7d16962f6a68a9743b';
const original = process.env.VERCEL_GIT_COMMIT_SHA;

function get() {
    const res = {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        status(code) { this.code = code; return this; },
        send(body) { this.body = body; return this; }
    };
    return handler({ method: 'GET' }, res);
}

afterEach(() => {
    if (original === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
    else process.env.VERCEL_GIT_COMMIT_SHA = original;
});

describe('/version', () => {
    test('returns the commit and nothing else, uncached', () => {
        process.env.VERCEL_GIT_COMMIT_SHA = SHA;
        const res = get();
        expect(res.code).toBe(200);
        expect(res.body).toBe(SHA);
        expect(res.headers['Cache-Control']).toBe('no-store');
        expect(res.headers['Content-Type']).toMatch(/^text\/plain/);
    });

    test('is empty when Vercel gives no commit', () => {
        delete process.env.VERCEL_GIT_COMMIT_SHA;
        expect(get().body).toBe('');
    });

    test('is served at /version', () => {
        expect(vercelConfig.rewrites).toContainEqual({ source: '/version', destination: '/api/version' });
    });
});
