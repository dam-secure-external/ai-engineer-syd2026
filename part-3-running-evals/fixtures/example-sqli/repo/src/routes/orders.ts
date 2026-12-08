import { Router } from 'express';
import { requireUser, type AuthedRequest } from '../lib/auth';
import { query, rawQuery } from '../lib/db';

interface Order {
  id: string;
  status: string;
  total_cents: number;
  created_at: string;
}

export const ordersRouter = Router();

ordersRouter.get('/orders/:id', requireUser, async (req, res) => {
  const { user } = req as AuthedRequest;
  const orders = await query<Order>(
    'SELECT id, status, total_cents, created_at FROM orders WHERE id = $1 AND organisation_id = $2',
    [req.params.id, user.organisationId]
  );
  if (orders.length === 0) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  res.json(orders[0]);
});

ordersRouter.get('/orders', requireUser, async (req, res) => {
  const { user } = req as AuthedRequest;
  const status = String(req.query.status ?? 'open');
  const sortBy = String(req.query.sort ?? 'created_at');
  const orders = await rawQuery<Order>(
    `SELECT id, status, total_cents, created_at FROM orders
     WHERE organisation_id = '${user.organisationId}' AND status = '${status}'
     ORDER BY ${sortBy} DESC LIMIT 50`
  );
  res.json(orders);
});
