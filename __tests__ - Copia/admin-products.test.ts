import { describe, it, expect } from 'vitest';

// Ensure env vars exist so the Supabase client can be constructed during import
process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'fake-service-role';

import { POST } from '../app/api/admin/products/route';

// Basic unit tests that call the route handlers directly. These tests verify that
// unauthorized requests are rejected. They don't require a running server.

describe('Admin products API (basic)', () => {
  it('rejects unauthorized POST', async () => {
    const req = new Request('http://localhost/api/admin/products', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const res = await POST(req as any);
    const json = await res.json();
    expect(res.status).toBe(401);
    expect(json.error).toBeDefined();
  });
});
