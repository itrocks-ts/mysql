"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StoreModel = void 0;
const class_file_1 = require("@itrocks/class-file");
const store_1 = require("@itrocks/store");
const store_2 = require("@itrocks/store");
const json_leaf_1 = require("./json-leaf");
let StoreModel = class StoreModel {
    scratch;
    detail = new json_leaf_1.JsonLeaf();
    hidden = 'local';
    items = [];
    title = '';
    _label = '';
    get label() { return this._label; }
    set label(value) { this._label = value; }
    get calculated() { throw new Error('Excluded getter evaluated'); }
    set ignored(value) { throw new Error(value); }
    constructor(scratch = '') {
        this.scratch = scratch;
    }
};
exports.StoreModel = StoreModel;
__decorate([
    (0, store_2.Store)('detail_json', store_1.JSON)
], StoreModel.prototype, "detail", void 0);
__decorate([
    (0, store_2.Store)(false)
], StoreModel.prototype, "hidden", void 0);
__decorate([
    (0, store_2.Store)(store_1.JSON, 'items_json')
], StoreModel.prototype, "items", void 0);
__decorate([
    (0, store_2.Store)('other')
], StoreModel.prototype, "title", void 0);
__decorate([
    (0, store_2.Store)(false)
], StoreModel.prototype, "_label", void 0);
__decorate([
    (0, store_2.Store)('label_value')
], StoreModel.prototype, "label", null);
__decorate([
    (0, store_2.Store)(false)
], StoreModel.prototype, "calculated", null);
__decorate([
    (0, store_2.Store)(false)
], StoreModel.prototype, "ignored", null);
exports.StoreModel = StoreModel = __decorate([
    (0, class_file_1.File)(__filename),
    (0, store_2.Store)('store_contract'),
    __param(0, (0, store_2.Store)(false))
], StoreModel);
