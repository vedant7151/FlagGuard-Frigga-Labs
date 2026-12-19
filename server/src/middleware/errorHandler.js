import mongoose from "mongoose";
import { InvalidTransitionError } from "../domain/lifecycle.js";
import { MissingFlagError } from "../services/flagService.js";

export function invalidRequest(res) {
  return res.status(400).json({ error: { code: "INVALID_REQUEST", message: "Invalid request." } });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof MissingFlagError) {
    return res.status(404).json({ error: { code: "FLAG_NOT_FOUND", message: "Flag not found." } });
  }
  if (error instanceof InvalidTransitionError) {
    return res.status(409).json({ error: { code: "INVALID_TRANSITION", message: error.message } });
  }
  if (error.code === 11000) {
    return res.status(409).json({ error: { code: "DUPLICATE_FLAG", message: "Flag key already exists." } });
  }
  if (error instanceof mongoose.Error.VersionError) {
    return res.status(409).json({ error: { code: "VERSION_CONFLICT", message: "Flag changed. Reload and retry." } });
  }
  if (error instanceof mongoose.Error.ValidationError) return invalidRequest(res);
  if (error.status >= 400 && error.status < 500) return invalidRequest(res);
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Unable to process request." } });
}
