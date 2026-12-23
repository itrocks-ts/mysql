import { File }   from '@itrocks/class-file'
import { Store }  from '@itrocks/store'
import { Unique } from '@itrocks/unique'

@File(__filename)
export class JsonLeaf
{

	child?: JsonLeaf = undefined

	count: bigint = 0n

	@Unique()
	code: string = ''

	date: Date = new Date('2026-01-01T00:00:00Z')

	name: string = ''

	note?: string = undefined

	@Store(false)
	transient: string = 'local'

}
