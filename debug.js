// Debug script para analisar HTML da Amazon
const axios = require('axios');
const cheerio = require('cheerio');

const AMAZON_DOMAIN = 'www.amazon.com.br';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function debug() {
  const url = `https://${AMAZON_DOMAIN}/s?k=iphone`;
  
  const headers = {
    'User-Agent': USER_AGENT,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  };

  try {
    console.log('Fetching URL:', url);
    
    const response = await axios.get(url, {
      headers,
      timeout: 30000,
    });

    console.log('Status:', response.status);
    console.log('HTML length:', response.data.length);
    
    // Save HTML for analysis
    const fs = require('fs');
    fs.writeFileSync('debug.html', response.data);
    console.log('HTML saved to debug.html');
    
    const $ = cheerio.load(response.data);
    
    // Check for CAPTCHA
    if ($('#captchacharacters').length > 0 || $('form[action*="validateCaptcha"]').length > 0) {
      console.log('⚠️  CAPTCHA detected!');
      return;
    }
    
    // List all divs with data-asin
    const asins = $('div[data-asin]');
    console.log('Divs with data-asin:', asins.length);
    
    // Try different selectors
    console.log('\nTrying selectors:');
    console.log('- h2 a span:', $('h2 a span').length);
    console.log('- span.a-size-base-plus:', $('span.a-size-base-plus').length);
    console.log('.a-text-normal:', $('.a-text-normal').length);
    
    // Get first product
    const firstProduct = $('div[data-asin]').first();
    console.log('\nFirst product HTML (first 500 chars):');
    console.log(firstProduct.html()?.substring(0, 500));
    
  } catch (error) {
    console.error('Error:', error.message);
  }
}

debug();
