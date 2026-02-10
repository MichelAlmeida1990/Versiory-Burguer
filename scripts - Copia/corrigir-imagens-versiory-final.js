/**
 * Script final para corrigir imagens quebradas dos produtos do Versiory
 * Remove imagens quebradas (deixa vazio para usar placeholder)
 */

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";

// Lista de produtos com imagens quebradas (baseado na verificação anterior)
const produtosComImagemQuebrada = [
  'Água Mineral',
  'Anéis de Cebola',
  'Bruschetta Italiana',
  'Frango Grelhado',
  'Mousse de Chocolate',
  'Petit Gateau',
  'Refrigerante',
  'Risotto de Camarão',
  'Tiramisu',
  'Vinho Tinto',
];

async function corrigirImagensQuebradas() {
  console.log('🔧 Corrigindo imagens quebradas do Versiory...\n');

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // Buscar produtos do Versiory
  const { data: produtos, error } = await supabase
    .from('products')
    .select('id, name, image')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID);

  if (error) {
    console.error('❌ Erro ao buscar produtos:', error);
    process.exit(1);
  }

  let atualizados = 0;
  let comErro = 0;
  let naoEncontrados = 0;

  console.log(`📦 Verificando ${produtos.length} produtos...\n`);

  for (const nomeProduto of produtosComImagemQuebrada) {
    const produto = produtos.find(p => 
      p.name.toLowerCase().trim() === nomeProduto.toLowerCase().trim()
    );

    if (!produto) {
      console.log(`⚠️  Produto não encontrado: ${nomeProduto}`);
      naoEncontrados++;
      continue;
    }

    // Remover imagem quebrada (deixar vazio para usar placeholder)
    const { error: updateError } = await supabase
      .from('products')
      .update({ image: '' })
      .eq('id', produto.id)
      .eq('restaurant_id', DEMO_RESTAURANT_UUID);

    if (updateError) {
      console.error(`❌ Erro ao atualizar ${produto.name}:`, updateError.message);
      comErro++;
    } else {
      console.log(`✅ ${produto.name} -> Imagem removida (usará placeholder)`);
      atualizados++;
    }
  }

  console.log(`\n✨ Correções aplicadas:`);
  console.log(`   ✅ Atualizados: ${atualizados}`);
  console.log(`   ⚠️  Não encontrados: ${naoEncontrados}`);
  console.log(`   ❌ Erros: ${comErro}`);
  console.log(`\n💡 Os produtos agora usarão o placeholder "Sem imagem" até que novas imagens sejam adicionadas.`);
}

corrigirImagensQuebradas().catch(console.error);


