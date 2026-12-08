import { admin } from './_shared.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  const authorization = req.headers.authorization || '';
  const idToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!idToken) return res.status(401).json({ error: 'missing_token' });
  if (!admin.apps.length) return res.status(503).json({ error: 'auth_unavailable' });

  let decoded;
  try {
    decoded = await admin.auth().verifyIdToken(idToken);
  } catch (error) {
    console.error('ADMBall: erro ao validar sessão', error.code || error.message);
    if (error.code === 'auth/id-token-expired') return res.status(401).json({ error: 'token_expired' });
    if (error.code === 'auth/argument-error' || error.code === 'auth/invalid-id-token' || error.code === 'auth/id-token-revoked') {
      return res.status(401).json({ error: 'invalid_token' });
    }
    return res.status(503).json({ error: 'auth_unavailable' });
  }
  try {
    const customToken = await admin.auth().createCustomToken(decoded.uid);
    return res.status(200).json({ customToken });
  } catch (error) {
    console.error('ADMBall: erro ao criar token', error.code || error.message);
    return res.status(503).json({ error: 'token_service_unavailable' });
  }
}
