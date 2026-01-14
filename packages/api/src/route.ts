import type { APIGatewayProxyHandlerV2 } from "aws-lambda";
import type { RouteRequest, RouteResponse } from "@boatr/core";

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  const request = event.body ? (JSON.parse(event.body) as RouteRequest) : null;

  const response: RouteResponse = {
    success: true,
    route: request ? [request.start, request.end] : [],
    distanceNm: null,
    warnings: [
      "Stub response: routing engine not implemented yet.",
      "Next: parse ENC -> grid -> graph -> A* (see BOATR_SPEC.md)."
    ]
  };

  return {
    statusCode: 200,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(response)
  };
};
