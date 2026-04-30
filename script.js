// Import Firebase SDKs
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, collection, addDoc, getDocs, deleteDoc, doc, updateDoc, setDoc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

// Initialize Firebase with your exact credentials
const firebaseConfig = {
  apiKey: "AIzaSyB7Ua1fL6ed3YAvNfSueueHXi2GeTYik9M",
  authDomain: "gst-billing-system-fe968.firebaseapp.com",
  projectId: "gst-billing-system-fe968",
  storageBucket: "gst-billing-system-fe968.firebasestorage.app",
  messagingSenderId: "636169274464",
  appId: "1:636169274464:web:1b65468d9695386a1eaf05"
};
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// State
let products = [];
let customers = [];
let currentInvoiceItems = [];
let ownerDetails = {};
let salesChartInstance = null;
let currentUserRole = null;

// --- Helpers ---
async function logAudit(action, details) {
    const log = {
        action,
        details,
        timestamp: new Date().toISOString(),
        user: currentUserRole || 'unknown'
    };
    await addDoc(collection(db, "audit_logs"), log);
}

function formatCustomDate(dateString) {
    if (!dateString) return '';
    let date;
    
    // Strictly parse YYYY-MM-DD cleanly to avoid timezone offsets changing the day natively
    if (typeof dateString === 'string' && dateString.length === 10 && dateString.includes('-')) {
        const parts = dateString.split('-');
        date = new Date(parts[0], parts[1] - 1, parts[2]);
    } else {
        date = new Date(dateString);
    }
    if (isNaN(date.getTime())) return dateString; // fallback

    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    
    const day = String(date.getDate()).padStart(2, '0');
    
    return `${day}-${months[date.getMonth()]}-${date.getFullYear()}, ${days[date.getDay()]}`;
}

// --- Login & Navigation ---
function login() {
    const u = document.getElementById('username').value;
    const p = document.getElementById('password').value;

    if(u === 'admin' && p === 'admin') {
        currentUserRole = 'admin';
        document.getElementById('login-section').style.display = 'none';
        document.getElementById('app-section').style.display = 'flex';
        document.getElementById('nav-audit').style.display = 'block';
        loadData();
    } else if(u === 'user' && p === 'user') {
        currentUserRole = 'user';
        document.getElementById('login-section').style.display = 'none';
        document.getElementById('app-section').style.display = 'flex';
        document.getElementById('nav-audit').style.display = 'none';
        loadData();
    } else {
        alert('Invalid Credentials (Try admin/admin or user/user)');
    }
}

function logout() {
    location.reload();
}

function showSection(id) {
    if (id === 'audit' && currentUserRole !== 'admin') {
        alert('Access Denied: Admin only.');
        return;
    }
    document.querySelectorAll('.section').forEach(s => s.style.display = 'none');
    document.getElementById(id).style.display = 'block';
    
    // Update Sidebar Active State
    document.querySelectorAll('.sidebar li').forEach(li => li.classList.remove('active'));
    if (typeof event !== 'undefined' && event && event.currentTarget) {
        event.currentTarget.classList.add('active');
    }

    if (id === 'dashboard') updateDashboard();
    if (id === 'invoice') {
        populateDropdowns();
        renderInvoiceItems(); // Recalculate taxes on tab switch
    }
    if(id === 'reports') loadReports();
    if(id === 'audit') loadAuditLogs();
}

// --- Data Loading ---
async function loadData() {
    try {
        const pSnapshot = await getDocs(collection(db, "products"));
        products = pSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        
        const cSnapshot = await getDocs(collection(db, "customers"));
        customers = cSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        try {
            const ownerSnap = await getDoc(doc(db, "settings", "owner"));
            if(ownerSnap.exists()) {
                ownerDetails = ownerSnap.data();
                populateOwnerForm();
            }
        } catch(e) { console.error("Error loading owner data:", e); }

        renderProductList();
        renderCustomerList();
        populateDropdowns();
        updateDashboard();
    } catch (error) {
        console.error("Error loading data:", error);
        alert("Failed to load data. Ensure the server is running.");
    }
}

