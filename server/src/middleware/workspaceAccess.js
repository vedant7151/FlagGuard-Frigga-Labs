// Hold the lease until the handler settles, even if the client disconnects.
export function workspaceAccess(handler, { reset = false } = {}) {
  return async (req, res) => {
    const access = req.app.locals.workspaceAccess;
    if (access.resetting || (reset && access.active > 0)) {
      return res.status(409).json({ error: { code: "WORKSPACE_BUSY", message: "Retry when the workspace is idle." } });
    }
    if (!reset && access.interrupted) {
      return res.status(503).json({ error: { code: "RESET_PENDING", message: "Retry the confirmed demo reset." } });
    }
    if (reset) access.resetting = true;
    else access.active++;
    try {
      await handler(req, res);
    } finally {
      if (reset) access.resetting = false;
      else access.active--;
    }
  };
}
