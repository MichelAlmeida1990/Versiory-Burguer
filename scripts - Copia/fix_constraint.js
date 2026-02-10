
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://hibtybvsryravqmqozne.supabase.co';
const supabaseServiceKey = 'sb_secret_0elJxW8p6MS521cdOlQTCQ_Qxyjng5e';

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
