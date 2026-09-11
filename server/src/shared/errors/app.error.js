export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = "AppError";
    this.status = status;      // HTTP status
    this.code = code;          // stable machine string for the frontend
    this.details = details;    // optional structured extra
    this.isOperational = true; // "expected" — do not alert on these
  }

  static badRequest(msg, details)                { return new AppError(400, "BAD_REQUEST", msg, details); }
  static unauthorized(msg = "Not authenticated") { return new AppError(401, "UNAUTHENTICATED", msg); }
  static forbidden(msg = "Not permitted")        { return new AppError(403, "FORBIDDEN", msg); }
  static notFound(msg = "Not found")             { return new AppError(404, "NOT_FOUND", msg); }
  static conflict(msg, details)                  { return new AppError(409, "CONFLICT", msg, details); }
  static unprocessable(msg, details)             { return new AppError(422, "UNPROCESSABLE", msg, details); }
  static tooMany(msg = "Too many requests")      { return new AppError(429, "RATE_LIMITED", msg); }
  static upstream(msg, details)                  { return new AppError(502, "UPSTREAM_FAILED", msg, details); }
  static unavailable(msg, details)               { return new AppError(503, "UNAVAILABLE", msg, details); }
}
