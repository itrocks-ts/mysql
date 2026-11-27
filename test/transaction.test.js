const assert = require('node:assert/strict')
const test   = require('node:test')
const { Mysql } = require('@itrocks/mysql')

class TestMysql extends Mysql
{
	events = []
	connections = 0

	async connect()
	{
		const id = ++ this.connections
		this.events.push([id, 'connect'])
		return this.connection = {
			beginTransaction: async () => { this.events.push([id, 'begin']) },
			commit: async () => { this.events.push([id, 'commit']) },
			end: async () => { this.events.push([id, 'end']) },
			query: async (sql, values) => {
				this.events.push([id, sql, ...values])
				return [{ acquired: 1 }]
			},
			rollback: async () => { this.events.push([id, 'rollback']) }
		}
	}
}

class WorkItem {}

test('nested transactions share a connection and only commit at the outer boundary', async () => {
	const mysql = new TestMysql({ database: 'recipe' })
	const shared = await mysql.connect()
	const result = await mysql.transaction(async () => {
		const scoped = mysql.connection
		assert.notEqual(scoped, shared)
		assert.equal(mysql.inTransaction, true)
		return mysql.transaction(async () => {
			assert.equal(mysql.connection, scoped)
			return 'ok'
		})
	})
	assert.equal(result, 'ok')
	assert.equal(mysql.connection, shared)
	assert.equal(mysql.inTransaction, false)
	assert.deepEqual(mysql.events, [[1, 'connect'], [2, 'connect'], [2, 'begin'], [2, 'commit'], [2, 'end']])
})

test('a failed nested transaction rolls back the outer transaction even when caught by the caller', async () => {
	const mysql = new TestMysql({ database: 'recipe' })
	await assert.rejects(mysql.transaction(async () => {
		await assert.rejects(mysql.transaction(async () => { throw new Error('failed') }), /failed/)
	}), /nested MySQL/)
	assert.deepEqual(mysql.events, [[1, 'connect'], [1, 'begin'], [1, 'rollback'], [1, 'end']])
})

test('a class lock remains held through commit and reuses the lock in nested scopes', async () => {
	const mysql = new TestMysql({ database: 'recipe' })
	await mysql.withTableLock(WorkItem, () => mysql.transaction(async () => {
		await mysql.withTableLock(WorkItem, async () => { assert.ok(mysql.inTransaction) })
	}))
	const [connect, lock, begin, commit, end] = mysql.events
	assert.deepEqual(connect, [1, 'connect'])
	assert.equal(lock[1], 'SELECT GET_LOCK(?, ?) AS acquired')
	assert.match(lock[2], /^[0-9a-f]{64}$/)
	assert.equal(lock[3], 30)
	assert.deepEqual([begin, commit, end], [[1, 'begin'], [1, 'commit'], [1, 'end']])
})

test('concurrent transactions use independent connections', async () => {
	const mysql = new TestMysql({ database: 'recipe' })
	const first = Promise.withResolvers()
	const second = Promise.withResolvers()
	await Promise.all([
		mysql.transaction(async () => {
			first.resolve(mysql.connection)
			const other = await second.promise
			assert.notEqual(mysql.connection, other)
		}),
		mysql.transaction(async () => {
			second.resolve(mysql.connection)
			const other = await first.promise
			assert.notEqual(mysql.connection, other)
		})
	])
	assert.equal(mysql.connections, 2)
})

test('two lock callbacks on the same table queue inside an outer transaction', async () => {
	const mysql = new TestMysql({ database: 'recipe' })
	const trace = []
	const finish = Promise.withResolvers()
	await mysql.transaction(async () => {
		const first = mysql.withTableLock(WorkItem, async () => {
			trace.push('first started')
			await finish.promise
			trace.push('first finished')
		})
		const second = mysql.withTableLock(WorkItem, async () => { trace.push('second') })
		finish.resolve()
		await Promise.all([first, second])
	})
	assert.deepEqual(trace, ['first started', 'first finished', 'second'])
	assert.equal(mysql.events.filter(([, event]) => event.startsWith('SELECT')).length, 1)
})

test('rollback restores changes from successful nested callbacks in reverse order', async () => {
	const mysql = new TestMysql({ database: 'recipe' })
	const trace = []
	await assert.rejects(mysql.transaction(async () => {
		mysql.onRollback(() => { trace.push('first') })
		await mysql.transaction(async () => {
			mysql.onRollback(() => { trace.push('second') })
		})
		throw new Error('abort')
	}), /abort/)
	assert.deepEqual(trace, ['second', 'first'])
})

test('parallel children of a table lock reuse its connection and execute in order', async () => {
	const mysql = new TestMysql({ database: 'recipe' })
	const trace = []
	await mysql.withTableLock(WorkItem, async () => {
		await Promise.all([
			mysql.withTableLock(WorkItem, async () => {
				trace.push('first started')
				await Promise.resolve()
				trace.push('first finished')
			}),
			mysql.withTableLock(WorkItem, async () => { trace.push('second') })
		])
	})
	assert.deepEqual(trace, ['first started', 'first finished', 'second'])
	assert.equal(mysql.connections, 1)
})

test('separate transactions started inside one lock commit in sequence', async () => {
	const mysql = new TestMysql({ database: 'recipe' })
	await mysql.withTableLock(WorkItem, () => Promise.all([
		mysql.transaction(async () => { mysql.events.push([1, 'first']) }),
		mysql.transaction(async () => { mysql.events.push([1, 'second']) })
	]))
	assert.deepEqual(mysql.events.map(([, event]) => event), [
		'connect', 'SELECT GET_LOCK(?, ?) AS acquired', 'begin', 'first', 'commit', 'begin', 'second', 'commit', 'end'
	])
})
