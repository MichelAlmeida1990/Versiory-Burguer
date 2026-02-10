
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://hibtybvsryravqmqozne.supabase.co';
const supabaseAnonKey = 'sb_publishable_sHAOoDqnDGtW7ePMOZKwyQ_xZqjprHa';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function checkSchema() {
  console.log('🚀 Iniciando inspeção completa da tabela orders...');
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .limit(1);

  if (error) {
    console.error('❌ Erro Supabase:', error);
    return;
  }

  if (data && data.length > 0) {
    const keys = Object.keys(data[0]);
    console.log('✅ Todas as colunas:', keys.join(', '));
    
    // Tentar inserir um pedido de "Abertura de Mesa" de TESTE para ver o erro exato
    console.log('🧪 Testando inserção de abertura de mesa...');
    const { error: insertError } = await supabase
      .from('orders')
      .insert({
        customer_name: 'Teste AI',
        delivery_type: 'table',
        total: 0,
        status: 'preparing'
      });
    
    if (insertError) {
      console.log('❌ Erro na inserção teste:', insertError.message);
      console.log('Código do erro:', insertError.code);
    } else {
      console.log('✅ Inserção teste funcionou!');
    }

  } else {
    console.log('⚠️ Nenhum pedido encontrado para ler as colunas.');
  }
}

checkSchema();
