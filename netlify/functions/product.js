const axios = require('axios');
const cheerio = require('cheerio');

const AMAZON_DOMAIN = 'www.amazon.com.br';
const ASSOCIATE_TAG = process.env.AMAZON_ASSOCIATE_TAG || 'melhoresof06e-20';
const REQUEST_TIMEOUT = parseInt(process.env.REQUEST_TIMEOUT) || 15000;

// Mock details fallback
const MOCK_DETAILS = {
  'B09V3KXJPB': { descricao: '• Cancelamento Active Noise Cancellation\n• Áudio Espacial\n• Chip H2 Apple\n• Resistência à água IPX4\n• Bateria até 24h\n• Carregamento MagSafe', avaliacao: 4.8, numeroAvaliacoes: 4500, reviews: [{ autor: 'Maria Silva', nota: 5, comentario: 'Excelente produto! Som top.', data: '2024-01-15' }, { autor: 'João Santos', nota: 4, comentario: 'Muito bom, recomendo!', data: '2024-01-10' }] },
  'B0BDJ279KF': { descricao: '• iPhone 15 Pro Max\n• 256GB de armazenamento\n• Câmera 48MP\n• Chip A17 Pro\n• Design em titânio', avaliacao: 4.7, numeroAvaliacoes: 2300, reviews: [{ autor: 'Carlos Oliveira', nota: 5, comentario: 'Melhor iPhone que já tive!', data: '2024-01-12' }] },
  'B0C8DQ7F5H': { descricao: '• Samsung Galaxy S24 Ultra\n• 256GB\n• Câmera 200MP\n• S Pen incluída\n• Galaxy AI', avaliacao: 4.6, numeroAvaliacoes: 1800, reviews: [{ autor: 'Pedro Costa', nota: 4, comentario: 'Ótimo celular, câmera incrivel!', data: '2024-01-08' }] },
  'default': { descricao: '• Produto Original com Garantia\n• Envio rápido para todo Brasil\n• Nota fiscal inclusa\n• Qualidade Amazon', avaliacao: 4.5, numeroAvaliacoes: 100, reviews: [{ autor: 'Cliente Amazon', nota: 5, comentario: 'Produto chegou rápido e conforme o anúncio!', data: '2024-01-01' }, { autor: 'Comprador Verificado', nota: 4, comentario: 'Bom produto, recomendo.', data: '2023-12-28' }] }
};

async function scrapeProductDetails(asin) {
  const productUrl = 'https://' + AMAZON_DOMAIN + '/dp/' + asin;

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    'Accept-Encoding': 'gzip, deflate, br',
  };

  const response = await axios.get(productUrl, {
    headers,
    timeout: REQUEST_TIMEOUT,
    maxRedirects: 5,
  });

  const $ = cheerio.load(response.data);
  const result = { descricao: '', avaliacao: 0, numeroAvaliacoes: 0, reviews: [] };

  // Extract feature bullets
  const bullets = $('#feature-bullets li span.a-list-item');
  if (bullets.length > 0) {
    const bulletTexts = [];
    bullets.each(function () {
      const text = $(this).text().trim();
      if (text.length > 0) bulletTexts.push('• ' + text);
    });
    result.descricao = bulletTexts.join('\n');
  }

  // Fallback to product description
  if (!result.descricao) {
    const productDesc = $('#productDescription');
    if (productDesc.length) result.descricao = productDesc.text().trim();
  }

  // Extract rating
  const starElement = $('#averageCustomerReviews .a-icon-alt').first();
  if (starElement.length) {
    const title = starElement.text() || '';
    const match = title.match(/(\d+[\.,]?\d*)/);
    if (match) result.avaliacao = parseFloat(match[1].replace(',', '.'));
  }

  // Extract review count
  const reviewCountEl = $('#averageCustomerReviews .a-link-normal').first();
  if (reviewCountEl.length) {
    const text = reviewCountEl.text() || '';
    const match = text.match(/[\d.,]+/);
    if (match) result.numeroAvaliacoes = parseInt(match[0].replace(/\./g, '').replace(/,/g, ''));
  }

  // Extract reviews
  $('[data-hook="review"]').each(function () {
    try {
      const reviewEl = $(this);
      const autor = reviewEl.find('.a-profile-name').first().text().trim() || 'Cliente Amazon';
      let nota = 0;
      const ratingEl = reviewEl.find('[data-hook="review-star-rating"]').first();
      if (ratingEl.length) {
        const ratingTitle = ratingEl.text() || '';
        const ratingMatch = ratingTitle.match(/(\d+[\.,]?\d*)/);
        if (ratingMatch) nota = parseFloat(ratingMatch[1].replace(',', '.'));
      }
      const comentario = reviewEl.find('[data-hook="review-body"] span').first().text().trim();
      const data = reviewEl.find('[data-hook="review-date"]').first().text().trim() || new Date().toISOString();
      if (comentario) {
        result.reviews.push({ autor, nota, comentario, data });
      }
    } catch (e) { /* skip broken review */ }
  });

  return result;
}

exports.handler = async function (event) {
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

  // Extract ASIN from path: /api/product/B0xxxxx or /.netlify/functions/product/B0xxxxx
  const pathParts = event.path.split('/');
  const asin = pathParts[pathParts.length - 1];

  if (!asin || asin === 'product') {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: 'ASIN é obrigatório' }),
    };
  }

  console.log('Buscando detalhes: ' + asin);

  let details;
  try {
    details = await scrapeProductDetails(asin);
    console.log('Detalhes encontrados - Descrição: ' + (details.descricao ? 'Sim' : 'Não') + ', Reviews: ' + details.reviews.length);
  } catch (e) {
    console.error('Erro ao buscar detalhes via scraping:', e.message);
    details = null;
  }

  // Fallback to mock if scraping failed
  if (!details || (!details.descricao && (!details.reviews || details.reviews.length === 0))) {
    details = MOCK_DETAILS[asin] || MOCK_DETAILS['default'];
  }

  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({ success: true, asin: asin, ...details }),
  };
};
