/**
 * Script para aplicar correções de imagens dos produtos do Versiory
 * 
 * Este script atualiza as imagens quebradas usando imagens disponíveis
 * ou placeholders apropriados
 */

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";

// Mapeamento manual de produtos para imagens disponíveis
// Baseado nas imagens que existem na pasta
const correcoes = [
  // Usar imagens genéricas ou criar placeholders
  // Por enquanto, vamos usar uma imagem genérica ou deixar vazio para usar placeholder
  { nome: 'Água Mineral', imagem: null }, // Sem imagem - usar placeholder
  { nome: 'Anéis de Cebola', imagem: null },
  { nome: 'Bruschetta Italiana', imagem: null },
  { nome: 'Frango Grelhado', imagem: null },
  { nome: 'Mousse de Chocolate', imagem: null },
  { nome: 'Petit Gateau', imagem: null },
  { nome: 'Refrigerante', imagem: null },
  { nome: 'Risotto de Camarão', imagem: null },
  { nome: 'Tiramisu', imagem: '/images/banners/Imagem do WhatsApp de 2025-10-22 à(s) 18.42.52_ff444b45.jpg' }, // Verificar se existe
  { nome: 'Vinho Tinto', imagem: null },
];

async function aplicarCorrecoes() {
  console.log('🔧 Aplicando correções de imagens...\n');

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

  for (const correcao of correcoes) {
    const produto = produtos.find(p => 
      p.name.toLowerCase().trim() === correcao.nome.toLowerCase().trim()
    );

    if (!produto) {
      console.log(`⚠️  Produto não encontrado: ${correcao.nome}`);
      continue;
    }

    // Se imagem for null, remover a imagem (deixar vazio para usar placeholder)
    const novaImagem = correcao.imagem || '';

    const { error: updateError } = await supabase
      .from('products')
      .update({ image: novaImagem })
      .eq('id', produto.id)
      .eq('restaurant_id', DEMO_RESTAURANT_UUID);

    if (updateError) {
      console.error(`❌ Erro ao atualizar ${produto.name}:`, updateError.message);
      comErro++;
    } else {
      console.log(`✅ ${produto.name} -> ${novaImagem || '(placeholder)'}`);
      atualizados++;
    }
  }

  console.log(`\n✨ Correções aplicadas:`);
  console.log(`   ✅ Atualizados: ${atualizados}`);
  console.log(`   ❌ Erros: ${comErro}`);
}

aplicarCorrecoes().catch(console.error);


