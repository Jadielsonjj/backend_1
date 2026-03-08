// Debug link extraction
const puppeteer = require('puppeteer');

async function debug() {
  const url = 'https://www.amazon.com.br/s?k=fone';
  
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
    
    await page.waitForSelector('.s-asin', { timeout: 30000 });
    
    const firstLink = await page.evaluate(function() {
      const items = document.querySelectorAll('.s-asin');
      
      for (let i = 0; i < Math.min(items.length, 5); i++) {
        const item = items[i];
        const asin = item.getAttribute('data-asin');
        if (!asin) continue;
        
        console.log('\\n=== Item ' + i + ' (ASIN: ' + asin + ') ===');
        
        // Try different selectors
        const selectors = [
          'h2 a',
          '.a-link-normal', 
          '[data-a-href]',
          'a.a-link-normal'
        ];
        
        for (const sel of selectors) {
          const el = item.querySelector(sel);
          if (el) {
            console.log(sel + ':');
            console.log('  href: ' + el.href);
            console.log('  getAttribute(href): ' + el.getAttribute('href'));
            console.log('  outerHTML: ' + el.outerHTML.substring(0, 200));
          }
        }
        
        // Check data attributes
        console.log('  data-asin: ' + item.getAttribute('data-asin'));
        console.log('  data-url: ' + item.getAttribute('data-url'));
        
        // Get the whole item innerHTML sample
        const h2 = item.querySelector('h2');
        if (h2) {
          console.log('  h2 outerHTML: ' + h2.outerHTML.substring(0, 300));
        }
      }
    });
    
  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    if (browser) await browser.close();
  }
}

debug();
