import type { Connection }   from 'mariadb'
import { AsyncLocalStorage } from 'node:async_hooks'
import type { Mysql }        from './mysql'

export interface TableLock
{
	acquire: Promise<void>
	queue:   Promise<void>
}

export interface ConnectionScope
{
	connection?:      Connection
	depth:            number
	locks:            Map<string, TableLock>
	rollback:         (() => void)[]
	rollbackOnly:     boolean
	transactionQueue: Promise<void>
}

const scopes = new AsyncLocalStorage<ReadonlyMap<Mysql, ConnectionScope>>()

export function connectionScope(mysql: Mysql)
{
	return scopes.getStore()?.get(mysql)
}

export async function withConnectionScope<T>(mysql: Mysql, task: (scope: ConnectionScope) => Promise<T>)
{
	const current = connectionScope(mysql)
	if (current) {
		return task(current)
	}

	const scope: ConnectionScope = {
		depth: 0, locks: new Map(), rollback: [], rollbackOnly: false, transactionQueue: Promise.resolve()
	}
	const context = new Map(scopes.getStore()).set(mysql, scope)
	return scopes.run(context, async () => {
		try {
			await mysql.connect()
			return await task(scope)
		}
		finally {
			await mysql.close()
		}
	})
}
