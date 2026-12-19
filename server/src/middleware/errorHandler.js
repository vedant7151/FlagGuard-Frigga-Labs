export function invalidRequest(res) {
  return res.status(400).json({ error: { code: "INVALID_REQUEST", message: "Invalid evaluation request." } });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.status >= 400 && error.status < 500) return invalidRequest(res);
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Unable to process request." } });
}
