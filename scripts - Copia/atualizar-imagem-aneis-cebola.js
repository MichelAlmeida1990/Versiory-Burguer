/**
 * Script para atualizar a imagem de "Anéis de Cebola" do Versiory
 * A imagem deve estar salva como: public/images/produtos/aneis-cebola.jpg
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";
const NOME_PRODUTO = "Anéis de Cebola";

// Possíveis nomes de arquivo para a imagem
const possiveisImagens = [
  '/images/produtos/aneis-cebola.jpg',
  '/images/produtos/aneis_cebola.jpg',
  '/images/produtos/aneisCebola.jpg',
  '/images/produtos/aneis-cebola.png',
  '/images/produtos/aneis_cebola.png',
  '/images/produtos/aneisCebola.png',
];

async function atualizarImagemAneisCebola() {
  console.log(`🔍 Atualizando imagem de "${NOME_PRODUTO}"...\n`);

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // Buscar o produto
  const { data: produtos, error: buscaError } = await supabase
    .from('products')
    .select('id, name, image, restaurant_id')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID)
    .ilike('name', `%${NOME_PRODUTO}%`);

  if (buscaError) {
    console.error('❌ Erro ao buscar produto:', buscaError);
    return;
  }

  if (!produtos || produtos.length === 0) {
    console.error(`❌ Produto "${NOME_PRODUTO}" não encontrado no Versiory`);
    return;
  }

  const produto = produtos[0];
  console.log(`📦 Produto encontrado: ${produto.name}`);
  console.log(`   ID: ${produto.id}`);
  console.log(`   Imagem atual: ${produto.image || '(vazio)'}\n`);

  // Verificar qual imagem existe na pasta
  let imagemEncontrada = null;
  const imagensPath = path.join(process.cwd(), 'public', 'images', 'produtos');

  console.log('🔍 Procurando imagem na pasta...\n');

  // Listar todas as imagens na pasta
  if (fs.existsSync(imagensPath)) {
    const arquivos = fs.readdirSync(imagensPath);
    
    // Procurar por arquivos que contenham "aneis" ou "cebola"
    const imagensRelevantes = arquivos.filter(arquivo => {
      const nomeLower = arquivo.toLowerCase();
      return (nomeLower.includes('aneis') || nomeLower.includes('cebola') || nomeLower.includes('onion')) &&
             ['.jpg', '.jpeg', '.png', '.webp'].includes(path.extname(arquivo).toLowerCase());
    });

    if (imagensRelevantes.length > 0) {
      console.log('✅ Imagens encontradas:');
      imagensRelevantes.forEach(img => {
        const caminho = `/images/produtos/${img}`;
        const caminhoCompleto = path.join(imagensPath, img);
        const existe = fs.existsSync(caminhoCompleto);
        console.log(`   ${existe ? '✅' : '❌'} ${img}`);
        if (existe && !imagemEncontrada) {
          imagemEncontrada = caminho;
        }
      });
    } else {
      console.log('⚠️  Nenhuma imagem específica encontrada. Verificando possíveis nomes...\n');
      
      // Verificar possíveis nomes
      for (const caminho of possiveisImagens) {
        const caminhoCompleto = path.join(process.cwd(), 'public', caminho);
        if (fs.existsSync(caminhoCompleto)) {
          imagemEncontrada = caminho;
          console.log(`✅ Imagem encontrada: ${caminho}`);
          break;
        }
      }
    }
  }

  if (!imagemEncontrada) {
    console.log('\n❌ Nenhuma imagem encontrada na pasta!');
    console.log('\n📝 INSTRUÇÕES:');
    console.log('1. Salve a imagem de anéis de cebola na pasta: public/images/produtos/');
    console.log('2. Nome sugerido: aneis-cebola.jpg ou aneis_cebola.jpg');
    console.log('3. Execute este script novamente após salvar a imagem');
    return;
  }

  // Atualizar o produto
  console.log(`\n💾 Atualizando produto com imagem: ${imagemEncontrada}...\n`);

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

atualizarImagemAneisCebola().catch(console.error);