// --- Products ---
async function addProduct() {
    const name = document.getElementById('prod-name').value;
    const price = parseFloat(document.getElementById('prod-price').value);
    const gstVal = document.getElementById('prod-gst').value;
    const gst = isNaN(gstVal) ? gstVal : parseInt(gstVal);

    if(!name || !price) return alert('Fill all fields');

    await addDoc(collection(db, "products"), { name, price, gst });
    logAudit("Add Product", `Added new product: ${name}`);

    document.getElementById('prod-name').value = '';
    document.getElementById('prod-price').value = '';
    loadData();
}

function renderProductList() {
    const tbody = document.getElementById('product-list');
    tbody.innerHTML = products.map(p => `
        <tr>
            <td>${p.name}</td>
            <td>₹${p.price}</td>
            <td>${isNaN(p.gst) ? p.gst : p.gst + '%'}</td>
            <td><button class="btn-del" onclick="deleteProduct('${p.id}')">Delete</button></td>
        </tr>
    `).join('');
}

async function deleteProduct(id) {
    if(confirm('Delete this product?')) {
        await deleteDoc(doc(db, "products", id));
        logAudit("Delete Product", `Deleted product ID: ${id}`);
        loadData();
    }
}

// --- Customers ---
async function saveCustomer() {
    const id = document.getElementById('cust-id').value;
    const name = document.getElementById('cust-name').value;
    const phone = document.getElementById('cust-phone').value;
    const address = document.getElementById('cust-address').value;
    const pan = document.getElementById('cust-pan').value;
    const gst = document.getElementById('cust-gst').value;

    if(!name) return alert('Name is required');

    if(id) {
        await updateDoc(doc(db, "customers", id), { name, phone, address, pan, gst });
        logAudit("Amend Customer", `Amended details for customer: ${name}`);
    } else {
        await addDoc(collection(db, "customers"), { name, phone, address, pan, gst });
        logAudit("Add Customer", `Added new customer: ${name}`);
    }

    document.getElementById('cust-id').value = '';
    document.getElementById('cust-name').value = '';
    document.getElementById('cust-phone').value = '';
    document.getElementById('cust-address').value = '';
    document.getElementById('cust-pan').value = '';
    document.getElementById('cust-gst').value = '';
    loadData();
}

function editCustomer(id) {
    const c = customers.find(c => c.id === id);
    if(!c) return;
    document.getElementById('cust-id').value = c.id;
    document.getElementById('cust-name').value = c.name || '';
    document.getElementById('cust-phone').value = c.phone || '';
    document.getElementById('cust-address').value = c.address || '';
    document.getElementById('cust-pan').value = c.pan || '';
    document.getElementById('cust-gst').value = c.gst || '';
}

function renderCustomerList() {
    document.getElementById('customer-list').innerHTML = customers.map(c => `
        <tr>
            <td>${c.name}</td><td>${c.phone || ''}</td><td>${c.address || ''}</td>
            <td>${c.pan || ''}</td><td>${c.gst || ''}</td>
            <td><button onclick="editCustomer('${c.id}')">Edit</button></td>
        </tr>
    `).join('');
}

// --- Owner Details ---
function populateOwnerForm() {
    if(!ownerDetails) return;
    document.getElementById('owner-name').value = ownerDetails.name || '';
    document.getElementById('owner-business').value = ownerDetails.business || '';
    document.getElementById('owner-pan').value = ownerDetails.pan || '';
    document.getElementById('owner-gst').value = ownerDetails.gst || '';
    document.getElementById('owner-address').value = ownerDetails.address || '';
}

async function saveOwner() {
    const name = document.getElementById('owner-name').value;
    const business = document.getElementById('owner-business').value;
    const pan = document.getElementById('owner-pan').value;
    const gst = document.getElementById('owner-gst').value;
    const address = document.getElementById('owner-address').value;

    ownerDetails = { name, business, pan, gst, address };
    await setDoc(doc(db, "settings", "owner"), ownerDetails);
    logAudit("Amend Owner", "Amended owner details and settings");
    alert("Owner details saved successfully!");
}

