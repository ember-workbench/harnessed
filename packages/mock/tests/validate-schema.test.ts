import { describe, expect, it } from 'vitest'
import { validateSchema } from '../src'
import type { OpenApiDocument } from '../src'

const doc = {
  openapi: '3.1.0',
  paths: {},
  components: { schemas: { Name: { type: 'string', minLength: 2 } } },
} as unknown as OpenApiDocument

type Schema = Parameters<typeof validateSchema>[1]

const check = (schema: Schema, value: unknown, at = ''): string[] =>
  validateSchema(doc, schema, value, at)

describe('validateSchema', () => {
  it('handles boolean schemas, $ref and nullable', () => {
    expect(check(true, 1)).toEqual([])
    expect(check(false, 1)).toEqual([' at /: no value is allowed here'])
    expect(check(false, 1, '/a')).toEqual([' at /a: no value is allowed here'])
    expect(check({ $ref: '#/components/schemas/Name' }, 'x')).toEqual([' at /: shorter than 2'])
    expect(check({ type: 'string', nullable: true }, null)).toEqual([])
    expect(check({ type: 'string' }, null)).toEqual([' at /: expected string, got null'])
  })

  it('combines allOf, anyOf, oneOf and not', () => {
    const all: Schema = { allOf: [{ type: 'string' }, { minLength: 3 }] }
    expect(check(all, 'abcd')).toEqual([])
    expect(check(all, 'ab')).toEqual([' at /: shorter than 3'])
    const any: Schema = { anyOf: [{ type: 'string' }, { type: 'number' }] }
    expect(check(any, 1)).toEqual([])
    expect(check(any, true)).toEqual([' at /: matches none of anyOf'])
    const one: Schema = { oneOf: [{ type: 'number' }, { type: 'integer' }] }
    expect(check(one, 1)).toEqual([' at /: matches 2 of oneOf, expected exactly 1'])
    expect(check(one, 1.5)).toEqual([])
    expect(check(one, 'x')).toEqual([' at /: matches 0 of oneOf, expected exactly 1'])
    const not: Schema = { not: { type: 'string' } }
    expect(check(not, 1)).toEqual([])
    expect(check(not, 'x')).toEqual([' at /: matches a schema it must not'])
  })

  it('checks types and stops at a wrong type, after earlier issues', () => {
    expect(check({ type: ['string', 'null'] }, null)).toEqual([])
    expect(check({ type: 'number' }, 3)).toEqual([])
    expect(check({ type: 'integer' }, 1.5)).toEqual([' at /: expected integer, got number'])
    expect(check({ type: ['string', 'integer'] }, [])).toEqual([
      ' at /: expected string or integer, got array',
    ])
    expect(check({ not: { type: 'array' }, type: 'string', minLength: 5 }, [])).toEqual([
      ' at /: matches a schema it must not',
      ' at /: expected string, got array',
    ])
  })

  it('checks enum and const', () => {
    expect(check({ enum: ['a', { b: 1 }] }, { b: 1 })).toEqual([])
    expect(check({ enum: ['a', 'b'] }, 'c')).toEqual([' at /: "c" is not one of ["a","b"]'])
    expect(check({ const: [1] }, [1])).toEqual([])
    expect(check({ const: 'x' }, 'y')).toEqual([' at /: expected "x"'])
  })

  it('checks strings', () => {
    const schema: Schema = { minLength: 2, maxLength: 3, pattern: '^a', format: 'email' }
    expect(check(schema, 'ab@')).toEqual([' at /: is not a valid email'])
    expect(check(schema, 'a@b')).toEqual([])
    expect(check(schema, 'b')).toEqual([
      ' at /: shorter than 2',
      ' at /: does not match ^a',
      ' at /: is not a valid email',
    ])
    expect(check(schema, 'abcd')).toEqual([' at /: longer than 3', ' at /: is not a valid email'])
    expect(check({ format: 'unknown-format' }, 'x')).toEqual([])
    expect(check({ format: 'uuid' }, 'nope')).toEqual([' at /: is not a valid uuid'])
    expect(check({ format: 'date' }, '2026-01-02')).toEqual([])
  })

  it('checks numbers', () => {
    const schema: Schema = { minimum: 2, maximum: 5 }
    expect(check(schema, 3)).toEqual([])
    expect(check(schema, 1)).toEqual([' at /: below minimum 2'])
    expect(check(schema, 6)).toEqual([' at /: above maximum 5'])
    const exclusive: Schema = { exclusiveMinimum: 2, exclusiveMaximum: 5 }
    expect(check(exclusive, 2)).toEqual([' at /: not above 2'])
    expect(check(exclusive, 5)).toEqual([' at /: not below 5'])
    expect(check(exclusive, 3)).toEqual([])
  })

  it('checks arrays and their items', () => {
    const schema: Schema = { minItems: 2, maxItems: 3, items: { type: 'integer' } }
    expect(check(schema, [1, 2])).toEqual([])
    expect(check(schema, [1, 2, 3])).toEqual([])
    expect(check(schema, [1])).toEqual([' at /: fewer than 2 items'])
    expect(check(schema, [1, 2, 3, 4])).toEqual([' at /: more than 3 items'])
    expect(check(schema, [1, 'x'], '/list')).toEqual([' at /list/1: expected integer, got string'])
  })

  it('checks objects: required, properties and additionalProperties', () => {
    const schema: Schema = {
      required: ['id', 'name'],
      properties: { id: { type: 'integer' } },
      additionalProperties: false,
    }
    expect(check(schema, { id: 1, name: 'a' })).toEqual([' at /: unexpected property "name"'])
    expect(check(schema, { id: 'x' })).toEqual([
      ' at /: missing required property "name"',
      ' at /id: expected integer, got string',
    ])
    expect(check({ additionalProperties: { type: 'string' } }, { a: 'x', b: 1 })).toEqual([
      ' at /b: expected string, got integer',
    ])
    expect(check({ properties: {} }, { a: 1 })).toEqual([])
    expect(check({ required: ['a'] }, [])).toEqual([])
  })
})

