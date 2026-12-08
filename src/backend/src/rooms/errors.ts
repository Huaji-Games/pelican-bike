export class RoomError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'RoomError';
  }
}

export function fail(code: string, message: string): never {
  throw new RoomError(code, message);
}