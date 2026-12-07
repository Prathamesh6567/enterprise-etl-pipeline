# Reliable ETL Pipelines for Enterprise Analytics
*A Data Science & Big Data Analytics Project: Automated, Consistent, and Scalable Data Warehousing*

[![Node.js](https://img.shields.io/badge/Node.js-v24-green.svg)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/SQLite-OLAP%20Warehouse-blue.svg)](https://sqlite.org/)
[![Architecture](https://img.shields.io/badge/Architecture-Kimball%20Star%20Schema-purple.svg)](#)
[![Status](https://img.shields.io/badge/Build-Passing-brightgreen.svg)](#)

---

## 📌 Project Overview
As enterprises scale, analytics and BI reporting are only as reliable as the data pipeline feeding them. This repository provides an automated, self-healing, high-performance ETL pipeline and Kimball Star Schema Data Warehouse that directly solves the 5 recurring failure modes of enterprise data engineering:
1. **Inconsistent Data** -> Source-level contract assertions & validation rules.
2. **Slow Processing** -> Multi-core parallel Worker Threads (>200,000 rec/sec).
3. **Schema Mismatches** -> Automated Schema Drift detection, alert generation & safe evolution.
4. **Manual Processes** -> Hands-free automated interval/cron scheduling.
5. **Lack of Automation & Recovery** -> Dead Letter Queue (DLQ) quarantine, exponential backoff, and circuit breaker.

Includes a **live web monitoring and BI analytics dashboard** (`http://127.0.0.1:3000`) with real-time health telemetry, Chart.js visualizations, and an interactive DLQ record inspector.

---

## 🗂️ Project Structure
```
enterprise-etl-pipeline/
├── GUIDANCE.md                       # Comprehensive Guide & Presentation Viva manual
├── README.md                         # Project Overview and Quickstart
├── package.json                      # Scripts & Project configuration
├── data/
│   ├── raw/                          # Ingested datasets (customers, products, orders)
│   ├── sample_drift/                 # Schema drift sample batches
│   ├── warehouse/                    # Enterprise Star Schema SQLite Data Warehouse
│   └── quarantine/                   # Dead Letter Queue (DLQ) records (dlq_records.jsonl)
├── src/
│   ├── config.js                     # Global configuration & thresholds
│   ├── extractors/                   # Multi-source extractors (CRM, Products, Orders)
│   ├── validators/                   # Schema contracts, quality rules, and DLQ
│   ├── transformers/                 # Dimension enrichers & parallel worker engine
│   ├── loaders/                      # Star schema DDL & Idempotent upsert loader
│   ├── orchestration/                # Pipeline runner, cron scheduler, self-healing
│   ├── monitoring/                   # Structured logger, alert manager, metrics collector
│   └── dashboard/                    # Real-time Web UI & REST API server
│       ├── server.js
│       └── public/ (index.html, styles.css, app.js)
├── python_version/                   # Standalone Python 3 implementation
│   ├── warehouse.py
│   ├── etl_pipeline.py
│   └── README.md
├── scripts/
│   ├── generateData.js               # Creates enterprise synthetic datasets
│   ├── runPipeline.js                # Command-line pipeline execution
│   └── startDashboard.js             # Starts the Live Monitoring Web UI
└── tests/
    ├── pipeline.test.js              # Unit tests for extract, validate, and idempotence
    ├── schemaDrift.test.js           # Tests for schema drift detection and DLQ
    └── performance.test.js           # Parallel processing throughput benchmark
```

---

## ⚡ Quickstart Guide

### 1. Generate Synthetic Data
```powershell
node scripts/generateData.js
```

### 2. Execute the Pipeline
```powershell
node scripts/runPipeline.js
```

### 3. Run Automated Tests
```powershell
npm test
node tests/schemaDrift.test.js
node tests/performance.test.js
```

### 4. Launch Live Web Monitoring Dashboard
```powershell
node scripts/startDashboard.js
```
Open your browser at **`http://127.0.0.1:3000`**.

---

## 🏛️ Dimensional Model (Star Schema)
- **`dim_customers`**: Master customer records, country codes, loyalty points, and tiers.
- **`dim_products`**: Product catalog, categories, unit prices, and pricing tiers.
- **`dim_date`**: Conformed calendar dimension (year, quarter, month, day, is_weekend).
- **`fact_orders`**: Grain: 1 row per order. Foreign keys to dimensions and financial measures (`quantity`, `unit_price`, `gross_amount`, `discount_amount`, `net_revenue`).
- **`mart_daily_revenue`**: Aggregate mart refreshed on every pipeline run for instant BI queries.

---

## 📖 Complete Guidance Manual
For in-depth architectural explanations, viva interview Q&A, and a step-by-step presentation script, please read [`GUIDANCE.md`](GUIDANCE.md).
