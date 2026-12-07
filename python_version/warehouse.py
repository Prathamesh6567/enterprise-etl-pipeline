"""
Enterprise Data Warehouse Star Schema (Python Implementation)
Implements Dimensional Modeling: dim_customers, dim_products, dim_date, fact_orders, mart_daily_revenue.
"""
import sqlite3
import os

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "warehouse", "python_enterprise_dw.sqlite")

def get_connection():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def init_warehouse():
    conn = get_connection()
    with conn:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS dim_customers (
            customer_key INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            country TEXT NOT NULL,
            tier TEXT DEFAULT 'Standard',
            loyalty_points INTEGER DEFAULT 0,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS dim_products (
            product_key INTEGER PRIMARY KEY AUTOINCREMENT,
            product_id TEXT NOT NULL UNIQUE,
            product_name TEXT NOT NULL,
            category TEXT NOT NULL,
            unit_price REAL NOT NULL,
            price_tier TEXT NOT NULL,
            stock_quantity INTEGER DEFAULT 0,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS dim_date (
            date_key INTEGER PRIMARY KEY,
            full_date TEXT NOT NULL UNIQUE,
            year INTEGER NOT NULL,
            quarter INTEGER NOT NULL,
            month INTEGER NOT NULL,
            month_name TEXT NOT NULL,
            day INTEGER NOT NULL,
            day_of_week TEXT NOT NULL,
            is_weekend INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS fact_orders (
            order_id TEXT PRIMARY KEY,
            customer_key INTEGER NOT NULL,
            product_key INTEGER NOT NULL,
            date_key INTEGER NOT NULL,
            quantity INTEGER NOT NULL,
            unit_price REAL NOT NULL,
            discount_pct REAL DEFAULT 0.0,
            gross_amount REAL NOT NULL,
            discount_amount REAL NOT NULL,
            net_revenue REAL NOT NULL,
            payment_method TEXT DEFAULT 'Credit Card',
            etl_batch_id TEXT NOT NULL,
            loaded_at TEXT NOT NULL,
            FOREIGN KEY (customer_key) REFERENCES dim_customers(customer_key),
            FOREIGN KEY (product_key) REFERENCES dim_products(product_key),
            FOREIGN KEY (date_key) REFERENCES dim_date(date_key)
        );

        CREATE TABLE IF NOT EXISTS mart_daily_revenue (
            date_key INTEGER PRIMARY KEY,
            full_date TEXT NOT NULL,
            total_orders INTEGER NOT NULL,
            total_units_sold INTEGER NOT NULL,
            gross_revenue REAL NOT NULL,
            total_discounts REAL NOT NULL,
            net_revenue REAL NOT NULL,
            refreshed_at TEXT NOT NULL
        );
        """)
    conn.close()
    print("✓ Python Enterprise Data Warehouse initialized.")

if __name__ == "__main__":
    init_warehouse()
