"""
Reliable ETL Pipeline for Enterprise Analytics (Python Implementation)
Features: Source Validation, Schema Drift Handling, Dead Letter Queue (DLQ),
          Star Schema Modeling, Idempotent Loading, and Data Mart Aggregation.
"""
import json
import os
import re
import sqlite3
import time
import uuid
from datetime import datetime

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RAW_DIR = os.path.join(ROOT_DIR, "data", "raw")
DLQ_PATH = os.path.join(ROOT_DIR, "data", "quarantine", "python_dlq.jsonl")
DB_PATH = os.path.join(ROOT_DIR, "data", "warehouse", "python_enterprise_dw.sqlite")

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
DATE_REGEX = re.compile(r"^\d{4}-\d{2}-\d{2}")

class PythonETLPipeline:
    def __init__(self):
        self.run_id = str(uuid.uuid4())
        self.quarantined_count = 0
        os.makedirs(os.path.dirname(DLQ_PATH), exist_ok=True)
        os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)

    def log(self, level, msg):
        now = datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
        print(f"[{now}] [{level}] [ETL-Py] {msg}")

    def quarantine(self, source, record, rule, reason):
        self.quarantined_count += 1
        entry = {
            "dlq_id": f"DLQ-PY-{int(time.time()*1000)}",
            "run_id": self.run_id,
            "timestamp": datetime.utcnow().isoformat(),
            "source": source,
            "rule": rule,
            "reason": reason,
            "record": record
        }
        with open(DLQ_PATH, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry) + "\n")
        self.log("WARN", f"Quarantined record from {source}: {reason} [{rule}]")

    def extract(self, filename):
        path = os.path.join(RAW_DIR, filename)
        if not os.path.exists(path):
            self.log("WARN", f"File not found: {path}")
            return []
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)

    def validate_customer(self, c):
        if not c.get("customer_id") or not isinstance(c["customer_id"], str):
            self.quarantine("customers", c, "CUSTOMER_ID_MISSING", "Missing customer_id")
            return False
        if not c.get("name") or len(str(c["name"]).strip()) < 2:
            self.quarantine("customers", c, "NAME_INVALID", "Customer name too short")
            return False
        if not c.get("email") or not EMAIL_REGEX.match(str(c["email"])):
            self.quarantine("customers", c, "EMAIL_INVALID", f"Malformed email: {c.get('email')}")
            return False
        if c.get("loyalty_points") is not None and int(c.get("loyalty_points", 0)) < 0:
            self.quarantine("customers", c, "POINTS_NEGATIVE", "Negative loyalty points")
            return False
        return True

    def validate_product(self, p):
        if not p.get("product_id") or not p.get("product_name"):
            self.quarantine("products", p, "PRODUCT_FIELDS_MISSING", "Missing id or name")
            return False
        try:
            price = float(p.get("unit_price", 0))
            if price <= 0:
                self.quarantine("products", p, "PRICE_NON_POSITIVE", f"Price must be > 0: {price}")
                return False
        except ValueError:
            self.quarantine("products", p, "PRICE_TYPE_ERROR", "Price is not a valid number")
            return False
        return True

    def validate_order(self, o):
        required = ["order_id", "customer_id", "product_id", "order_date", "quantity", "unit_price"]
        for req in required:
            if not o.get(req):
                self.quarantine("orders", o, "MISSING_REQUIRED", f"Missing field: {req}")
                return False

        if not DATE_REGEX.match(str(o.get("order_date"))):
            self.quarantine("orders", o, "DATE_FORMAT_INVALID", f"Invalid date: {o.get('order_date')}")
            return False

        try:
            qty = int(o["quantity"])
            if qty <= 0:
                self.quarantine("orders", o, "QUANTITY_INVALID", f"Quantity must be positive: {qty}")
                return False
            price = float(o["unit_price"])
            if price <= 0:
                self.quarantine("orders", o, "PRICE_INVALID", f"Price must be positive: {price}")
                return False
            disc = float(o.get("discount", 0))
            if disc < 0 or disc > 1.0:
                self.quarantine("orders", o, "DISCOUNT_RANGE_INVALID", f"Discount out of range: {disc}")
                return False
        except (ValueError, TypeError) as e:
            self.quarantine("orders", o, "NUMERIC_CONVERSION_ERROR", str(e))
            return False

        return True

    def check_schema_drift(self, sample_order):
        expected_keys = {"order_id", "customer_id", "product_id", "order_date", "quantity", "unit_price", "discount", "payment_method"}
        actual_keys = set(sample_order.keys())
        drift_keys = actual_keys - expected_keys
        if drift_keys:
            self.log("WARN", f"Upstream Schema Drift detected! New columns: {drift_keys}. Applying safe evolution policy.")
            return True
        return False

    def run(self):
        start_time = time.time()
        self.log("INFO", f"=== Starting Python Enterprise ETL Run [{self.run_id}] ===")

        # 1. EXTRACT
        raw_cust = self.extract("customers.json")
        raw_prod = self.extract("products.json")
        raw_orders = self.extract("orders.json")
        total_extracted = len(raw_cust) + len(raw_prod) + len(raw_orders)
        self.log("INFO", f"Extracted {total_extracted} records across CRM, Products, Orders.")

        # 2. VALIDATE & DLQ
        valid_cust = [c for c in raw_cust if self.validate_customer(c)]
        valid_prod = [p for p in raw_prod if self.validate_product(p)]

        if raw_orders:
            self.check_schema_drift(raw_orders[0])

        valid_orders = [o for o in raw_orders if self.validate_order(o)]
        self.log("INFO", f"Validation completed: {len(valid_cust)} cust, {len(valid_prod)} prod, {len(valid_orders)} orders. Quarantined: {self.quarantined_count}")

        # 3. TRANSFORM
        # Date Dimension
        unique_dates = set(o["order_date"] for o in valid_orders)
        dim_dates = []
        for d_str in unique_dates:
            dt = datetime.strptime(d_str, "%Y-%m-%d")
            d_key = int(dt.strftime("%Y%m%d"))
            dim_dates.append((
                d_key, d_str, dt.year, (dt.month - 1) // 3 + 1, dt.month,
                dt.strftime("%B"), dt.day, dt.strftime("%A"), 1 if dt.weekday() >= 5 else 0
            ))

        # Transformed Orders (Measures Calculation)
        transformed_orders = []
        for o in valid_orders:
            qty = int(o["quantity"])
            price = float(o["unit_price"])
            disc = float(o.get("discount", 0))
            gross = round(qty * price, 2)
            disc_amt = round(gross * disc, 2)
            net = round(gross - disc_amt, 2)
            d_key = int(datetime.strptime(o["order_date"], "%Y-%m-%d").strftime("%Y%m%d"))

            transformed_orders.append({
                "order_id": o["order_id"],
                "customer_id": o["customer_id"],
                "product_id": o["product_id"],
                "date_key": d_key,
                "quantity": qty,
                "unit_price": price,
                "discount_pct": disc,
                "gross_amount": gross,
                "discount_amount": disc_amt,
                "net_revenue": net,
                "payment_method": o.get("payment_method", "Credit Card")
            })

        # 4. IDEMPOTENT LOAD
        conn = sqlite3.connect(DB_PATH)
        conn.execute("PRAGMA foreign_keys = ON;")
        with conn:
            # Load Dates
            conn.executemany("""
                INSERT OR IGNORE INTO dim_date (date_key, full_date, year, quarter, month, month_name, day, day_of_week, is_weekend)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, dim_dates)

            # Load Customers (Upsert)
            for c in valid_cust:
                pts = int(c.get("loyalty_points", 0))
                tier = c.get("tier") or ("Platinum" if pts >= 1000 else "Gold" if pts >= 500 else "Silver" if pts >= 200 else "Standard")
                conn.execute("""
                    INSERT INTO dim_customers (customer_id, name, email, country, tier, loyalty_points, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
                    ON CONFLICT(customer_id) DO UPDATE SET
                        name = excluded.name, email = excluded.email, country = excluded.country,
                        tier = excluded.tier, loyalty_points = excluded.loyalty_points, updated_at = datetime('now')
                """, (c["customer_id"], c["name"], str(c["email"]).lower(), c.get("country", "USA").upper(), tier, pts))

            # Load Products (Upsert)
            for p in valid_prod:
                price = float(p["unit_price"])
                tier = "Enterprise" if price >= 1000 else "Premium" if price >= 300 else "Mid" if price >= 50 else "Budget"
                conn.execute("""
                    INSERT INTO dim_products (product_id, product_name, category, unit_price, price_tier, stock_quantity, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
                    ON CONFLICT(product_id) DO UPDATE SET
                        product_name = excluded.product_name, category = excluded.category,
                        unit_price = excluded.unit_price, price_tier = excluded.price_tier,
                        stock_quantity = excluded.stock_quantity, updated_at = datetime('now')
                """, (p["product_id"], p["product_name"], p.get("category", "Uncategorized"), price, tier, int(p.get("stock_quantity", 0))))

            # Lookup keys
            cust_map = dict(conn.execute("SELECT customer_id, customer_key FROM dim_customers").fetchall())
            prod_map = dict(conn.execute("SELECT product_id, product_key FROM dim_products").fetchall())

            # Load Facts (Upsert)
            loaded_facts = 0
            for o in transformed_orders:
                c_key = cust_map.get(o["customer_id"])
                p_key = prod_map.get(o["product_id"])
                if not c_key or not p_key:
                    continue

                conn.execute("""
                    INSERT INTO fact_orders (
                        order_id, customer_key, product_key, date_key, quantity, unit_price,
                        discount_pct, gross_amount, discount_amount, net_revenue, payment_method,
                        etl_batch_id, loaded_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
                    ON CONFLICT(order_id) DO UPDATE SET
                        quantity = excluded.quantity, unit_price = excluded.unit_price,
                        discount_pct = excluded.discount_pct, gross_amount = excluded.gross_amount,
                        discount_amount = excluded.discount_amount, net_revenue = excluded.net_revenue,
                        loaded_at = datetime('now')
                """, (o["order_id"], c_key, p_key, o["date_key"], o["quantity"], o["unit_price"],
                      o["discount_pct"], o["gross_amount"], o["discount_amount"], o["net_revenue"],
                      o["payment_method"], self.run_id))
                loaded_facts += 1

            # Refresh Data Mart
            conn.execute("DELETE FROM mart_daily_revenue;")
            conn.execute("""
                INSERT INTO mart_daily_revenue (
                    date_key, full_date, total_orders, total_units_sold, gross_revenue, total_discounts, net_revenue, refreshed_at
                )
                SELECT
                    f.date_key, d.full_date, COUNT(f.order_id), SUM(f.quantity),
                    ROUND(SUM(f.gross_amount), 2), ROUND(SUM(f.discount_amount), 2),
                    ROUND(SUM(f.net_revenue), 2), datetime('now')
                FROM fact_orders f
                JOIN dim_date d ON f.date_key = d.date_key
                GROUP BY f.date_key, d.full_date
                ORDER BY f.date_key DESC;
            """)

        duration_ms = round((time.time() - start_time) * 1000, 2)
        self.log("INFO", f"=== Python ETL Run COMPLETED in {duration_ms}ms ===")
        self.log("INFO", f"Loaded {loaded_facts} fact orders into Data Warehouse. Quarantined: {self.quarantined_count}")
        conn.close()

if __name__ == "__main__":
    from warehouse import init_warehouse
    init_warehouse()
    pipeline = PythonETLPipeline()
    pipeline.run()
