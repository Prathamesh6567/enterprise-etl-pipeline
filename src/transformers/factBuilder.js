/**
 * Fact Orders Builder & KPI Calculator
 * Computes business metrics (Gross, Discount, Net Revenue, Surrogate Date Key).
 */

class FactBuilder {
  transformOrder(rawOrder) {
    const qty = parseInt(rawOrder.quantity, 10);
    const unitPrice = parseFloat(rawOrder.unit_price);
    const discountPct = parseFloat(rawOrder.discount || 0);

    const grossAmount = Math.round(qty * unitPrice * 100) / 100;
    const discountAmount = Math.round(grossAmount * discountPct * 100) / 100;
    const netRevenue = Math.round((grossAmount - discountAmount) * 100) / 100;

    // Build date_key from order_date YYYY-MM-DD
    const datePart = rawOrder.order_date.split('T')[0];
    const [y, m, d] = datePart.split('-');
    const dateKey = parseInt(`${y}${m}${d}`, 10);

    return {
      order_id: String(rawOrder.order_id).trim(),
      customer_id: String(rawOrder.customer_id).trim(),
      product_id: String(rawOrder.product_id).trim(),
      date_key: dateKey,
      quantity: qty,
      unit_price: unitPrice,
      discount_pct: discountPct,
      gross_amount: grossAmount,
      discount_amount: discountAmount,
      net_revenue: netRevenue,
      payment_method: rawOrder.payment_method || 'Credit Card'
    };
  }

  transformBatch(rawOrders) {
    return rawOrders.map(o => this.transformOrder(o));
  }
}

module.exports = new FactBuilder();
