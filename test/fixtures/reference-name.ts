import { File }     from '@itrocks/class-file'
import { Store }    from '@itrocks/store'
import { JsonLeaf } from './json-leaf'

@File(__filename)
@Store('reference_names')
export class ReferenceName
{

	@Store('customReference')
	relatedRecord?: JsonLeaf = undefined

}
