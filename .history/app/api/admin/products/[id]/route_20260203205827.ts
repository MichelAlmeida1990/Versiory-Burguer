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

  return { ok: true, user };
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const verification = await verifyAdmin(req);
    if (!verification.ok) return NextResponse.json(verification.body, { status: verification.status });

    const id = params.id;
    const body = await req.json();

    const updatePayload: any = {};
    if (body.name !== undefined) updatePayload.name = body.name;
    if (body.description !== undefined) updatePayload.description = body.description;
    if (body.price !== undefined) updatePayload.price = body.price;
    if (body.image !== undefined) updatePayload.image = body.image;
    if (body.category_id !== undefined) updatePayload.category_id = body.category_id;
    if (body.available !== undefined) updatePayload.available = body.available;

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('products')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating product (admin API):', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ product: data });
  } catch (err: any) {
    console.error('Unexpected error (PUT /api/admin/products/[id]):', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const verification = await verifyAdmin(req);
    if (!verification.ok) return NextResponse.json(verification.body, { status: verification.status });

    const id = params.id;

    const { data, error } = await supabaseAdmin
      .from('products')
      .delete()
      .eq('id', id)
      .select();

    if (error) {
      console.error('Error deleting product (admin API):', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: data });
  } catch (err: any) {
    console.error('Unexpected error (DELETE /api/admin/products/[id]):', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
