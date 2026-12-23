/** Règles communes au stock : statut d'un produit et enregistrement d'un mouvement. */
import { addDays, format } from 'date-fns';
import { base44 } from '@/api/base44Client';

const DEFAULT_MIN_QUANTITY = 5; // valeur par défaut du schéma Stock
export const EXPIRY_WARNING_DAYS = 30;

export const getQuantity = (stock) => Number(stock?.quantity) || 0;
export const getMinQuantity = (stock) => stock?.min_quantity ?? DEFAULT_MIN_QUANTITY;
export const todayStr = () => format(new Date(), 'yyyy-MM-dd');

export const isOutOfStock = (stock) => getQuantity(stock) <= 0;
export const isLowStock = (stock) => !isOutOfStock(stock) && getQuantity(stock) <= getMinQuantity(stock);

/** Un produit reste utilisable le jour de sa date d'expiration. */
export const isExpired = (stock) => !!stock?.expiry_date && stock.expiry_date.slice(0, 10) < todayStr();

export const isExpiringSoon = (stock) =>
  !!stock?.expiry_date
  && !isExpired(stock)
  && stock.expiry_date.slice(0, 10) <= format(addDays(new Date(), EXPIRY_WARNING_DAYS), 'yyyy-MM-dd');

export const getStockStatus = (stock) => {
  if (isOutOfStock(stock)) return 'rupture';
  if (isExpired(stock)) return 'expire';
  if (isExpiringSoon(stock)) return 'bientot_expire';
  if (isLowStock(stock)) return 'stock_bas';
  return 'disponible';
};

/** Quantité à commander pour revenir à deux fois le seuil d'alerte (au moins 1). */
export const getSuggestedOrder = (stock) =>
  Math.max(1, getMinQuantity(stock) * 2 - getQuantity(stock));

export const readStock = async (id) => {
  const [stock] = await base44.entities.Stock.filter({ id });
  if (!stock) throw new Error('Ce produit n\'existe plus dans le stock.');
  return stock;
};

/**
 * Applique un mouvement et le journalise.
 *
 * - `quantity` est la quantité déplacée ; pour un « ajustement », c'est la
 *   quantité réellement comptée, qui devient le nouveau stock.
 * - Le stock est relu juste avant : une autre saisie a pu le modifier.
 * - Le stock est mis à jour avant le journal, qui ne décrit donc jamais un
 *   mouvement qui n'a pas eu lieu.
 */
export const applyMovement = async ({ stockId, type, quantity, reason = '', userEmail, orderId, changes = {} }) => {
  const stock = await readStock(stockId);
  const before = getQuantity(stock);
  let after;
  if (type === 'ajustement') after = quantity;
  else if (type === 'entree') after = before + quantity;
  else after = before - quantity;

  if (!(after >= 0)) {
    throw new Error(`Stock insuffisant pour ${stock.product_name} : ${before} disponible(s).`);
  }

  await base44.entities.Stock.update(stockId, {
    ...changes,
    quantity: after,
    status: getStockStatus({ ...stock, ...changes, quantity: after }),
    ...(type === 'ajustement' ? { last_inventory_date: todayStr() } : {}),
  });
  await base44.entities.StockMovement.create({
    stock_id: stockId,
    product_name: changes.product_name || stock.product_name,
    movement_type: type,
    quantity: Math.abs(after - before),
    quantity_before: before,
    quantity_after: after,
    reason,
    user_email: userEmail,
    ...(orderId ? { order_id: orderId } : {}),
  });
  return after;
};

export const invalidateStock = (queryClient) => {
  queryClient.invalidateQueries({ queryKey: ['stocks'] });
  queryClient.invalidateQueries({ queryKey: ['stockMovements'] });
  queryClient.invalidateQueries({ queryKey: ['stockOrders'] });
};
