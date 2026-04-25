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

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.get("/api/pets", (req, res) => {
  const store = loadStore();
  res.json(store.pets);
});

app.post("/api/pets", (req, res) => {
  const { name, species, breed, age, price } = req.body;
  if (!name || !species || !breed) {
    return res.status(400).json({ message: "name/species/breed 为必填项" });
  }

  const store = loadStore();
  const pet = {
    id: makeId("p"),
    name,
    species,
    breed,
    age: Number(age) || 0,
    price: Number(price) || 0,
    status: "available"
  };
  store.pets.push(pet);
  saveStore(store);
  res.status(201).json(pet);
});

app.patch("/api/pets/:id/status", (req, res) => {
  const store = loadStore();
  const pet = store.pets.find((item) => item.id === req.params.id);
  if (!pet) {
    return res.status(404).json({ message: "宠物不存在" });
  }

  const status = req.body.status;
  if (!["available", "sold"].includes(status)) {
    return res.status(400).json({ message: "状态只允许 available/sold" });
  }

  pet.status = status;
  saveStore(store);
  res.json(pet);
});

app.get("/api/customers", (req, res) => {
  const store = loadStore();
  res.json(store.customers);
});

app.post("/api/customers", (req, res) => {
  const { name, phone } = req.body;
  if (!name || !phone) {
    return res.status(400).json({ message: "name/phone 为必填项" });
  }

  const store = loadStore();
  const customer = { id: makeId("c"), name, phone };
  store.customers.push(customer);
  saveStore(store);
  res.status(201).json(customer);
});

app.get("/api/orders", (req, res) => {
  const store = loadStore();
  res.json(store.orders);
});

app.post("/api/orders", (req, res) => {
  const { petId, customerId } = req.body;
  const store = loadStore();

  const pet = store.pets.find((item) => item.id === petId);
  if (!pet) {
    return res.status(404).json({ message: "宠物不存在" });
  }
  if (pet.status === "sold") {
    return res.status(400).json({ message: "该宠物已售出" });
  }

  const customer = store.customers.find((item) => item.id === customerId);
  if (!customer) {
    return res.status(404).json({ message: "客户不存在" });
  }

  const order = {
    id: makeId("o"),
    petId: pet.id,
    petName: pet.name,
    customerId: customer.id,
    customerName: customer.name,
    amount: pet.price,
    createdAt: new Date().toISOString()
  };

  store.orders.push(order);
  pet.status = "sold";
  saveStore(store);
  res.status(201).json(order);
});

app.get("/api/dashboard", (req, res) => {
  const store = loadStore();
  const totalPets = store.pets.length;
  const availablePets = store.pets.filter((item) => item.status === "available").length;
  const soldPets = store.pets.filter((item) => item.status === "sold").length;
  const totalRevenue = store.orders.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  res.json({
    totalPets,
    availablePets,
    soldPets,
    totalCustomers: store.customers.length,
    totalOrders: store.orders.length,
    totalRevenue
  });
});

app.listen(PORT, () => {
  console.log(`Pet shop app running at http://localhost:${PORT}`);
});
