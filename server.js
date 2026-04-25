const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "data", "store.json");

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function loadStore() {
  const raw = fs.readFileSync(DATA_FILE, "utf-8");
  return JSON.parse(raw);
}

function saveStore(store) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), "utf-8");
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

function applySearch(items, search, fields) {
  if (!search) return items;
  const searchLower = search.toLowerCase();
  return items.filter(item => 
    fields.some(field => {
      const value = item[field];
      return value && String(value).toLowerCase().includes(searchLower);
    })
  );
}

function applyFilter(items, filters) {
  let result = [...items];
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "") {
      if (key.endsWith("_min")) {
        const field = key.replace("_min", "");
        result = result.filter(item => Number(item[field]) >= Number(value));
      } else if (key.endsWith("_max")) {
        const field = key.replace("_max", "");
        result = result.filter(item => Number(item[field]) <= Number(value));
      } else {
        result = result.filter(item => item[key] === value);
      }
    }
  }
  return result;
}

function applySort(items, sortBy, sortOrder = "asc") {
  if (!sortBy) return items;
  return [...items].sort((a, b) => {
    const aVal = a[sortBy];
    const bVal = b[sortBy];
    let comparison = 0;
    if (typeof aVal === "number" && typeof bVal === "number") {
      comparison = aVal - bVal;
    } else {
      comparison = String(aVal).localeCompare(String(bVal), "zh-CN");
    }
    return sortOrder === "desc" ? -comparison : comparison;
  });
}

function applyPagination(items, page, pageSize) {
  if (!page || !pageSize) return { data: items, total: items.length, page: 1, pageSize: items.length || 10 };
  const pageNum = Number(page);
  const size = Number(pageSize);
  const start = (pageNum - 1) * size;
  const end = start + size;
  return {
    data: items.slice(start, end),
    total: items.length,
    page: pageNum,
    pageSize: size,
    totalPages: Math.ceil(items.length / size)
  };
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

// 宠物管理
app.get("/api/pets", (req, res) => {
  const { search, status, isOnShelf, species, breed, price_min, price_max, age_min, age_max, sortBy, sortOrder, page, pageSize } = req.query;
  let pets = loadStore().pets;
  
  pets = applySearch(pets, search, ["name", "species", "breed", "description"]);
  pets = applyFilter(pets, { status, isOnShelf: isOnShelf !== undefined ? isOnShelf === "true" : undefined, species, breed, price_min, price_max, age_min, age_max });
  pets = applySort(pets, sortBy, sortOrder);
  const result = applyPagination(pets, page, pageSize);
  res.json(result);
});

app.get("/api/pets/:id", (req, res) => {
  const store = loadStore();
  const pet = store.pets.find(item => item.id === req.params.id);
  if (!pet) {
    return res.status(404).json({ message: "宠物不存在" });
  }
  res.json(pet);
});

app.post("/api/pets", (req, res) => {
  const { name, species, breed, age, price, costPrice, stock, stockWarning, description, isOnShelf } = req.body;
  if (!name || !species || !breed) {
    return res.status(400).json({ message: "name/species/breed 为必填项" });
  }

  const store = loadStore();
  const now = new Date().toISOString();
  const pet = {
    id: makeId("p"),
    name,
    species,
    breed,
    age: Number(age) || 0,
    price: Number(price) || 0,
    costPrice: Number(costPrice) || 0,
    stock: Number(stock) || 1,
    stockWarning: Number(stockWarning) || store.settings.defaultStockWarning,
    isOnShelf: isOnShelf !== undefined ? isOnShelf : true,
    status: "available",
    description: description || "",
    createdAt: now,
    updatedAt: now
  };
  store.pets.push(pet);
  saveStore(store);
  res.status(201).json(pet);
});

app.put("/api/pets/:id", (req, res) => {
  const store = loadStore();
  const index = store.pets.findIndex(item => item.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ message: "宠物不存在" });
  }

  const { name, species, breed, age, price, costPrice, stock, stockWarning, description, isOnShelf, status } = req.body;
  const pet = store.pets[index];
  
  if (name !== undefined) pet.name = name;
  if (species !== undefined) pet.species = species;
  if (breed !== undefined) pet.breed = breed;
  if (age !== undefined) pet.age = Number(age);
  if (price !== undefined) pet.price = Number(price);
  if (costPrice !== undefined) pet.costPrice = Number(costPrice);
  if (stock !== undefined) pet.stock = Number(stock);
  if (stockWarning !== undefined) pet.stockWarning = Number(stockWarning);
  if (description !== undefined) pet.description = description;
  if (isOnShelf !== undefined) pet.isOnShelf = isOnShelf;
  if (status !== undefined) pet.status = status;
  pet.updatedAt = new Date().toISOString();

  saveStore(store);
  res.json(pet);
});

