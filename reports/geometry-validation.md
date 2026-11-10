# Geometry validation

Automated checks in `src/geometry/engine.test.ts`. This is not a production certification.

Passed:

- SVG lines, horizontal and vertical commands, cubic sampling, quarter-circle arc length, viewBox scaling, transforms, text rejection, and filled-outline rejection.
- Cleanup removes a 0.05 mm segment and keeps the sharp corner.
- A 4 mm fillet on a right angle does not pass through the corner.
- Generation 1 straight channel, 100 mm × 6 mm tube, 1.2 mm walls, 1.5 mm floor, 6 mm cavity: watertight, volume within 2600–2800 mm³ of the 2700 mm³ target, length about 100 mm, external width about 8.4 mm, height about 7.5 mm.
- Sharp L corner, closed rectangular centerline, Generation 2 with rails and lips, Generation 3 flared profile, and a self-crossing path all produce exportable solids. The closed path is not a filled plaque.
- A 300 mm sign on a 220 mm bed splits into more than one watertight part with alignment keys.
- A 3 mm screw hole reduces the solid volume.
- An external cover exports a separate mesh and an outline.
- An oversized cable tunnel is reported instead of being hidden.

Binary STL length is 84 bytes plus 50 bytes per triangle. 3MF is written in millimeter units.
