import { AsyncLocalStorage }   from 'node:async_hooks'
import { createHash }          from 'node:crypto'
import type { TableLock }      from './connection-scope'
import { withConnectionScope } from './connection-scope'
import type { Mysql }          from './mysql'

const runningLocks = new AsyncLocalStorage<ReadonlyMap<TableLock, Pick<TableLock, 'queue'>>>()

export function withTableLock<T>(mysql: Mysql, table: string, task: () => Promise<T>, timeout: number)
{
	if (!Number.isFinite(timeout) || timeout < 0) {
		throw new RangeError('Invalid MySQL table lock timeout')
	}
	const name = createHash('sha256').update(mysql.config.database + '\0' + table).digest('hex')

	return withConnectionScope(mysql, async scope => {
		let lock = scope.locks.get(name)
		if (!lock) {
			const acquire = scope.connection!.query<{ acquired: bigint | number | null }[]>(
				'SELECT GET_LOCK(?, ?) AS acquired', [name, timeout]
			).then(rows => {
				if (Number(rows[0]?.acquired) !== 1) {
					throw new Error('Could not acquire MySQL table lock for ' + table)
				}
			}).catch(error => {
				scope.locks.delete(name)
				throw error
			})
			lock = { acquire, queue: Promise.resolve() }
			scope.locks.set(name, lock)
		}
		await lock.acquire
		const active  = runningLocks.getStore()
		const queue   = active?.get(lock) ?? lock
		const context = new Map(active).set(lock, { queue: Promise.resolve() })
		const result  = queue.queue.then(() => runningLocks.run(context, task))
		queue.queue   = result.then(() => undefined, () => undefined)
		return result
	})
}
