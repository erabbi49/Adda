import app from "../../worker/src/index";

type RuntimeEnv = { DB: D1Database };

export const onRequest = (context: { request: Request; env: RuntimeEnv }) => {
  return app.fetch(context.request, context.env);
};
