# @rkgiri/api-diff

Compares two OpenAPI files and tells you what breaks for the people who use your API.

```sh
npm install @rkgiri/api-diff
```

Needs Node.js 22.12 or newer. Has TypeScript types and works with `import` and `require`.

## What it does

- Knows that requests and responses follow opposite rules
- Checks paths, parameters, bodies, responses, headers and sign-in
- Follows `$ref`, also when a schema contains itself
- Reads files and web addresses, JSON and YAML
- Writes text, JSON, or a table for a pull request

## Use it

```js
import { diffApis } from "@rkgiri/api-diff";

const before = { openapi: "3.1.0", paths: { "/orders": { get: {} } } };
const after = { openapi: "3.1.0", paths: {} };

for (const change of diffApis(before, after)) {
  console.log(change.level, change.operation, change.where, change.message);
} // breaking GET /orders operation was removed
```

## In the terminal

```sh
npx @rkgiri/api-diff old.yaml new.yaml
npx @rkgiri/api-diff https://api.example.com/openapi.json openapi.json --format markdown
```

Add `--help` to see all options.

## Good to know

- For OpenAPI 3.0 and 3.1. Swagger 2 files must be converted first.
- References to other files aren't followed, so bundle your document into one file first.
- `oneOf` and `anyOf` choices are compared in their order.

## License

MIT, by [Rishikesh Giri](https://rishikeshkumar.com)
