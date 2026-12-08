import assert from 'node:assert/strict';
import test from 'node:test';
import { getDrivingDetours, getRoute } from '../src/mapService.js';

test('Address search, directions and matrix use the same-origin proxy without credentials', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input, 'https://charge.gliv.fr');
    calls.push({ url, options });
    if (url.pathname === '/api/geocoding/search') {
      return Response.json({ features: [{ geometry: { coordinates: [calls.length, 45] } }] });
    }
    if (url.pathname.endsWith('/geojson')) {
      return Response.json({ features: [{ geometry: { coordinates: [[1, 45], [2, 45]] }, properties: { summary: { distance: 125000 } } }] });
    }
    return Response.json({ distances: [[3.5]], durations: [[240]] });
  });
  const result = await getRoute('Paris, France', 'Dijon, France');
  assert.equal(result.distanceKm, 125);
  assert.deepEqual(result.start, [1, 45]);
  assert.deepEqual(result.end, [2, 45]);
  assert.deepEqual(await getDrivingDetours([{ anchor: result.start, lon: 1.1, lat: 45.1 }]), [{ detourKm: 3.5, detourMinutes: 4 }]);
  assert.deepEqual(calls.map(({ url }) => url.origin + url.pathname), [
    'https://charge.gliv.fr/api/geocoding/search',
    'https://charge.gliv.fr/api/geocoding/search',
    'https://charge.gliv.fr/api/routing/directions/driving-car/geojson',
    'https://charge.gliv.fr/api/routing/matrix/driving-car'
  ]);
  assert.equal(calls[0].url.searchParams.get('text'), 'Paris, France');
  assert.equal(calls[0].url.searchParams.has('api_key'), false);
  assert.equal(calls[2].options.headers.Authorization, undefined);
  assert.equal(calls[3].options.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(calls[2].options.body).coordinates, [[1, 45], [2, 45]]);
});

test('browser fetch rejection is distinguished from an unrecognized address', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Load failed'); });
  await assert.rejects(getRoute('Paris', 'Lyon'), /MAP_NETWORK_ERROR/);
  fetchMock.mock.mockImplementation(async () => Response.json({ features: [] }));
  await assert.rejects(getRoute('Paris', 'Lyon'), /GEOCODE_EMPTY/);
});
