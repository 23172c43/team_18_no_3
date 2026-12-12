// node --test src/tests/orders/orderApi.test.mjs — adapter mocks, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AxiosError } from 'axios';
import client from '../../api/axiosClient.js';
import * as api from '../../api/orderApi.js';

test('Orders client uses existing axios configuration and unwrapped envelopes', async (t) => {
  const original = client.defaults.adapter;
  const calls = [];
  const envelope = { success: true, message: '', data: { items: [], pagination: {}, totals: {} } };
  client.defaults.adapter = async (config) => {
    calls.push(config);
    return { status: 200, statusText: 'OK', data: envelope, headers: {}, config };
  };
  try {
    await t.test('list preserves filters, CSV statuses and abort signal; excludes tenant input', async () => {
      const signal = new AbortController().signal;
      assert.deepEqual(await api.getOrders({ customer: 'A', product_name: 'B', payment_status: [1, 2], page: 2, page_size: 20, user_id: 99 }, { signal }), envelope);
      const call = calls.at(-1);
      assert.equal(call.url, '/api/orders/index.php');
      assert.deepEqual(call.params, { customer: 'A', product_name: 'B', payment_status: '1,2', page: 2, page_size: 20 });
      assert.equal(call.signal, signal); assert.equal(call.withCredentials, true); assert.equal(call.baseURL, '');
    });
    await t.test('detail and customer picker use the existing endpoint modes', async () => {
      await api.getOrder(123); assert.deepEqual(calls.at(-1).params, { id: 123 });
      await api.getOrderCustomers({ customer: 'KH00004', page: 2, page_size: 10, id: 99, mode: 'bad' });
      assert.deepEqual(calls.at(-1).params, { customer: 'KH00004', page: 2, page_size: 10, mode: 'customers' });
    });
    await t.test('validate and commit force the phase and serialize only editable fields', async () => {
      const payload = { id: 2, customer_id: '4', quantity: '2', unit_price: '1000', paid_amount: '0',
        user_id: 99, total_amount: 'FAKE', order_code: 'FAKE', customer_name: 'FAKE', phase: 'bad' };
      for (const [fn, phase] of [[api.validateOrder, 'validate'], [api.saveOrder, 'commit']]) {
        await fn(payload);
        const call = calls.at(-1);
        assert.equal(call.method, 'post'); assert.equal(call.url, '/api/orders/save.php');
        assert.deepEqual(JSON.parse(call.data), { id: 2, customer_id: '4', quantity: '2', unit_price: '1000', paid_amount: '0', phase });
      }
    });
    await t.test('delete sends only id', async () => {
      await api.deleteOrder(9);
      assert.equal(calls.at(-1).url, '/api/orders/delete.php');
      assert.deepEqual(JSON.parse(calls.at(-1).data), { id: 9 });
    });
    await t.test('422 errors retain field errors through the shared interceptor', async () => {
      client.defaults.adapter = async (config) => {
        throw new AxiosError('Validation', 'ERR_BAD_REQUEST', config, {}, {
          status: 422, data: { success: false, message: 'Dữ liệu không hợp lệ.', errors: { quantity: 'Sai số lượng.' } }, config,
        });
      };
      await assert.rejects(api.validateOrder({ quantity: 'bad' }), (error) => error.status === 422 && error.errors.quantity === 'Sai số lượng.');
    });
  } finally { client.defaults.adapter = original; }
});