// --- Invoice Logic ---
function populateDropdowns() {
    const custSelect = document.getElementById('inv-customer');
    if (!Array.isArray(customers)) return; // Safety check
    
    custSelect.innerHTML = '<option value="">Select Customer</option>' + 
        customers.map(c => `<option value="${c.id}">${c.name}</option>`).join('');

    const prodSelect = document.getElementById('inv-product');
    if (!Array.isArray(products)) return; // Safety check
    
    prodSelect.innerHTML = '<option value="">Select Product</option>' + 
        products.map(p => `<option value="${p.id}">${p.name} (₹${p.price})</option>`).join('');
}

function addToInvoice() {
    const prodId = document.getElementById('inv-product').value;
    const qty = parseInt(document.getElementById('inv-qty').value);

    if(!prodId || qty < 1) return alert('Select product and valid quantity');

    const product = products.find(p => p.id == prodId);

    if (!product) {
        alert("Product not found! Please reload the page.");
        return;
    }

    // Calculations
    const taxable = product.price * qty;
    const gstRate = isNaN(product.gst) ? 0 : parseInt(product.gst);
    const gstAmt = (taxable * gstRate) / 100;
    const total = taxable + gstAmt;

    currentInvoiceItems.push({
        ...product,
        qty,
        taxable,
        gstAmt,
        total
    });

    renderInvoiceItems();
}

function renderInvoiceItems() {
    const tbody = document.getElementById('invoice-items');
    const saleType = document.getElementById('inv-sale-type').value;
    let subTotal = 0, totalCGST = 0, totalSGST = 0, totalIGST = 0, grandTotal = 0;

    tbody.innerHTML = currentInvoiceItems.map((item, index) => {
        // Recalculate taxes for each item based on current saleType
        const gstAmt = (item.taxable * (isNaN(item.gst) ? 0 : parseInt(item.gst))) / 100;

        if (saleType === 'intra-state') {
            item.cgstAmt = gstAmt / 2;
            item.sgstAmt = gstAmt / 2;
            item.igstAmt = 0;
        } else { // inter-state
            item.cgstAmt = 0;
            item.sgstAmt = 0;
            item.igstAmt = gstAmt;
        }

        subTotal += item.taxable;
        totalCGST += item.cgstAmt;
        totalSGST += item.sgstAmt;
        totalIGST += item.igstAmt;
        grandTotal += item.total;

        return `
        <tr>
            <td>${item.name}</td>
            <td>${item.price.toFixed(2)}</td>
            <td>${item.qty}</td>
            <td>${item.taxable.toFixed(2)}</td>
            <td>${isNaN(item.gst) ? item.gst : item.gst + '%'}</td>
            <td>${item.cgstAmt.toFixed(2)}</td>
            <td>${item.sgstAmt.toFixed(2)}</td>
            <td>${item.igstAmt.toFixed(2)}</td>
            <td>${item.total.toFixed(2)}</td>
            <td><button class="btn-del" onclick="removeInvoiceItem(${index})">X</button></td>
        </tr>`;
    }).join('');

    document.getElementById('inv-subtotal').innerText = subTotal.toFixed(2);
    document.getElementById('inv-cgst').innerText = totalCGST.toFixed(2);
    document.getElementById('inv-sgst').innerText = totalSGST.toFixed(2);
    document.getElementById('inv-igst').innerText = totalIGST.toFixed(2);
    document.getElementById('inv-grandtotal').innerText = grandTotal.toFixed(2);
}

function removeInvoiceItem(index) {
    currentInvoiceItems.splice(index, 1);
    renderInvoiceItems();
}

