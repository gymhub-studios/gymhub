import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildOpenApiDocument } from './openapi';
import { operationNames, operations, pathParams, type OperationDef } from './operations';

describe('operations (section 11)', () => {
  it('every path parameter exists in the input schema', () => {
    for (const name of operationNames) {
      const def = operations[name] as OperationDef;
      for (const p of pathParams(def.path)) {
        assert.ok(def.input && p in def.input.shape, `${name}: missing input field "${p}"`);
      }
    }
  });

  it('method + path pairs are unique', () => {
    const seen = new Set<string>();
    for (const name of operationNames) {
      const def = operations[name] as OperationDef;
      const key = `${def.method} ${def.path}`;
      assert.ok(!seen.has(key), `duplicate route ${key} (${name})`);
      seen.add(key);
    }
  });

  it('generates an OpenAPI document with one operation per entry', () => {
    const doc = buildOpenApiDocument();
    const ids = Object.values(doc.paths ?? {}).flatMap((item) =>
      Object.values(item as Record<string, { operationId?: string }>).map((o) => o.operationId),
    );
    assert.deepEqual(new Set(ids), new Set(operationNames));
  });
});
