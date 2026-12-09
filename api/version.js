// Vercel Serverless Function: /api/version
// Returnerar ett id för den deploy som körs. Appen jämför det med versionen
// den startade med och laddar om sig själv när en ny deploy har gått ut.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const version =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.VERCEL_URL ||
    null;
  return res.status(200).json({ version });
}