async function saveInvoice() {
    const invId = document.getElementById('inv-id').value;
    const custId = document.getElementById('inv-customer').value;
    const invDateInput = document.getElementById('inv-date').value;
    const saleType = document.getElementById('inv-sale-type').value;
    if(!custId || currentInvoiceItems.length === 0) return alert('Select customer and add items');

    const customer = customers.find(c => c.id == custId);
    const grandTotal = parseFloat(document.getElementById('inv-grandtotal').innerText);
    const subTotal = parseFloat(document.getElementById('inv-subtotal').innerText);
    const totalCGST = parseFloat(document.getElementById('inv-cgst').innerText);
    const totalSGST = parseFloat(document.getElementById('inv-sgst').innerText);
    const totalIGST = parseFloat(document.getElementById('inv-igst').innerText);

    let invoiceNumber = 1001;
    
    if (invId) {
        const existing = await getDoc(doc(db, "invoices", invId));
        if(existing.exists()) {
            invoiceNumber = existing.data().invoiceNumber || 1001;
        }
    } else {
        const invSnapshot = await getDocs(collection(db, "invoices"));
        if (!invSnapshot.empty) {
            const maxInv = Math.max(...invSnapshot.docs.map(d => d.data().invoiceNumber || 1000));
            invoiceNumber = maxInv + 1;
        }
    }

    const invoiceData = {
        customer,
        items: currentInvoiceItems,
        subTotal,
        totalCGST,
        totalSGST,
        totalIGST,
        grandTotal,
        saleType,
        invoiceNumber,
        date: invDateInput || new Date().toISOString().split('T')[0]
    };

    try {
        if (invId) {
            await updateDoc(doc(db, "invoices", invId), invoiceData);
            logAudit("Amend Invoice", `Amended Invoice #${invoiceNumber} for ${customer.name}`);
        } else {
            await addDoc(collection(db, "invoices"), invoiceData);
            logAudit("Create Invoice", `Created Invoice #${invoiceNumber} for ${customer.name}`);
        }
        alert('Invoice Saved!');
        printInvoice(invoiceData);
        
        currentInvoiceItems = [];
        renderInvoiceItems();
        document.getElementById('inv-customer').value = '';
        document.getElementById('inv-date').value = '';
        document.getElementById('inv-id').value = '';
    } catch (err) {
        console.error("Error saving invoice", err);
        alert("Failed to save invoice");
    }
}

async function editInvoice(id) {
    const res = await getDoc(doc(db, "invoices", id));
    if(res.exists()) {
        const inv = res.data();
        document.getElementById('inv-id').value = id;
        document.getElementById('inv-customer').value = inv.customer.id;
        document.getElementById('inv-date').value = inv.date;
        document.getElementById('inv-sale-type').value = inv.saleType || 'intra-state';
        currentInvoiceItems = inv.items || [];
        renderInvoiceItems();
        showSection('invoice');
    }
}

async function deleteInvoice(id, invNum) {
    if(confirm(`Are you sure you want to completely remove Invoice #${invNum}?`)) {
        await deleteDoc(doc(db, "invoices", id));
        logAudit("Delete Invoice", `Deleted Invoice #${invNum}`);
        loadReports();
    }
}

