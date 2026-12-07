# Enterprise ETL Pipeline - Python Implementation

This directory contains the standalone Python implementation of the project described in the presentation slides:
`DATA WAREHOUSING & ETL: Reliable ETL Pipelines for Enterprise Analytics`.

## Prerequisites
- Python 3.8+ (Uses standard library: `sqlite3`, `json`, `re`, `uuid`, `time`, `datetime`).
- No external pip dependencies required.

## Files
- `warehouse.py`: Creates the Star Schema Data Warehouse (`dim_customers`, `dim_products`, `dim_date`, `fact_orders`, `mart_daily_revenue`).
- `etl_pipeline.py`: Orchestrates multi-source extraction, source validation, schema drift handling, Dead Letter Queue (DLQ) quarantine, idempotent upsert loading, and data mart aggregation.

## How to Run
```bash
# 1. Initialize the Star Schema
python warehouse.py

# 2. Execute the ETL Pipeline
python etl_pipeline.py
```

The database will be created at `../data/warehouse/python_enterprise_dw.sqlite`, and quarantined bad records will be saved to `../data/quarantine/python_dlq.jsonl`.
