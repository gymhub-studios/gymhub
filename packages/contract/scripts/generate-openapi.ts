import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';
import { buildOpenApiDocument } from '../src/openapi';

const out = fileURLToPath(new URL('../openapi.yaml', import.meta.url));
writeFileSync(
  out,
  `# GENERATED — do not edit. Run \`pnpm contract:openapi\`.\n${stringify(buildOpenApiDocument())}`,
);
console.log(`Wrote ${out}`);
