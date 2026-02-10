import { describe, it, expect } from 'vitest';

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'fake-service-role';

import { PUT } from '../app/api/admin/products/[id]/options/route';

describe('Admin product options API (basic)', () => {
  it('rejects unauthorized PUT', async () => {
    const req = new Request('http://localhost/api/admin/products/fake-product/options', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ options: [] }) });
    const res = await PUT(req as any, { params: { id: 'fake-product' } } as any);
    const json = await res.json();
    expect(res.status).toBe(401);
    expect(json.error).toBeDefined();
  });
});
