# @rkgiri/api-diff

[![npm version](https://img.shields.io/npm/v/@rkgiri/api-diff?color=CB3837)](https://www.npmjs.com/package/@rkgiri/api-diff)
[![Node.js](https://img.shields.io/node/v/@rkgiri/api-diff)](https://nodejs.org)
[![License: MIT](https://img.shields.io/npm/l/@rkgiri/api-diff)](https://github.com/rishikgiri/api-diff/blob/main/LICENSE)

Find out what a change to your API breaks before your users do. Give it the old and the new OpenAPI file, and it lists every breaking change, in the terminal, in CI or as a table for a pull request.

```sh
npx @rkgiri/api-diff old.yaml new.yaml
```

```text
BREAKING  GET /orders  query parameter status: no longer has the value "sent"
BREAKING  GET /orders  response 200 > total: type changed from number to string
BREAKING  GET /orders  response 200 > note: was removed
BREAKING  POST /orders  request body > email: is new and required
BREAKING  DELETE /orders/{id}  operation: was removed
INFO      GET /orders  response 200 > currency: is new
INFO      GET /orders/{orderId}  operation: is new

5 breaking, 0 warnings, 2 other changes
```

It reads files and web addresses, JSON and YAML, for OpenAPI 3.0 and 3.1.

**On this page:** [Install](#install) · [What counts as breaking](#what-counts-as-breaking) · [Command line](#command-line) · [Table for a pull request](#table-for-a-pull-request) · [GitHub Actions](#github-actions) · [Use it in code](#use-it-in-code) · [Good to know](#good-to-know) · [Related packages](#related-packages)

## Install

```sh
npm install --save-dev @rkgiri/api-diff
```

Needs Node.js 22.12 or newer. Has TypeScript types and works with `import` and `require`.

## What counts as breaking

Requests and responses follow opposite rules. A request may accept more than before, and a response may not promise less. `api-diff` knows the difference:

| Change | In a request | In a response |
|---|---|---|
| New required field | **Breaking** | Fine |
| New optional field | Fine | Fine |
| Field removed | Warning, or breaking if unknown fields are refused | **Breaking** |
| Field becomes optional | Fine | **Breaking** |
| Type changed | **Breaking**, unless it accepts more | **Breaking**, unless it promises more |
| Allowed value removed | **Breaking** | Fine |
| Allowed value added | Fine | Warning |
| Stricter limit, such as a shorter `maxLength` | **Breaking** | Fine |

These are breaking too:

- A path, a method or a successful response was removed
- A parameter or body is new and required, or became required
- A content type or response header is gone
- A way to sign in that worked before is no longer enough

Renaming a path parameter, such as `{id}` to `{orderId}`, isn't a change, because callers don't see its name.

## Command line

```sh
npx api-diff old.yaml new.yaml
npx api-diff https://api.example.com/openapi.json openapi.json --breaking-only
```

| Option | What it does |
|---|---|
| `--format <text\|markdown\|json>` | Default: `text` |
| `--breaking-only` | Shows only breaking changes |
| `--warnings-fail` | Also fails when there are only warnings |

Exit code: 0 when nothing breaks, 1 with breaking changes, 2 if the check couldn't run.

## Table for a pull request

```sh
npx api-diff old.yaml new.yaml --format markdown --breaking-only
```

```text
## API changes: 5 breaking, 0 warnings

| | Operation | Where | Change |
|---|---|---|---|
| breaking | `GET /orders` | query parameter status | no longer has the value "sent" |
| breaking | `GET /orders` | response 200 > total | type changed from number to string |
| breaking | `GET /orders` | response 200 > note | was removed |
| breaking | `POST /orders` | request body > email | is new and required |
| breaking | `DELETE /orders/{id}` | operation | was removed |
```

## GitHub Actions

This compares the file in a pull request with the one on the main branch, and shows the table on the page of the run:

```yaml
name: API changes
on: pull_request
permissions:
  contents: read
jobs:
  api:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v6
        with:
          node-version: 24
      - run: npm ci
      - run: git show "origin/$GITHUB_BASE_REF:openapi.yaml" > old.yaml
      - run: npx api-diff old.yaml openapi.yaml --format markdown >> "$GITHUB_STEP_SUMMARY"
```

If you break something on purpose, publish it as a new version of your API, for example under `/v2`.

## Use it in code

```js
import { diffApis } from "@rkgiri/api-diff";

const before = { openapi: "3.1.0", paths: { "/orders": { get: {} } } };
const after = { openapi: "3.1.0", paths: {} };

for (const change of diffApis(before, after)) {
  console.log(change.level, change.operation, change.where, change.message);
}
```

```text
breaking GET /orders operation was removed
```

`diffApis(before, after)` takes two parsed documents and returns a list, breaking changes first. Each change has:

| Field | Example |
|---|---|
| `level` | `breaking`, `warning` or `info` |
| `operation` | `GET /orders` |
| `where` | `response 200 > total` |
| `message` | `type changed from number to string` |

## Good to know

- Swagger 2 files must be converted to OpenAPI 3 first.
- It follows `$ref` inside a file, also when a schema contains itself. References to other files aren't followed, so bundle your document into one file first.
- `oneOf` and `anyOf` choices are compared in their order.
- It compares the documents, not the running API. If the file doesn't match your code, the result doesn't either.

## Related packages

| Package | Use it to |
|---|---|
| [@rkgiri/db-migration-guard](https://www.npmjs.com/package/@rkgiri/db-migration-guard) | Find SQL migrations that lose data or lock tables |
| [@rkgiri/env-doctor](https://www.npmjs.com/package/@rkgiri/env-doctor) | Find missing and wrong environment variables before your app starts |
| [@rkgiri/mcp-testkit](https://www.npmjs.com/package/@rkgiri/mcp-testkit) | Test an MCP server: tools, schemas, answers and errors |
| [@rkgiri/idempotency-kit](https://www.npmjs.com/package/@rkgiri/idempotency-kit) | Stop double payments and orders when a request arrives twice |
| [@rkgiri/rate-limit-plus](https://www.npmjs.com/package/@rkgiri/rate-limit-plus) | Limit how often each user can call your API, across many servers |

[See all packages](https://www.npmjs.com/~rkgiri)

## Help

Found a bug or have an idea? [Open an issue](https://github.com/rishikgiri/api-diff/issues). More about this package is on [its page](https://rishikeshkumar.com/node-packages/api-diff/).

## License

MIT, by [Rishikesh Giri](https://rishikeshkumar.com)
