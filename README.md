# 宠物店管理系统（Node.js + Vue）

一个小体量的宠物店管理系统，不使用数据库，数据存放在本地 `data/store.json`。

## 技术栈

- 后端：Node.js + Express
- 前端：Vue 3（CDN 方式，无需前端构建）
- 存储：JSON 文件（非数据库）

## 功能

- 宠物管理：新增宠物、查看状态（在售/已售）
- 客户管理：新增客户、查看客户列表
- 订单管理：创建订单（卖出宠物）、查看订单列表
- 仪表盘：宠物数量、在售数量、总营收

## 启动方式

```bash
npm install
npm start
```

浏览器打开：`http://localhost:3000`

## 目录结构

```text
.
├─ data/
│  └─ store.json
├─ public/
│  └─ index.html
├─ server.js
└─ package.json
```
