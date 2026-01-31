/**
 * Script automático para atualizar imagem de "Anéis de Cebola"
 * Procura automaticamente por imagens relacionadas na pasta
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";
const NOME_PRODUTO = "Anéis de Cebola";

async function atualizarAneisCebolaAuto() {
  console.log(`🔍 Atualizando "${NOME_PRODUTO}" automaticamente...\n`);

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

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
  console.log(`📦 Produto encontrado: ${produto.name}`);
  console.log(`   Imagem atual: ${produto.image || '(vazio)'}\n`);

  // Procurar imagens na pasta
  const imagensPath = path.join(process.cwd(), 'public', 'images', 'produtos');
  let imagemEncontrada = null;

  if (fs.existsSync(imagensPath)) {
    const arquivos = fs.readdirSync(imagensPath);
    
    // Procurar por arquivos que contenham palavras relacionadas
    const palavrasChave = ['aneis', 'cebola', 'onion', 'ring'];
    
    for (const arquivo of arquivos) {
      const nomeLower = arquivo.toLowerCase();
      const ext = path.extname(arquivo).toLowerCase();
      
      if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        // Verificar se contém alguma palavra-chave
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
    console.log('⚠️  Nenhuma imagem específica encontrada na pasta.');
    console.log('\n📝 INSTRUÇÕES:');
    console.log('1. Salve a imagem de anéis de cebola na pasta:');
    console.log(`   ${imagensPath}`);
    console.log('2. Nome sugerido: aneis-cebola.jpg (ou qualquer nome com "aneis", "cebola" ou "onion")');
    console.log('3. Execute este script novamente');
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

atualizarAneisCebolaAuto().catch(console.error);


