const axios = require('axios');

async function test() {
  try {
    console.log('Testing API...');
    const response = await axios.get('https://backend-production-811b.up.railway.app/api/search?q=iphone&limit=2');
    console.log('Status:', response.status);
    console.log('Data:', JSON.stringify(response.data, null, 2));
  } catch (error) {
    console.error('Error:', error.message);
  }
}

test();
