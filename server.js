const express = require('express');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
// Serve static files from the current directory since index.html is in the root
app.use(express.static(__dirname));

// Data Directory
const DATA_DIR = path.join(__dirname, 'data');

// Ensure data directory and files exist
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

const files = ['products.json', 'customers.json', 'invoices.json'];
files.forEach(file => {
    const filePath = path.join(DATA_DIR, file);
    if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, JSON.stringify([], null, 2));
    }
});

// Helper to read/write JSON
const readData = (file) => {
    try {
        const data = fs.readFileSync(path.join(DATA_DIR, file), 'utf8');
        return data ? JSON.parse(data) : [];
    } catch (err) {
        console.error(`Error reading ${file}:`, err);
        return []; // Return empty array on error to prevent crash
    }
};

const writeData = (file, data) => {
    fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2));
};

// --- API Routes ---

// 1. Products
app.get('/api/products', (req, res) => {
    res.json(readData('products.json'));
});

app.post('/api/products', (req, res) => {
    const products = readData('products.json');
    const newProduct = { id: Date.now(), ...req.body };
    products.push(newProduct);
    writeData('products.json', products);
    res.json({ success: true, product: newProduct });
});

app.delete('/api/products/:id', (req, res) => {
    let products = readData('products.json');
    products = products.filter(p => p.id != req.params.id);
    writeData('products.json', products);
    res.json({ success: true });
});

// 2. Customers
app.get('/api/customers', (req, res) => {
    res.json(readData('customers.json'));
});

app.post('/api/customers', (req, res) => {
    const customers = readData('customers.json');
    const newCustomer = { id: Date.now(), ...req.body };
    customers.push(newCustomer);
    writeData('customers.json', customers);
    res.json({ success: true, customer: newCustomer });
});

// 3. Invoices
app.get('/api/invoices', (req, res) => {
    res.json(readData('invoices.json'));
});

app.post('/api/invoices', (req, res) => {
    const invoices = readData('invoices.json');
    // Generate Invoice Number (Simple Increment)
    const invNum = invoices.length > 0 ? parseInt(invoices[invoices.length - 1].invoiceNumber) + 1 : 1001;
    
    const newInvoice = {
        id: Date.now(),
        invoiceNumber: invNum,
        date: new Date().toISOString().split('T')[0],
        ...req.body
    };
    
    invoices.push(newInvoice);
    writeData('invoices.json', invoices);
    res.json({ success: true, invoice: newInvoice });
});

// Start Server
app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});