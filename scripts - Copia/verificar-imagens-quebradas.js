/**
 * Script para verificar imagens quebradas dos produtos do Versiory
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
require('dotenv').config({ path: '.env.local' });

const DEMO_RESTAURANT_UUID = "f5f457d9-821e-4a21-9029-e181b1bee792";

function verificarImagem(url) {
  return new Promise((resolve) => {
    if (!url || url.trim() === '' || url === 'null') {
      resolve({ valida: false, motivo: 'URL vazia ou null' });
      return;
    }

    // Se for caminho local, verificar se arquivo existe
    if (url.startsWith('/images/')) {
      const filePath = path.join(process.cwd(), 'public', url);
      const existe = fs.existsSync(filePath);
      resolve({ valida: existe, motivo: existe ? 'OK' : 'Arquivo não encontrado localmente' });
      return;
    }

    // Se for URL externa, verificar se é acessível
    const protocol = url.startsWith('https:') ? https : http;
    
    const req = protocol.get(url, { timeout: 5000 }, (res) => {
      resolve({ 
        valida: res.statusCode === 200, 
        motivo: res.statusCode === 200 ? 'OK' : `HTTP ${res.statusCode}` 
      });
      res.destroy();
    });

    req.on('error', () => {
      resolve({ valida: false, motivo: 'Erro ao acessar URL' });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ valida: false, motivo: 'Timeout' });
    });
  });
}

async function verificarImagens() {
  console.log('🔍 Verificando imagens dos produtos do Versiory...\n');

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  // Buscar todos os produtos do Versiory
  const { data: produtos, error } = await supabase
    .from('products')
    .select('id, name, image, restaurant_id')
    .eq('restaurant_id', DEMO_RESTAURANT_UUID)
    .order('name');

  if (error) {
    console.error('❌ Erro ao buscar produtos:', error);
    process.exit(1);
  }

  console.log(`📦 Verificando ${produtos.length} produtos...\n`);

  const produtosComProblema = [];
  const imagensDisponiveis = [];

  // Listar imagens disponíveis
  const imagensPath = path.join(process.cwd(), 'public', 'images', 'produtos');
  if (fs.existsSync(imagensPath)) {
    const arquivos = fs.readdirSync(imagensPath)
      .filter(file => {
        const ext = path.extname(file).toLowerCase();
        return ['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
      })
      .map(file => ({
        nome: file,
        caminho: `/images/produtos/${file}`,
        nomeSemExt: path.parse(file).name.toLowerCase()
      }));
    imagensDisponiveis.push(...arquivos);
  }

  console.log(`🖼️  Imagens disponíveis localmente: ${imagensDisponiveis.length}\n`);

  // Verificar cada produto
  for (const produto of produtos) {
    if (!produto.image || produto.image.trim() === '' || produto.image === 'null') {
      produtosComProblema.push({
        ...produto,
        problema: 'Sem imagem cadastrada',
        imagemAtual: null
      });
      continue;
    }

    const resultado = await verificarImagem(produto.image);
    
    if (!resultado.valida) {
      produtosComProblema.push({
        ...produto,
        problema: resultado.motivo,
        imagemAtual: produto.image
      });
    }
  }

  console.log(`\n📊 Resultado da verificação:\n`);
  console.log(`✅ Produtos com imagens válidas: ${produtos.length - produtosComProblema.length}`);
  console.log(`❌ Produtos com problemas: ${produtosComProblema.length}\n`);

  if (produtosComProblema.length > 0) {
    console.log('🔴 Produtos que precisam de correção:\n');
    
    produtosComProblema.forEach((p, index) => {
      console.log(`${index + 1}. ${p.name}`);
      console.log(`   Problema: ${p.problema}`);
      if (p.imagemAtual) {
        console.log(`   Imagem atual: ${p.imagemAtual}`);
      }
      console.log('');
    });

    // Tentar mapear para imagens disponíveis
    console.log('\n💡 Tentando mapear para imagens disponíveis...\n');
    
    const mapeamentos = [];
    
    for (const produto of produtosComProblema) {
      const nomeProdutoNorm = produto.name.toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      
      // Buscar imagem correspondente
      let melhorMatch = null;
      let melhorScore = 0;
      
      for (const img of imagensDisponiveis) {
        const palavrasProduto = nomeProdutoNorm.split(/\s+/).filter(p => p.length > 3);
        const palavrasImg = img.nomeSemExt.split(/[-_\s]+/).filter(p => p.length > 3);
        
        let score = 0;
        palavrasProduto.forEach(pProd => {
          palavrasImg.forEach(pImg => {
            if (pProd.includes(pImg) || pImg.includes(pProd)) {
              score++;
            }
          });
        });
        
        if (score > melhorScore) {
          melhorScore = score;
          melhorMatch = img;
        }
      }
      
      if (melhorMatch && melhorScore > 0) {
        mapeamentos.push({
          produtoId: produto.id,
          produtoNome: produto.name,
          imagemAtual: produto.imagemAtual || 'N/A',
          imagemNova: melhorMatch.caminho,
          score: melhorScore
        });
        console.log(`✅ ${produto.name}`);
        console.log(`   → ${melhorMatch.caminho} (score: ${melhorScore})`);
        console.log('');
      } else {
        console.log(`⚠️  ${produto.name} - Nenhuma imagem correspondente encontrada`);
        console.log('');
      }
    }

    // Salvar relatório
    const relatorio = {
      data: new Date().toISOString(),
      totalProdutos: produtos.length,
      produtosComProblema: produtosComProblema.length,
      mapeamentos: mapeamentos
    };

    fs.writeFileSync(
      path.join(process.cwd(), 'scripts', 'relatorio-imagens.json'),
      JSON.stringify(relatorio, null, 2)
    );

    console.log(`\n📄 Relatório salvo em: scripts/relatorio-imagens.json`);
    console.log(`\n💾 Total de mapeamentos sugeridos: ${mapeamentos.length}`);
    
    if (mapeamentos.length > 0) {
      console.log('\n✨ Execute o script de correção para aplicar as atualizações:');
      console.log('   node scripts/aplicar-correcoes-imagens.js');
    }
  } else {
    console.log('✨ Todas as imagens estão funcionando corretamente!');
  }
}

verificarImagens().catch(console.error);


