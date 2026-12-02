import { Router } from 'express';

import { queryProducts, toMarketplaceProductResponse } from './product-router.js';
import { requireAuth, requirePermission, requireRole } from './middleware/auth.js';
import {
  parseMarketplaceCartQuantityInput,
  parseMarketplaceOrderInput,
  parseMarketplaceOrderReviewInput,
  parseMarketplaceThemeInput,
  ValidationError,
} from './validation.js';

const router = Router();
const orderManagementResource = 'module_order_management';
const requireMarketplaceUser = [requireAuth, requireRole('user')];

function isValidProductCode(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(value);
}

function toOrderResponse(order) {
  return {
    orderNumber: order.order_number,
    productCode: order.product_code,
    productName: order.product_name,
    quantityKg: Number(order.quantity_kg),
    pricePerKg: Number(order.price_per_kg),
    totalCost: Number(order.total_cost),
    status: order.status,
    buyerName: order.buyer_name,
    buyerEmail: order.buyer_email,
    buyerPhone: order.buyer_phone,
    createdAt: order.created_at,
    reviewedAt: order.reviewed_at,
    reviewedByName: order.reviewed_by_name,
    rejectionReason: order.rejection_reason,
  };
}

function toCustomerOrderResponse(order) {
  return {
    orderNumber: order.order_number,
    productCode: order.product_code,
    productName: order.product_name,
    quantityKg: Number(order.quantity_kg),
    pricePerKg: Number(order.price_per_kg),
    totalCost: Number(order.total_cost),
    status: order.status,
    createdAt: order.created_at,
    reviewedAt: order.reviewed_at,
    rejectionReason: order.rejection_reason,
    isUnread: order.is_unread,
  };
}

function toCartItemResponse(item) {
  return {
    product: {
      productCode: item.product_code,
      name: item.name,
      photo: {
        secureUrl: item.photo_secure_url,
        publicId: item.photo_public_id,
      },
      originDistrict: item.origin_district,
      originChiefdom: item.origin_chiefdom,
      originCommunity: item.origin_community,
      quantityKg: Number(item.quantity_kg),
      pricePerKg: Number(item.price_per_kg),
      available:
        item.available &&
        item.verification_status === 'verified' &&
        Number(item.quantity_kg) > 0,
      createdAt: item.product_created_at,
    },
    quantityKg: Number(item.cart_quantity_kg),
  };
}

async function getOrder(pool, orderNumber) {
  const result = await pool.query(
    `SELECT orders.order_number, orders.product_code, orders.product_name,
            orders.quantity_kg, orders.price_per_kg, orders.total_cost,
            orders.status, orders.created_at, orders.reviewed_at,
            orders.rejection_reason,
            buyers.full_name AS buyer_name, buyers.email AS buyer_email,
            buyers.phone AS buyer_phone,
            reviewers.full_name AS reviewed_by_name
     FROM marketplace_order_requests AS orders
     JOIN users AS buyers ON buyers.id = orders.buyer_id
     LEFT JOIN users AS reviewers ON reviewers.id = orders.reviewed_by
     WHERE orders.order_number = $1`,
    [orderNumber],
  );
  return result.rows[0] ?? null;
}

router.get(
  '/orders',
  requireAuth,
  requirePermission(orderManagementResource, 'read'),
  async (request, response) => {
    const result = await request.app.locals.pool.query(
      `SELECT orders.order_number, orders.product_code, orders.product_name,
              orders.quantity_kg, orders.price_per_kg, orders.total_cost,
              orders.status, orders.created_at, orders.reviewed_at,
              orders.rejection_reason,
              buyers.full_name AS buyer_name, buyers.email AS buyer_email,
              buyers.phone AS buyer_phone,
              reviewers.full_name AS reviewed_by_name
       FROM marketplace_order_requests AS orders
       JOIN users AS buyers ON buyers.id = orders.buyer_id
       LEFT JOIN users AS reviewers ON reviewers.id = orders.reviewed_by
       ORDER BY CASE orders.status
                  WHEN 'pending' THEN 0
                  WHEN 'confirmed' THEN 1
                  ELSE 2
                END,
                orders.created_at DESC
       LIMIT 500`,
    );
    return response.json({ orders: result.rows.map(toOrderResponse) });
  },
);

