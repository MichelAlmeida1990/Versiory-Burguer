const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

console.log('🔍 Testando conexão com Supabase...\n');
console.log('URL:', supabaseUrl);
console.log('Key (primeiros 20 chars):', supabaseAnonKey?.substring(0, 20) + '...');
console.log('');

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testConnection() {
  try {
    // Testar categorias
    console.log('📋 Testando tabela categories...');
    const { data: categories, error: catError } = await supabase
      .from('categories')
      .select('*')
      .limit(5);
    
    if (catError) {
      console.error('❌ Erro ao buscar categorias:', catError.message);
      console.error('Detalhes:', catError);
    } else {
      console.log('✅ Categorias encontradas:', categories?.length || 0);
      if (categories && categories.length > 0) {
        console.log('Exemplo:', categories[0]);
      }
    }
    console.log('');

    // Testar produtos
    console.log('📦 Testando tabela products...');
    const { data: products, error: prodError } = await supabase
      .from('products')
      .select('*')
      .limit(5);
    
    if (prodError) {
      console.error('❌ Erro ao buscar produtos:', prodError.message);
      console.error('Detalhes:', prodError);
    } else {
      console.log('✅ Produtos encontrados:', products?.length || 0);
      if (products && products.length > 0) {
        console.log('Exemplo:', products[0]);
      }
    }
    console.log('');

    // Testar opções de produtos
    console.log('⚙️ Testando tabela product_options...');
    const { data: options, error: optError } = await supabase
      .from('product_options')
      .select('*')
      .limit(5);
    
    if (optError) {
      console.error('❌ Erro ao buscar opções:', optError.message);
      console.error('Detalhes:', optError);
    } else {
      console.log('✅ Opções encontradas:', options?.length || 0);
      if (options && options.length > 0) {
        console.log('Exemplo:', options[0]);
      }
    }

  } catch (error) {
    console.error('💥 Erro geral:', error);
  }
}

testConnection();
