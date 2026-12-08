import { existsSync } from 'node:fs';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { Server as IOServer } from 'socket.io';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@pelicant/shared';
import { loadConfig } from './config';
import { RoomManager } from './rooms/manager';
import { registerHandlers } from './network/handlers';
import { availableMaps, loadMap } from './game/maps';

const config = loadConfig();
const app = Fastify({ logger: true, trustProxy: true });
const manager = new RoomManager(config.maxRooms);

app.get('/api/health', async () => ({
  ok: true,
  rooms: manager.roomCount(),
  now: Date.now(),
}));

app.get('/api/maps', async () => ({ maps: availableMaps() }));

app.get<{ Params: { id: string } }>('/api/maps/:id', async (request, reply) => {
  const map = loadMap(request.params.id);
  if (!map) {
    return reply.code(404).send({ error: 'map_not_found' });
  }
  return map;
});

if (existsSync(config.webDist)) {
  await app.register(fastifyStatic, {
    root: config.webDist,
    prefix: '/',
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api') || request.url.startsWith('/socket.io')) {
      return reply.code(404).send({ error: 'not_found' });
    }
    return reply.sendFile('index.html');
  });
}

const io = new IOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>(app.server, {
  cors: config.allowedOrigins.length > 0 ? { origin: config.allowedOrigins } : undefined,
  maxHttpBufferSize: 100_000,
});

registerHandlers(io, manager);

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, 'shutting down');
  io.close();
  await app.close();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: config.port, host: config.host });
  app.log.info(
    { port: config.port, webDist: existsSync(config.webDist) ? config.webDist : 'not built' },
    'pelicant ride server ready',
  );
} catch (err) {
  app.log.error(err);
  process.exit(1);
}