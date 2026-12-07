/**
 * Dimension Builder & Enricher
 * Prepares conforming dimension records for the Star Schema.
 */

class DimensionBuilder {
  buildCustomers(rawCustomers) {
    return rawCustomers.map(c => {
      const pts = Number(c.loyalty_points) || 0;
      let computedTier = c.tier || 'Standard';
      if (!c.tier) {
        if (pts >= 1000) computedTier = 'Platinum';
        else if (pts >= 500) computedTier = 'Gold';
        else if (pts >= 200) computedTier = 'Silver';
        else computedTier = 'Standard';
      }

      return {
        customer_id: String(c.customer_id).trim(),
        name: String(c.name).trim(),
        email: String(c.email).trim().toLowerCase(),
        country: String(c.country || 'USA').trim().toUpperCase(),
        tier: computedTier,
        loyalty_points: pts,
        updated_at: new Date().toISOString()
      };
    });
  }

  buildProducts(rawProducts) {
    return rawProducts.map(p => {
      const price = Number(p.unit_price) || 0;
      let priceTier = 'Budget';
      if (price >= 1000) priceTier = 'Enterprise';
      else if (price >= 300) priceTier = 'Premium';
      else if (price >= 50) priceTier = 'Mid';

      return {
        product_id: String(p.product_id).trim(),
        product_name: String(p.product_name).trim(),
        category: String(p.category || 'Uncategorized').trim(),
        unit_price: Math.round(price * 100) / 100,
        price_tier: priceTier,
        stock_quantity: Math.max(0, parseInt(p.stock_quantity, 10) || 0),
        updated_at: new Date().toISOString()
      };
    });
  }

  buildDates(dateStrings) {
    const uniqueDates = [...new Set(dateStrings)];
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    return uniqueDates.map(dateStr => {
      const d = new Date(dateStr);
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth() + 1; // 1-12
      const day = d.getUTCDate();
      const dayOfWeek = dayNames[d.getUTCDay()];
      const isWeekend = d.getUTCDay() === 0 || d.getUTCDay() === 6 ? 1 : 0;
      const quarter = Math.ceil(month / 3);

      const dateKey = parseInt(
        `${year}${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`,
        10
      );

      return {
        date_key: dateKey,
        full_date: dateStr.split('T')[0],
        year,
        quarter,
        month,
        month_name: monthNames[month - 1],
        day,
        day_of_week: dayOfWeek,
        is_weekend: isWeekend
      };
    });
  }
}

module.exports = new DimensionBuilder();
