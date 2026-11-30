import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {rbnFeatures,rbnProbability,nextRbnWindow} from '../site/rbn-model.js';
test('historical model keeps UTC windows and rejects invalid coefficients',()=>{
 assert.equal(nextRbnWindow(Date.parse('2026-11-29T23:59:00Z')).toISOString(),'2026-11-30T00:00:00.000Z');
 assert.equal(rbnFeatures('20m',new Date('2026-11-29T12:00:00Z')).length,59);
 assert.throws(()=>rbnProbability({feature_version:1,coefficients:[],intercept:0},'20m'));
});
test('browser inference reproduces scikit-learn predictions on the actual trained artifact',()=>{
 const model=JSON.parse(fs.readFileSync(new URL('../site/data/rbn-model.json',import.meta.url),'utf8'));
 for(const sample of model.reference_predictions){assert.ok(Math.abs(rbnProbability(model,sample.band,new Date(sample.time))-sample.probability)<1e-10);}
 assert.equal(model.test_samples,864);if(model.status==='ready')assert.ok(model.metrics.brier<model.baseline_metrics.brier);else assert.equal(model.status,'evaluated');
 assert.ok(model.daily_sources.every(s=>s.na_windows_covered===48));
});
