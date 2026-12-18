import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { Mysql, mysqlDependsOn } = require('@itrocks/mysql')
const { sqlBuildDependsOn } = require('@itrocks/sql-build')
const { between, greater, isNotNull, isNull, SqlFunction } = require('@itrocks/sql-functions')
const { sqlJoinDependsOn } = require('@itrocks/sql-join')
const { DataSource, Identifiers, Limit, SelectionError } = require('@itrocks/storage')
const { ReadWith } = require('@itrocks/store')
const ignored = Symbol('ignored')
class City
{

	constructor()
	{
		throw new Error('No construction')
	}

}
class Invoice
{

	constructor()
	{
		throw new Error('No construction')
	}

}
const definitions = new Map([
	[City, { code: {}, name: {} }],
	[Invoice, { city: { target: City }, alternate: { target: City }, number: {} }]
])
for (const [type, columns] of definitions) for (const [name, column] of Object.entries(columns)) {
	Object.assign(column, { name, class: { type } })
}
sqlJoinDependsOn({ columnDefinitionsOf: type => definitions.get(type), tableOf: type => type.name })
sqlBuildDependsOn({ columnOf: property => property.name })
const configure = overrides => mysqlDependsOn({
	applyReadTransformer: (record, property) => record[property],
	applySaveTransformer: (object, property) => object[property],
	columnOf: property => String(property), ignoreTransformedValue: ignored, ...overrides
})
configure()
const datasource = (tables = [{ t0: { id: 1, number: 'One' }, t1: { id: 3, name: 'Paris', code: 'FR' },
	t2: { id: 3, name: 'Paris', code: 'FR' } }]) => {
	const dao = new Mysql({})
	const queries = []
	dao.connection = { query: async (sql, values) => {
		queries.push({ sql, values })
		if (sql.includes('COUNT(*)')) return [{ count: 1n }]
		return tables.map(tables => Object.fromEntries([...sql.matchAll(/`(t\d+)`\.`(\w+)` AS `(p\d+)`/g)]
			.map(([, table, column, alias]) => [alias, tables[table]?.[column] ?? null])))
	} }
	return { dao, queries }
}

test('projection merges identities and selected fields without constructors or additional reads', async () => {
	let conversions = 0
	configure({ applyReadTransformer: async (record, name, object) => {
		assert.ok(object instanceof City)
		assert.equal(record.code, 'FR')
		conversions ++
		return record[name].toUpperCase()
	} })
	const { dao, queries } = datasource()
	const result           = await dao.select(Invoice, [
		{ path: 'city', objectFields: ['name'] }, 'city.name', { path: 'alternate', objectFields: ['code'] }
	])
	const { cells, object, rootId } = result.rows[0]
	const [city, scalar, alternate] = cells
	assert.ok(object instanceof Invoice)
	assert.equal(object.id, rootId)
	assert.equal(object.city, city.value)
	assert.equal(city.value, alternate.value)
	assert.equal(city.value.name, scalar.value)
	assert.equal(city.value.name, 'PARIS')
	assert.equal(city.value.code, 'FR')
	assert.deepEqual(city.loadedFields, ['id', 'name'])
	assert.deepEqual(alternate.loadedFields, ['id', 'code'])
	assert.equal(conversions, 2)
	assert.equal(queries.length, 1)
	configure()
})

test('supplies raw companion columns to projected reads without exposing them', async () => {
	class Document {}
	class Folder {}
	definitions.set(Document, { content: { name: 'content' }, bytes: { name: 'bytes' } })
	definitions.set(Folder, { document: { name: 'document', target: Document } })
	ReadWith('bytes')(Document.prototype, 'content')

	configure({ applyReadTransformer: (record, name) => {
		assert.equal(name, 'content')
		assert.equal(record.bytes, 'image')
		return record.content + record.bytes
	} })
	try {
		const { dao, queries } = datasource([{
			t0: { id: 1, content: 'first ', bytes: 'image' },
			t1: { id: 2, content: 'second ', bytes: 'image' }
		}])
		const direct = await dao.select(Document, ['content'])
		assert.deepEqual(direct.columns.map(({ path }) => path), ['content'])
		assert.deepEqual(direct.rows[0].cells, [{ kind: 'value', value: 'first image' }])
		assert.ok(!Object.hasOwn(direct.rows[0].object, 'bytes'))

		const nested = await dao.select(Folder, [{ path: 'document', objectFields: ['content'] }, 'document.content'])
		const [object, text] = nested.rows[0].cells
		assert.deepEqual(nested.columns.map(({ path }) => path), ['document', 'document.content'])
		assert.deepEqual(object.loadedFields, ['id', 'content'])
		assert.equal(object.value.content, 'second image')
		assert.equal(text.value, 'second image')
		assert.ok(!Object.hasOwn(object.value, 'bytes'))
		assert.equal(queries.length, 2)
		assert.ok(queries.every(({ sql }) => (sql.match(/\.\x60bytes\x60 AS /g) ?? []).length === 1))
	}
	finally {
		definitions.delete(Document)
		definitions.delete(Folder)
		configure()
	}
})