router.get('/orders/history', ...requireMarketplaceUser, async (request, response) => {
  const pool = request.app.locals.pool;
  const [ordersResult, unreadResult] = await Promise.all([
    pool.query(
      `SELECT customer_orders.order_number, customer_orders.product_code,
              customer_orders.product_name, customer_orders.quantity_kg,
              customer_orders.price_per_kg, customer_orders.total_cost,
              customer_orders.status, customer_orders.created_at,
              customer_orders.reviewed_at, customer_orders.rejection_reason,
              (
                customer_orders.status IN ('confirmed', 'rejected')
                AND customer_orders.customer_read_at IS NULL
              ) AS is_unread
       FROM marketplace_order_requests AS customer_orders
       WHERE customer_orders.buyer_id = $1
       ORDER BY customer_orders.created_at DESC`,
      [request.auth.userId],
    ),
    pool.query(
      `SELECT COUNT(*)::INTEGER AS unread_count
       FROM marketplace_order_requests
       WHERE buyer_id = $1
         AND status IN ('confirmed', 'rejected')
         AND customer_read_at IS NULL`,
      [request.auth.userId],
    ),
  ]);
  return response.json({
    orders: ordersResult.rows.map(toCustomerOrderResponse),
    unreadCount: Number(unreadResult.rows[0]?.unread_count ?? 0),
  });
});

router.put('/orders/history/read', ...requireMarketplaceUser, async (request, response) => {
  await request.app.locals.pool.query(
    `UPDATE marketplace_order_requests
     SET customer_read_at = NOW()
     WHERE buyer_id = $1
       AND status IN ('confirmed', 'rejected')
       AND customer_read_at IS NULL`,
    [request.auth.userId],
  );
  return response.json({ unreadCount: 0 });
});

router.get('/products', async (request, response) => {
  const products = await queryProducts(request.app.locals.pool, null, true);
  return response.json({ products: products.map(toMarketplaceProductResponse) });
});

router.get('/favorites', ...requireMarketplaceUser, async (request, response) => {
  const result = await request.app.locals.pool.query(
    `SELECT products.product_code
     FROM marketplace_favorites AS favorites
     JOIN products ON products.id = favorites.product_id
     WHERE favorites.user_id = $1
     ORDER BY favorites.created_at DESC`,
    [request.auth.userId],
  );
  return response.json({ favorites: result.rows.map((row) => row.product_code) });
});

router.put(
  '/favorites/:productCode',
  ...requireMarketplaceUser,
  async (request, response) => {
    const { productCode } = request.params;
    if (!isValidProductCode(productCode)) {
      return response.status(400).json({ error: 'Select a valid Marketplace product.' });
    }

    const result = await request.app.locals.pool.query(
      `INSERT INTO marketplace_favorites (user_id, product_id)
       SELECT $1, products.id
       FROM products
       WHERE products.product_code = $2
         AND products.verification_status = 'verified'
         AND products.available = TRUE
         AND products.quantity_kg > products.fulfilled_quantity_kg
       ON CONFLICT (user_id, product_id) DO NOTHING
       RETURNING product_id`,
      [request.auth.userId, productCode],
    );
    if (result.rowCount === 0) {
      const exists = await request.app.locals.pool.query(
        `SELECT 1
         FROM marketplace_favorites AS favorites
         JOIN products ON products.id = favorites.product_id
         WHERE favorites.user_id = $1 AND products.product_code = $2`,
        [request.auth.userId, productCode],
      );
      if (exists.rowCount === 0) {
        return response.status(404).json({ error: 'This Marketplace product is unavailable.' });
      }
    }
    return response.status(204).end();
  },
);