// --- Printing ---
function printInvoice(invoice) {
    const printArea = document.getElementById('print-area');
    const printHeader = document.querySelector('.print-header');
    if(ownerDetails && ownerDetails.business) {
        printHeader.innerHTML = `
            <h2>${ownerDetails.business.toUpperCase()}</h2>
            <p>${ownerDetails.name || ''}</p>
            <p>${ownerDetails.address || ''}</p>
            <p>
                ${ownerDetails.gst ? '<strong>GSTIN:</strong> ' + ownerDetails.gst : ''} 
                ${ownerDetails.pan ? '&nbsp;|&nbsp; <strong>PAN:</strong> ' + ownerDetails.pan : ''}
            </p>
            <h3 style="margin-top: 10px; border-top: 1px solid #ccc; padding-top: 5px;">TAX INVOICE</h3>
        `;
    } else {
        printHeader.innerHTML = `<h2>GST INVOICE</h2>`;
    }

    document.getElementById('print-cust-details').innerHTML = `
        <strong>Bill To:</strong><br>
        ${invoice.customer.name}<br>
        ${invoice.customer.phone ? invoice.customer.phone + '<br>' : ''}
        ${invoice.customer.address ? invoice.customer.address + '<br>' : ''}
        ${invoice.customer.gst ? '<strong>GSTIN:</strong> ' + invoice.customer.gst + '<br>' : ''}
        ${invoice.customer.pan ? '<strong>PAN:</strong> ' + invoice.customer.pan : ''}
    `;

    document.getElementById('print-inv-meta').innerHTML = `
        <strong>Invoice #:</strong> ${invoice.invoiceNumber}<br>
        <strong>Date:</strong> ${formatCustomDate(invoice.date)}<br>
        <strong>Sale Type:</strong> ${invoice.saleType === 'inter-state' ? 'Inter-State' : 'Intra-State'}
    `;

    const printTable = document.querySelector('.print-table');
    printTable.innerHTML = `
        <thead>
            <tr>
                <th>Item</th><th>Qty</th><th>Price</th><th>Taxable</th>
                <th>GST %</th><th>CGST</th><th>SGST/UTGST</th><th>IGST</th><th>Total</th>
            </tr>
        </thead>
        <tbody>
            ${invoice.items.map(item => `
                <tr>
                    <td>${item.name}</td>
                    <td>${item.qty}</td>
                    <td>${(item.price || 0).toFixed(2)}</td>
                    <td>${(item.taxable || 0).toFixed(2)}</td>
                    <td>${isNaN(item.gst) ? item.gst : item.gst + '%'}</td>
                    <td>${(item.cgstAmt || 0).toFixed(2)}</td>
                    <td>${(item.sgstAmt || 0).toFixed(2)}</td>
                    <td>${(item.igstAmt || 0).toFixed(2)}</td>
                    <td>${(item.total || 0).toFixed(2)}</td>
                </tr>
            `).join('')}
        </tbody>
    `;

    // Use saved totals if available, otherwise calculate them for backward compatibility.
    const subTotal = invoice.subTotal !== undefined ? invoice.subTotal : invoice.items.reduce((sum, i) => sum + i.taxable, 0);
    const totalCGST = invoice.totalCGST !== undefined ? invoice.totalCGST : invoice.items.reduce((sum, i) => sum + (i.cgstAmt || 0), 0);
    const totalSGST = invoice.totalSGST !== undefined ? invoice.totalSGST : invoice.items.reduce((sum, i) => sum + (i.sgstAmt || 0), 0);
    const totalIGST = invoice.totalIGST !== undefined ? invoice.totalIGST : invoice.items.reduce((sum, i) => sum + (i.igstAmt || 0), 0);

    document.getElementById('print-total-section').innerHTML = `
        <p style="text-align: right;">Sub Total: ₹${subTotal.toFixed(2)}</p>
        <p style="text-align: right;">CGST: ₹${totalCGST.toFixed(2)}</p>
        <p style="text-align: right;">SGST/UTGST: ₹${totalSGST.toFixed(2)}</p>
        <p style="text-align: right;">IGST: ₹${totalIGST.toFixed(2)}</p>
        <h4 style="text-align: right; margin-top: 10px;">Grand Total: ₹${invoice.grandTotal.toFixed(2)}</h4>
    `;

    window.print();
}

// --- Dashboard & Reports ---
async function updateDashboard() {
    const res = await getDocs(collection(db, "invoices"));
    const invs = res.docs.map(doc => doc.data());
    
    document.getElementById('dash-total-inv').innerText = invs.length;
    document.getElementById('dash-total-prod').innerText = products.length;
    
    const totalSales = invs.reduce((sum, inv) => sum + inv.grandTotal, 0);
    document.getElementById('dash-total-sales').innerText = '₹ ' + totalSales.toFixed(2);

    // Calculate Analytics
    let productStats = {};
    let customerStats = {};
    
    invs.forEach(inv => {
        if(inv.customer && inv.customer.name) {
            customerStats[inv.customer.name] = (customerStats[inv.customer.name] || 0) + inv.grandTotal;
        }
        (inv.items || []).forEach(item => {
            if(!productStats[item.name]) productStats[item.name] = { qty: 0, val: 0 };
            productStats[item.name].qty += item.qty;
            productStats[item.name].val += item.total;
        });
    });
    
    const topProducts = Object.entries(productStats)
        .map(([name, stats]) => ({ name, ...stats }))
        .sort((a, b) => b.val - a.val).slice(0, 5);
        
    const topCustomers = Object.entries(customerStats)
        .map(([name, total]) => ({ name, total }))
        .sort((a, b) => b.total - a.total).slice(0, 5);
        
    document.getElementById('top-products-list').innerHTML = topProducts.map(p => `
        <tr><td>${p.name}</td><td>${p.qty}</td><td>₹${p.val.toFixed(2)}</td></tr>
    `).join('') || '<tr><td colspan="3">No data available yet</td></tr>';
    
    document.getElementById('top-customers-list').innerHTML = topCustomers.map(c => `
        <tr><td>${c.name}</td><td>₹${c.total.toFixed(2)}</td></tr>
    `).join('') || '<tr><td colspan="2">No data available yet</td></tr>';

    renderChart(invs);
}

