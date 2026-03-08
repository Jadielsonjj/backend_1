// Servidor API para scraping da Amazon usando Puppeteer

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const puppeteer = require('puppeteer');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

const AMAZON_DOMAIN = 'www.amazon.com.br';
const ASSOCIATE_TAG = 'melhoresof06e-20';

function detectCategory(name) {
  const lowerName = name.toLowerCase();
  if (lowerName.match(/celular|smartphone|iphone|galaxy/)) return 'celulares';
  if (lowerName.match(/fone|headphone|airpod|buds|earphone/)) return 'eletronicos';
  if (lowerName.match(/watch|relogio|smartwatch/)) return 'eletronicos';
  if (lowerName.match(/notebook|laptop|macbook|computador/)) return 'informatica';
  if (lowerName.match(/tablet|ipad|galaxy tab/)) return 'informatica';
  if (lowerName.match(/tv|televisor|smart tv/)) return 'casa';
  if (lowerName.match(/console|playstation|xbox|nintendo|switch/)) return 'games';
  if (lowerName.match(/camera|go pro/)) return 'eletronicos';
  return 'eletronicos';
}

// Função para buscar ratings na página de detalhes
async function getProductRating(browser, asin) {
  try {
    const productUrl = 'https://' + AMAZON_DOMAIN + '/dp/' + asin;
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36');
    await page.goto(productUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await new Promise(resolve => setTimeout(resolve, 1500));
    const ratingData = await page.evaluate(function() {
      let rating = 0;
      let reviews = 0;
      
      const starElement = document.querySelector('#averageCustomerReviews .a-icon-alt') 
        || document.querySelector('.a-star-medium') 
        || document.querySelector('[data-hook="rating-star"]');
      
      if (starElement) {
        const title = starElement.getAttribute('title') || '';
        const match = title.match(/(\d+[\.,]?\d*)/);
        if (match) rating = parseFloat(match[1].replace(',', '.'));
      }
      
      const reviewEl = document.querySelector('#averageCustomerReviews .a-link-normal') 
        || document.querySelector('[data-hook="total-review-count"]')
        || document.querySelector('.review-count');
      
      if (reviewEl) {
        const text = reviewEl.textContent || '';
        const match = text.match(/[\d.,]+/);
        if (match) {
          reviews = parseInt(match[0].replace(/\./g, '').replace(/,/g, ''));
        }
      }
      
      return { rating, reviews };
    });
    
    await page.close();
    return ratingData;
  } catch (e) {
    return { rating: 0, reviews: 0 };
  }
}

// Função para buscar detalhes completos do produto
async function scrapeProductDetails(asin) {
  const productUrl = 'https://' + AMAZON_DOMAIN + '/dp/' + asin;
  let browser;
  
  try {
    console.log('Buscando detalhes do produto: ' + asin);
    
    browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-zygote',
        '--single-process',
        '--disable-gpu'
      ]
    });
    
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36');
    await page.goto(productUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    const details = await page.evaluate(function() {
      const result = { descricao: '', avaliacao: 0, numeroAvaliacoes: 0, reviews: [] };
      
      const featureBullets = document.querySelector('#feature-bullets');
      if (featureBullets) {
        const bullets = featureBullets.querySelectorAll('li span.a-list-item');
        if (bullets && bullets.length > 0) {
          const bulletTexts = Array.from(bullets).map(b => b.textContent.trim()).filter(t => t.length > 0);
          result.descricao = bulletTexts.map(b => '• ' + b).join('\n');
        }
      }
      
      if (!result.descricao) {
        const productDesc = document.querySelector('#productDescription');
        if (productDesc) result.descricao = productDesc.textContent.trim();
      }
      
      const starElement = document.querySelector('#averageCustomerReviews .a-icon-alt') || document.querySelector('.a-star-medium');
      if (starElement) {
        const title = starElement.getAttribute('title') || '';
        const match = title.match(/(\d+[\.,]?\d*)/);
        if (match) result.avaliacao = parseFloat(match[1].replace(',', '.'));
      }
      
      const reviewEl = document.querySelector('#averageCustomerReviews .a-link-normal') || document.querySelector('[data-hook="total-review-count"]');
      if (reviewEl) {
        const text = reviewEl.textContent || '';
        const match = text.match(/[\d.,]+/);
        if (match) result.numeroAvaliacoes = parseInt(match[0].replace(/\./g, '').replace(/,/g, ''));
      }
      
      const reviewElements = document.querySelectorAll('[data-hook="review"]');
      if (reviewElements && reviewElements.length > 0) {
        reviewElements.forEach(function(reviewEl) {
          try {
            const autorEl = reviewEl.querySelector('.a-profile-name');
            const ratingEl = reviewEl.querySelector('[data-hook="review-star-rating"]') || reviewEl.querySelector('.a-star-5, .a-star-4, .a-star-3, .a-star-2, .a-star-1');
            const comentarioEl = reviewEl.querySelector('[data-hook="review-body"] span');
            const dataEl = reviewEl.querySelector('[data-hook="review-date"]');
            
            const autor = autorEl ? autorEl.textContent.trim() : 'Cliente Amazon';
            let nota = 0;
            if (ratingEl) {
              const ratingTitle = ratingEl.getAttribute('title') || '';
              const ratingMatch = ratingTitle.match(/(\d+[\.,]?\d*)/);
              if (ratingMatch) nota = parseFloat(ratingMatch[1].replace(',', '.'));
            }
            const comentario = comentarioEl ? comentarioEl.textContent.trim() : '';
            const data = dataEl ? dataEl.textContent.trim() : new Date().toISOString();
            
            if (comentario) {
              result.reviews.push({ autor: autor, nota: nota, comentario: comentario, data: data });
            }
          } catch (e) { }
        });
      }
      
      return result;
    });
    
    await browser.close();
    console.log('Detalhes encontrados - Descrição: ' + (details.descricao ? 'Sim' : 'Não') + ', Reviews: ' + details.reviews.length);
    return details;
    
  } catch (error) {
    console.error('Erro ao buscar detalhes: ' + error.message);
    if (browser) await browser.close();
    return { descricao: '', avaliacao: 0, numeroAvaliacoes: 0, reviews: [] };
  }
}

