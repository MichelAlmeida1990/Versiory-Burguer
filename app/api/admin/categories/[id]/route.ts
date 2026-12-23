export const dynamic = 'force-dynamic';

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

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const id = params.id;

    const { data, error } = await supabaseAdmin
      .from('categories')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data) {
      console.error('Error fetching category:', error);
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    return NextResponse.json({ category: data });
  } catch (err: any) {
    console.error('Unexpected error (GET /api/admin/categories/[id]):', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const verification = await verifyAdmin(req);
    if (!verification.ok) return NextResponse.json(verification.body, { status: verification.status });

    const id = params.id;
    const body = await req.json();

    const updatePayload: any = {};
    if (body.name !== undefined) updatePayload.name = body.name;
    if (body.image !== undefined) updatePayload.image = body.image;
    if (body.order !== undefined) updatePayload.order = body.order;

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('categories')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating category (admin API):', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ category: data });
  } catch (err: any) {
    console.error('Unexpected error (PUT /api/admin/categories/[id]):', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const verification = await verifyAdmin(req);
    if (!verification.ok) return NextResponse.json(verification.body, { status: verification.status });

    const id = params.id;

    // Desassociar produtos desta categoria (setar category_id = null)
    const { error: updateProductsError } = await supabaseAdmin
      .from('products')
      .update({ category_id: null })
      .eq('category_id', id);

    if (updateProductsError) {
      console.error('Error disassociating products before category delete:', updateProductsError);
      return NextResponse.json({ error: updateProductsError.message }, { status: 500 });
    }

    const { data, error } = await supabaseAdmin
      .from('categories')
      .delete()
      .eq('id', id)
      .select();

    if (error) {
      console.error('Error deleting category (admin API):', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ category: data });
  } catch (err: any) {
    console.error('Unexpected error (DELETE /api/admin/categories/[id]):', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