app.delete("/api/pets/:id", (req, res) => {
  const store = loadStore();
  const index = store.pets.findIndex(item => item.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ message: "宠物不存在" });
  }

  const relatedOrders = store.orders.filter(o => o.petId === req.params.id);
  if (relatedOrders.length > 0) {
    return res.status(400).json({ message: "该宠物有关联订单，无法删除" });
  }

  const deleted = store.pets.splice(index, 1)[0];
  saveStore(store);
  res.json({ deleted: true, pet: deleted });
});

app.patch("/api/pets/:id/status", (req, res) => {
  const store = loadStore();
  const pet = store.pets.find(item => item.id === req.params.id);
  if (!pet) {
    return res.status(404).json({ message: "宠物不存在" });
  }

  const status = req.body.status;
  if (!["available", "sold", "reserved"].includes(status)) {
    return res.status(400).json({ message: "状态只允许 available/sold/reserved" });
  }

  pet.status = status;
  pet.updatedAt = new Date().toISOString();
  saveStore(store);
  res.json(pet);
});

app.patch("/api/pets/:id/shelf", (req, res) => {
  const store = loadStore();
  const pet = store.pets.find(item => item.id === req.params.id);
  if (!pet) {
    return res.status(404).json({ message: "宠物不存在" });
  }

  const isOnShelf = req.body.isOnShelf;
  if (typeof isOnShelf !== "boolean") {
    return res.status(400).json({ message: "isOnShelf 必须是布尔值" });
  }

  pet.isOnShelf = isOnShelf;
  pet.updatedAt = new Date().toISOString();
  saveStore(store);
  res.json(pet);
});

// 客户管理
app.get("/api/customers", (req, res) => {
  const { search, sortBy, sortOrder, page, pageSize } = req.query;
  let customers = loadStore().customers;
  
  customers = applySearch(customers, search, ["name", "phone", "email", "address", "notes"]);
  customers = applySort(customers, sortBy, sortOrder);
  const result = applyPagination(customers, page, pageSize);
  res.json(result);
});

app.get("/api/customers/:id", (req, res) => {
  const store = loadStore();
  const customer = store.customers.find(item => item.id === req.params.id);
  if (!customer) {
    return res.status(404).json({ message: "客户不存在" });
  }
  const customerOrders = store.orders.filter(o => o.customerId === customer.id);
  res.json({ ...customer, orders: customerOrders });
});

app.post("/api/customers", (req, res) => {
  const { name, phone, email, address, notes } = req.body;
  if (!name || !phone) {
    return res.status(400).json({ message: "name/phone 为必填项" });
  }

  const store = loadStore();
  const now = new Date().toISOString();
  const customer = {
    id: makeId("c"),
    name,
    phone,
    email: email || "",
    address: address || "",
    notes: notes || "",
    totalOrders: 0,
    totalSpent: 0,
    createdAt: now,
    updatedAt: now
  };
  store.customers.push(customer);
  saveStore(store);
  res.status(201).json(customer);
});

app.put("/api/customers/:id", (req, res) => {
  const store = loadStore();
  const index = store.customers.findIndex(item => item.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ message: "客户不存在" });
  }

  const { name, phone, email, address, notes } = req.body;
  const customer = store.customers[index];
  
  if (name !== undefined) customer.name = name;
  if (phone !== undefined) customer.phone = phone;
  if (email !== undefined) customer.email = email;
  if (address !== undefined) customer.address = address;
  if (notes !== undefined) customer.notes = notes;
  customer.updatedAt = new Date().toISOString();

  saveStore(store);
  res.json(customer);
});

app.delete("/api/customers/:id", (req, res) => {
  const store = loadStore();
  const index = store.customers.findIndex(item => item.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ message: "客户不存在" });
  }

  const relatedOrders = store.orders.filter(o => o.customerId === req.params.id);
  if (relatedOrders.length > 0) {
    return res.status(400).json({ message: "该客户有关联订单，无法删除" });
  }

  const deleted = store.customers.splice(index, 1)[0];
  saveStore(store);
  res.json({ deleted: true, customer: deleted });
});

