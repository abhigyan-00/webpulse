const fs = require('fs');
const client = fs.readFileSync('generated/prisma/client.js', 'utf-8');
// Remove type exports but keep value exports
let result = client;
const typeExportPattern = /export type\s+\w+<[^>]+>\s*;?/g;
result = result.replace(typeExportPattern, '');
fs.writeFileSync('client_stripped.js', result, 'utf-8');
console.log('Stripped file written');