# Marine Router - Project Specification

## Overview

A "Google Maps for boats" service that enables vessels to input starting and destination coordinates and receive a charted course over water, avoiding hazards like rocks while staying in channels. The initial focus is proving the core concept: **can we transform USCG ENC chart data into a working pathfinding system that routes exclusively over navigable water?**

---

## Project Goals

### Phase 1: Proof of Concept (Current)
Validate that we can:
1. Parse real NOAA ENC (S-57) chart data
2. Extract navigable water areas with depth information
3. Build a pathfinding graph representing safe water
4. Route between two points **only over water**, respecting depth constraints

### Phase 2: Backend Service
- Node.js/TypeScript routing API deployed on AWS
- Accepts start/end coordinates + vessel draft
- Returns optimal route as waypoints

### Phase 3: Mobile Application
- React Native + Expo app
- Map display with route visualization
- GPS integration for real-time position
- User-configurable minimum depth

---

## Technical Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Chart format | NOAA ENC (S-57) | Official USCG charts, programmatically parseable |
| Grid resolution | 50 meters | Balance between accuracy and performance |
| Routing computation | Server-side | Simpler architecture, easier updates, AWS deployment |
| Map display (v1) | Custom vector tiles | Clean look; NOAA raster as toggle for later |
| Mobile framework | React Native + Expo | Cross-platform, leverages built-in GPS |
| Backend | Node.js + TypeScript | Team familiarity, good ecosystem |
| Infrastructure | AWS | Lambda/ECS, S3, API Gateway |
| Offline support | Not required for v1 | Simplifies initial implementation |

---

## Scope Boundaries

### In Scope (v1)
- Puget Sound region
- Small to 100ft vessels (recreational, not cargo)
- Static routing (no real-time tide/current)
- User-configurable minimum depth with user-controlled safety margin
- Point-to-point routing (A → B)
- Online-only operation

### Out of Scope (v1)
- Tide/current-aware routing
- Multi-waypoint routing (A → B → C)
- Offline capability
- Commercial licensing considerations
- Weather integration

---

## Test Data

- **Chart**: US4WA1GJ (Puget Sound area)
- **Source**: NOAA ENC downloads
- **Format**: S-57 (.000 file extension)

---

## S-57 ENC Data Model

### Key Feature Layers

| S-57 Code | Name | Purpose |
|-----------|------|---------|
| `DEPARE` | Depth Area | Water polygons with depth range (primary navigation source) |
| `DRGARE` | Dredged Area | Maintained channel depths |
| `LNDARE` | Land Area | Non-navigable land |
| `COALNE` | Coastline | Land/water boundary |
| `OBSTRN` | Obstruction | Underwater hazards |
| `UWTROC` | Underwater Rock | Submerged rocks |
| `WRECKS` | Wrecks | Sunken vessels |
| `RESARE` | Restricted Area | No-go zones |
| `SOUNDG` | Soundings | Individual depth points |

### Depth Area Attributes

- `DRVAL1`: Minimum depth in the polygon (meters)
- `DRVAL2`: Maximum depth in the polygon (meters)

### Navigation Logic

```
Navigable = cell is inside DEPARE or DRGARE polygon
          AND polygon's DRVAL1 >= user's minimum depth
```

---

## Technical Architecture

### Data Pipeline (Offline/One-time)

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  NOAA ENC       │────▶│  GDAL/OGR        │────▶│  GeoJSON        │
│  (.000 files)   │     │  Extraction      │     │  Layers         │
└─────────────────┘     └──────────────────┘     └────────┬────────┘
                                                          │
                                                          ▼
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Navigation     │◀────│  Grid Builder    │◀────│  Depth Areas    │
│  Graph (JSON)   │     │  (Node.js)       │     │  + Land Areas   │
└─────────────────┘     └──────────────────┘     └─────────────────┘
```

### Runtime Architecture

```
┌─────────────────────────────────────────────────┐
│              Mobile App (React Native)          │
│  - MapLibre GL map display                      │
│  - Start/end point selection                    │
│  - Route visualization                          │
│  - GPS position tracking                        │
│  - Minimum depth input                          │
└─────────────────────┬───────────────────────────┘
                      │ HTTPS
                      ▼
┌─────────────────────────────────────────────────┐
│           AWS API Gateway                       │
└─────────────────────┬───────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────┐
│           Lambda / ECS                          │
│  - Load navigation graph from S3/memory         │
│  - A* pathfinding with depth filtering          │
│  - Route smoothing                              │
└─────────────────────┬───────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────┐
│           S3                                    │
│  - Navigation graph                             │
│  - Map tiles (vector + raster)                  │
└─────────────────────────────────────────────────┘
```

---

## Proof of Concept Implementation

### Step 1: Parse ENC Data

Use GDAL to extract relevant layers from US4WA1GJ:

```bash
# Extract depth areas with depth attributes
ogr2ogr -f GeoJSON depare.json US4WA1GJ.000 DEPARE

# Extract land areas
ogr2ogr -f GeoJSON lndare.json US4WA1GJ.000 LNDARE

