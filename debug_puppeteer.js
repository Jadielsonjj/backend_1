// Debug Puppeteer - to see what selectors work
const puppeteer = require('puppeteer');

async function debug() {
  const url = 'https://www.amazon.com.br/s?k=iphone';
  
  let browser;
  try {
    console.log('Starting Puppeteer debug...');
    
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
    
    // Wait a bit more for JS to render
    await page.waitForTimeout(3000);
    
    // Get page content for analysis
    const html = await page.content();
    const fs = require('fs');
    fs.writeFileSync('puppeteer_debug.html', html);
    console.log('HTML saved to puppeteer_debug.html');
    
    // Try different selectors
    const selectors = [
      '[data-asin]',
      '.s-result-item',
      '.s-asin',
      '[cel_widget_id]'
    ];
    
    for (const sel of selectors) {
      const count = await page.$$eval(sel, els => els.length);
      console.log(sel + ': ' + count);
    }
    
    // Get first item details
    const firstItem = await page.evaluate(() => {
      const items = document.querySelectorAll('[data-asin]');
      if (items.length === 0) return 'No items found';
      
      const item = items[0];
      return {
        asin: item.getAttribute('data-asin'),
        className: item.className,
        id: item.id,
        innerHTML: item.innerHTML.substring(0, 500)
      };
    });
    
    console.log('\nFirst item:');
    console.log(JSON.stringify(firstItem, null, 2));
    
  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    if (browser) await browser.close();
  }
}

debug();
