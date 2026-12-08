import type { NextFunction, Request, Response } from 'express';

export interface AuthedRequest extends Request {
  user: { id: string; organisationId: string };
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  const user = (req as Partial<AuthedRequest>).user;
  if (!user) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  next();
}
