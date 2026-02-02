import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabase-server';

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const accessToken = authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

    if (!accessToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Verify user and role
    const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(accessToken as string);
    if (userError || !userData?.user) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const user = userData.user;

    // Check user profile role
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('user_profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profileError || !profile || profile.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();

    // Basic validation
    if (!body.name || !body.price || !body.category_id) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const insertPayload = {
      name: body.name,
      description: body.description || null,
      price: body.price,
      image: body.image || null,
      category_id: body.category_id,
      available: body.available ?? true,
    };

    const { data, error } = await supabaseAdmin
      .from('products')
      .insert(insertPayload)
      .select()
      .single();

    if (error) {
      console.error('Error inserting product (admin API):', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ product: data }, { status: 201 });
  } catch (err: any) {
    console.error('Unexpected error (POST /api/admin/products):', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
