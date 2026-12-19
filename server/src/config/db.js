import mongoose from "mongoose";

export function connectDatabase(uri) {
  const options = { serverSelectionTimeoutMS: 5000 };
  // Keep the original connection string intact so authentication and query options are preserved.
  if (/^mongodb(?:\+srv)?:\/\/[^/?]+\/?(?:\?|$)/.test(uri)) {
    options.dbName = "flagguard";
  }
  return mongoose.connect(uri, options);
}

export function disconnectDatabase() {
  return mongoose.disconnect();
}

export function databaseReady() {
  return mongoose.connection.readyState === 1;
}