async function scrapeAmazon(query) {
  const url = 'https://' + AMAZON_DOMAIN + '/s?k=' + encodeURIComponent(query);
  let browser;
  
  try {
    console.log('Iniciando scraping: ' + url);
    
    browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-zygote',
        '--single-process',
        '--disable-gpu'
      ]
    });
    
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36');
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
    
    await page.waitForSelector('.s-asin', { timeout: 30000 }).catch(() => {});
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    const products = await page.evaluate(function(ASSOCIATE_TAG, AMAZON_DOMAIN) {
      function extractPrice(text) {
        if (!text) return 0;
        const cleaned = text.replace(/R\$\s?/g, '').replace(/\./g, '').replace(/,/g, '.').trim();
        return parseFloat(cleaned) || 0;
      }
      
      const results = [];
      const items = document.querySelectorAll('.s-asin');
      
      items.forEach(function(item, index) {
        const asin = item.getAttribute('data-asin');
        if (!asin || asin === '') return;
        
        let title = '';
        const titleEl = item.querySelector('h2 a span') || item.querySelector('.a-text-normal');
        if (titleEl && titleEl.textContent) title = titleEl.textContent.trim();
        if (!title || title.length < 3) return;
        
        let price = 0;
        let oldPrice = 0;
        
        const priceEl = item.querySelector('.a-price .a-offscreen') || item.querySelector('.a-price-whole');
        if (priceEl && priceEl.textContent) price = extractPrice(priceEl.textContent);
        
        const oldPriceEl = item.querySelector('.a-text-price .a-offscreen');
        if (oldPriceEl && oldPriceEl.textContent) oldPrice = extractPrice(oldPriceEl.textContent);
        
        if (oldPrice === 0 && price > 0) oldPrice = Math.round(price * 1.15);
        const discount = oldPrice > price ? Math.round((1 - price / oldPrice) * 100) : 0;
        
        let image = '';
        const imgEl = item.querySelector('img.s-image');
        if (imgEl) image = imgEl.src || imgEl.getAttribute('data-old-hires') || '';
        
        let rating = 0;
        let reviews = 0;
        
        const starEl = item.querySelector('.a-icon-alt');
        if (starEl) {
          const titleAttr = starEl.getAttribute('title') || '';
          const match = titleAttr.match(/(\d+[\.,]?\d*)/);
          if (match) rating = parseFloat(match[1].replace(',', '.'));
        }
        
        const reviewEl = item.querySelector('.s-item__reviews-count, [class*="review-count"]');
        if (reviewEl) {
          const text = reviewEl.textContent || '';
          const match = text.match(/(\d+[\d.,]*)/);
          if (match) reviews = parseInt(match[1].replace(/\./g, '').replace(/,/g, ''));
        }
        
        const productLink = 'https://' + AMAZON_DOMAIN + '/dp/' + asin;
        const affiliateLink = productLink + '?tag=' + ASSOCIATE_TAG;
        
        results.push({
          id: 'amazon-' + asin + '-' + Date.now() + '-' + index,
          nome: title.substring(0, 200),
          descricao: title.substring(0, 100),
          precoOriginal: oldPrice,
          precoOferta: price,
          percentualDesconto: discount,
          imagem: image || 'https://via.placeholder.com/200',
          loja: 'Amazon',
          categoria: 'eletronicos',
          linkAfiliado: affiliateLink,
          avaliacao: rating,
          numeroAvaliacoes: reviews,
          emEstoque: price > 0,
          dataValidade: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          asin: asin
        });
      });
      
      return results;
    }, ASSOCIATE_TAG, AMAZON_DOMAIN);
    
    console.log('Encontrados ' + products.length + ' produtos na listagem');
    
    const productsToCheck = products.slice(0, 5).filter(p => p.avaliacao === 0 && p.numeroAvaliacoes === 0);
    
    for (const product of productsToCheck) {
      const ratingData = await getProductRating(browser, product.asin);
      if (ratingData.rating > 0 || ratingData.reviews > 0) {
        product.avaliacao = ratingData.rating;
        product.numeroAvaliacoes = ratingData.reviews;
      }
    }
    
    products.forEach(function(p) { p.categoria = detectCategory(p.nome); });
    
    return products;
    
  } catch (error) {
    console.error('Erro no scraping:', error);
    if (error && error.stack) {
      console.error('Stack trace:', error.stack);
    }
    throw error;
  } finally {
    if (browser) await browser.close();
  }
}

