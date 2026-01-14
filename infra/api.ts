/// <reference path="../.sst/platform/config.d.ts" />

const api = new sst.aws.ApiGatewayV2("Api", {
  cors: {
    allowOrigins: ["*"],
    allowMethods: ["*"],
  },
});

api.route("GET /health", "../../api/src/health.handler");
api.route("POST /api/v1/route", "../../api/src/route.handler");

export const outputs = {
  apiUrl: api.url,
};