describe('validateSchema on a deep value', () => {
  // The one function used one frame of the stack for each level of the value. A split into
  // helpers must not make a deep body fail with a RangeError.
  const nest = (wrap: (inner: unknown) => unknown, levels: number, core: unknown = {}): unknown => {
    let value = core
    for (let level = 0; level < levels; level += 1) value = wrap(value)
    return value
  }

  it('validates nested objects', () => {
    const schema: Record<string, unknown> = { type: 'object' }
    schema.properties = { a: schema }
    expect(
      check(
        schema as Schema,
        nest(inner => ({ a: inner }), 1500),
      ),
    ).toEqual([])
  })

  it('validates nested arrays', () => {
    const schema: Record<string, unknown> = { type: 'array' }
    schema.items = schema
    expect(
      check(
        schema as Schema,
        nest(inner => [inner], 1500, []),
      ),
    ).toEqual([])
  })

  it('validates nested objects under allOf', () => {
    const schema: Record<string, unknown> = { type: 'object' }
    schema.allOf = [{ type: 'object', properties: { a: schema } }]
    expect(
      check(
        schema as Schema,
        nest(inner => ({ a: inner }), 1300),
      ),
    ).toEqual([])
  })
})

describe('validateSchema: references and keywords of OpenAPI 3.0', () => {
  const doc = {
    openapi: '3.0.0',
    paths: {},
    components: {
      schemas: {
        'a/b~c': { type: 'string' },
        again: { $ref: '#/components/schemas/a~1b~0c' },
        loop: { $ref: '#/components/schemas/loop' },
      },
    },
  }
  const check = (schema: Schema, value: unknown) => validateSchema(doc, schema, value, '')
  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })

  it('follows a reference, with its escapes', () => {
    expect(check(ref('again'), 1)).toEqual([' at /: expected string, got integer'])
    expect(check(ref('again'), 'x')).toEqual([])
  })

  it('refuses a reference that it cannot follow', () => {
    expect(() => check(ref('loop'), 1)).toThrow(
      'harnessed: $ref cycle at #/components/schemas/loop',
    )
    expect(() => check(ref('none'), 1)).toThrow(
      'harnessed: $ref #/components/schemas/none does not resolve',
    )
    expect(() => check(ref('none/deeper'), 1)).toThrow('does not resolve')
    expect(() => check({ $ref: 'other.yaml' }, 1)).toThrow(
      'harnessed: only local $refs are supported, got other.yaml',
    )
  })

  it('ignores the boolean form of the exclusive limits, and items that are a list', () => {
    expect(check({ minimum: 0, exclusiveMinimum: true, exclusiveMaximum: true }, 1)).toEqual([])
    expect(check({ items: [{ type: 'string' }] }, [1])).toEqual([])
  })
})