router.delete(
  '/favorites/:productCode',
  ...requireMarketplaceUser,
  async (request, response) => {
    const { productCode } = request.params;
    if (!isValidProductCode(productCode)) {
      return response.status(400).json({ error: 'Select a valid Marketplace product.' });
    }
    await request.app.locals.pool.query(
      `DELETE FROM marketplace_favorites
       WHERE user_id = $1
         AND product_id = (SELECT id FROM products WHERE product_code = $2)`,
      [request.auth.userId, productCode],
    );
    return response.status(204).end();
  },
);

router.get('/cart', ...requireMarketplaceUser, async (request, response) => {
  const result = await request.app.locals.pool.query(
    `SELECT products.product_code, products.name,
            products.photo_secure_url, products.photo_public_id,
            products.origin_district, products.origin_chiefdom,
            products.origin_community,
            GREATEST(products.quantity_kg - products.fulfilled_quantity_kg, 0) AS quantity_kg,
            products.price_per_kg, products.available,
            products.verification_status, products.created_at AS product_created_at,
            cart.quantity_kg AS cart_quantity_kg
     FROM marketplace_cart_items AS cart
     JOIN products ON products.id = cart.product_id
     WHERE cart.user_id = $1
     ORDER BY cart.created_at DESC`,
    [request.auth.userId],
  );
  return response.json({ items: result.rows.map(toCartItemResponse) });
});

