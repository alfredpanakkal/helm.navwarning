# NAVAREA Geometry Review and Validation Specification

**Version:** 1.0  
**AI geometry write authority:** None  
**Authoritative implementation:** Existing backend parser, geometry classifier, PostGIS schema and atomic sync RPC

## 1. Database geometry contract

The current `nav_warning_geometries` table stores geometry per `warning_id` and includes:

- `feature_type`
- `geom_postgis` (PostGIS geography)
- `buffer_nm`
- `corridor_half_width_nm`
- `sweep_start_azimuth`
- `sweep_end_azimuth`
- `sweep_radius_nm`
- `zone_label`
- `snapping_rule`

The database feature-type constraint currently permits:

- `POINT`
- `POLYGON`
- `LINE`
- `CORRIDOR`
- `SWEEP_ARC`
- `BOUNDING_BOX`

The snapping rule is constrained to `NONE` or `COASTAL_CONTOUR`. Do not invent feature types or snapping values.

The backend parser accepts GeoJSON geometry types `Point`, `MultiPoint`, `LineString`, `MultiLineString`, `Polygon` and `MultiPolygon`. The backend's mapping from parser archetypes to database feature types is authoritative. An AI model must not perform this mapping for a write.

## 2. Coordinate rules

- GeoJSON coordinates are `[longitude, latitude]` in WGS84 / SRID 4326.
- Human-readable NAVAREA coordinate notation commonly lists latitude first, then longitude.
- Latitude range: -90 to +90.
- Longitude range: -180 to +180.
- A hemisphere is mandatory for source-grounded extraction.
- Never infer a missing E/W or N/S hemisphere from geography or context.
- Preserve source precision; do not round or add precision without an explicit application rule.
- Every proposed coordinate must be traceable to an exact source substring. The existing backend grounding check compares extracted coordinates with values present in the source within its configured tolerance.

## 3. Geometry interpretation safeguards

- A list of positions is not automatically a polygon.
- A route or trackline is a line, not an area.
- A set of independent positions may be a multipoint archetype, not a boundary.
- A polygon requires explicit boundary semantics and a valid, closed ring.
- Do not auto-close an incomplete polygon or repair self-intersections by guessing.
- Bounding-box interpretation must follow the backend's explicit bounding-box rules.
- A circle/radius uses the existing point/buffer representation; do not invent a `CIRCLE` feature type.
- A corridor must retain its explicit centreline and half-width semantics.
- A sector/sweep must retain its centre, start/end azimuth and radius semantics.
- If geometry type or topology is ambiguous, return `needs_human_review`.

The backend geometry classifier distinguishes multipoint, linestring and bounding-box archetypes and deliberately avoids treating arbitrary coordinate lists as polygons. Preserve that behaviour.

## 4. Validation checklist

For read-only review, assess:

1. All coordinate values exist in the original source.
2. Hemisphere and coordinate order are explicit.
3. Coordinate ranges are valid.
4. Point/line/area semantics match the warning wording.
5. Polygon rings are closed and simple; no self-intersection is introduced.
6. A bounding box is explicitly supported by the source.
7. Buffer, corridor and sweep parameters are present only when stated.
8. Multiple zones are not accidentally merged into one geometry.
9. Existing geometry is compared, not overwritten.
10. Any source/geometry contradiction is reported for human review.

PostGIS/database constraints and the existing backend geometry validation remain authoritative. A model's visual or textual confidence is not a substitute for a valid geometry.

## 5. AI output rule

The AI may return a read-only geometry assessment with:

- `geometry_state`: `consistent`, `missing`, `ambiguous`, `contradictory` or `not_assessed`.
- `source_evidence`: exact source excerpt.
- `reason`: concise explanation.
- `human_review_required`: boolean.

It must not return a database geometry payload for application. Geometry changes remain outside the current proposal allowlist and must use the existing deterministic/backend and human-verification workflow.


The backend's current model adapter maps GeoJSON `Point`/`MultiPoint` to `POINT`; `LineString`/`MultiLineString` to `LINE` unless explicit corridor metadata selects `CORRIDOR`; and `Polygon`/`MultiPolygon` to `POLYGON` unless explicit sweep or bounding-box metadata selects `SWEEP_ARC` or `BOUNDING_BOX`. This mapping is implemented in `shared/models.py` and must not be recreated or overridden by an AI operator.