function renderChart(invs) {
    const ctx = document.getElementById('salesChart');
    if(!ctx) return;
    
    const salesByDate = {};
    invs.forEach(inv => {
        if(!inv.date) return;
        salesByDate[inv.date] = (salesByDate[inv.date] || 0) + inv.grandTotal;
    });
    
    const sortedDates = Object.keys(salesByDate).sort();
    const data = sortedDates.map(d => salesByDate[d]);
    const labels = sortedDates.map(d => formatCustomDate(d).split(',')[0]); 
    
    if(salesChartInstance) salesChartInstance.destroy();
    
    salesChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels.length ? labels : ['No Data'],
            datasets: [{
                label: 'Daily Sales (₹)',
                data: data.length ? data : [0],
                backgroundColor: 'rgba(54, 162, 235, 0.5)',
                borderColor: 'rgba(54, 162, 235, 1)',
                borderWidth: 1
            }]
        },
        options: { responsive: true, scales: { y: { beginAtZero: true } } }
    });
}

async function loadReports() {
    const res = await getDocs(collection(db, "invoices"));
    const invs = res.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    document.getElementById('report-list').innerHTML = invs.map(inv => `
        <tr>
            <td>${inv.invoiceNumber}</td>
            <td>${formatCustomDate(inv.date)}</td>
            <td>${inv.customer.name}</td>
            <td>₹${inv.grandTotal.toFixed(2)}</td>
            <td>
                <button onclick='printInvoice(${JSON.stringify(inv).replace(/'/g, "&#39;")})'>Print</button>
                <button onclick="editInvoice('${inv.id}')">Edit</button>
                <button class="btn-del" onclick="deleteInvoice('${inv.id}', '${inv.invoiceNumber}')">Delete</button>
            </td>
        </tr>
    `).join('');
}

async function loadAuditLogs() {
    const res = await getDocs(collection(db, "audit_logs"));
    let logs = res.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    // Sort by newest first
    logs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    
    document.getElementById('audit-list').innerHTML = logs.map(l => `
        <tr>
            <td>${formatCustomDate(l.timestamp)} <span style="color:#888;">${new Date(l.timestamp).toLocaleTimeString()}</span></td>
            <td><strong>${l.user}</strong></td>
            <td><span style="background:#e0e7ff; color:#3730a3; padding:2px 8px; border-radius:12px; font-size:12px;">${l.action}</span></td>
            <td>${l.details}</td>
        </tr>
    `).join('');
}

// Expose functions globally for the HTML inline onclick="" handlers 
window.login = login;
window.logout = logout;
window.showSection = showSection;
window.addProduct = addProduct;
window.deleteProduct = deleteProduct;
window.saveCustomer = saveCustomer;
window.editCustomer = editCustomer;
window.saveOwner = saveOwner;
window.addToInvoice = addToInvoice;
window.renderInvoiceItems = renderInvoiceItems;
window.removeInvoiceItem = removeInvoiceItem;
window.saveInvoice = saveInvoice;
window.printInvoice = printInvoice;
window.editInvoice = editInvoice;
window.deleteInvoice = deleteInvoice;