test('ignored and undefined scalar and object fields have distinct loading states', async () => {
	configure({ applyReadTransformer: async (_record, name) => name === 'name' ? ignored : undefined })
	const { dao } = datasource()
	const result = await dao.select(Invoice, ['city', 'city.name', 'city.code'])
	const [object, name, code] = result.rows[0].cells
	assert.deepEqual(name, { kind: 'unloaded', reason: 'ignored' })
	assert.deepEqual(code, { kind: 'value', value: undefined })
	assert.ok(!Object.hasOwn(object.value, 'name'))
	assert.ok(Object.hasOwn(object.value, 'code'))
	assert.deepEqual(object.loadedFields, ['id', 'code'])
	configure()
})

test('between converts both bounds for select, count and search without mutating the criterion', async () => {
	configure({ applySaveTransformer: async (object, name) => {
		assert.ok(object instanceof City)
		assert.equal(name, 'code')
		return object[name].toLowerCase()
	} })
	try {
		const { dao, queries } = datasource([])
		const operand = between('AA', 'ZZ')
		await dao.select(Invoice, [], { 'city.code': operand })
		await dao.count(Invoice, { 'city.code': operand })
		await dao.search(Invoice, { 'city.code': operand })
		assert.deepEqual(operand.value, ['AA', 'ZZ'])
		assert.deepEqual(queries.map(query => query.values), [['aa', 'zz'], ['aa', 'zz'], ['aa', 'zz']])
		assert.ok(queries.every(query => query.sql.includes(' BETWEEN ? AND ?')))
	}
	finally { configure() }
})

test('between validates each relation identity and binds each operand separately', async () => {
	const { dao, queries } = datasource([])
	await dao.select(Invoice, [], { city: between({ id: 3 }, { id: 8 }) })
	assert.deepEqual(queries[0].values, [3, 8])
	for (const operand of [between(1, {}), between([1], 2), between(1, greater(2))]) {
		await assert.rejects(dao.select(Invoice, [], { city: operand }), error => error instanceof SelectionError)
	}
	assert.equal(queries.length, 1)
})

test('custom functions supply their SQL and any number of operands for conversion', async () => {
	class Custom extends SqlFunction
	{
		build()
		{
			return { sql: ' IN (?, ?, ?)', values: ['AA', 'BB', 'CC'] }
		}
	}
	configure({ applySaveTransformer: async (object, name) => object[name].toLowerCase() })
	try {
		const { dao, queries } = datasource([])
		await dao.select(Invoice, [], { 'city.code': new Custom('custom', '', undefined) })
		assert.match(queries[0].sql, / IN \(\?, \?, \?\)/)
		assert.deepEqual(queries[0].values, ['aa', 'bb', 'cc'])
		await dao.count(Invoice, { 'city.code': new SqlFunction('present', ' IS NOT NULL', []) })
		assert.match(queries[1].sql, / IS NOT NULL/)
		assert.deepEqual(queries[1].values, [])
	}
	finally { configure() }
})

test('criteria use final owners and preserve trusted operators and caller inputs', async () => {
	configure({ applySaveTransformer: async (object, name) => {
		assert.ok(object instanceof City)
		assert.equal(name, 'code')
		return object[name].toLowerCase()
	} })
	const { dao, queries } = datasource()
	const operand = greater('FR')
	await dao.select(Invoice, [], { 'city.code': operand })
	await dao.count(Invoice, { 'city.code': operand })
	assert.equal(operand.value, 'FR')
	assert.deepEqual(queries.map(query => query.values), [['fr'], ['fr']])
	assert.ok(queries.every(query => query.sql.includes(' > ?')))
	configure()
})

