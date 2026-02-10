import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../../lib/supabase-server';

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

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const verification = await verifyAdmin(req);
    if (!verification.ok) return NextResponse.json(verification.body, { status: verification.status });

    const productId = params.id;
    const body = await req.json();
    const incomingOptions = Array.isArray(body.options) ? body.options : [];

    // Begin upsert logic: fetch existing options and values for product
    const { data: existingOptions } = await supabaseAdmin
      .from('product_options')
      .select('id')
      .eq('product_id', productId);

    const existingOptionIds = (existingOptions || []).map((o: any) => o.id);
    const incomingOptionIds = incomingOptions.filter((o: any) => o.id).map((o: any) => o.id);

    const optionsToDelete = existingOptionIds.filter((id: string) => !incomingOptionIds.includes(id));

    // Delete options removed by the client (and their values)
    if (optionsToDelete.length > 0) {
      await supabaseAdmin.from('product_option_values').delete().in('option_id', optionsToDelete);
      await supabaseAdmin.from('product_options').delete().in('id', optionsToDelete);
    }

    // Upsert options & values
    for (let i = 0; i < incomingOptions.length; i++) {
      const opt = incomingOptions[i];
      let optionId = opt.id;

      if (optionId) {
        await supabaseAdmin.from('product_options').update({
          name: opt.name,
          type: opt.type,
          required: opt.required,
          display_order: i,
        }).eq('id', optionId);
      } else {
        const { data: newOpt } = await supabaseAdmin.from('product_options').insert({
          product_id: productId,
          name: opt.name,
          type: opt.type,
          required: opt.required,
          display_order: i,
        }).select().single();
        optionId = newOpt.id;
      }

      const existingValuesRes = await supabaseAdmin.from('product_option_values').select('id').eq('option_id', optionId);
      const existingValueIds = (existingValuesRes.data || []).map((v: any) => v.id);
      const incomingValueIds = (opt.values || []).filter((v: any) => v.id).map((v: any) => v.id);

      const valuesToDelete = existingValueIds.filter((id: string) => !incomingValueIds.includes(id));
      if (valuesToDelete.length > 0) {
        await supabaseAdmin.from('product_option_values').delete().in('id', valuesToDelete);
      }

      for (let j = 0; j < (opt.values || []).length; j++) {
        const val = opt.values[j];
        if (val.id) {
          await supabaseAdmin.from('product_option_values').update({
            name: val.name,
            price_modifier: val.price_modifier,
            display_order: j,
            available: val.available,
          }).eq('id', val.id);
        } else {
          await supabaseAdmin.from('product_option_values').insert({
            option_id: optionId,
            name: val.name,
            price_modifier: val.price_modifier,
            display_order: j,
            available: val.available,
          });
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('Unexpected error (PUT /api/admin/products/[id]/options):', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
