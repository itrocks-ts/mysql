import assert            from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test }          from 'node:test'

const require = createRequire(import.meta.url)
const { Mysql, mysqlDependsOn } = require('@itrocks/mysql')
const { ReflectToTable } = require('@itrocks/reflect-to-schema')
const { SchemaToMysql } = require('@itrocks/schema-to-mysql')
const { toColumn } = require('@itrocks/rename')
const { JSON: JSON_STORE, Store, storeFormatOf, storeOf } = require('@itrocks/store')
const { StoreModel } = require('./fixtures/store-model.js')
const { JsonLeaf } = require('./fixtures/json-leaf.js')
const { bindSqlProjection } = require('@itrocks/framework/sql-projection')

bindSqlProjection()
mysqlDependsOn({
	applyReadTransformer: (record, name) => record[name],
	applySaveTransformer: (object, name) => object[name],
	columnOf:             toColumn,
	storeOf
})
const dao = new Mysql({})

test('JSON objects and lists round-trip typed values without related saves', async () =>
{
	const object = new StoreModel()
	object.detail.code  = 'one'
	object.detail.count = 9007199254740993123n
	object.detail.child = Object.assign(new JsonLeaf(), { code: 'nested' })
	const leaf = new JsonLeaf()
	leaf.code = 'two'
	object.items.push(leaf)
	const [values, deferred] = await dao.valuesToDb(object)
	assert.equal(JSON.parse(values.detail_json).transient, undefined)
	assert.deepEqual(deferred, [])
	const read = await dao.valuesFromDb({
		detail: values.detail_json,
		items:  JSON.parse(values.items_json),
		title:  'renamed'
	}, StoreModel)
	assert.ok(read.detail instanceof JsonLeaf)
	assert.ok(read.detail.date instanceof Date)
	assert.ok(read.items[0] instanceof JsonLeaf)
	assert.equal(read.detail.code, 'one')
	assert.equal(read.detail.count, 9007199254740993123n)
	assert.ok(read.detail.child instanceof JsonLeaf)
	assert.equal(read.detail.child.code, 'nested')
	object.detail.child = object.detail
	await assert.rejects(dao.valuesToDb(object), /Circular JSON value/)
	assert.equal(read.items[0].code, 'two')
	assert.equal(read.title, 'renamed')
	assert.equal(read.detail.transient, 'local')
})

test('partial updates omit absent reflected properties and persist inherited getters', async () =>
{
	const object = Object.create(StoreModel.prototype)

	object.id    = 42
	object.label = 'updated accessor'
	object.title = 'updated title'

	const [values, deferred] = await dao.valuesToDb(object)
	assert.equal(Object.hasOwn(object, 'label'), false)
	assert.deepEqual(values, {
		id:          42,
		label_value: 'updated accessor',
		other:       'updated title'
	})
	assert.deepEqual(deferred, [])

	object.detail = Object.assign(new JsonLeaf(), { code: 'updated JSON' })

	const [withJson] = await dao.valuesToDb(object)
	assert.equal(JSON.parse(withJson.detail_json).code, 'updated JSON')
	assert.equal(Object.hasOwn(withJson, 'items_json'), false)
})