router.put(
  '/cart/:productCode',
  ...requireMarketplaceUser,
  async (request, response) => {
    const { productCode } = request.params;
    if (!isValidProductCode(productCode)) {
      return response.status(400).json({ error: 'Select a valid Marketplace product.' });
    }

    let input;
    try {
      input = parseMarketplaceCartQuantityInput(request.body);
    } catch (error) {
      if (error instanceof ValidationError) {
        return response.status(400).json({ error: error.message });
      }
      throw error;
    }

    const client = await request.app.locals.pool.connect();
    try {
      await client.query('BEGIN');
      const productResult = await client.query(
        `SELECT id, quantity_kg - fulfilled_quantity_kg AS remaining_quantity_kg,
                available, verification_status
         FROM products
         WHERE product_code = $1
         FOR UPDATE`,
        [productCode],
      );
      const product = productResult.rows[0];
      if (
        !product ||
        !product.available ||
        product.verification_status !== 'verified' ||
        Number(input.quantityKg) > Number(product.remaining_quantity_kg)
      ) {
        await client.query('ROLLBACK');
        return response.status(409).json({
          error: 'The requested quantity is not currently available in stock.',
        });
      }

      await client.query(
        `INSERT INTO marketplace_cart_items (user_id, product_id, quantity_kg)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, product_id)
         DO UPDATE SET quantity_kg = EXCLUDED.quantity_kg`,
        [request.auth.userId, product.id, input.quantityKg],
      );
      await client.query('COMMIT');
      return response.json({ success: true });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
);

router.delete(
  '/cart/:productCode',
  ...requireMarketplaceUser,
  async (request, response) => {
    const { productCode } = request.params;
    if (!isValidProductCode(productCode)) {
      return response.status(400).json({ error: 'Select a valid Marketplace product.' });
    }
    await request.app.locals.pool.query(
      `DELETE FROM marketplace_cart_items
       WHERE user_id = $1
         AND product_id = (SELECT id FROM products WHERE product_code = $2)`,
      [request.auth.userId, productCode],
    );
    return response.status(204).end();
  },
);

router.post(
  '/cart/checkout',
  ...requireMarketplaceUser,
  async (request, response) => {
    const client = await request.app.locals.pool.connect();
    try {
      await client.query('BEGIN');
      const cartResult = await client.query(
        `SELECT products.id, products.product_code, products.name,
                products.quantity_kg - products.fulfilled_quantity_kg AS remaining_quantity_kg,
                products.price_per_kg, products.available,
                products.verification_status, cart.quantity_kg
         FROM marketplace_cart_items AS cart
         JOIN products ON products.id = cart.product_id
         WHERE cart.user_id = $1
         ORDER BY products.id
         FOR UPDATE OF cart, products`,
        [request.auth.userId],
      );
      if (cartResult.rowCount === 0) {
        await client.query('ROLLBACK');
        return response.status(400).json({ error: 'Your cart is empty.' });
      }

      for (const item of cartResult.rows) {
        if (
          !item.available ||
          item.verification_status !== 'verified' ||
          Number(item.quantity_kg) > Number(item.remaining_quantity_kg)
        ) {
          await client.query('ROLLBACK');
          return response.status(409).json({
            error: `${item.product_name} no longer has enough stock. Update your cart and try again.`,
          });
        }
      }

      const orders = [];
      for (const item of cartResult.rows) {
        const orderResult = await client.query(
          `INSERT INTO marketplace_order_requests (
             buyer_id, product_id, product_code, product_name,
             quantity_kg, price_per_kg, total_cost
           )
           VALUES ($1, $2, $3, $4, $5, $6, ROUND($5::numeric * $6::numeric, 2))
           RETURNING order_number, product_code, product_name, quantity_kg,
                     price_per_kg, total_cost, status, created_at`,
          [
            request.auth.userId,
            item.id,
            item.product_code,
            item.name,
            item.quantity_kg,
            item.price_per_kg,
          ],
        );
        orders.push(orderResult.rows[0]);
      }

      await client.query(
        'DELETE FROM marketplace_cart_items WHERE user_id = $1',
        [request.auth.userId],
      );
      await client.query('COMMIT');
      return response.status(201).json({
        orders: orders.map((order) => ({
          orderNumber: order.order_number,
          productCode: order.product_code,
          productName: order.product_name,
          quantityKg: Number(order.quantity_kg),
          pricePerKg: Number(order.price_per_kg),
          totalCost: Number(order.total_cost),
          status: order.status,
          createdAt: order.created_at,
        })),
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
);

router.get('/preferences', ...requireMarketplaceUser, async (request, response) => {
  await request.app.locals.pool.query(
    `INSERT INTO marketplace_user_preferences (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO NOTHING`,
    [request.auth.userId],
  );
  const result = await request.app.locals.pool.query(
    'SELECT theme FROM marketplace_user_preferences WHERE user_id = $1',
    [request.auth.userId],
  );
  return response.json({ theme: result.rows[0].theme });
});

router.put('/preferences', ...requireMarketplaceUser, async (request, response) => {
  let input;
  try {
    input = parseMarketplaceThemeInput(request.body);
  } catch (error) {
    if (error instanceof ValidationError) {
      return response.status(400).json({ error: error.message });
    }
    throw error;
  }
  const result = await request.app.locals.pool.query(
    `INSERT INTO marketplace_user_preferences (user_id, theme)
     VALUES ($1, $2)
     ON CONFLICT (user_id)
     DO UPDATE SET theme = EXCLUDED.theme
     RETURNING theme`,
    [request.auth.userId, input.theme],
  );
  return response.json({ theme: result.rows[0].theme });
});

router.put(
  '/orders/:orderNumber/review',
  requireAuth,
  requirePermission(orderManagementResource, 'update'),
  async (request, response) => {
    const orderNumber = request.params.orderNumber;
    if (!/^GOCOFA-ORD-\d{8,}$/.test(orderNumber)) {
      return response.status(400).json({ error: 'orderNumber must be a valid Marketplace order number.' });
    }

    let input;
    try {
      input = parseMarketplaceOrderReviewInput(request.body);
    } catch (error) {
      if (error instanceof ValidationError) {
        return response.status(400).json({ error: error.message });
      }
      throw error;
    }

    const client = await request.app.locals.pool.connect();
    try {
      await client.query('BEGIN');
      const orderResult = await client.query(
        `SELECT id, product_id, quantity_kg, status
         FROM marketplace_order_requests
         WHERE order_number = $1
         FOR UPDATE`,
        [orderNumber],
      );
      if (orderResult.rowCount === 0) {
        await client.query('ROLLBACK');
        return response.status(404).json({ error: 'Marketplace order not found.' });
      }

      const order = orderResult.rows[0];
      if (order.status !== 'pending') {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'This Marketplace order has already been reviewed.' });
      }

      if (input.status === 'confirmed') {
        const productResult = await client.query(
          `SELECT quantity_kg, fulfilled_quantity_kg, available, verification_status
           FROM products
           WHERE id = $1
           FOR UPDATE`,
          [order.product_id],
        );
        const product = productResult.rows[0];
        const remainingQuantity = product
          ? Number(product.quantity_kg) - Number(product.fulfilled_quantity_kg)
          : 0;
        if (
          !product ||
          product.verification_status !== 'verified' ||
          !product.available ||
          Number(order.quantity_kg) > remainingQuantity + 0.0000001
        ) {
          await client.query('ROLLBACK');
          return response.status(409).json({
            error: `This order cannot be confirmed because only ${Math.max(0, remainingQuantity).toFixed(3)} kg remains available.`,
          });
        }

        await client.query(
          `UPDATE products
           SET fulfilled_quantity_kg = fulfilled_quantity_kg + $2::numeric,
               available = CASE
                 WHEN fulfilled_quantity_kg + $2::numeric >= quantity_kg THEN FALSE
                 ELSE available
               END
           WHERE id = $1`,
          [order.product_id, order.quantity_kg],
        );
      }

      await client.query(
        `UPDATE marketplace_order_requests
         SET status = $2,
             reviewed_by = $3,
             reviewed_at = NOW(),
             rejection_reason = $4
         WHERE id = $1`,
        [order.id, input.status, request.auth.userId, input.rejectionReason],
      );
      const reviewedOrder = await getOrder(client, orderNumber);
      await client.query('COMMIT');

      return response.json({ order: toOrderResponse(reviewedOrder) });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
);

router.post('/orders', requireAuth, async (request, response) => {
  let input;
  try {
    input = parseMarketplaceOrderInput(request.body);
  } catch (error) {
    if (error instanceof ValidationError) {
      return response.status(400).json({ error: error.message });
    }
    throw error;
  }

  const client = await request.app.locals.pool.connect();
  try {
    await client.query('BEGIN');

    const buyer = await client.query(
      `SELECT roles.name AS role_name
       FROM users
       JOIN roles ON roles.id = users.role_id
       WHERE users.id = $1
       FOR UPDATE OF users`,
      [request.auth.userId],
    );
    if (buyer.rows[0]?.role_name !== 'user') {
      await client.query('ROLLBACK');
      return response.status(403).json({
        error: 'Only registered user accounts may place Marketplace orders.',
      });
    }

    const productResult = await client.query(
      `SELECT id, product_code, name,
              quantity_kg - fulfilled_quantity_kg AS quantity_kg,
              price_per_kg
       FROM products
       WHERE product_code = $1
         AND verification_status = 'verified'
         AND available = TRUE
         AND quantity_kg > fulfilled_quantity_kg
       FOR UPDATE`,
      [input.productCode],
    );
    if (productResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'This Marketplace product is no longer available.' });
    }

    const product = productResult.rows[0];
    if (Number(input.quantityKg) > Number(product.quantity_kg) + 0.0000001) {
      await client.query('ROLLBACK');
      return response.status(409).json({
        error: `Only ${Number(product.quantity_kg).toFixed(3)} kg is currently available.`,
      });
    }

    const orderResult = await client.query(
      `INSERT INTO marketplace_order_requests (
         buyer_id, product_id, product_code, product_name,
         quantity_kg, price_per_kg, total_cost
       )
       VALUES ($1, $2, $3, $4, $5, $6, ROUND($5::numeric * $6::numeric, 2))
       RETURNING order_number, product_code, product_name, quantity_kg,
                 price_per_kg, total_cost, status, created_at`,
      [
        request.auth.userId,
        product.id,
        product.product_code,
        product.name,
        input.quantityKg,
        product.price_per_kg,
      ],
    );
    await client.query('COMMIT');

    const order = orderResult.rows[0];
      return response.status(201).json({
        order: {
          orderNumber: order.order_number,
          productCode: order.product_code,
          productName: order.product_name,
          quantityKg: Number(order.quantity_kg),
          pricePerKg: Number(order.price_per_kg),
          totalCost: Number(order.total_cost),
          status: order.status,
          createdAt: order.created_at,
        },
      });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

export default router;
