import api from '../_server/index.mjs';
import { pagesLoginLimit } from '../_server/login-limit.mjs';

export async function onRequest(context) {
  return api.fetch(context.request, { ...context.env, LOGIN_LIMIT: pagesLoginLimit(context.env.DB) }, context);
}
