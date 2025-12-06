/**
 * Test script for physical inventory forms API
 * Run with: node test_inventory_forms.js
 */

const http = require('http');
const fs = require('fs');

const API_HOST = 'localhost';
const API_PORT = 5000;

// First, get list of available areas
console.log('📋 Fetching list of available inventory areas...\n');

http.get(`http://${API_HOST}:${API_PORT}/api/inventory/forms`, (res) => {
  let data = '';

  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    if (res.statusCode !== 200) {
      console.error(`❌ Error: ${res.statusCode}`);
      console.error(data);
      return;
    }

    const response = JSON.parse(data);
    console.log('✅ Available areas:\n');

    response.areas.forEach((area, index) => {
      console.log(`${index + 1}. ${area.area} (${area.itemCount} items)`);
      console.log(`   Download: http://${API_HOST}:${API_PORT}${area.downloadUrl}\n`);
    });

    console.log('\n📝 Instructions:');
    console.log('To download a specific area, open in browser:');
    console.log(`http://${API_HOST}:${API_PORT}/api/inventory/forms?area=Bar`);
    console.log('\nOr use curl:');
    console.log(`curl "http://${API_HOST}:${API_PORT}/api/inventory/forms?area=Bar" -o Bar_Inventory.docx`);
  });

}).on('error', (err) => {
  console.error('❌ Error connecting to API:', err.message);
  console.log('\n💡 Make sure the API server is running:');
  console.log('   cd packages/server && npm start');
});
