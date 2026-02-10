/**
 * Script para listar todos os produtos do Versiory e suas imagens
 */

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";

async function listarProdutos() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  const { data: produtos, error } = await supabase
    .from('products')
    .select('id, name, image, restaurant_id')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID)
    .order('name');

  if (error) {
    console.error('❌ Erro:', error);
    return;
  }

  console.log(`\n📦 Total de produtos: ${produtos.length}\n`);
  
  produtos.forEach((p, index) => {
    console.log(`${index + 1}. ${p.name}`);
    console.log(`   Imagem: ${p.image || '(vazio)'}`);
    console.log('');
  });
}

listarProdutos().catch(console.error);


