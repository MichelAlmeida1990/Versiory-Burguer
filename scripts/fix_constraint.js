const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local (nunca commite chaves no repo — service-role dá acesso total ao banco).');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function fixConstraint() {
  console.log('🛠️ Tentando corrigir constraint delivery_type_check...');
  
  const sql = `
    ALTER TABLE orders DROP CONSTRAINT IF EXISTS delivery_type_check;
    ALTER TABLE orders ADD CONSTRAINT delivery_type_check 
    CHECK (delivery_type IN ('delivery', 'pickup', 'table', 'pickup_at_counter'));
  `;

  const { data, error } = await supabase.rpc('exec_sql', { sql_query: sql });

  if (error) {
    console.log('❌ RPC exec_sql falhou ou não existe:', error.message);
    
    // Tentar outra variação de nome de parâmetro
    const { error: error2 } = await supabase.rpc('exec_sql', { query: sql });
    if (error2) {
        console.log('❌ RPC exec_sql (query) também falhou.');
    } else {
        console.log('✅ Constraint corrigida com exec_sql(query)!');
    }
  } else {
    console.log('✅ Constraint corrigida com exec_sql(sql_query)!');
  }
}

fixConstraint();
