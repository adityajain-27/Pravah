import { AppError } from "../shared/errors/app.error.js";

export const validate = (schemas) => (req, res, next) => {
  for (const key of ["params", "body", "query"]) {
    const schema = schemas[key];
    if (!schema) continue;

    const result = schema.safeParse(req[key]);
    if (!result.success) {
      return next(AppError.badRequest("Validation failed", {
        in: key,
        issues: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      }));
    }

    // req.query is getter-only in Express 5 — cannot assign directly
    if (key === "query") req.validatedQuery = result.data;
    else req[key] = result.data;
  }
  next();
};
