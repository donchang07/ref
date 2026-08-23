// 연동: 모니터링 시스템 (읽기, 1분 1회)
import { listAlarms } from '../repo.js';
export const alarms = (limit) => listAlarms(limit);
