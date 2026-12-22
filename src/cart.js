function calculateTotal(items) {
  const subtotal = items.reduce(
    (total, item) => total + item.price * item.quantity,
    0,
  );

  return subtotal > 100 ? subtotal * 0.9 : subtotal;
}

module.exports = { calculateTotal };
