/**
 * Script para corrigir imagens faltantes dos produtos do Versiory
 * 
 * Este script:
 * 1. Busca todos os produtos do Versiory sem imagem
 * 2. Verifica quais imagens existem na pasta public/images/produtos
 * 3. Mapeia produtos para imagens disponíveis
 * 4. Atualiza o banco de dados
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";

// Mapeamento de produtos para imagens (baseado nos nomes dos produtos)
const produtoImagemMap = {
  // Entradas
  'anéis de cebola': ['anéis', 'cebola', 'onion'],
  'batata frita crocante': ['batata', 'frita', 'fries'],
  'bruschetta italiana': ['bruschetta'],
  'coxinha de frango': ['coxinha'],
  'nachos com queijo': ['nachos'],
  
  // Bebidas
  'café expresso': ['café', 'coffee', 'expresso'],
  'cerveja artesanal': ['cerveja', 'beer'],
  'copão de gin + gelo de sabor': ['gin', 'drink'],
  'refrigerante': ['refrigerante', 'soda'],
  'suco natural': ['suco', 'juice'],
  'vinho tinto': ['vinho', 'wine'],
  
  // Pratos Principais
  'espetinho especial versiory': ['espetinho', 'skewer'],
  'feijoada premium versiory': ['feijoada'],
  'frango dourado versiory': ['frango', 'chicken'],
  'frango grelhado': ['frango', 'grelhado', 'grilled'],
  'hambúrguer artesanal': ['hambúrguer', 'burger'],
  'lasanha à bolonhesa': ['lasanha', 'lasagna'],
  'penne ao molho pesto': ['penne', 'pesto', 'pasta'],
  'picanha na brasa versiory': ['picanha'],
  'risotto de camarão': ['risotto', 'camarão', 'shrimp'],
  
  // Pizzas
  'monte sua pizza': ['pizza'],
  'pizza calabresa': ['pizza', 'calabresa'],
  'pizza margherita': ['pizza', 'margherita'],
  'pizza versiory suprema 2.0': ['pizza', 'suprema'],
  
  // Sobremesas
  'mousse de chocolate': ['mousse', 'chocolate'],
  'petit gateau': ['petit', 'gateau'],
  'tiramisu': ['tiramisu'],
  
  // Assados
  'sushi premium versiory': ['sushi'],
};

// Função para normalizar nomes (remover acentos, lowercase, etc)
function normalizarNome(nome) {
  return nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// Função para verificar se uma imagem corresponde a um produto
function imagemCorrespondeProduto(nomeImagem, nomeProduto) {
  const nomeImgNorm = normalizarNome(nomeImagem);
  const nomeProdNorm = normalizarNome(nomeProduto);
  
  // Verificar se o nome do produto está no nome da imagem
  const palavrasProduto = nomeProdNorm.split(/\s+/);
  const palavrasEncontradas = palavrasProduto.filter(palavra => 
    palavra.length > 3 && nomeImgNorm.includes(palavra)
  );
  
  return palavrasEncontradas.length > 0;
}

async function corrigirImagens() {
  console.log('🔍 Iniciando correção de imagens do Versiory...\n');

  // Verificar variáveis de ambiente
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error('❌ Erro: Variáveis de ambiente não configuradas!');
    console.error('Certifique-se de que .env.local contém:');
    console.error('NEXT_PUBLIC_SUPABASE_URL');
    console.error('NEXT_PUBLIC_SUPABASE_ANON_KEY');
    process.exit(1);
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // 1. Buscar todos os produtos do Versiory
  console.log('📦 Buscando produtos do Versiory...');
  const { data: produtos, error: produtosError } = await supabase
    .from('products')
    .select('id, name, image, restaurant_id')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID);

  if (produtosError) {
    console.error('❌ Erro ao buscar produtos:', produtosError);
    process.exit(1);
  }

  console.log(`✅ Encontrados ${produtos.length} produtos do Versiory\n`);

  // 2. Identificar produtos sem imagem
  const produtosSemImagem = produtos.filter(p => 
    !p.image || 
    p.image.trim() === '' || 
    p.image === 'null' ||
    p.image.includes('Sem imagem')
  );

  console.log(`📸 Produtos sem imagem: ${produtosSemImagem.length}`);
  produtosSemImagem.forEach(p => {
    console.log(`   - ${p.name}`);
  });
  console.log('');

  // 3. Listar imagens disponíveis na pasta
  const imagensPath = path.join(process.cwd(), 'public', 'images', 'produtos');
  let imagensDisponiveis = [];

  if (fs.existsSync(imagensPath)) {
    imagensDisponiveis = fs.readdirSync(imagensPath)
      .filter(file => {
        const ext = path.extname(file).toLowerCase();
        return ['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
      })
      .map(file => ({
        nome: file,
        caminho: `/images/produtos/${file}`,
        nomeSemExt: path.parse(file).name
      }));
  }

  console.log(`🖼️  Imagens disponíveis: ${imagensDisponiveis.length}`);
  imagensDisponiveis.forEach(img => {
    console.log(`   - ${img.nome}`);
  });
  console.log('');

  // 4. Mapear produtos para imagens
  const atualizacoes = [];
  
  for (const produto of produtosSemImagem) {
    const nomeProdutoNorm = normalizarNome(produto.name);
    
    // Tentar encontrar imagem correspondente
    let imagemEncontrada = null;
    
    // Estratégia 1: Buscar por palavras-chave no nome
    for (const img of imagensDisponiveis) {
      if (imagemCorrespondeProduto(img.nomeSemExt, produto.name)) {
        imagemEncontrada = img.caminho;
        break;
      }
    }
    
    // Estratégia 2: Buscar no mapeamento manual
    if (!imagemEncontrada) {
      for (const [chave, palavras] of Object.entries(produtoImagemMap)) {
        if (nomeProdutoNorm.includes(chave)) {
          for (const img of imagensDisponiveis) {
            const imgNorm = normalizarNome(img.nomeSemExt);
            if (palavras.some(palavra => imgNorm.includes(palavra))) {
              imagemEncontrada = img.caminho;
              break;
            }
          }
          if (imagemEncontrada) break;
        }
      }
    }
    
    if (imagemEncontrada) {
      atualizacoes.push({
        id: produto.id,
        nome: produto.name,
        imagem: imagemEncontrada
      });
      console.log(`✅ ${produto.name} -> ${imagemEncontrada}`);
    } else {
      console.log(`⚠️  Nenhuma imagem encontrada para: ${produto.name}`);
    }
  }

  console.log(`\n📊 Total de atualizações: ${atualizacoes.length}\n`);

  // 5. Atualizar banco de dados
  if (atualizacoes.length > 0) {
    console.log('💾 Atualizando banco de dados...\n');
    
    for (const atualizacao of atualizacoes) {
      const { error } = await supabase
        .from('products')
        .update({ image: atualizacao.imagem })
        .eq('id', atualizacao.id)
        .eq('restaurant_id', DEMO_RESTAURANT_UUID);

      if (error) {
        console.error(`❌ Erro ao atualizar ${atualizacao.nome}:`, error.message);
      } else {
        console.log(`✅ Atualizado: ${atualizacao.nome}`);
      }
    }
    
    console.log('\n✨ Correção de imagens concluída!');
  } else {
    console.log('ℹ️  Nenhuma atualização necessária.');
  }
}

// Executar script
corrigirImagens().catch(console.error);


