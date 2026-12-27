import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { JsonObject } from 'swagger-ui-express';

const OPENAPI_YAML_PATH = path.resolve(process.cwd(), 'docs/openapi.yaml');

let cachedSpec: JsonObject | null = null;

/**
 * Carga y parsea la especificación canónica OpenAPI 3.0 desde docs/openapi.yaml.
 */
export function loadOpenApiDocument(): JsonObject {
  if (cachedSpec) {
    return cachedSpec;
  }

  const rawYaml = fs.readFileSync(OPENAPI_YAML_PATH, 'utf-8');
  const parsed: unknown = yaml.load(rawYaml);

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Invalid OpenAPI YAML specification at '${OPENAPI_YAML_PATH}'.`);
  }

  cachedSpec = parsed as JsonObject;
  return cachedSpec;
}
