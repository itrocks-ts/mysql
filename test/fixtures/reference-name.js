"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReferenceName = void 0;
const class_file_1 = require("@itrocks/class-file");
const store_1 = require("@itrocks/store");
let ReferenceName = class ReferenceName {
    relatedRecord = undefined;
};
exports.ReferenceName = ReferenceName;
__decorate([
    (0, store_1.Store)('customReference')
], ReferenceName.prototype, "relatedRecord", void 0);
exports.ReferenceName = ReferenceName = __decorate([
    (0, class_file_1.File)(__filename),
    (0, store_1.Store)('reference_names')
], ReferenceName);
