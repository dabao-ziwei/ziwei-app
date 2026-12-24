import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {getTransformedRoutes} from '@vercel/routing-utils';
test('actual Vercel route transformer validates cache rules and missing-asset/API exclusions',()=>{
  const {routes,error}=getTransformedRoutes(JSON.parse(readFileSync('vercel.json')));assert.equal(error,null);
  const headers=path=>Object.assign({},...routes.filter(r=>r.headers&&new RegExp(r.src).test(path)).map(r=>r.headers));
  assert.equal(headers('/assets/index-Bpjx142G.js')['Cache-Control'],'public, max-age=31536000, immutable');
  assert.equal(headers('/assets/member.json')['Cache-Control'],undefined);
  assert.equal(headers('/api/consultation-charts')['Cache-Control'],'private, no-store');
  assert.equal(headers('/sw.js')['Cache-Control'],'public, max-age=0, must-revalidate');
  for(const path of ['/api/missing','/assets/missing-12345678.js','/sw-missing.js'])assert.equal(routes.some(r=>r.dest&&new RegExp(r.src).test(path)),false);
  assert.ok(routes.some(r=>r.dest&&new RegExp(r.src).test('/chart/11111111-1111-4111-8111-111111111111')));
  assert.ok(routes.some(r=>r.dest==='/index.html'&&new RegExp(r.src).test('/import-chart')));
  assert.equal(routes.some(r=>r.dest&&new RegExp(r.src).test('/import-chart/unknown')),false);
});
