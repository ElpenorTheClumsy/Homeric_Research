param(
    [string]$OutPath = (Join-Path $PSScriptRoot "..\app\data\basemap.geojson"),
    [string]$NeLandPath = "C:\Users\ander\.gemini\antigravity-cli\brain\d820b273-f0ae-4764-a02b-c36fc5bcdec5\scratch\ne_10m_land.geojson",
    [string]$NeIslandsPath = "C:\Users\ander\.gemini\antigravity-cli\brain\d820b273-f0ae-4764-a02b-c36fc5bcdec5\scratch\ne_10m_minor_islands.geojson"
)

$ErrorActionPreference = "Stop"

$csharpBasemap = @'
using System;
using System.IO;
using System.Text;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Web.Script.Serialization;

namespace OdysseyAtlas {
    public static class TolkienBasemapGenerator {
        // Douglas-Peucker simplification to keep 1:10m coastlines crisp yet fast for 60fps SVG
        public static List<double[]> SimplifyRing(List<double[]> pts, double epsilon) {
            if (pts.Count <= 6 || epsilon <= 0) return pts;
            var res = DpSimplify(pts, 0, pts.Count - 1, epsilon);
            if (res.Count >= 3) {
                if (Math.Abs(res[0][0] - res[res.Count - 1][0]) > 1e-6 || Math.Abs(res[0][1] - res[res.Count - 1][1]) > 1e-6) {
                    res.Add(new double[] { res[0][0], res[0][1] });
                }
            }
            return res;
        }

        private static List<double[]> DpSimplify(List<double[]> pts, int start, int end, double eps) {
            double maxDist = 0;
            int idx = start;
            var a = pts[start];
            var b = pts[end];
            for (int i = start + 1; i < end; i++) {
                double d = PointLineDist(pts[i], a, b);
                if (d > maxDist) { maxDist = d; idx = i; }
            }
            if (maxDist > eps) {
                var left = DpSimplify(pts, start, idx, eps);
                var right = DpSimplify(pts, idx, end, eps);
                var merged = new List<double[]>(left.Count + right.Count - 1);
                merged.AddRange(left.Take(left.Count - 1));
                merged.AddRange(right);
                return merged;
            }
            return new List<double[]> { a, b };
        }

