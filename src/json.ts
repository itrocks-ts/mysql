import { isAnyType }          from '@itrocks/class-type'
import type { Type }          from '@itrocks/class-type'
import { CollectionType }     from '@itrocks/property-type'
import { PropertyType }       from '@itrocks/property-type'
import { RecordType }         from '@itrocks/property-type'
import { ReflectClass }       from '@itrocks/reflect'
import { ReflectProperty }    from '@itrocks/reflect'
import { JSON as JSON_STORE } from '@itrocks/store'
import { storeFormatOf }      from '@itrocks/store'
import { storeOf }            from '@itrocks/store'

function convert(value: any, propertyType: PropertyType | undefined, read: boolean, parents: Set<object>): any
{
	if (value == null) return value
	if (!propertyType) {
		throw new TypeError('Missing JSON property type')
	}
	if (propertyType instanceof CollectionType) {
		if (!Array.isArray(value)) {
			throw new TypeError('Expected a JSON array')
		}
		if (parents.has(value)) {
			throw new TypeError('Circular JSON value')
		}
		const nested = new Set(parents).add(value)
		return value.map(item => convert(item, propertyType.elementType, read, nested))
	}
	const type = propertyType.lead
	if (type === Date) {
		return read
			? new Date(value)
			: value.toISOString()
	}
	if (type === BigInt) {
		return read
			? BigInt(value)
			: String(value)
	}
	if ([Boolean, Number, String].includes(type as any)) return value
	if ((typeof value !== 'object') || Array.isArray(value)) {
		throw new TypeError('Expected a JSON object')
	}
	if (parents.has(value)) {
		throw new TypeError('Circular JSON value')
	}
	const nested = new Set(parents).add(value)
	if ((propertyType instanceof RecordType) || (type === Object)) {
		const result = Object.create(null)
		for (const [name, item] of Object.entries(value)) {
			if (['__proto__', 'constructor', 'prototype'].includes(name)) {
				throw new TypeError('Invalid JSON key')
			}
			result[name] = (propertyType instanceof RecordType)
				? convert(item, propertyType.elementType, read, nested)
				: item
		}
		return result
	}
	if (!isAnyType(type)) {
		throw new TypeError('Unsupported JSON property type')
	}
	const result = read
		? new type()
		: Object.create(null)
	for (const property of new ReflectClass(type).properties) {
		const name    = String(property.name)
		const storage = storeOf(type, property.name)
		if (storage === false) continue
		const key = ((typeof storage === 'string') && storage) || name
		if (['__proto__', 'constructor', 'prototype'].includes(key)) {
			throw new TypeError('Invalid JSON key')
		}
		const source = read ? key : name
		if (read && !Object.hasOwn(value, source)) continue
		const item = convert(value[source], property.type, read, nested)
		if (!read && (item === undefined)) continue
		result[read ? name : key] = item
	}
	return result
}

export function isJson(property: ReflectProperty<any>): boolean
{
	return storeFormatOf(property.class.type, property.name) === JSON_STORE
}

export function jsonProjectionContext<T extends { object: object }>(
	contexts:   Map<string, T | null>,
	path:       string,
	propertyAt: (path: string) => ReflectProperty<any>,
	create:     (type: Type) => T
): T | null | undefined
{
	if (contexts.has(path)) {
		return contexts.get(path)
	}
	let parent = contexts.get('')
	let prefix = ''
	for (const name of path.split('.')) {
		prefix = prefix
			? (prefix + '.' + name)
			: name
		let item = contexts.get(prefix)
		if (item === undefined) {
			const type = propertyAt(prefix).type.lead
			if (!isAnyType(type)) return
			item = create(type)
			contexts.set(prefix, item)
			if (parent) {
				Object.defineProperty(parent.object, name,
					{ configurable: true, enumerable: true, value: item.object, writable: true })
			}
		}
		parent = item
	}
	return parent
}

export function readJson(value: unknown, property: ReflectProperty<any>)
{
	if (typeof value === 'string') {
		value = JSON.parse(value)
	}
	return convert(value, property.type, true, new Set())
}

export function saveJson(value: unknown, property: ReflectProperty<any>)
{
	if (value == null) return null
	return JSON.stringify(convert(value, property.type, false, new Set()))
}