test('date null criteria and presence functions compare zero dates without NULL predicates', async () => {
	const columns = definitions.get(City)
	columns.date = { name: 'date', class: { type: City }, type: { type: Date } }
	const { dao, queries } = datasource([])
	for (const [criterion, operator] of [[null, '='], [undefined, '='], ['', '='],
		[isNull(), '='], [isNotNull(), '<>']]) {
		await dao.select(Invoice, [], { 'city.date': criterion })
		await dao.count(Invoice, { 'city.date': criterion })
		for (const query of queries.slice(-2)) {
			assert.ok(query.sql.includes(` ${operator} ?`))
			assert.doesNotMatch(query.sql, /IS (NOT )?NULL/)
			assert.deepEqual(query.values, ['0000-00-00'])
		}
	}
	await dao.count(Invoice, { 'city.name': isNull() })
	assert.match(queries.at(-1).sql, /IS NULL/)
	delete columns.date
})

test('validation precedes connection and conversion errors preserve path and cause', async () => {
	const { dao, queries } = datasource()
	for (const options of [{}, 'SQL', [new Limit(1), new Limit(2)], new Identifiers([Infinity])]) {
		await assert.rejects(() => dao.select(Invoice, [], {}, options), { code: 'unsupported-option' })
	}
	await assert.rejects(() => dao.select(Invoice, ['number', ['number']]), { code: 'invalid-path' })
	assert.equal(queries.length, 0)
	const cause = new Error('conversion')
	configure({ applyReadTransformer: () => { throw cause } })
	await assert.rejects(() => dao.select(Invoice, ['city.name']), error =>
		error instanceof SelectionError && error.code === 'conversion'
		&& error.path === 'city.name' && error.cause === cause)
	configure({ applySaveTransformer: () => ignored })
	await assert.rejects(() => dao.count(Invoice, { 'city.name': 'x' }), { code: 'conversion' })
	configure()
})

test('identity values preserve large integers and null relation cells', async () => {
	const { dao } = datasource([{ t0: { id: 9007199254740993n }, t1: { id: null } }])
	const result = await dao.select(Invoice, ['city', 'city.name'])
	assert.equal(result.rows[0].rootId, 9007199254740993n)
	assert.deepEqual(result.rows[0].cells, [{ kind: 'absent', at: 'city' }, { kind: 'absent', at: 'city' }])
})

test('unsupported adapters reject without invoking full entity search', async () => {
	class Unsupported extends DataSource
	{

		search()
		{
			throw new Error('No search fallback')
		}

	}
	await assert.rejects(() => new Unsupported().select(Invoice, ['number']), { code: 'unsupported-selection' })
})

test('batched relation identities become one parameterised IN query and reject invalid ids', async () => {
	configure()
	const { dao, queries } = datasource()
	await dao.select(Invoice, ['number'], { city: [3, 4] })
	assert.equal(queries.length, 1)
	assert.match(queries[0].sql, /IN \(\?, \?\)/)
	assert.deepEqual(queries[0].values, [3, 4])
	await dao.select(Invoice, [], { city: [] })
	assert.match(queries[1].sql, /1 = 0/)
	await assert.rejects(dao.select(Invoice, [], { city: [3, {}] }), { code: 'conversion' })
	assert.equal(queries.length, 2)
})


test('logical groups and property functions convert every operand through its final property', async () => {
	const { AND, OR, and, between, or } = require('@itrocks/sql-functions')
	configure({ applySaveTransformer: (object, name) => name === 'number' ? Number(object[name]) : object[name] })
	const { dao, queries } = datasource()
	const criteria = { [OR]: { number: or('1', and(between('2', '3'), '4')), [AND]: { 'city.name': 'Paris' } } }
	await dao.select(Invoice, ['number'], criteria)
	await dao.count(Invoice, criteria)
	assert.deepEqual(queries[0].values, [1, 2, 3, 4, 'Paris'])
	assert.deepEqual(queries[1].values, queries[0].values)
	assert.match(queries[0].sql, / OR /)
	configure()
})