# Extract dredged areas
ogr2ogr -f GeoJSON drgare.json US4WA1GJ.000 DRGARE
```

### Step 2: Build Navigability Grid

For each 50m cell in the chart's bounding box:

1. Convert cell center to lat/lng
2. Check if point is inside any `DEPARE` polygon
3. If yes, record `minDepth` from `DRVAL1` attribute
4. If no `DEPARE` contains it, mark as non-navigable

**Output**: Grid structure with navigability and depth per cell

### Step 3: Generate Pathfinding Graph

```typescript
interface GridCell {
  x: number           // grid column
  y: number           // grid row
  lat: number         // center latitude
  lng: number         // center longitude
  navigable: boolean
  minDepth: number    // meters, from DRVAL1
}

interface GraphNode {
  id: string          // "x,y"
  lat: number
  lng: number
  minDepth: number
  edges: GraphEdge[]
}

interface GraphEdge {
  targetId: string
  weight: number      // distance (1.0 orthogonal, 1.414 diagonal)
}
```

- Create node for each navigable cell
- Connect to 8 adjacent navigable cells
- Edge weight = Euclidean distance factor

### Step 4: Implement A* Pathfinding

```typescript
interface RouteRequest {
  start: { lat: number, lng: number }
  end: { lat: number, lng: number }
  minDepth: number    // meters
}

interface RouteResponse {
  route: { lat: number, lng: number }[]
  distance: number    // nautical miles
  warnings: string[]
}
```

Algorithm:
1. Find nearest navigable nodes to start/end
2. Filter graph to only nodes where `minDepth >= request.minDepth`
3. Run A* with haversine distance heuristic
4. Smooth resulting path (Douglas-Peucker)
5. Return waypoints

### Step 5: Visualize for Validation

Create simple web page with Leaflet/MapLibre:
- Display chart area
- Overlay navigability grid (optional, for debugging)
- Allow clicking start/end points
- Display calculated route
- Visually verify route stays in water

---

## Key Libraries & Tools

| Component | Tool | Purpose |
|-----------|------|---------|
| ENC parsing | GDAL (`ogr2ogr`) | Extract S-57 layers to GeoJSON |
| Geometry | `@turf/turf` | Point-in-polygon, distance calculations |
| Pathfinding | `javascript-astar` or custom | A* algorithm |
| Coordinate projection | `proj4` | WGS84 ↔ UTM conversion |
| Visualization (PoC) | Leaflet or MapLibre GL | Quick validation |
| Backend | Express.js + TypeScript | API server |
| Mobile | React Native + Expo | Cross-platform app |
| Maps (Mobile) | `@maplibre/maplibre-react-native` | Map display |

---

## Potential Challenges

### 1. Polygon Complexity
ENC depth polygons can have complex shapes and holes. Need robust point-in-polygon testing (Turf.js handles this well).

### 2. Coordinate Projection
ENC data is WGS84 (lat/lng). Grid math is easier in projected coordinates (UTM Zone 10N for Puget Sound). Must convert coordinates appropriately.

### 3. Coverage Gaps
Some areas may lack `DEPARE` polygons (unsurveyed). Decision: treat as non-navigable for safety.

### 4. Narrow Channels
At 50m resolution, a 60m wide channel is only ~1 cell wide. May need adaptive resolution or special handling for tight areas.

### 5. Intertidal Zones
Areas navigable only at high tide. For v1, use charted depth (MLLW - mean lower low water) as worst-case conservative estimate.

---

## API Specification (Future)

### Route Calculation

```
POST /api/v1/route

Request:
{
  "start": { "lat": 47.6062, "lng": -122.3321 },
  "end": { "lat": 47.5534, "lng": -122.3577 },
  "minDepth": 2.0  // meters
}

Response:
{
  "success": true,
  "route": [
    { "lat": 47.6062, "lng": -122.3321 },
    { "lat": 47.5950, "lng": -122.3400 },
    ...
  ],
  "distance": 5.2,      // nautical miles
  "duration": null,     // future: estimated time
  "warnings": [
    "Shallow area (2.5m) near waypoint 3"
  ]
}
```

### Error Cases

- No navigable path exists
- Start/end point is on land
- Start/end point outside chart coverage

---

## Mobile App Screens (Future)

### 1. Map Screen (Main)
- Full-screen nautical map
- Long-press to set start point (green marker)
- Long-press again to set destination (red marker)
- "Calculate Route" button
- Route displayed as blue polyline
- Current GPS position (blue dot)
- Depth input control (bottom sheet or floating)

### 2. Settings Screen
- Default vessel draft (meters/feet)
- Safety margin (user-controlled)
- Map style toggle (vector vs NOAA raster)
- Units preference (metric/imperial, nm/mi)

### 3. Route Details (Bottom Sheet)
- Total distance (nautical miles)
- List of waypoints
- Hazard warnings
- "Navigate" button (future: turn-by-turn)

---

## Success Criteria for PoC

The proof of concept is successful if:

1. ✅ ENC chart data (US4WA1GJ) is successfully parsed
2. ✅ Depth areas are extracted with accurate depth values
3. ✅ Navigation grid correctly identifies water vs land
4. ✅ Pathfinding returns a route between two water points
5. ✅ Route **does not cross land**
6. ✅ Route **respects minimum depth constraint**
7. ✅ Route can be visualized on a map for verification

---

## Next Steps

1. Set up development environment with GDAL
2. Extract GeoJSON layers from US4WA1GJ
3. Inspect extracted data to understand structure
4. Build grid generation script
5. Implement A* pathfinding
6. Create visualization page
7. Test with real coordinates in Puget Sound