        private static double PointLineDist(double[] p, double[] a, double[] b) {
            double dx = b[0] - a[0], dy = b[1] - a[1];
            double lenSq = dx * dx + dy * dy;
            if (lenSq < 1e-12) return Math.Sqrt((p[0] - a[0]) * (p[0] - a[0]) + (p[1] - a[1]) * (p[1] - a[1]));
            double t = Math.Max(0, Math.Min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
            double px = a[0] + t * dx, py = a[1] + t * dy;
            return Math.Sqrt((p[0] - px) * (p[0] - px) + (p[1] - py) * (p[1] - py));
        }

        // Open-curve Chaikin smoothing (for River Oceanus LineString — never self-intersects!)
        public static List<double[]> SmoothOpenLine(double[][] controlPts, int iterations) {
            var pts = new List<double[]>();
            foreach (var p in controlPts) pts.Add(new double[] { p[0], p[1] });
            for (int it = 0; it < iterations; it++) {
                var next = new List<double[]>(pts.Count * 2);
                next.Add(pts[0]);
                for (int i = 0; i < pts.Count - 1; i++) {
                    var p0 = pts[i];
                    var p1 = pts[i + 1];
                    next.Add(new double[] { Math.Round(0.75 * p0[0] + 0.25 * p1[0], 4), Math.Round(0.75 * p0[1] + 0.25 * p1[1], 4) });
                    next.Add(new double[] { Math.Round(0.25 * p0[0] + 0.75 * p1[0], 4), Math.Round(0.25 * p0[1] + 0.75 * p1[1], 4) });
                }
                next.Add(pts[pts.Count - 1]);
                pts = next;
            }
            return pts;
        }

        private static double FractalNoise(double angle, int seed, double f1, double f2, double f3) {
            double p1 = (seed * 1.137) % (2.0 * Math.PI);
            double p2 = (seed * 2.718) % (2.0 * Math.PI);
            double p3 = (seed * 4.669) % (2.0 * Math.PI);
            double p4 = (seed * 7.389) % (2.0 * Math.PI);
            return 0.48 * Math.Sin(angle * f1 + p1)
                 + 0.28 * Math.Cos(angle * f2 + p2)
                 + 0.15 * Math.Sin(angle * f3 + p3)
                 + 0.09 * Math.Cos(angle * (f3 * 1.85) + p4);
        }

        public static List<double[]> FractalSubdivideRing(double[][] controlPts, int levels, double displaceAmp, int seed, bool smoothPass) {
            var pts = new List<double[]>();
            foreach (var p in controlPts) pts.Add(new double[] { p[0], p[1] });
            if (pts.Count > 2 && Math.Abs(pts[0][0] - pts[pts.Count - 1][0]) < 1e-6 && Math.Abs(pts[0][1] - pts[pts.Count - 1][1]) < 1e-6) {
                pts.RemoveAt(pts.Count - 1);
            }
            var rng = new Random(seed);
            double amp = displaceAmp;
            for (int lv = 0; lv < levels; lv++) {
                var next = new List<double[]>(pts.Count * 2);
                int n = pts.Count;
                for (int i = 0; i < n; i++) {
                    var a = pts[i];
                    var b = pts[(i + 1) % n];
                    next.Add(a);
                    double dx = b[0] - a[0], dy = b[1] - a[1];
                    double segLen = Math.Sqrt(dx * dx + dy * dy);
                    if (segLen > 0.008) {
                        double nx = -dy / segLen, ny = dx / segLen;
                        double jitter = (rng.NextDouble() * 2.0 - 1.0) * amp * segLen;
                        next.Add(new double[] {
                            Math.Round((a[0] + b[0]) * 0.5 + nx * jitter, 4),
                            Math.Round((a[1] + b[1]) * 0.5 + ny * jitter, 4)
                        });
                    }
                }
                pts = next;
                amp *= 0.58;
            }
            if (smoothPass) {
                var sm = new List<double[]>(pts.Count * 2);
                int n = pts.Count;
                for (int i = 0; i < n; i++) {
                    var p0 = pts[i];
                    var p1 = pts[(i + 1) % n];
                    sm.Add(new double[] { Math.Round(0.78 * p0[0] + 0.22 * p1[0], 4), Math.Round(0.78 * p0[1] + 0.22 * p1[1], 4) });
                    sm.Add(new double[] { Math.Round(0.22 * p0[0] + 0.78 * p1[0], 4), Math.Round(0.22 * p0[1] + 0.78 * p1[1], 4) });
                }
                pts = sm;
            }
            if (pts.Count > 0) pts.Add(new double[] { pts[0][0], pts[0][1] });
            return pts;
        }

        public static List<double[]> BuildFractalIsland(
            double centerLon, double centerLat, double radiusLon, double radiusLat,
            int vertexCount, double roughness, int seed, double f1 = 3.0, double f2 = 7.0, double f3 = 15.0
        ) {
            var pts = new List<double[]>(vertexCount + 1);
            var rng = new Random(seed);
            for (int i = 0; i < vertexCount; i++) {
                double angle = (2.0 * Math.PI * i) / vertexCount;
                double fn = FractalNoise(angle, seed, f1, f2, f3);
                double micro = (rng.NextDouble() * 2.0 - 1.0) * (roughness * 0.20);
                double rFactor = Math.Max(0.26, 1.0 + fn * roughness + micro);
                pts.Add(new double[] {
                    Math.Round(centerLon + Math.Cos(angle) * radiusLon * rFactor, 4),
                    Math.Round(centerLat + Math.Sin(angle) * radiusLat * rFactor, 4)
                });
            }
            pts.Add(new double[] { pts[0][0], pts[0][1] });
            return pts;
        }

        // Create a scaled interior topographic elevation contour ring from an outer island/landmass ring
        public static List<double[]> ScaleRingAroundCentroid(List<double[]> ring, double scaleFactor) {
            double cx = 0, cy = 0;
            int cnt = ring.Count > 1 ? ring.Count - 1 : ring.Count;
            for (int i = 0; i < cnt; i++) { cx += ring[i][0]; cy += ring[i][1]; }
            cx /= Math.Max(1, cnt);
            cy /= Math.Max(1, cnt);
            var outRing = new List<double[]>(ring.Count);
            foreach (var p in ring) {
                outRing.Add(new double[] {
                    Math.Round(cx + (p[0] - cx) * scaleFactor, 4),
                    Math.Round(cy + (p[1] - cy) * scaleFactor, 4)
                });
            }
            return outRing;
        }

        public static List<double[]> ClipRingToBox(List<double[]> ring, double minLon, double minLat, double maxLon, double maxLat) {
            var pts = new List<double[]>(ring);
            if (pts.Count > 1 && Math.Abs(pts[0][0] - pts[pts.Count - 1][0]) < 1e-6 && Math.Abs(pts[0][1] - pts[pts.Count - 1][1]) < 1e-6) {
                pts.RemoveAt(pts.Count - 1);
            }
            pts = ClipEdge(pts, p => p[0] >= minLon, (a, b) => IntersectVertical(a, b, minLon));
            pts = ClipEdge(pts, p => p[0] <= maxLon, (a, b) => IntersectVertical(a, b, maxLon));
            pts = ClipEdge(pts, p => p[1] >= minLat, (a, b) => IntersectHorizontal(a, b, minLat));
            pts = ClipEdge(pts, p => p[1] <= maxLat, (a, b) => IntersectHorizontal(a, b, maxLat));
            if (pts.Count >= 3) pts.Add(new double[] { pts[0][0], pts[0][1] });
            return pts;
        }

        private static List<double[]> ClipEdge(List<double[]> input, Func<double[], bool> inside, Func<double[], double[], double[]> intersect) {
            var output = new List<double[]>();
            if (input.Count == 0) return output;
            var S = input[input.Count - 1];
            for (int i = 0; i < input.Count; i++) {
                var E = input[i];
                if (inside(E)) {
                    if (!inside(S)) output.Add(intersect(S, E));
                    output.Add(E);
                } else if (inside(S)) {
                    output.Add(intersect(S, E));
                }
                S = E;
            }
            return output;
        }

        private static double[] IntersectVertical(double[] a, double[] b, double x) {
            double t = (Math.Abs(b[0] - a[0]) < 1e-9) ? 0.0 : (x - a[0]) / (b[0] - a[0]);
            return new double[] { Math.Round(x, 4), Math.Round(a[1] + t * (b[1] - a[1]), 4) };
        }

        private static double[] IntersectHorizontal(double[] a, double[] b, double y) {
            double t = (Math.Abs(b[1] - a[1]) < 1e-9) ? 0.0 : (y - a[1]) / (b[1] - a[1]);
            return new double[] { Math.Round(a[0] + t * (b[0] - a[0]), 4), Math.Round(y, 4) };
        }

        private static Dictionary<string, object> MakePolygon(string id, string name, string ftype, string world, List<double[]> ring, Dictionary<string, object> extra = null) {
            var props = new Dictionary<string, object> {
                { "id", id }, { "name", name }, { "featureType", ftype }, { "world", world }
            };
            if (extra != null) foreach (var kv in extra) props[kv.Key] = kv.Value;
            return new Dictionary<string, object> {
                { "type", "Feature" }, { "id", id }, { "properties", props },
                { "geometry", new Dictionary<string, object> {
                    { "type", "Polygon" }, { "coordinates", new List<object> { ring } }
                }}
            };
        }

        private static Dictionary<string, object> MakeLineString(string id, string name, string ftype, string world, List<double[]> line, Dictionary<string, object> extra = null) {
            var props = new Dictionary<string, object> {
                { "id", id }, { "name", name }, { "featureType", ftype }, { "world", world }
            };
            if (extra != null) foreach (var kv in extra) props[kv.Key] = kv.Value;
            return new Dictionary<string, object> {
                { "type", "Feature" }, { "id", id }, { "properties", props },
                { "geometry", new Dictionary<string, object> {
                    { "type", "LineString" }, { "coordinates", line }
                }}
            };
        }

        private static void AddIslandWithContours(
            List<Dictionary<string, object>> features, string id, string name, string ftype, string world,
            List<double[]> outerRing, Dictionary<string, object> extra = null, bool addContours = true
        ) {
            features.Add(MakePolygon(id, name, ftype, world, outerRing, extra));
            if (addContours && outerRing.Count >= 12) {
                string contourType = (world == "Cosmic") ? "cosmic-topo-contour" : "topo-contour";
                features.Add(MakePolygon(id + "-elev1", name + " Foothills", contourType, world,
                    ScaleRingAroundCentroid(outerRing, 0.66), new Dictionary<string, object> { { "elevation", 1 } }));
                features.Add(MakePolygon(id + "-elev2", name + " Highlands", contourType, world,
                    ScaleRingAroundCentroid(outerRing, 0.36), new Dictionary<string, object> { { "elevation", 2 } }));
            }
        }

        private static List<List<double[]>> LoadNeRings(string path, JavaScriptSerializer jss) {
            var rings = new List<List<double[]>>();
            if (!File.Exists(path)) return rings;
            var doc = (Dictionary<string, object>)jss.DeserializeObject(File.ReadAllText(path, Encoding.UTF8));
            var feats = (object[])doc["features"];
            foreach (Dictionary<string, object> nf in feats) {
                var geom = (Dictionary<string, object>)nf["geometry"];
                if (geom == null) continue;
                string gt = (string)geom["type"];
                var coords = (object[])geom["coordinates"];
                if (gt == "Polygon") {
                    rings.Add(ParseNeRing((object[])coords[0]));
                } else if (gt == "MultiPolygon") {
                    foreach (object[] poly in coords) rings.Add(ParseNeRing((object[])poly[0]));
                }
            }
            return rings;
        }

        private static List<double[]> ParseNeRing(object[] rawRing) {
            var list = new List<double[]>(rawRing.Length);
            foreach (object[] pt in rawRing) {
                list.Add(new double[] {
                    Math.Round(Convert.ToDouble(pt[0], CultureInfo.InvariantCulture), 4),
                    Math.Round(Convert.ToDouble(pt[1], CultureInfo.InvariantCulture), 4)
                });
            }
            return list;
        }

        public static void Generate(string neLandPath, string neIslandsPath, string outPath) {
            var jss = new JavaScriptSerializer();
            jss.MaxJsonLength = int.MaxValue;
            var features = new List<Dictionary<string, object>>();

            // ==================================================================
            // 1. COSMIC WORLD CONTINENTS & ARCHIPELAGOS (Sculpted with Topographic Contours)
            // ==================================================================
            var cimmeriaContinent = FractalSubdivideRing(new double[][] {
                new double[] { -6.5, 11.4 }, new double[] { -3.5, 12.2 }, new double[] { -1.8, 12.0 },
                new double[] { -0.8, 11.2 }, new double[] {  0.4, 10.4 }, new double[] {  2.0, 10.0 },
                new double[] {  4.2,  9.2 }, new double[] {  5.2,  7.2 }, new double[] {  3.2,  5.2 },
                new double[] {  0.2,  5.6 }, new double[] { -2.8,  6.5 }, new double[] { -6.0,  7.8 },
                new double[] { -7.6,  9.8 }
            }, 4, 0.24, 710, true);
            AddIslandWithContours(features, "cosmic-land-cimmeria", "Cimmerian Continent & Trench Shore", "cosmic-island", "Cosmic",
                cimmeriaContinent, new Dictionary<string, object> { { "locationId", 71 }, { "darknessLevel", 1 } }, true);

            AddIslandWithContours(features, "cosmic-land-leucas", "White Rock of Leucas", "cosmic-island", "Cosmic",
                BuildFractalIsland(-24.0, 3.0, 1.45, 1.10, 88, 0.28, 103, 3.0, 8.0, 16.0),
                new Dictionary<string, object> { { "locationId", 103 }, { "darknessLevel", 1 } }, true);

            var erebusContinent = FractalSubdivideRing(new double[][] {
                new double[] { 12.5,  1.8 }, new double[] { 15.8,  3.2 }, new double[] { 18.5,  2.4 },
                new double[] { 20.2,  1.2 }, new double[] { 22.8,  2.0 }, new double[] { 24.5,  0.4 },
                new double[] { 23.8, -2.8 }, new double[] { 21.0, -4.2 }, new double[] { 17.5, -3.5 },
                new double[] { 14.2, -2.2 }, new double[] { 11.8, -0.4 }
            }, 4, 0.25, 740, true);
            AddIslandWithContours(features, "cosmic-land-erebus", "Dark Continent of Erebus", "cosmic-island", "Cosmic",
                erebusContinent, new Dictionary<string, object> { { "locationId", 74 }, { "darknessLevel", 2 } }, true);

            var asphodelContinent = FractalSubdivideRing(new double[][] {
                new double[] { 27.2,  2.2 }, new double[] { 29.8,  2.8 }, new double[] { 32.2,  2.1 },
                new double[] { 34.8,  1.4 }, new double[] { 35.6, -1.2 }, new double[] { 33.5, -3.2 },
                new double[] { 30.2, -3.5 }, new double[] { 27.6, -1.8 }, new double[] { 26.5,  0.4 }
            }, 4, 0.22, 1020, true);
            AddIslandWithContours(features, "cosmic-land-asphodel", "Plains of Asphodel", "cosmic-island", "Cosmic",
                asphodelContinent, new Dictionary<string, object> { { "locationId", 102 }, { "darknessLevel", 3 } }, true);

            AddIslandWithContours(features, "cosmic-land-elysium", "Elysian Plain (Isle of the Blessed)", "cosmic-island", "Cosmic",
                BuildFractalIsland(34.0, 6.0, 2.35, 1.65, 96, 0.22, 390, 3.0, 7.0, 14.0),
                new Dictionary<string, object> { { "locationId", 39 }, { "darknessLevel", 2 }, { "role", "elysium" } }, true);

            AddIslandWithContours(features, "cosmic-land-gates-dreams", "Isle of the Gates of Dreams", "cosmic-island", "Cosmic",
                BuildFractalIsland(32.0, 17.0, 1.35, 1.05, 80, 0.24, 1050, 3.0, 7.0, 15.0),
                new Dictionary<string, object> { { "locationId", 105 }, { "darknessLevel", 2 } }, false);
            AddIslandWithContours(features, "cosmic-land-gates-sun", "Headland of the Gates of the Sun", "cosmic-island", "Cosmic",
                BuildFractalIsland(34.0, 20.0, 1.45, 1.10, 80, 0.24, 1040, 4.0, 8.0, 15.0),
                new Dictionary<string, object> { { "locationId", 104 }, { "darknessLevel", 2 } }, false);

            var hadesContinent = FractalSubdivideRing(new double[][] {
                new double[] { 38.5,  1.2 }, new double[] { 41.2,  2.0 }, new double[] { 44.5,  1.5 },
                new double[] { 47.8,  0.6 }, new double[] { 50.4, -1.5 }, new double[] { 50.8, -5.2 },
                new double[] { 48.5, -7.2 }, new double[] { 44.8, -6.8 }, new double[] { 41.5, -5.5 },
                new double[] { 39.0, -3.8 }, new double[] { 37.8, -1.2 }
            }, 4, 0.26, 730, true);
            AddIslandWithContours(features, "cosmic-land-hades", "Realm & Continent of Hades", "cosmic-island", "Cosmic",
                hadesContinent, new Dictionary<string, object> { { "locationId", 73 }, { "darknessLevel", 4 } }, true);

            // ==================================================================
            // 2. SMOOTH OPEN-CURVE RIVER OCEANUS (LineString — Zero Holes, Zero Landmass Collisions!)
            // ==================================================================
            var oceanusLine = SmoothOpenLine(new double[][] {
                new double[] { -8.8, 37.5 },
                new double[] { -10.4, 31.5 },
                new double[] { -14.8, 22.0 },
                new double[] { -21.5, 11.5 },
                new double[] { -25.2,  4.2 },
                new double[] { -23.5,  1.6 },
                new double[] { -16.2,  6.2 },
                new double[] {  -8.2, 11.5 },
                new double[] {  -3.5, 13.0 },
                new double[] {   3.0, 12.2 },
                new double[] {  12.0, 11.6 },
                new double[] {  21.5, 12.2 },
                new double[] {  28.5, 15.2 },
                new double[] {  32.5, 18.8 },
                new double[] {  35.5, 20.5 },
                new double[] {  37.2, 17.0 },
                new double[] {  36.8, 11.2 },
                new double[] {  40.5,  8.6 },
                new double[] {  50.5,  8.2 }
            }, 3);
            features.Add(MakeLineString(
                "oceanus-stream-line", "River Oceanus", "oceanus-stream", "Cosmic",
                oceanusLine, new Dictionary<string, object> { { "role", "boundary" } }
            ));

            // ==================================================================
            // 3. NATURAL EARTH 1:10M REAL WORLD COASTLINES (Clipped to wide outer canvas,
            //    faded gradually via SVG alpha mask — NO visible box cuts!)
            // ==================================================================
            var landRings = LoadNeRings(neLandPath, jss);
            var minorRings = LoadNeRings(neIslandsPath, jss);
            var allRings = new List<List<double[]>>(landRings.Count + minorRings.Count);
            allRings.AddRange(landRings);
            allRings.AddRange(minorRings);

            int realIdx = 1;
            int ghostIdx = 1;
            List<double[]> realSicilyRing = null;
            List<double[]> realIthacaRing = null;

            foreach (var ring in allRings) {
                double minLon = 180, maxLon = -180, minLat = 90, maxLat = -90;
                foreach (var pt in ring) {
                    if (pt[0] < minLon) minLon = pt[0];
                    if (pt[0] > maxLon) maxLon = pt[0];
                    if (pt[1] < minLat) minLat = pt[1];
                    if (pt[1] > maxLat) maxLat = pt[1];
                }

                // Capture Real 1:10m Sicily for Thrinacia translation
                if (minLon > 12.0 && maxLon < 15.9 && minLat > 36.5 && maxLat < 38.4 && ring.Count > 40) {
                    realSicilyRing = SimplifyRing(ring, 0.015);
                }

                // Capture Real 1:10m Ithaca (keep natural shape on macro plate; z=10 SRTM handles high-res Ithaca!)
                if (minLon > 20.60 && maxLon < 20.80 && minLat > 38.28 && maxLat < 38.52 && (maxLon - minLon) < 0.20) {
                    if (realIthacaRing == null || ring.Count > realIthacaRing.Count) {
                        realIthacaRing = ring;
                    }
                }

                // Capture Real 1:10m Aeolian Islands (Lon 14.3..15.3, Lat 38.35..38.85) directly as Mythological Hybrid Anchor!
                if (minLon >= 14.25 && maxLon <= 15.35 && minLat >= 38.30 && maxLat <= 38.88 && (maxLon - minLon) < 0.35) {
                    features.Add(MakePolygon(
                        "hybrid-aeolia-10m-" + (realIdx++),
                        "Aeolia (Aeolian Islands 1:10m)",
                        "mythic-island",
                        "Mythological",
                        SimplifyRing(ring, 0.003),
                        new Dictionary<string, object> { { "region", "Hybrid Anchor" }, { "locationId", 64 } }
                    ));
                    continue;
                }

                // 3A. Eastern Mediterranean Real World Basin (Extends all the way to right border 53.5E)
                if (maxLon >= 15.0 && minLon <= 53.5 && maxLat >= 21.0 && minLat <= 46.5) {
                    // Exclude Sicily and western Italian peninsula (west of 18.6E, lat 36..41.5) from the Real World layer so the Mythological Sea stays open
                    bool isWesternItalyOrSicily = (maxLon < 18.7 && minLat > 35.8 && maxLat < 42.0);
                    if (!isWesternItalyOrSicily) {
                        var clipped = ClipRingToBox(ring, 14.5, 21.0, 53.5, 46.5);
                        if (clipped.Count >= 5) {
                            double span = Math.Max(maxLon - minLon, maxLat - minLat);
                            double eps = span > 5.0 ? 0.014 : (span > 0.5 ? 0.006 : 0.002);
                            var simp = SimplifyRing(clipped, eps);
                            if (simp.Count >= 5) {
                                features.Add(MakePolygon(
                                    "ne10m-real-" + (realIdx++),
                                    "Mediterranean Coastline",
                                    "real-coastline",
                                    "Real",
                                    simp,
                                    new Dictionary<string, object> { { "region", "Eastern Mediterranean" } }
                                ));
                            }
                        }
                    }
                }

                // 3B. Modern Western Mediterranean Ghost Reference Outline
                if (maxLon >= -6.5 && minLon <= 18.6 && maxLat >= 29.0 && minLat <= 44.5) {
                    var ghostClip = ClipRingToBox(ring, -6.5, 29.0, 18.6, 44.5);
                    if (ghostClip.Count >= 6) {
                        var gSimp = SimplifyRing(ghostClip, 0.035);
                        if (gSimp.Count >= 5) {
                            features.Add(MakePolygon(
                                "ne10m-ghost-" + (ghostIdx++),
                                "Modern Western Mediterranean Coastline",
                                "modern-ghost-coastline",
                                "Real",
                                gSimp
                            ));
                        }
                    }
                }
            }

            // Supplemental micro-islands (Ithaca itself is rendered from true z=10 SRTM satellite coastline!)
            features.Add(MakePolygon("real-pharos-hires", "Pharos", "real-coastline", "Real",
                BuildFractalIsland(29.885, 31.213, 0.048, 0.020, 40, 0.18, 29)));

            // 3D. Real World Interior Topographic Elevation Contours (Pindus/Olympus, Peloponnese, Crete, Anatolia, Cyprus)
            features.Add(MakePolygon("topo-greece-pindus-1", "Pindus & Olympus Highlands", "topo-contour", "Real",
                BuildFractalIsland(21.75, 39.65, 1.05, 1.15, 72, 0.25, 301), new Dictionary<string, object> { { "elevation", 1 } }));
            features.Add(MakePolygon("topo-greece-pindus-2", "Mount Olympus Summit Ridge", "topo-contour", "Real",
                BuildFractalIsland(22.25, 40.05, 0.45, 0.40, 56, 0.22, 302), new Dictionary<string, object> { { "elevation", 2 } }));
            features.Add(MakePolygon("topo-peloponnese-1", "Arcadian & Taygetus Highlands", "topo-contour", "Real",
                BuildFractalIsland(22.22, 37.38, 0.65, 0.58, 64, 0.24, 303), new Dictionary<string, object> { { "elevation", 1 } }));
            features.Add(MakePolygon("topo-crete-1", "Cretan Ida & White Mountains", "topo-contour", "Real",
                BuildFractalIsland(24.85, 35.22, 0.95, 0.18, 64, 0.20, 304), new Dictionary<string, object> { { "elevation", 1 } }));
            features.Add(MakePolygon("topo-anatolia-1", "Anatolian & Trojan Plateau", "topo-contour", "Real",
                BuildFractalIsland(28.80, 38.80, 2.20, 1.40, 80, 0.24, 305), new Dictionary<string, object> { { "elevation", 1 } }));
            features.Add(MakePolygon("topo-anatolia-2", "Taurus & Ida Peaks", "topo-contour", "Real",
                BuildFractalIsland(29.20, 38.40, 1.10, 0.65, 64, 0.22, 306), new Dictionary<string, object> { { "elevation", 2 } }));

            // ==================================================================
            // 4. MYTHOLOGICAL WORLD HIGH-RES ISLANDS & TRANSLATED TOPOGRAPHY
            //    (With nested Topographic Elevation Contours!)
            // ==================================================================

            // 4A. Atlas Pillars (36.0N, -5.6W) & Mount Atlas (31.0N, -7.0W) — Sculpted Western Pillars cleanly EAST of Oceanus!
            var gibNorth = FractalSubdivideRing(new double[][] {
                new double[] { -6.15, 36.22 }, new double[] { -5.62, 36.14 }, new double[] { -5.18, 36.22 },
                new double[] { -5.08, 36.68 }, new double[] { -5.68, 36.82 }, new double[] { -6.22, 36.62 }
            }, 4, 0.20, 440, true);
            AddIslandWithContours(features, "hybrid-gibraltar-north", "Northern Pillar of Atlas (Gibraltar)", "mythic-island", "Cosmic",
                gibNorth, new Dictionary<string, object> { { "region", "Hybrid Anchor" }, { "locationId", 44 } }, true);

            var atlasPeak = FractalSubdivideRing(new double[][] {
                new double[] { -6.10, 35.80 }, new double[] { -5.28, 35.84 }, new double[] { -5.05, 34.45 },
                new double[] { -5.75, 32.10 }, new double[] { -6.45, 30.35 }, new double[] { -7.65, 30.45 },
                new double[] { -7.85, 31.85 }, new double[] { -6.85, 34.25 }
            }, 4, 0.22, 1100, true);
            AddIslandWithContours(features, "hybrid-atlas-mountains", "Southern Pillar & Mount Atlas", "mythic-island", "Cosmic",
                atlasPeak, new Dictionary<string, object> { { "region", "Hybrid Anchor" }, { "locationId", 110 } }, true);

            // 4B. Scylla & Charybdis at Original Coordinates (29.0N, 8.0E) — Translated Strait of Messina Headlands
            var scyllaCliff = FractalSubdivideRing(new double[][] {
                new double[] { 7.35, 29.75 }, new double[] { 7.85, 29.85 }, new double[] { 8.42, 29.72 },
                new double[] { 8.58, 29.45 }, new double[] { 8.32, 29.24 }, new double[] { 8.02, 29.15 },
                new double[] { 7.82, 29.17 }, new double[] { 7.55, 29.32 }, new double[] { 7.28, 29.52 }
            }, 4, 0.24, 790, true);
            AddIslandWithContours(features, "mythic-messina-scylla", "Headland of Scylla (Strait of Messina Shape)", "mythic-island", "Mythological",
                scyllaCliff, new Dictionary<string, object> { { "region", "Hybrid Anchor" }, { "locationId", 79 } }, true);

            var charybdisCape = FractalSubdivideRing(new double[][] {
                new double[] { 8.15, 28.86 }, new double[] { 8.38, 28.82 }, new double[] { 8.62, 28.55 },
                new double[] { 8.45, 28.18 }, new double[] { 7.95, 28.08 }, new double[] { 7.48, 28.22 },
                new double[] { 7.42, 28.58 }, new double[] { 7.72, 28.78 }, new double[] { 7.94, 28.84 }
            }, 4, 0.24, 800, true);
            AddIslandWithContours(features, "mythic-messina-charybdis", "Cape of Charybdis (Capo Peloro Shape)", "mythic-island", "Mythological",
                charybdisCape, new Dictionary<string, object> { { "region", "Hybrid Anchor" }, { "locationId", 80 } }, true);

            // 4C. Thrinacia (29.0N, 13.0E) — Translated Real 1:10m Sicilian Trinacria Coastline!
            if (realSicilyRing != null && realSicilyRing.Count > 20) {
                var thrinaciaRing = new List<double[]>();
                foreach (var pt in realSicilyRing) {
                    thrinaciaRing.Add(new double[] {
                        Math.Round(13.00 + (pt[0] - 14.15) * 0.65, 4),
                        Math.Round(29.05 + (pt[1] - 37.55) * 0.65, 4)
                    });
                }
                AddIslandWithContours(features, "mythic-thrinacia", "Thrinacia (Sacred Trinacrian Island of Helios)", "mythic-island", "Mythological",
                    thrinaciaRing, new Dictionary<string, object> { { "locationId", 81 } }, true);
            }

            // 4D. Ogygia, Cyclopes & Goat Island, Lotus-Eaters, Telepylus, Aeaea, Sirens, Scheria, Proteus
            AddIslandWithContours(features, "mythic-ogygia", "Ogygia (Island of Calypso)", "mythic-island", "Mythological",
                BuildFractalIsland(-2.00, 34.00, 0.78, 0.62, 128, 0.28, 101, 4.0, 9.0, 18.0),
                new Dictionary<string, object> { { "locationId", 1 } }, true);
            features.Add(MakePolygon("mythic-ogygia-skerry", "Ogygia Western Reef", "mythic-island", "Mythological",
                BuildFractalIsland(-2.92, 33.75, 0.18, 0.14, 48, 0.26, 102)));

            var cyclopsContinent = FractalSubdivideRing(new double[][] {
                new double[] { -3.40, 38.85 }, new double[] { -2.45, 38.75 }, new double[] { -1.85, 38.45 },
                new double[] { -1.66, 38.18 }, new double[] { -1.78, 37.75 }, new double[] { -2.35, 37.55 },
                new double[] { -3.15, 37.72 }, new double[] { -3.55, 38.25 }
            }, 4, 0.26, 600, true);
            AddIslandWithContours(features, "mythic-cyclops-land", "Land of the Cyclopes", "mythic-island", "Mythological",
                cyclopsContinent, new Dictionary<string, object> { { "locationId", 60 } }, true);
            features.Add(MakePolygon("mythic-goat-island", "Goat Island", "mythic-island", "Mythological",
                BuildFractalIsland(-1.50, 38.55, 0.28, 0.22, 84, 0.26, 610, 3.0, 8.0, 15.0),
                new Dictionary<string, object> { { "locationId", 61 } }));

            var lotusLand = FractalSubdivideRing(new double[][] {
                new double[] { 2.85, 41.65 }, new double[] { 3.75, 41.78 }, new double[] { 4.65, 41.55 },
                new double[] { 4.88, 41.02 }, new double[] { 4.35, 40.72 }, new double[] { 3.98, 40.95 },
                new double[] { 3.55, 40.68 }, new double[] { 2.95, 40.95 }
            }, 4, 0.25, 590, true);
            AddIslandWithContours(features, "mythic-lotus-eaters", "Land of the Lotus-Eaters", "mythic-island", "Mythological",
                lotusLand, new Dictionary<string, object> { { "locationId", 59 } }, true);

            var telepylusFjord = FractalSubdivideRing(new double[][] {
                new double[] { -0.85, 36.82 }, new double[] {  0.05, 36.92 }, new double[] {  0.88, 36.75 },
                new double[] {  0.95, 36.15 }, new double[] {  0.72, 35.72 }, new double[] {  0.22, 35.75 },
                new double[] {  0.18, 36.22 }, new double[] {  0.02, 36.22 }, new double[] { -0.02, 35.75 },
                new double[] { -0.58, 35.78 }, new double[] { -0.92, 36.25 }
            }, 4, 0.22, 660, true);
            AddIslandWithContours(features, "mythic-telepylus", "Telepylus (Laestrygonian Fjord Stronghold)", "mythic-island", "Mythological",
                telepylusFjord, new Dictionary<string, object> { { "locationId", 66 } }, true);

            AddIslandWithContours(features, "mythic-aeaea", "Aeaea (Island of Circe)", "mythic-island", "Mythological",
                BuildFractalIsland(10.00, 32.00, 1.25, 1.02, 160, 0.26, 690, 4.0, 9.0, 19.0),
                new Dictionary<string, object> { { "locationId", 69 }, { "role", "hub" } }, true);
            features.Add(MakePolygon("mythic-aeaea-islet-1", "Aeaea Western Skerry", "mythic-island", "Mythological",
                BuildFractalIsland(8.55, 31.65, 0.22, 0.16, 48, 0.25, 691)));
            features.Add(MakePolygon("mythic-aeaea-islet-2", "Aeaea Eastern Headland Isle", "mythic-island", "Mythological",
                BuildFractalIsland(11.42, 32.35, 0.18, 0.14, 48, 0.25, 692)));

            AddIslandWithContours(features, "mythic-sirens-main", "Island of the Sirens", "mythic-island", "Mythological",
                BuildFractalIsland(6.00, 30.00, 0.54, 0.42, 100, 0.30, 770, 3.0, 8.0, 17.0),
                new Dictionary<string, object> { { "locationId", 77 } }, true);
            features.Add(MakePolygon("mythic-sirens-reef", "Sirens Southern Reef", "mythic-island", "Mythological",
                BuildFractalIsland(6.58, 29.68, 0.20, 0.15, 48, 0.28, 771)));

            var scheriaCrescent = FractalSubdivideRing(new double[][] {
                new double[] { 16.52, 35.12 }, new double[] { 16.65, 35.55 }, new double[] { 17.08, 35.64 },
                new double[] { 17.42, 35.42 }, new double[] { 17.36, 35.18 }, new double[] { 17.16, 35.12 },
                new double[] { 17.32, 34.85 }, new double[] { 17.02, 34.72 }, new double[] { 16.68, 34.84 }
            }, 4, 0.22, 450, true);
            AddIslandWithContours(features, "mythic-scheria", "Scheria (Land of the Phaeacians)", "mythic-island", "Mythological",
                scheriaCrescent, new Dictionary<string, object> { { "locationId", 45 }, { "role", "liminal" } }, true);

            features.Add(MakePolygon("mythic-proteus-shoal", "Proteus Cave & Shoals", "mythic-island", "Mythological",
                BuildFractalIsland(29.75, 31.18, 0.11, 0.09, 64, 0.26, 320),
                new Dictionary<string, object> { { "locationId", 32 } }));

            var fc = new Dictionary<string, object> {
                { "type", "FeatureCollection" },
                { "name", "Odyssey_Tolkien_HighRes_Basemap" },
                { "features", features }
            };

            string json = jss.Serialize(fc);
            File.WriteAllText(outPath, json, new UTF8Encoding(false));
            Console.WriteLine(string.Format("Generated 1:10m Tolkien fantasy basemap.geojson with {0} features ({1} KB) at {2}",
                features.Count, Math.Round(json.Length / 1024.0, 1), outPath));
        }
    }
}
'@

Add-Type -TypeDefinition $csharpBasemap -ReferencedAssemblies "System.Web.Extensions"
[OdysseyAtlas.TolkienBasemapGenerator]::Generate($NeLandPath, $NeIslandsPath, $OutPath)
