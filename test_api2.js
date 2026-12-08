const http = require('http');

function makeRequest(options) {
  return new Promise((resolve, reject) => {
    const hostname = options.host;
    const port = options.port || 80;
    const path = options.path || '/';
    const method = options.method || 'GET';
    const headers = options.headers || {};
    
    const optionsObj = {
      hostname: hostname,
      port: port,
      path: path,
      method: method,
      headers: headers
    };
    
    const req = http.request(optionsObj, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({ status: res.statusCode, data: data });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function testAPI() {
  try {
    // Test auth/me endpoint
    console.log('Testing /api/auth/me...');
    const meRes = await makeRequest({ host: 'localhost', port: 4000, path: '/api/auth/me', method: 'GET', headers: { 'Cookie': 'accessToken=test' } });
    console.log('  Status:', meRes.status);
    console.log('  Response:', meRes.data.substring(0, 200));
    
    // Test register
    console.log('\nTesting /api/auth/register...');
    const registerRes = await makeRequest({ 
      host: 'localhost', port: 4000, path: '/api/auth/register', method: 'POST', 
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test User', email: 'test2@example.com', password: 'password123' })
    });
    console.log('  Status:', registerRes.status);
    console.log('  Response:', registerRes.data.substring(0, 200));
    
    // Test websites
    console.log('\nTesting /api/websites...');
    const websitesRes = await makeRequest({ host: 'localhost', port: 4000, path: '/api/websites', method: 'GET', headers: { 'Cookie': 'accessToken=test' } });
    console.log('  Status:', websitesRes.status);
    console.log('  Response:', websitesRes.data.substring(0, 200));
    
    console.log('\nAll API tests completed!');
  } catch (err) {
    console.error('API test error:', err.message);
  }
}

testAPI();