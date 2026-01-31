/**
 * Script para mapear imagens APENAS do Versiory
 * NÃO mexe em produtos/imagens do Tom & Jerry
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";

// Mapeamento APENAS para produtos do Versiory que estão SEM imagem
// Baseado nas imagens que existem na pasta e são do Versiory
const mapeamentoVersiory = {
  'Água Mineral': '/images/produtos/agua.png',
  'Anéis de Cebola': '/images/produtos/aneisCebola.png',
  'Bruschetta Italiana': '/images/produtos/bruscheta.png',
  'Frango Grelhado': '/images/produtos/frangoGrelhado.png',
  'Mousse de Chocolate': '/images/produtos/mousseChocolate.png',
  'Petit Gateau': '/images/produtos/petitGateau.png',
  'Refrigerante': '/images/produtos/refrigerante.png',
  'Risotto de Camarão': '/images/produtos/risotoCamarao.png',
  'Vinho Tinto': '/images/produtos/vinhoTinto.png',
};

async function mapearImagensVersiory() {
  console.log('🔍 Mapeando imagens APENAS do Versiory (sem mexer no Tom & Jerry)...\n');

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // Listar imagens disponíveis na pasta
  const imagensPath = path.join(process.cwd(), 'public', 'images', 'produtos');
  const imagensDisponiveis = [];
  
  if (fs.existsSync(imagensPath)) {
    const arquivos = fs.readdirSync(imagensPath, { withFileTypes: true });
    
    for (const arquivo of arquivos) {
      if (arquivo.isFile()) {
        const ext = path.extname(arquivo.name).toLowerCase();
        if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
          const caminho = `/images/produtos/${arquivo.name}`;
          const caminhoCompleto = path.join(imagensPath, arquivo.name);
          const existe = fs.existsSync(caminhoCompleto);
          
          imagensDisponiveis.push({
            nome: arquivo.name,
            caminho: caminho,
            existe: existe
          });
        }
      }
    }
  }

  console.log(`🖼️  Imagens encontradas na pasta: ${imagensDisponiveis.length}`);
  imagensDisponiveis.forEach(img => {
    const status = img.existe ? '✅' : '❌';
    console.log(`   ${status} ${img.nome}`);
  });
  console.log('');

  // Buscar APENAS produtos do Versiory
  const { data: produtosVersiory, error } = await supabase
    .from('products')
    .select('id, name, image, restaurant_id')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID)
    .order('name');

  if (error) {
    console.error('❌ Erro ao buscar produtos:', error);
    return;
  }

  console.log(`📦 Produtos do Versiory encontrados: ${produtosVersiory.length}\n`);

  // Verificar quantos produtos do Tom & Jerry existem (para garantir que não vamos mexer)
  const { data: produtosTomJerry } = await supabase
    .from('products')
    .select('id, name, restaurant_id')
    .neq('restaurant_id', DEMO_RESTAURANT_UUID)
    .not('restaurant_id', 'is', null);

  if (produtosTomJerry) {
    console.log(`⚠️  Produtos do Tom & Jerry encontrados: ${produtosTomJerry.length} (NÃO SERÃO ALTERADOS)\n`);
  }

  // Aplicar mapeamentos APENAS para produtos do Versiory SEM imagem
  const atualizacoes = [];
  const produtosIgnorados = [];

  for (const [nomeProduto, caminhoImagem] of Object.entries(mapeamentoVersiory)) {
    const produto = produtosVersiory.find(p => 
      p.name.toLowerCase().trim() === nomeProduto.toLowerCase().trim()
    );

    if (!produto) {
      produtosIgnorados.push(nomeProduto);
      continue;
    }

    // Verificar se o produto pertence ao Versiory (segurança extra)
    if (produto.restaurant_id !== DEMO_RESTAURANT_UUID) {
      console.log(`⚠️  ${produto.name} -> NÃO É DO VERSIORY (ignorando)`);
      continue;
    }

    // SÓ atualizar se o produto NÃO tiver imagem (estiver vazio)
    if (!produto.image || produto.image.trim() === '') {
      if (caminhoImagem) {
        // Verificar se a imagem existe
        const caminhoCompleto = path.join(process.cwd(), 'public', caminhoImagem);
        const existe = fs.existsSync(caminhoCompleto);
        
        if (existe) {
          atualizacoes.push({
            produtoId: produto.id,
            produtoNome: produto.name,
            imagemAtual: produto.image || '(vazio)',
            imagemNova: caminhoImagem
          });
          console.log(`✅ ${produto.name} -> ${caminhoImagem}`);
        } else {
          console.log(`❌ Imagem não encontrada: ${caminhoImagem}`);
        }
      }
    } else {
      console.log(`ℹ️  ${produto.name} -> JÁ TEM IMAGEM (mantendo): ${produto.image.substring(0, 50)}...`);
    }
  }

  if (produtosIgnorados.length > 0) {
    console.log(`\n⚠️  Produtos não encontrados no Versiory: ${produtosIgnorados.length}`);
    produtosIgnorados.forEach(nome => console.log(`   - ${nome}`));
  }

  console.log(`\n📊 Total de atualizações a fazer: ${atualizacoes.length}\n`);

  if (atualizacoes.length > 0) {
    console.log('💾 Aplicando atualizações APENAS no Versiory...\n');
    
    let sucesso = 0;
    let erros = 0;
    
    for (const atualizacao of atualizacoes) {
      // Verificação de segurança: garantir que estamos atualizando apenas produtos do Versiory
      const { error: updateError } = await supabase
        .from('products')
        .update({ image: atualizacao.imagemNova })
        .eq('id', atualizacao.produtoId)
        .eq('restaurant_id', DEMO_RESTAURANT_UUID); // GARANTIR que é do Versiory

      if (updateError) {
        console.error(`❌ Erro ao atualizar ${atualizacao.produtoNome}:`, updateError.message);
        erros++;
      } else {
        console.log(`✅ Atualizado: ${atualizacao.produtoNome}`);
        sucesso++;
      }
    }
    
    console.log(`\n✨ Mapeamento concluído!`);
    console.log(`   ✅ Sucesso: ${sucesso}`);
    console.log(`   ❌ Erros: ${erros}`);
    console.log(`\n🔒 Garantia: Apenas produtos do Versiory foram alterados.`);
  } else {
    console.log('ℹ️  Nenhuma atualização necessária.');
  }
}

mapearImagensVersiory().catch(console.error);


