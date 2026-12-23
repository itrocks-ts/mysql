import { JsonLeaf } from './json-leaf';
export declare class StoreModel {
    scratch: string;
    detail: JsonLeaf;
    hidden: string;
    items: JsonLeaf[];
    title: string;
    private _label;
    get label(): string;
    set label(value: string);
    get calculated(): string;
    set ignored(value: string);
    constructor(scratch?: string);
}
