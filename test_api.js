const http = require('http');

function makeRequest(options, path) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, `http://${options.host}`);
    const req = http.request(url, { method: options.method || 'GET' }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          statusMessage: res.statusMessage,
          data: data
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function testAPI() {
  const host = 'localhost:4000';
  
  try {
    // Test auth/me endpoint
    console.log('Testing /api/auth/me...');
    const meRes = await makeRequest({ host, method: 'GET' }, '/api/auth/me');
    console.log(`  Status: ${meRes.status} ${meRes.statusMessage}`);
    console.log(`  Response: ${meRes.data.substring(0, 200)}`);
    
    // Test register
    console.log('\nTesting /api/auth/register...');
    const registerRes = await makeRequest({ 
      host, method: 'POST', 
    }, '/api/auth/register');
    console.log(`  Status: ${registerRes.status} ${registerRes.statusMessage}`);
    console.log(`  Response: ${registerRes.data.substring(0, 200)}`);
    
    // Test websites
    console.log('\nTesting /api/websites...');
    const websitesRes = await makeRequest({ host, method: 'GET' }, '/api/websites');
    console.log(`  Status: ${websitesRes.status} ${websitesRes.statusMessage}`);
    console.log(`  Response: ${websitesRes.data.substring(0, 200)}`);
    
    console.log('\nAll API tests completed!');
  } catch (err) {
    console.error('API test error:', err.message);
  }
}

testAPI();