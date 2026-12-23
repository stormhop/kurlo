---
title: "Assertions"
description: "pm.test and pm.expect, with every assertion chain scripts can use."
---

```js
pm.test("status is 200", () => pm.response.to.have.status(200))
pm.test("has id", () => pm.expect(pm.response.json()).to.have.property("id"))
```

**`pm.test(name, fnOrResult)`** registers a named assertion and accepts a callback or a boolean. **`pm.expect(value)`** builds a chainable Chai-style assertion.

| Chain | Description |
|-------|-------------|
| `.to.equal(v)` (`.equals`, `.eq`) | Strict equality |
| `.to.eql(v)` (`.eqls`, `.deep.equal`) | Deep equality for objects and arrays |
| `.to.be.a(type)` / `.an(type)` | Type check (`"string"`, `"number"`, `"array"`, `"object"`, …) |
| `.to.be.ok` / `.true` / `.false` / `.null` / `.undefined` / `.exist` / `.empty` | Truthiness, exact primitives, existence, and emptiness checks |
| `.to.be.NaN` / `.finite` | Not a number, or a finite number |
| `.to.include(v)` (`.includes`, `.contain`, `.contains`) | Substring, array membership, or object subset |
| `.to.have.property(k, v?)` | Object has property (and optional value) |
| `.to.have.all.keys(...k)` | Object has exactly these keys; `.keys` / `.key` alone means the same |
| `.to.have.any.keys(...k)` | Object has at least one of these keys |
| `.to.have.lengthOf(n)` (`.length`) | String, array, or object length |
| `.to.be.above(n)` (`.gt`, `.greaterThan`) | `value > n` |
| `.to.be.below(n)` (`.lt`, `.lessThan`) | `value < n` |
| `.to.be.at.least(n)` / `.at.most(n)` | `value >= n` / `value <= n` |
| `.to.be.within(min, max)` | `min <= value <= max` |
| `.to.match(regex)` | String matches a regular expression |
| `.to.be.oneOf(list)` | Value is in `list` |
| `pm.response.to.have.status(code)` | Response status code check |
| `pm.response.to.be.ok` / `.accepted` / `.badRequest` / `.unauthorized` / `.forbidden` / `.notFound` / `.rateLimited` | Status is 200, 202, 400, 401, 403, 404 or 429 |
| `pm.response.to.be.info` / `.success` / `.redirection` / `.clientError` / `.serverError` | Status is 1xx, 2xx, 3xx, 4xx or 5xx |
| `pm.response.to.be.error` | Status is 4xx or 5xx |
| `pm.response.to.be.json` / `.html` / `.withBody` | Body is valid JSON, `Content-Type` is HTML, or the body is not empty |
| `pm.response.to.have.header(name)` | Response carries the header |
| `pm.response.to.have.jsonBody(path?, value?)` | Body is JSON; optionally check a dotted path, optionally its value |
| `pm.response.to.have.jsonSchema(schema)` | Body matches a JSON Schema |

Prefix any assertion with `.not` to invert it. A name that is not in the table, such as a typo in `.to.be.tru`, fails the test.

Kafka, NATS and RabbitMQ responses have no HTTP status. There, `.ok` and `.success` mean the operation finished without an error, and `.error` means it failed.

## JSON Schema

`jsonSchema` validates against a draft-07 subset: `type`, `required`, `properties`, `patternProperties`, `additionalProperties`, `items`, `additionalItems`, `enum`, `const`, `minimum`/`maximum`/`exclusiveMinimum`/`exclusiveMaximum`/`multipleOf`, `minLength`/`maxLength`/`pattern`, `minItems`/`maxItems`/`uniqueItems`, `minProperties`/`maxProperties`, `allOf`/`anyOf`/`oneOf`/`not`, OpenAPI's `nullable`, and local `$ref` (`#/definitions/…`, `#/$defs/…`).

Not implemented: remote `$ref` (the sandbox has no network) and `format` assertions — Ajv does not check formats by default either.

```js
const schema = {
  type: "object",
  required: ["id", "name"],
  properties: {
    id: { type: "integer", minimum: 1 },
    name: { type: "string" }
  }
}
pm.test("body matches the schema", () => pm.response.to.have.jsonSchema(schema))
```

A failure names the path and the reason, for example `/items/1: missing required property "sku"`.

## See also

- [Test scripts](/docs/guides/scripting/tests/)
- [Assertions](/docs/guides/scripting/assertions/)
- [pm.response](/docs/reference/scripting-api/response/)