test('property exclusions include accessors and constructor parameter properties', async () =>
{
	assert.equal(require('@itrocks/lazy-loading').initClass(StoreModel), undefined)
	const object = new StoreModel('scratch')
	object.label = 'persisted accessor'
	assert.equal(storeOf(object, 'scratch'), false)
	assert.equal(storeOf(object, 'detail'), 'detail_json')
	assert.equal(storeFormatOf(object, 'items'), JSON_STORE)
	assert.equal(storeFormatOf(object, 'detail'), JSON_STORE)
	assert.equal(storeFormatOf(object, 'scratch'), false)
	assert.equal(storeFormatOf(StoreModel), undefined)
	assert.equal(storeFormatOf(object), undefined)
	assert.equal(storeFormatOf(object, 'title'), undefined)
	assert.equal(storeOf(object, 'title'), 'other')
	assert.equal(storeOf(new JsonLeaf(), 'nomPropriete'), 'nom_propriete')
	assert.equal(Object.hasOwn(require('@itrocks/store'), 'propertyStoreOf'), false)
	assert.equal(Object.hasOwn(require('@itrocks/store'), 'propertyStoreNameOf'), false)
	assert.equal(storeOf(object, 'calculated'), false)
	assert.equal(storeOf(object, 'ignored'), false)
	const [values, deferred] = await dao.valuesToDb(object)
	assert.deepEqual(Object.keys(values).sort(), ['detail_json', 'items_json', 'label_value', 'other'])
	assert.deepEqual(deferred, [])
	assert.equal(values.label_value, 'persisted accessor')
	class Derived extends StoreModel {}
	assert.equal(storeOf(Derived, 'hidden'), false)
	assert.equal(storeOf(Derived, 'title'), 'other')
	assert.equal(storeOf(new JsonLeaf(), 'code'), 'code')
	assert.equal(storeOf(Derived, 'title'), 'other')
	assert.equal(storeOf(object, 'detail'), 'detail_json')
	assert.equal(storeOf(object, 'items'), 'items_json')
	assert.equal(storeOf(StoreModel), 'store_contract')
	const query = dao.propertiesToSqlSelect(StoreModel)
	assert.ok(query.includes('other'))
	assert.ok(query.includes('title'))
	assert.ok(!query.includes('hidden'))
	assert.ok(!query.includes('scratch'))
	const read = await dao.valuesFromDb({ hidden: 'database', scratch: 'database' }, StoreModel)
	assert.equal(read.hidden, 'local')
	assert.equal(read.scratch, '')
})

test('queries use explicit columns, exclude transient criteria, and traverse JSON without joins', async () =>
{
	const queries = []
	dao.querySelection = async query => { queries.push(query); return [] }
	await dao.search(StoreModel, { title: 'hello', 'detail.code': 'one' })
	assert.ok(queries[0].sql.includes('other'))
	assert.ok(queries[0].sql.includes('JSON_EXTRACT'))
	assert.ok(!queries[0].sql.includes('JOIN'))
	await assert.rejects(dao.search(StoreModel, { hidden: 'x' }))
	await dao.search(StoreModel, { 'items.code': 'two' })
	assert.ok(queries[1].sql.includes('MEMBER OF'))
	await assert.rejects(dao.select(StoreModel, ['items.code']), error => error.code === 'multiple-values')
})

test('schema excludes transient fields and creates JSON scalar and multi-valued indexes', () =>
{
	const table = new ReflectToTable().convert(StoreModel)
	assert.deepEqual(
		table.columns.map(column => column.name).sort(),
		['detail_json', 'id', 'items_json', 'label_value', 'other']
	)
	assert.equal(table.columns.find(column => column.name === 'detail_json').type.name, 'json')
	const sql = new SchemaToMysql().sql(table)
	assert.ok(sql.includes('JSON_EXTRACT'))
	assert.ok(sql.includes(' ARRAY'))
	assert.ok(!sql.includes('transient'))
})

test('store names exclude reference suffixes even for explicit names', () =>
{
	const { ReferenceName } = require('./fixtures/reference-name.js')
	Store('json_leaf')(JsonLeaf)
	try {
		const object = new ReferenceName()
		assert.equal(storeOf(object, 'relatedRecord'), 'customReference')
		const { ReflectProperty } = require('@itrocks/reflect')
		assert.equal(dao.columnName(new ReflectProperty(object, 'relatedRecord')), 'customReference_id')
		const table = new ReflectToTable().convert(ReferenceName)
		assert.ok(table.columns.some(column => column.name === 'customReference_id'))
	}
	finally {
		Store(false)(JsonLeaf)
	}
})
