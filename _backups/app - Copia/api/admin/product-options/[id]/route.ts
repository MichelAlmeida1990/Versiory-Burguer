import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../lib/supabase-server';

async function verifyAdmin(req: Request) {
  const authHeader = req.headers.get('authorization') || '';
  const accessToken = authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  if (!accessToken) return { ok: false, status: 401, body: { error: 'Unauthorized' } };

  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(accessToken as string);
  if (userError || !userData?.user) return { ok: false, status: 401, body: { error: 'Invalid token' } };

  const user = userData.user;
  const { data: profile, error: profileError } = await supabaseAdmin
    .from('user_profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (profileError || !profile || profile.role !== 'admin') return { ok: false, status: 403, body: { error: 'Forbidden' } };

  return { ok: true };
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const verification = await verifyAdmin(req);
    if (!verification.ok) return NextResponse.json(verification.body, { status: verification.status });

    const id = params.id;

    // Deletar valores relacionados
    await supabaseAdmin.from('product_option_values').delete().eq('option_id', id);
    const { data, error } = await supabaseAdmin.from('product_options').delete().eq('id', id).select();

    if (error) {
      console.error('Error deleting product option (admin API):', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: data });
  } catch (err: any) {
    console.error('Unexpected error (DELETE /api/admin/product-options/[id]):', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
