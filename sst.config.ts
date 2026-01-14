/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: "boatr",
      home: "aws",
      removal: input.stage === "production" ? "retain" : "remove"
    };
  },
  async run() {
    const api = new sst.aws.ApiGatewayV2("Api", {
      cors: {
        allowOrigins: ["*"],
        allowMethods: ["*"]
      }
    });

    api.route("GET /health", "../api/src/health.handler");
    api.route("POST /api/v1/route", "../api/src/route.handler");

    return {
      apiUrl: api.url
    };
  }
});
