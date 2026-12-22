const test = require('node:test');
const assert = require('node:assert/strict');

const { calculateTotal } = require('../src/cart');

test('calculates the total for multiple items', () => {
  const items = [
    { price: 12.5, quantity: 2 },
    { price: 5, quantity: 3 },
  ];

  assert.equal(calculateTotal(items), 40);
});

test('does not discount a subtotal of exactly 100', () => {
  const items = [{ price: 20, quantity: 5 }];

  assert.equal(calculateTotal(items), 100);
});

test('applies a 10% discount when the subtotal is over 100', () => {
  const items = [{ price: 60, quantity: 2 }];

  assert.equal(calculateTotal(items), 108);
});
