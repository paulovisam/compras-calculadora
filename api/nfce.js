import { readNfceRequest } from '../src/lib/nfce-read.ts';
export default async function handler(req, res) {
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Método não permitido.' });
        return;
    }
    const result = await readNfceRequest(req.body);
    res.status(result.status).json(result.body);
}