// 订单管理
app.get("/api/orders", (req, res) => {
  const { search, status, paymentMethod, petId, customerId, amount_min, amount_max, date_from, date_to, sortBy, sortOrder, page, pageSize } = req.query;
  let orders = loadStore().orders;
  
  orders = applySearch(orders, search, ["id", "petName", "customerName", "notes"]);
  orders = applyFilter(orders, { status, paymentMethod, petId, customerId, amount_min, amount_max });
  
  if (date_from) {
    orders = orders.filter(o => new Date(o.createdAt) >= new Date(date_from));
  }
  if (date_to) {
    orders = orders.filter(o => new Date(o.createdAt) <= new Date(date_to + "T23:59:59"));
  }
  
  orders = applySort(orders, sortBy || "createdAt", sortOrder || "desc");
  const result = applyPagination(orders, page, pageSize);
  res.json(result);
});

app.get("/api/orders/:id", (req, res) => {
  const store = loadStore();
  const order = store.orders.find(item => item.id === req.params.id);
  if (!order) {
    return res.status(404).json({ message: "订单不存在" });
  }
  const pet = store.pets.find(p => p.id === order.petId);
  const customer = store.customers.find(c => c.id === order.customerId);
  res.json({ ...order, pet, customer });
});

app.post("/api/orders", (req, res) => {
  const { petId, customerId, deposit, discount, discountType, paymentMethod, notes } = req.body;
  const store = loadStore();

  const pet = store.pets.find(item => item.id === petId);
  if (!pet) {
    return res.status(404).json({ message: "宠物不存在" });
  }
  if (pet.status === "sold") {
    return res.status(400).json({ message: "该宠物已售出" });
  }
  if (!pet.isOnShelf) {
    return res.status(400).json({ message: "该宠物已下架" });
  }
  if (pet.stock <= 0) {
    return res.status(400).json({ message: "该宠物库存不足" });
  }

  const customer = store.customers.find(item => item.id === customerId);
  if (!customer) {
    return res.status(404).json({ message: "客户不存在" });
  }

  const now = new Date().toISOString();
  const baseAmount = pet.price;
  let discountAmount = 0;
  
  if (discount) {
    if (discountType === "percent") {
      discountAmount = baseAmount * (Number(discount) / 100);
    } else {
      discountAmount = Number(discount);
    }
    discountAmount = Math.min(discountAmount, baseAmount);
  }

  const finalAmount = baseAmount - discountAmount;
  const depositAmount = deposit ? Number(deposit) : 0;
  const balanceAmount = finalAmount - depositAmount;

  const order = {
    id: makeId("o"),
    petId: pet.id,
    petName: pet.name,
    customerId: customer.id,
    customerName: customer.name,
    baseAmount: baseAmount,
    discountAmount: discountAmount,
    discount: discount || 0,
    discountType: discountType || "amount",
    deposit: depositAmount,
    balance: balanceAmount,
    amount: finalAmount,
    paidAmount: depositAmount,
    status: depositAmount > 0 ? "deposit" : "pending",
    paymentMethod: paymentMethod || "cash",
    notes: notes || "",
    afterSales: [],
    createdAt: now,
    updatedAt: now,
    paidAt: depositAmount > 0 ? now : null,
    deliveredAt: null,
    cancelledAt: null,
    refundedAt: null
  };

  store.orders.push(order);
  pet.stock -= 1;
  if (pet.stock <= 0) {
    pet.status = "sold";
  }
  pet.updatedAt = now;

  customer.totalOrders += 1;
  customer.totalSpent += depositAmount;
  customer.updatedAt = now;

  saveStore(store);
  res.status(201).json(order);
});

app.post("/api/orders/:id/pay", (req, res) => {
  const store = loadStore();
  const order = store.orders.find(item => item.id === req.params.id);
  if (!order) {
    return res.status(404).json({ message: "订单不存在" });
  }

  const { amount, paymentMethod } = req.body;
  const payAmount = amount ? Number(amount) : order.balance;
  
  if (order.status === "cancelled" || order.status === "refunded") {
    return res.status(400).json({ message: "订单已取消或退款，无法支付" });
  }
  if (order.status === "completed") {
    return res.status(400).json({ message: "订单已完成支付" });
  }
  if (payAmount <= 0) {
    return res.status(400).json({ message: "支付金额必须大于0" });
  }
  if (payAmount > order.balance) {
    return res.status(400).json({ message: `支付金额不能超过尾款 ¥${order.balance.toFixed(2)}` });
  }

  const now = new Date().toISOString();
  order.paidAmount += payAmount;
  order.balance = order.amount - order.paidAmount;
  
  if (paymentMethod) {
    order.paymentMethod = paymentMethod;
  }

  if (order.paidAmount >= order.amount) {
    order.status = "completed";
    order.deliveredAt = now;
  } else if (order.paidAmount > 0) {
    order.status = "deposit";
  }
  
  if (!order.paidAt) {
    order.paidAt = now;
  }
  order.updatedAt = now;

  const customer = store.customers.find(c => c.id === order.customerId);
  if (customer) {
    customer.totalSpent += payAmount;
    customer.updatedAt = now;
  }

  saveStore(store);
  res.json(order);
});

