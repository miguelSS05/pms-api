import { AppBundle, createApp, CreateAppOptions } from './app';

export type CreateServerOptions = CreateAppOptions;
export type ServerBundle = AppBundle;

export function createServer(options: CreateServerOptions = {}): ServerBundle {
  return createApp(options);
}
