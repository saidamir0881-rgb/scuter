import type { NextApiRequest, NextApiResponse } from 'next';
import type { Request, Response } from 'express';
import { app } from '../../../server/index';

export const config = {
  api: {
    bodyParser: false,
    externalResolver: true,
  },
};

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!process.env.DATABASE_URL) {
    res.status(404).json({ error: { message: 'Server bazasi hali sozlanmagan.' } });
    return;
  }
  app(req as unknown as Request, res as unknown as Response);
}
