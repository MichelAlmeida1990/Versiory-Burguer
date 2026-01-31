/**
 * Script para mapear imagens do WhatsApp disponíveis APENAS para produtos do Versiory sem imagem
 * NÃO mexe em produtos/imagens do Tom & Jerry
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";

async function mapearImagensWhatsApp() {
  console.log('🔍 Mapeando imagens do WhatsApp APENAS para produtos do Versiory sem imagem...\n');

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // Listar imagens do WhatsApp disponíveis
  const imagensPath = path.join(process.cwd(), 'public', 'images', 'produtos');
  const imagensWhatsApp = [];
  
  if (fs.existsSync(imagensPath)) {
    const arquivos = fs.readdirSync(imagensPath, { withFileTypes: true });
    
    for (const arquivo of arquivos) {
      if (arquivo.isFile() && arquivo.name.includes('WhatsApp')) {
        const ext = path.extname(arquivo.name).toLowerCase();
        if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
          const caminho = `/images/produtos/${arquivo.name}`;
          const caminhoCompleto = path.join(imagensPath, arquivo.name);
          const existe = fs.existsSync(caminhoCompleto);
          
          if (existe) {
            imagensWhatsApp.push({
              nome: arquivo.name,
              caminho: caminho
            });
          }
        }
      }
    }
  }

  console.log(`🖼️  Imagens do WhatsApp encontradas: ${imagensWhatsApp.length}`);
  imagensWhatsApp.forEach((img, index) => {
    console.log(`   ${index + 1}. ${img.nome}`);
  });
  console.log('');

  // Buscar APENAS produtos do Versiory SEM imagem
  const { data: produtosVersiory, error } = await supabase
    .from('products')
    .select('id, name, image, restaurant_id')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID)
    .or('image.is.null,image.eq.')
    .order('name');

  if (error) {
    console.error('❌ Erro ao buscar produtos:', error);
    return;
  }

  // Filtrar apenas produtos realmente sem imagem
  const produtosSemImagem = produtosVersiory.filter(p => 
    !p.image || p.image.trim() === ''
  );

  console.log(`📦 Produtos do Versiory SEM imagem: ${produtosSemImagem.length}\n`);

  if (produtosSemImagem.length === 0) {
    console.log('✅ Todos os produtos do Versiory já têm imagens!');
    return;
  }

  // Verificar quantos produtos do Tom & Jerry existem (para garantir que não vamos mexer)
  const { data: produtosTomJerry } = await supabase
    .from('products')
    .select('id, name, restaurant_id')
    .neq('restaurant_id', DEMO_RESTAURANT_UUID)
    .not('restaurant_id', 'is', null);

  if (produtosTomJerry) {
    console.log(`⚠️  Produtos do Tom & Jerry: ${produtosTomJerry.length} (NÃO SERÃO ALTERADOS)\n`);
  }

  // Mapear imagens do WhatsApp para produtos sem imagem
  // Usar as primeiras imagens disponíveis
  const atualizacoes = [];
  const imagensUsadas = new Set();

  for (let i = 0; i < produtosSemImagem.length && i < imagensWhatsApp.length; i++) {
    const produto = produtosSemImagem[i];
    const imagem = imagensWhatsApp[i];

    // Verificar se o produto pertence ao Versiory (segurança extra)
    if (produto.restaurant_id !== DEMO_RESTAURANT_UUID) {
      console.log(`⚠️  ${produto.name} -> NÃO É DO VERSIORY (ignorando)`);
      continue;
    }

    atualizacoes.push({
      produtoId: produto.id,
      produtoNome: produto.name,
      imagemNova: imagem.caminho
    });
    imagensUsadas.add(imagem.caminho);
    
    console.log(`✅ ${produto.name} -> ${imagem.nome}`);
  }

  if (produtosSemImagem.length > imagensWhatsApp.length) {
    const restantes = produtosSemImagem.length - imagensWhatsApp.length;
    console.log(`\n⚠️  ${restantes} produtos sem imagem disponível (ficarão com placeholder)`);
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
    console.log(`   Produtos do Tom & Jerry: ${produtosTomJerry?.length || 0} (não alterados)`);
  } else {
    console.log('ℹ️  Nenhuma atualização necessária.');
  }
}

mapearImagensWhatsApp().catch(console.error);