app.post("/api/orders/:id/cancel", (req, res) => {
  const store = loadStore();
  const order = store.orders.find(item => item.id === req.params.id);
  if (!order) {
    return res.status(404).json({ message: "订单不存在" });
  }

  if (order.status === "cancelled" || order.status === "refunded") {
    return res.status(400).json({ message: "订单已取消或退款" });
  }
  if (order.status === "completed") {
    return res.status(400).json({ message: "订单已完成，请使用退款功能" });
  }

  const now = new Date().toISOString();
  order.status = "cancelled";
  order.cancelledAt = now;
  order.updatedAt = now;

  const pet = store.pets.find(p => p.id === order.petId);
  if (pet) {
    pet.stock += 1;
    if (pet.stock > 0 && pet.isOnShelf) {
      pet.status = "available";
    }
    pet.updatedAt = now;
  }

  const customer = store.customers.find(c => c.id === order.customerId);
  if (customer) {
    customer.totalSpent -= order.paidAmount;
    customer.updatedAt = now;
  }

  saveStore(store);
  res.json(order);
});

app.post("/api/orders/:id/refund", (req, res) => {
  const store = loadStore();
  const order = store.orders.find(item => item.id === req.params.id);
  if (!order) {
    return res.status(404).json({ message: "订单不存在" });
  }

  const { amount, reason } = req.body;
  const refundAmount = amount ? Number(amount) : order.paidAmount;

  if (order.status === "cancelled" || order.status === "refunded") {
    return res.status(400).json({ message: "订单已取消或退款" });
  }
  if (refundAmount > order.paidAmount) {
    return res.status(400).json({ message: "退款金额不能超过已支付金额" });
  }

  const now = new Date().toISOString();
  
  // 保存退款前的状态，用于判断是否需要回滚库存
  const statusBeforeRefund = order.status;
  const paidAmountBeforeRefund = order.paidAmount;
  
  const afterSale = {
    id: makeId("as"),
    type: "refund",
    amount: refundAmount,
    reason: reason || "",
    notes: req.body.notes || "",
    createdAt: now
  };
  order.afterSales.push(afterSale);

  order.paidAmount -= refundAmount;
  order.refundedAt = now;
  order.updatedAt = now;
  if (order.paidAmount <= 0) {
    order.status = "refunded";
  }

  const pet = store.pets.find(p => p.id === order.petId);
  // 只有当订单原本是已完成状态，且退款后支付金额为0（全额退款）时才回滚库存
  // 部分退款不回滚库存
  if (pet && statusBeforeRefund === "completed" && order.paidAmount <= 0) {
    pet.stock += 1;
    if (pet.stock > 0 && pet.isOnShelf) {
      pet.status = "available";
    }
    pet.updatedAt = now;
  }

  const customer = store.customers.find(c => c.id === order.customerId);
  if (customer) {
    customer.totalSpent -= refundAmount;
    customer.updatedAt = now;
  }

  saveStore(store);
  res.json({ order, afterSale });
});

app.post("/api/orders/:id/aftersale", (req, res) => {
  const store = loadStore();
  const order = store.orders.find(item => item.id === req.params.id);
  if (!order) {
    return res.status(404).json({ message: "订单不存在" });
  }

  const { type, amount, reason, notes } = req.body;
  if (!type) {
    return res.status(400).json({ message: "type 为必填项" });
  }

  const afterSale = {
    id: makeId("as"),
    type,
    amount: amount ? Number(amount) : 0,
    reason: reason || "",
    notes: notes || "",
    createdAt: new Date().toISOString()
  };
  order.afterSales.push(afterSale);
  order.updatedAt = new Date().toISOString();

  saveStore(store);
  res.json(afterSale);
});

// 采购管理
app.get("/api/purchases", (req, res) => {
  const { search, petId, sortBy, sortOrder, page, pageSize } = req.query;
  let purchases = loadStore().purchaseRecords;
  
  purchases = applySearch(purchases, search, ["id", "petName", "supplier", "notes"]);
  if (petId) {
    purchases = purchases.filter(p => p.petId === petId);
  }
  purchases = applySort(purchases, sortBy || "createdAt", sortOrder || "desc");
  const result = applyPagination(purchases, page, pageSize);
  res.json(result);
});

