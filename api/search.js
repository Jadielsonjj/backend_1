const puppeteer = require('puppeteer');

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

// Cache simples em memória
const cache = {};
const CACHE_TTL = 5 * 60 * 1000; // 5 minutos

// Fila simples para limitar concorrência do Puppeteer
let puppeteerQueue = Promise.resolve();
const MAX_CONCURRENT = 1;
let running = 0;

function enqueuePuppeteer(task) {
  return new Promise((resolve, reject) => {
    puppeteerQueue = puppeteerQueue.then(async () => {
      while (running >= MAX_CONCURRENT) {
        await new Promise(r => setTimeout(r, 100));
      }
      running++;
      try {
        const result = await task();
        resolve(result);
      } catch (err) {
        reject(err);
      } finally {
        running--;
      }
    });
  });
}

async function scrapeAmazon(query) {
  const url = 'https://' + AMAZON_DOMAIN + '/s?k=' + encodeURIComponent(query);
  let browser;
  try {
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
    // Removido delay artificial para acelerar scraping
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

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const q = req.query.termo || req.query.q;
  const limit = parseInt(req.query.limit) || 10; // Limite padrão reduzido para 10
  const pagina = parseInt(req.query.pagina) || 1;
  if (!q) {
    res.status(400).json({ error: 'Parametro "termo" ou "q" e obrigatorio' });
    return;
  }
  try {
    // Verifica cache
    const cacheKey = q.toLowerCase();
    const now = Date.now();
    if (cache[cacheKey] && (now - cache[cacheKey].timestamp < CACHE_TTL)) {
      const products = cache[cacheKey].data;
      const offset = (pagina - 1) * limit;
      const paginatedProducts = products.slice(offset, offset + limit);
      if (req.query.array === '1') {
        res.json(paginatedProducts);
        return;
      }
      res.json({
        success: true,
        query: q,
        total: products.length,
        pagina,
        limit,
        results: paginatedProducts,
        hasMore: offset + limit < products.length
      });
      return;
    }
    // Não está no cache ou expirou
    let products = await enqueuePuppeteer(() => scrapeAmazon(q));
    if (Array.isArray(products) && products.length > 0) {
      cache[cacheKey] = { data: products, timestamp: now };
    }
    if (!Array.isArray(products) || products.length === 0) {
      res.status(500).json({ success: false, error: 'Erro ao buscar produtos reais. Nenhum resultado encontrado.' });
      return;
    }
    const offset = (pagina - 1) * limit;
    const paginatedProducts = products.slice(offset, offset + limit);
    if (req.query.array === '1') {
      res.json(paginatedProducts);
      return;
    }
    res.json({
      success: true,
      query: q,
      total: products.length,
      pagina,
      limit,
      results: paginatedProducts,
      hasMore: offset + limit < products.length
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Erro ao buscar produtos reais.' });
  }
};
