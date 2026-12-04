/* Object capabilities and row-scoped appearance edits shared by panel controls. */
import type { ObjectAttributes } from '../../presentation/attributes'
import type { AttributeObject } from '../../presentation/objects'
export type { AttributeObject } from '../../presentation/objects'

export interface AttributeEntry { object: AttributeObject; attributes: ObjectAttributes }
export type AttributeValues = Partial<ObjectAttributes> & { locked?: boolean }
export interface AttributeChange { row: number; patch: AttributeValues }
export type AttributePatch = AttributeValues | ((entry: AttributeEntry) => AttributeValues)
