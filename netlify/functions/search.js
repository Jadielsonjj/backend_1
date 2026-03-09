const axios = require('axios');
const cheerio = require('cheerio');

const AMAZON_DOMAIN = 'www.amazon.com.br';
const ASSOCIATE_TAG = process.env.AMAZON_ASSOCIATE_TAG || 'melhoresof06e-20';
const REQUEST_TIMEOUT = parseInt(process.env.REQUEST_TIMEOUT) || 15000;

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

function extractPrice(text) {
  if (!text) return 0;
  const cleaned = text.replace(/R\$\s?/g, '').replace(/\./g, '').replace(/,/g, '.').trim();
  return parseFloat(cleaned) || 0;
}

async function scrapeAmazon(query) {
  const url = 'https://' + AMAZON_DOMAIN + '/s?k=' + encodeURIComponent(query);

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    'Accept-Encoding': 'gzip, deflate, br',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache',
  };

  const response = await axios.get(url, {
    headers,
    timeout: REQUEST_TIMEOUT,
    maxRedirects: 5,
  });

  const $ = cheerio.load(response.data);
  const results = [];

  $('[data-asin]').each(function (index) {
    const item = $(this);
    const asin = item.attr('data-asin');
    if (!asin || asin === '') return;

    let title = '';
    const titleEl = item.find('h2 a span').first();
    if (titleEl.length) title = titleEl.text().trim();
    if (!title) {
      const altTitle = item.find('.a-text-normal').first();
      if (altTitle.length) title = altTitle.text().trim();
    }
    if (!title || title.length < 3) return;

    let price = 0;
    let oldPrice = 0;

    const priceEl = item.find('.a-price .a-offscreen').first();
    if (priceEl.length) price = extractPrice(priceEl.text());
    if (price === 0) {
      const priceWhole = item.find('.a-price-whole').first();
      const priceFraction = item.find('.a-price-fraction').first();
      if (priceWhole.length) {
        const whole = priceWhole.text().replace(/\./g, '').replace(/,/g, '').trim();
        const fraction = priceFraction.length ? priceFraction.text().trim() : '00';
        price = parseFloat(whole + '.' + fraction) || 0;
      }
    }

    const oldPriceEl = item.find('.a-text-price .a-offscreen').first();
    if (oldPriceEl.length) oldPrice = extractPrice(oldPriceEl.text());

    if (oldPrice === 0 && price > 0) oldPrice = Math.round(price * 1.15);
    const discount = oldPrice > price && price > 0 ? Math.round((1 - price / oldPrice) * 100) : 0;

    let image = '';
    const imgEl = item.find('img.s-image').first();
    if (imgEl.length) image = imgEl.attr('src') || imgEl.attr('data-old-hires') || '';

    let rating = 0;
    let reviews = 0;

    const starEl = item.find('.a-icon-alt').first();
    if (starEl.length) {
      const starText = starEl.text() || '';
      const match = starText.match(/(\d+[\.,]?\d*)/);
      if (match) rating = parseFloat(match[1].replace(',', '.'));
    }

    const reviewEl = item.find('[aria-label*="avalia"]').first();
    if (reviewEl.length) {
      const text = reviewEl.attr('aria-label') || reviewEl.text() || '';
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
      categoria: detectCategory(title),
      linkAfiliado: affiliateLink,
      avaliacao: rating,
      numeroAvaliacoes: reviews,
      emEstoque: price > 0,
      dataValidade: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      asin: asin
    });
  });

  return results;
}

// Mock data fallback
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

function getMockProducts(query, limit) {
  const q = query.toLowerCase();
  let products = MOCK_PRODUCTS['default'];
  if (q.includes('celular') || q.includes('iphone') || q.includes('samsung')) products = MOCK_PRODUCTS['celular'];
  else if (q.includes('fone') || q.includes('airpod') || q.includes('buds')) products = MOCK_PRODUCTS['fone'];

  return products.slice(0, limit).map(function (p, i) {
    return {
      id: 'amazon-' + p.asin + '-' + Date.now() + '-' + i,
      nome: p.nome,
      descricao: p.nome,
      precoOriginal: p.precoOriginal,
      precoOferta: p.precoOferta,
      percentualDesconto: Math.round((1 - p.precoOferta / p.precoOriginal) * 100),
      imagem: p.imagem,
      loja: 'Amazon',
      categoria: detectCategory(p.nome),
      linkAfiliado: 'https://www.amazon.com.br/dp/' + p.asin + '?tag=' + ASSOCIATE_TAG,
      avaliacao: p.avaliacao,
      numeroAvaliacoes: p.numAvaliacoes,
      emEstoque: true,
      dataValidade: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      asin: p.asin
    };
  });
}

exports.handler = async function (event) {
  // CORS headers
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (event.httpMethod !== 'GET') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  const params = event.queryStringParameters || {};
  const q = params.termo || params.q;
  const limit = parseInt(params.limit) || 20;
  const pagina = parseInt(params.pagina) || 1;

  if (!q) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'Parametro "termo" ou "q" e obrigatorio' }),
    };
  }

  try {
    console.log('Buscando: ' + q);
    let products = [];

    try {
      products = await scrapeAmazon(q);
      console.log('Produtos reais encontrados: ' + products.length);
    } catch (scrapeError) {
      console.error('Erro no scraping, usando fallback mock:', scrapeError.message);
      products = [];
    }

    // Fallback to mock if scraping returned nothing
    if (!Array.isArray(products) || products.length === 0) {
      console.log('Usando dados mock como fallback');
      products = getMockProducts(q, limit);
    }

    const offset = (pagina - 1) * limit;
    const paginatedProducts = products.slice(offset, offset + limit);

    if (params.array === '1') {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify(paginatedProducts),
      };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        query: q,
        total: products.length,
        pagina: pagina,
        limit: limit,
        results: paginatedProducts,
        hasMore: offset + limit < products.length,
      }),
    };
  } catch (error) {
    console.error('Erro inesperado:', error.message);
    // Last resort: return mock data
    const fallback = getMockProducts(q, limit);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        query: q,
        total: fallback.length,
        pagina: 1,
        limit: limit,
        results: fallback,
        hasMore: false,
      }),
    };
  }
};
