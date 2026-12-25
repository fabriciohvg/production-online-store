import { Ajv, type Options } from 'ajv';
import addFormats from 'ajv-formats';
import fp from 'fastify-plugin';

function createAjv(options: Options): Ajv {
  const ajv = new Ajv({
    allErrors: true,
    useDefaults: true,
    verbose: true,
    strict: false,
    ...options,
  });
  addFormats.default(ajv);
  return ajv;
}

/**
 * Query strings and params arrive as text, so they need coercion. JSON bodies already have types,
 * and coercing them would turn `null` into `""` and accept `"5"` as a number.
 */
export default fp(
  async (app) => {
    const text = createAjv({ coerceTypes: true });
    const json = createAjv({ coerceTypes: false });
    app.setValidatorCompiler(({ schema, httpPart }) =>
      (httpPart === 'body' ? json : text).compile(schema as object),
    );
  },
  { name: 'validation' },
);
