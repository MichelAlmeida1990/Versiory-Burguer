/**
 * Script para atualizar a imagem de "Anéis de Cebola" do Versiory
 * Salve a imagem como: public/images/produtos/aneis-cebola.jpg
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";
const NOME_PRODUTO = "Anéis de Cebola";
const CAMINHO_IMAGEM = "/images/produtos/aneis-cebola.jpg";

async function atualizarAneisCebola() {
  console.log(`🔍 Atualizando "${NOME_PRODUTO}"...\n`);

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // Verificar se a imagem existe
  const caminhoCompleto = path.join(process.cwd(), 'public', CAMINHO_IMAGEM);
  
  if (!fs.existsSync(caminhoCompleto)) {
    console.log('❌ Imagem não encontrada!');
    console.log(`\n📝 Por favor, salve a imagem em:`);
    console.log(`   ${caminhoCompleto}`);
    console.log(`\n   Ou execute:`);
    console.log(`   node scripts/atualizar-aneis-cebola-final.js "nome-do-arquivo.jpg"`);
    
    // Verificar se foi passado um nome de arquivo como argumento
    const nomeArquivo = process.argv[2];
    if (nomeArquivo) {
      const caminhoAlternativo = `/images/produtos/${nomeArquivo}`;
      const caminhoCompletoAlt = path.join(process.cwd(), 'public', caminhoAlternativo);
      
      if (fs.existsSync(caminhoCompletoAlt)) {
        console.log(`\n✅ Usando imagem alternativa: ${nomeArquivo}`);
        await atualizarProduto(supabase, caminhoAlternativo);
        return;
      } else {
        console.log(`\n❌ Arquivo não encontrado: ${caminhoCompletoAlt}`);
      }
    }
    return;
  }

  console.log(`✅ Imagem encontrada: ${CAMINHO_IMAGEM}\n`);
  await atualizarProduto(supabase, CAMINHO_IMAGEM);
}

async function atualizarProduto(supabase, caminhoImagem) {
  // Buscar o produto
  const { data: produtos, error: buscaError } = await supabase
    .from('products')
    .select('id, name, image, restaurant_id')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID)
    .ilike('name', `%Anéis de Cebola%`);

  if (buscaError) {
    console.error('❌ Erro ao buscar produto:', buscaError);
    return;
  }

  if (!produtos || produtos.length === 0) {
    console.error(`❌ Produto "${NOME_PRODUTO}" não encontrado`);
    return;
  }

  const produto = produtos[0];
  console.log(`📦 Produto: ${produto.name}`);
  console.log(`   Imagem atual: ${produto.image || '(vazio)'}`);
  console.log(`   Nova imagem: ${caminhoImagem}\n`);

  // Atualizar
  const { error: updateError } = await supabase
    .from('products')
    .update({ image: caminhoImagem })
    .eq('id', produto.id)
    .eq('restaurant_id', DEMO_RESTAURANT_UUID);

  if (updateError) {
    console.error('❌ Erro ao atualizar:', updateError.message);
    return;
  }

  console.log('✅ Produto atualizado com sucesso!');
  console.log(`\n🔒 Garantia: Apenas produto do Versiory foi alterado.`);
}

atualizarAneisCebola().catch(console.error);


