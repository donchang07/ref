// 연동: 가맹점 관리 (읽기, 일 1회 동기화 가정)
import { searchMerchants, getMerchant } from '../repo.js';
export const search = (q, opts) => searchMerchants(q, opts);
export const detail = (code) => getMerchant(code);
