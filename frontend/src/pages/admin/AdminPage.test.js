import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseSync } from '@babel/core';

test('administrator encounter navigation imports the icon it renders', () => {
  const source = readFileSync(new URL('../AdminPage.jsx', import.meta.url), 'utf8');
  const ast = parseSync(source, { sourceType: 'module', parserOpts: { plugins: ['jsx'] } });
  const iconImport = ast.program.body.find(node => node.type === 'ImportDeclaration' && node.source.value === 'lucide-react');

  assert.ok(iconImport, 'AdminPage must import its navigation icons');
  assert.ok(iconImport.specifiers.some(node => node.imported?.name === 'Calendar'),
    'Encounter Queue renders Calendar for administrators; an undefined icon blanks the page');
  assert.match(source, /<Calendar\s+size=\{18\}/);
});
