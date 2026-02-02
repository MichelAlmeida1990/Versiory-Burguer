import { describe, it, expect } from 'vitest';

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'fake-service-role';

import { POST } from '../app/api/admin/categories/route';

describe('Admin categories API (basic)', () => {
  it('rejects unauthorized POST', async () => {
    const req = new Request('http://localhost/api/admin/categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const res = await POST(req as any);
    const json = await res.json();
    expect(res.status).toBe(401);
    expect(json.error).toBeDefined();
  });
});
