// Logs one line per request when the response has finished:
//   GET /api/books?page=2 -> 200 (12 ms)
// Only the method, URL, status and duration: never the body (it may contain a
// password) and never the Authorization header (it contains the token).
export function requestLogger(req, res, next) {
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms.toFixed(1)} ms)`);
  });
  next();
}
