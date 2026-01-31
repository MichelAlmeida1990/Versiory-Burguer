/**
 * Script para mapear corretamente as imagens disponíveis para os produtos do Versiory
 * SEM remover imagens que já estão funcionando
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";

// Mapeamento manual baseado nas imagens que existem na pasta
const mapeamentoImagens = {
  'Água Mineral': '/images/produtos/agua.png',
  'Anéis de Cebola': '/images/produtos/aneisCebola.png',
  'Bruschetta Italiana': '/images/produtos/bruscheta.png',
  'Frango Grelhado': '/images/produtos/frangoGrelhado.png',
  'Mousse de Chocolate': '/images/produtos/mousseChocolate.png',
  'Petit Gateau': '/images/produtos/petitGateau.png',
  'Refrigerante': '/images/produtos/refrigerante.png',
  'Risotto de Camarão': '/images/produtos/risotoCamarao.png',
  'Vinho Tinto': '/images/produtos/vinhoTinto.png',
  // Para os outros, vamos verificar se há imagens do WhatsApp que possam ser usadas
  'Copão de Gin + Gelo de Sabor': null, // Verificar se há imagem disponível
  'Espetinho Especial Versiory': null,
  'Monte sua pizza': null,
  'Tiramisu': null,
};

async function mapearImagens() {
  console.log('🔍 Mapeando imagens corretas para produtos do Versiory...\n');

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // Listar imagens disponíveis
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
    console.log(`   - ${img.nome} (${img.existe ? 'OK' : 'NÃO EXISTE'})`);
  });
  console.log('');

  // Buscar produtos do Versiory
  const { data: produtos, error } = await supabase
    .from('products')
    .select('id, name, image')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID)
    .order('name');

  if (error) {
    console.error('❌ Erro ao buscar produtos:', error);
    return;
  }

  console.log(`📦 Produtos encontrados: ${produtos.length}\n`);

  // Aplicar mapeamentos apenas para produtos SEM imagem (vazios)
  const atualizacoes = [];

  for (const [nomeProduto, caminhoImagem] of Object.entries(mapeamentoImagens)) {
    const produto = produtos.find(p => 
      p.name.toLowerCase().trim() === nomeProduto.toLowerCase().trim()
    );

    if (!produto) {
      console.log(`⚠️  Produto não encontrado: ${nomeProduto}`);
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
          console.log(`⚠️  Imagem não encontrada: ${caminhoImagem}`);
        }
      } else {
        console.log(`⚠️  ${produto.name} -> Sem mapeamento disponível`);
      }
    } else {
      console.log(`ℹ️  ${produto.name} -> JÁ TEM IMAGEM (mantendo): ${produto.image}`);
    }
  }

  console.log(`\n📊 Total de atualizações a fazer: ${atualizacoes.length}\n`);

  if (atualizacoes.length > 0) {
    console.log('💾 Aplicando atualizações...\n');
    
    for (const atualizacao of atualizacoes) {
      const { error: updateError } = await supabase
        .from('products')
        .update({ image: atualizacao.imagemNova })
        .eq('id', atualizacao.produtoId)
        .eq('restaurant_id', DEMO_RESTAURANT_UUID);

      if (updateError) {
        console.error(`❌ Erro ao atualizar ${atualizacao.produtoNome}:`, updateError.message);
      } else {
        console.log(`✅ Atualizado: ${atualizacao.produtoNome}`);
      }
    }
    
    console.log('\n✨ Mapeamento concluído!');
  } else {
    console.log('ℹ️  Nenhuma atualização necessária.');
  }
}

mapearImagens().catch(console.error);


