/**
 * Script para corrigir imagens com timeout do Supabase Storage
 */

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";

// Produtos com imagens que dão timeout no Supabase Storage
const produtosComTimeout = [
  'Copão de Gin + Gelo de Sabor',
  'Espetinho Especial Versiory',
  'Monte sua pizza',
];

async function corrigirImagensTimeout() {
  console.log('🔧 Corrigindo imagens com timeout do Versiory...\n');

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

  console.log(`📦 Verificando produtos com imagens no Supabase Storage...\n`);

  for (const nomeProduto of produtosComTimeout) {
    const produto = produtos.find(p => 
      p.name.toLowerCase().trim() === nomeProduto.toLowerCase().trim()
    );

    if (!produto) {
      console.log(`⚠️  Produto não encontrado: ${nomeProduto}`);
      naoEncontrados++;
      continue;
    }

    // Verificar se a imagem é do Supabase Storage e está dando timeout
    if (produto.image && produto.image.includes('supabase.co')) {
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
    } else {
      console.log(`ℹ️  ${produto.name} -> Imagem não é do Supabase Storage, mantendo`);
    }
  }

  console.log(`\n✨ Correções aplicadas:`);
  console.log(`   ✅ Atualizados: ${atualizados}`);
  console.log(`   ⚠️  Não encontrados: ${naoEncontrados}`);
  console.log(`   ❌ Erros: ${comErro}`);
  console.log(`\n💡 Os produtos agora usarão o placeholder "Sem imagem" até que novas imagens sejam adicionadas.`);
}

corrigirImagensTimeout().catch(console.error);


