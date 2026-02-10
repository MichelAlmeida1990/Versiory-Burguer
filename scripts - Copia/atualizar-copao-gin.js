/**
 * Script para atualizar imagem de "Copão de Gin + Gelo de Sabor" do Versiory
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";
const NOME_PRODUTO = "Copão de Gin + Gelo de Sabor";

async function atualizarCopaoGin() {
  console.log(`🔍 Atualizando "${NOME_PRODUTO}"...\n`);

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // Buscar o produto
  const { data: produtos, error: buscaError } = await supabase
    .from('products')
    .select('id, name, image, restaurant_id')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID)
    .ilike('name', `%Gin%`);

  if (buscaError) {
    console.error('❌ Erro ao buscar produto:', buscaError);
    return;
  }

  if (!produtos || produtos.length === 0) {
    console.error(`❌ Produto "${NOME_PRODUTO}" não encontrado`);
    return;
  }

  // Procurar o produto exato
  const produto = produtos.find(p => 
    p.name.toLowerCase().includes('gin') && 
    p.name.toLowerCase().includes('gelo')
  ) || produtos[0];

  console.log(`📦 Produto encontrado: ${produto.name}`);
  console.log(`   Imagem atual: ${produto.image || '(vazio)'}\n`);

  // Procurar imagem na pasta
  const imagensPath = path.join(process.cwd(), 'public', 'images', 'produtos');
  let imagemEncontrada = null;

  if (fs.existsSync(imagensPath)) {
    const arquivos = fs.readdirSync(imagensPath);
    
    // Procurar por arquivos relacionados a gin
    const palavrasChave = ['gin', 'copão'];
    
    for (const arquivo of arquivos) {
      const nomeLower = arquivo.toLowerCase();
      const ext = path.extname(arquivo).toLowerCase();
      
      if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        const contemPalavraChave = palavrasChave.some(palavra => nomeLower.includes(palavra));
        
        if (contemPalavraChave) {
          const caminho = `/images/produtos/${arquivo}`;
          const caminhoCompleto = path.join(imagensPath, arquivo);
          
          if (fs.existsSync(caminhoCompleto)) {
            imagemEncontrada = caminho;
            console.log(`✅ Imagem encontrada: ${arquivo}`);
            break;
          }
        }
      }
    }
  }

  if (!imagemEncontrada) {
    console.log('❌ Imagem não encontrada na pasta!');
    return;
  }

  // Atualizar o produto
  console.log(`\n💾 Atualizando produto com: ${imagemEncontrada}...\n`);

  const { error: updateError } = await supabase
    .from('products')
    .update({ image: imagemEncontrada })
    .eq('id', produto.id)
    .eq('restaurant_id', DEMO_RESTAURANT_UUID);

  if (updateError) {
    console.error('❌ Erro ao atualizar:', updateError.message);
    return;
  }

  console.log('✅ Produto atualizado com sucesso!');
  console.log(`   Nova imagem: ${imagemEncontrada}`);
  console.log(`\n🔒 Garantia: Apenas produto do Versiory foi alterado.`);
}

atualizarCopaoGin().catch(console.error);


