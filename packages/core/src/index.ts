export type LatLng = {
  lat: number;
  lng: number;
};

export type RouteRequest = {
  start: LatLng;
  end: LatLng;
  minDepth: number;
};

export type RouteResponse = {
  success: boolean;
  route: LatLng[];
  distanceNm: number | null;
  warnings: string[];
};
