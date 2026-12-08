const http = require('http');

function makeRequest(options, body) {
  return new Promise((resolve, reject) => {
    const hostname = options.host;
    const port = options.port || 80;
    const path = options.path || '/';
    const method = options.method || 'GET';
    const headers = options.headers || {};
    
    const postData = body ? JSON.stringify(body) : undefined;
    
    const optionsObj = {
      hostname: hostname,
      port: port,
      path: path,
      method: method,
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        'Content-Length': postData ? Buffer.byteLength(postData) : 0
      }
    };
    
    const req = http.request(optionsObj, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({ status: res.statusCode, data: data });
      });
    });
    req.on('error', reject);
    
    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

async function test() {
  try {
    // Test registration
    console.log('Testing /api/auth/register...');
    const registerRes = await makeRequest({ 
      host: 'localhost', port: 4000, path: '/api/auth/register', method: 'POST' 
    }, { name: 'Test User', email: 'test@example.com', password: 'password123' });
    console.log('  Status:', registerRes.status);
    console.log('  Response:', registerRes.data.substring(0, 200));
    
    // Test me with the cookie from registration
    console.log('\nTesting /api/auth/me...');
    const meRes = await makeRequest({ 
      host: 'localhost', port: 4000, path: '/api/auth/me', method: 'GET', 
      headers: { 'Cookie': 'accessToken=test' } 
    });
    console.log('  Status:', meRes.status);
    console.log('  Response:', meRes.data.substring(0, 200));
    
  } catch (err) {
    console.error('Error:', err.message);
  }
}

test();