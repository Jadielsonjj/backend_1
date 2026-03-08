// Script de teste para a API de scraping
// Execute: node test_server.js

const axios = require('axios');

const API_URL = 'https://backend-production-811b.up.railway.app/api';

async function testAPI() {
  console.log('🧪 Testando API de scraping...\n');

  try {
    // Teste 1: Buscar iPhone
    console.log('1. Buscando iPhone...');
    const response1 = await axios.get(`${API_URL}/search?q=iphone&limit=3`);
    console.log('   Status:', response1.status);
    console.log('   Resultados:', response1.data.total);
    
    if (response1.data.results && response1.data.results.length > 0) {
      const p = response1.data.results[0];
      console.log('   Primeiro produto:');
      console.log('   - Nome:', p.nome?.substring(0, 50));
      console.log('   - Preço:', p.precoOferta);
      console.log('   - Imagem:', p.imagem?.substring(0, 50) + '...');
    }

    // Teste 2: Buscar notebook
    console.log('\n2. Buscando notebook...');
    const response2 = await axios.get(`${API_URL}/search?q=notebook&limit=3`);
    console.log('   Status:', response2.status);
    console.log('   Resultados:', response2.data.total);

    // Teste 3: Health check
    console.log('\n3. Testando health check...');
    const response3 = await axios.get('https://backend-production-811b.up.railway.app/health');
    console.log('   Status:', response3.status);
    console.log('   Response:', response3.data);

    console.log('\n✅ Todos os testes passaram!');

  } catch (error) {
    console.error('\n❌ Erro:', error.message);
    if (error.code === 'ECONNREFUSED') {
      console.log('\n⚠️  Servidor não está rodando!');
      console.log('   Execute: cd backend && npm start');
    }
  }
}

testAPI();
