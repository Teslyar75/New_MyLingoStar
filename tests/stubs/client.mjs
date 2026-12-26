/** Поддельный сервер: `server.reply` отвечает на POST, `server.calls` помнит запросы. */
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const server = { calls: [], reply: async () => ({}) };
export const apiPost = async (path, body) => {
  const copy = JSON.parse(JSON.stringify(body));
  server.calls.push({ path, body: copy });
  return server.reply(copy);
};
const ok = async () => ({ ok: true });
export const contentMark = ok;
export const setPhrasalKnown = ok;
export const setWordFormationKnown = ok;
export const apiRequest = ok;
export const createPracticeTask = ok;
export const bookContent = ok;
export const apiGet = ok;
export const getToken = async () => null;
export const API_URL = '';
