import { AsyncLocalStorage }    from 'node:async_hooks'
import type { ConnectionScope } from './connection-scope'
import { withConnectionScope }  from './connection-scope'
import type { Mysql }           from './mysql'

const activeTransactions = new AsyncLocalStorage<ReadonlySet<ConnectionScope>>()

async function runNested<T>(scope: ConnectionScope, task: () => Promise<T>)
{
	scope.depth ++
	try {
		return await task()
	}
	catch (error) {
		scope.rollbackOnly = true
		throw error
	}
	finally {
		scope.depth --
	}
}

async function runTransaction<T>(scope: ConnectionScope, task: () => Promise<T>)
{
	const connection = scope.connection!
	await connection.beginTransaction()
	scope.depth        = 1
	scope.rollback     = []
	scope.rollbackOnly = false
	try {
		const result = await task()
		if (scope.rollbackOnly) {
			throw new Error('A nested MySQL transaction failed')
		}
		await connection.commit()
		return result
	}
	catch (error) {
		const failures = [error]
		try {
			await connection.rollback()
		}
		catch (rollbackError) {
			failures.push(rollbackError)
		}
		for (const undo of scope.rollback.reverse()) {
			try {
				undo()
			}
			catch (undoError) {
				failures.push(undoError)
			}
		}
		if (failures.length > 1) {
			throw new AggregateError(failures, 'MySQL transaction and rollback failed')
		}
		throw error
	}
	finally {
		scope.depth    = 0
		scope.rollback = []
	}
}

export function transaction<T>(mysql: Mysql, task: () => Promise<T>)
{
	return withConnectionScope(mysql, scope => {
		const active = activeTransactions.getStore()
		if (active?.has(scope)) {
			return runNested(scope, task)
		}
		const context = new Set(active).add(scope)
		const result  = scope.transactionQueue.then(() => activeTransactions.run(context, () => runTransaction(scope, task)))
		scope.transactionQueue = result.then(() => undefined, () => undefined)
		return result
	})
}
