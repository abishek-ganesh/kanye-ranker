// GET /version (rewritten here in vercel.json): the commit this deployment was built from, and nothing else.
// The release workflow polls it to learn whether Vercel built a release. Empty when Vercel sets no commit.
module.exports = function handler(req, res) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(process.env.VERCEL_GIT_COMMIT_SHA || '');
};
