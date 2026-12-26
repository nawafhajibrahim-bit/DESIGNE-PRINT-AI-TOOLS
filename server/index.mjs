import http from 'node:http';
import { createApiMiddleware } from './middleware.mjs';

const PORT = Number(process.env.AI_PRINT_STUDIO_PORT || 8787);
const HOST = '127.0.0.1';
const apiMiddleware = createApiMiddleware();

const server = http.createServer((req, res) => {
  apiMiddleware(req, res, () => {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Not found' }));
  });
});

server.listen(PORT, HOST, () => {
  console.log(`AI Print Studio local proxy listening on http://${HOST}:${PORT}`);
});
