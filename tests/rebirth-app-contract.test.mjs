import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const app=await readFile(new URL('../panelmancer/rebirth/app.js',import.meta.url),'utf8');

test('Rebirth analysis endpoint key is initialized before startup restoration reads it',()=>{
  const declaration=app.indexOf('const ANALYSIS_ENDPOINT_KEY');
  const firstRead=app.indexOf('localStorage.getItem(ANALYSIS_ENDPOINT_KEY)');
  assert.ok(declaration>=0,'analysis endpoint key must be declared');
  assert.ok(firstRead>=0,'saved endpoint must be restored');
  assert.ok(declaration<firstRead,'the endpoint key must be initialized before the first read');
});

test('Rebirth clears source-bound suggestions when source, project or chapter changes',()=>{
  assert.match(app,/function clearDraftAnalysis\(\)[\s\S]*?draftAnalysis\s*=\s*null/);
  assert.match(app,/function replaceProject\(next\) \{[^}]*clearDraftAnalysis\(\)/);
  assert.match(app,/sourceText'\)\.addEventListener\('input',\(\)=>\{clearDraftAnalysis\(\)/);
  assert.match(app,/clearDraftAnalysis\(\);book=setActive/);
  assert.match(app,/sourceUrl'\)\.value='';\$\('rights'\)\.value='unknown';clearDraftAnalysis\(\)/);
});
