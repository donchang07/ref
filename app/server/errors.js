export class AppError extends Error {
  constructor(code, status, message, fields) {
    super(message); this.code = code; this.status = status; this.fields = fields;
  }
}
export const unauthenticated = (m = '로그인이 필요합니다') => new AppError('UNAUTHENTICATED', 401, m);
export const forbidden = (m = '권한이 없습니다') => new AppError('FORBIDDEN', 403, m);
export const notFound = (m = '대상을 찾을 수 없습니다') => new AppError('NOT_FOUND', 404, m);
export const validation = (m, fields) => new AppError('VALIDATION', 400, m, fields);
export const conflict = (m) => new AppError('CONFLICT', 409, m);
export const upstreamDown = (m = '연동 시스템 조회에 실패했습니다') => new AppError('UPSTREAM_DOWN', 503, m);