// Dados mock para fallback rápido
const MOCK_PRODUCTS = {
  'celular': [
    { asin: 'B0BDJ279KF', nome: 'iPhone 15 Pro Max 256GB', precoOriginal: 9999, precoOferta: 7999, imagem: 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?w=400', avaliacao: 4.8, numAvaliacoes: 2300 },
    { asin: 'B0C8DQ7F5H', nome: 'Samsung Galaxy S24 Ultra', precoOriginal: 6999, precoOferta: 5499, imagem: 'https://images.unsplash.com/photo-1610945265064-0e34e5519bbf?w=400', avaliacao: 4.7, numAvaliacoes: 1800 },
  ],
  'fone': [
    { asin: 'B09V3KXJPB', nome: 'Apple AirPods Pro 2', precoOriginal: 2499, precoOferta: 1899, imagem: 'https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?w=400', avaliacao: 4.8, numAvaliacoes: 4500 },
    { asin: 'B0B11TQ1V3', nome: 'Samsung Galaxy Buds2 Pro', precoOriginal: 1299, precoOferta: 899, imagem: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=400', avaliacao: 4.5, numAvaliacoes: 2100 },
  ],
  'default': [
    { asin: 'B09V3KXJPB', nome: 'Smartwatch Apple Watch Series 9', precoOriginal: 3299, precoOferta: 2699, imagem: 'https://images.unsplash.com/photo-1434493789847-2f02dc6ca35d?w=400', avaliacao: 4.7, numAvaliacoes: 2800 },
    { asin: 'B0BSHF7WHW', nome: 'Console PlayStation 5', precoOriginal: 5499, precoOferta: 4299, imagem: 'https://images.unsplash.com/photo-1606144042614-b2417e99c4e3?w=400', avaliacao: 4.9, numAvaliacoes: 8900 },
  ]
};

// Dados mock para detalhes do produto (fallback)
const MOCK_DETAILS = {
  'B09V3KXJPB': { descricao: '• Cancelamento Active Noise Cancellation\n• Áudio Espacial\n• Chip H2 Apple\n• Resistência à água IPX4\n• Bateria até 24h\n• Carregamento MagSafe', avaliacao: 4.8, numeroAvaliacoes: 4500, reviews: [{ autor: 'Maria Silva', nota: 5, comentario: 'Excelente produto! Som top.', data: '2024-01-15' }, { autor: 'João Santos', nota: 4, comentario: 'Muito bom, recomendo!', data: '2024-01-10' }] },
  'B0BDJ279KF': { descricao: '• iPhone 15 Pro Max\n• 256GB de armazenamento\n• Câmera 48MP\n• Chip A17 Pro\n• Design em titânio', avaliacao: 4.7, numeroAvaliacoes: 2300, reviews: [{ autor: 'Carlos Oliveira', nota: 5, comentario: 'Melhor iPhone que já tive!', data: '2024-01-12' }] },
  'B0C8DQ7F5H': { descricao: '• Samsung Galaxy S24 Ultra\n• 256GB\n• Câmera 200MP\n• S Pen incluída\n• Galaxy AI', avaliacao: 4.6, numeroAvaliacoes: 1800, reviews: [{ autor: 'Pedro Costa', nota: 4, comentario: 'Ótimo celular, câmera incrivel!', data: '2024-01-08' }] },
  'default': { descricao: '• Produto Original com Garantia\n• Envio rápido para todo Brasil\n• Nota fiscal inclusa\n• Qualidade Amazon', avaliacao: 4.5, numeroAvaliacoes: 100, reviews: [{ autor: 'Cliente Amazon', nota: 5, comentario: 'Produto chegou rápido e conforme o anúncio!', data: '2024-01-01' }, { autor: 'Comprador Verificado', nota: 4, comentario: 'Bom produto, recomendo.', data: '2023-12-28' }] }
};

function getMockProducts(query, limit) {
  const q = query.toLowerCase();
  let products = MOCK_PRODUCTS['default'];
  
  if (q.includes('celular') || q.includes('iphone') || q.includes('samsung')) products = MOCK_PRODUCTS['celular'];
  else if (q.includes('fone') || q.includes('airpod') || q.includes('buds')) products = MOCK_PRODUCTS['fone'];
  
  return products.slice(0, parseInt(limit)).map((p, i) => ({
    id: 'amazon-' + p.asin + '-' + Date.now() + '-' + i,
    nome: p.nome,
    descricao: p.nome,
    precoOriginal: p.precoOriginal,
    precoOferta: p.precoOferta,
    percentualDesconto: Math.round((1 - p.precoOferta / p.precoOriginal) * 100),
    imagem: p.imagem,
    loja: 'Amazon',
    categoria: 'eletronicos',
    linkAfiliado: 'https://www.amazon.com.br/dp/' + p.asin + '?tag=melhoresof06e-20',
    avaliacao: p.avaliacao,
    numeroAvaliacoes: p.numAvaliacoes,
    emEstoque: true,
    dataValidade: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    asin: p.asin
  }));
}

app.get('/api/search', async function(req, res) {
  try {
    // Aceita tanto ?termo= quanto ?q= para compatibilidade
    const q = req.query.termo || req.query.q;
    const limit = req.query.limit || 20;
    if (!q) {
      return res.status(400).json({ error: 'Parametro "termo" ou "q" e obrigatorio' });
    }
    console.log('Buscando: ' + q);

    let products = await scrapeAmazon(q);
    if (!Array.isArray(products) || products.length === 0) {
      console.error('[API] Scraping retornou vazio ou erro.');
      return res.status(500).json({ success: false, error: 'Erro ao buscar produtos reais. Nenhum resultado encontrado.' });
    }
    products = products.slice(0, limit);
    console.log('[API] Produtos reais encontrados: ' + products.length);

    // Para compatibilidade com o app, retorna array direto se solicitado por ?array=1
    if (req.query.array === '1') {
      return res.json(products);
    }
    res.json({
      success: true,
      query: q,
      total: products.length,
      results: products,
    });
  } catch (error) {
    console.error('[API] Erro inesperado:', error && error.message ? error.message : error);
    res.status(500).json({ success: false, error: 'Erro ao buscar produtos reais.' });
  }
});

app.get('/health', function(req, res) {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Endpoint para buscar detalhes do produto
app.get('/api/product/:asin', async function(req, res) {
  const asin = req.params.asin;
  if (!asin) return res.status(400).json({ error: 'ASIN é obrigatório' });
  
  console.log('Buscando detalhes: ' + asin);
  
  let details;
  try { 
    details = await scrapeProductDetails(asin); 
  } catch (e) { 
    details = null; 
  }
  
  // Se não encontrou dados via scraping, usa mock
  if (!details || (!details.descricao && (!details.reviews || details.reviews.length === 0))) {
    details = MOCK_DETAILS[asin] || MOCK_DETAILS['default'];
  }
  
  res.json({ success: true, asin: asin, ...details });
});

app.listen(PORT, function() {
  console.log('API de scraping iniciada na porta ' + PORT);
  console.log('Acesse: http://localhost:' + PORT + '/api/search?q=iphone');
  console.log('Detalhes do produto: http://localhost:' + PORT + '/api/product/B09V3KXJPB');
});