app.post("/api/purchases", (req, res) => {
  const { petId, petName, quantity, costPrice, supplier, notes } = req.body;
  if (!petId || !quantity || !costPrice) {
    return res.status(400).json({ message: "petId/quantity/costPrice 为必填项" });
  }

  const store = loadStore();
  const now = new Date().toISOString();
  
  let pet = store.pets.find(p => p.id === petId);
  if (pet) {
    pet.stock += Number(quantity);
    pet.updatedAt = now;
  }

  const purchase = {
    id: makeId("pur"),
    petId,
    petName: petName || (pet ? pet.name : ""),
    quantity: Number(quantity),
    costPrice: Number(costPrice),
    totalCost: Number(quantity) * Number(costPrice),
    supplier: supplier || "",
    notes: notes || "",
    createdAt: now
  };
  store.purchaseRecords.push(purchase);

  saveStore(store);
  res.status(201).json(purchase);
});

// 库存预警
app.get("/api/stock/warnings", (req, res) => {
  const store = loadStore();
  const warnings = store.pets.filter(pet => 
    pet.isOnShelf && pet.stock <= pet.stockWarning
  );
  res.json(warnings);
});

// 统计报表
app.get("/api/stats", (req, res) => {
  const store = loadStore();
  const { date_from, date_to } = req.query;
  
  let orders = [...store.orders];
  if (date_from) {
    orders = orders.filter(o => new Date(o.createdAt) >= new Date(date_from));
  }
  if (date_to) {
    orders = orders.filter(o => new Date(o.createdAt) <= new Date(date_to + "T23:59:59"));
  }

  const totalRevenue = orders.reduce((sum, o) => sum + (o.paidAmount || 0), 0);
  const totalDiscount = orders.reduce((sum, o) => sum + (o.discountAmount || 0), 0);
  const completedOrders = orders.filter(o => o.status === "completed").length;
  const cancelledOrders = orders.filter(o => o.status === "cancelled" || o.status === "refunded").length;
  
  let totalCost = 0;
  let totalGrossProfit = 0;
  
  for (const order of orders) {
    if (order.status === "completed" || order.status === "deposit") {
      const pet = store.pets.find(p => p.id === order.petId);
      if (pet) {
        totalCost += pet.costPrice;
        totalGrossProfit += (order.paidAmount - pet.costPrice);
      }
    }
  }

  const grossProfitMargin = totalRevenue > 0 ? (totalGrossProfit / totalRevenue * 100).toFixed(2) : 0;

  const petStats = store.pets.reduce((acc, pet) => {
    if (!acc[pet.species]) {
      acc[pet.species] = { count: 0, stock: 0, totalValue: 0 };
    }
    acc[pet.species].count += 1;
    acc[pet.species].stock += pet.stock;
    acc[pet.species].totalValue += pet.stock * pet.price;
    return acc;
  }, {});

  res.json({
    summary: {
      totalPets: store.pets.length,
      availablePets: store.pets.filter(p => p.status === "available" && p.isOnShelf).length,
      soldPets: store.pets.filter(p => p.status === "sold").length,
      totalCustomers: store.customers.length,
      totalOrders: store.orders.length,
      totalRevenue,
      totalCost,
      totalGrossProfit,
      totalDiscount,
      grossProfitMargin: Number(grossProfitMargin),
      completedOrders,
      cancelledOrders
    },
    bySpecies: petStats
  });
});

// 仪表盘
app.get("/api/dashboard", (req, res) => {
  const store = loadStore();
  const totalPets = store.pets.length;
  const availablePets = store.pets.filter(item => item.status === "available" && item.isOnShelf).length;
  const soldPets = store.pets.filter(item => item.status === "sold").length;
  const totalRevenue = store.orders.reduce((sum, item) => sum + Number(item.paidAmount || 0), 0);
  const lowStockPets = store.pets.filter(p => p.isOnShelf && p.stock <= p.stockWarning).length;
  const pendingOrders = store.orders.filter(o => o.status === "pending" || o.status === "deposit").length;

  res.json({
    totalPets,
    availablePets,
    soldPets,
    lowStockPets,
    pendingOrders,
    totalCustomers: store.customers.length,
    totalOrders: store.orders.length,
    totalRevenue
  });
});

app.listen(PORT, () => {
  console.log(`Pet shop app running at http://localhost:${PORT}`);
});
