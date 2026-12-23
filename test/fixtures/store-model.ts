import { File }     from '@itrocks/class-file'
import { JSON }     from '@itrocks/store'
import { Store }    from '@itrocks/store'
import { JsonLeaf } from './json-leaf'

@File(__filename)
@Store('store_contract')
export class StoreModel
{

	@Store('detail_json', JSON)
	detail: JsonLeaf = new JsonLeaf()

	@Store(false)
	hidden: string = 'local'

	@Store(JSON, 'items_json')
	items: JsonLeaf[] = []

	@Store('other')
	title: string = ''

	@Store(false)
	private _label: string = ''

	@Store('label_value')
	get label(): string
	{ return this._label }

	set label(value: string)
	{ this._label = value }

	@Store(false)
	get calculated(): string
	{ throw new Error('Excluded getter evaluated') }

	@Store(false)
	set ignored(value: string)
	{ throw new Error(value) }

	constructor(@Store(false) public scratch: string = '') {}

}
