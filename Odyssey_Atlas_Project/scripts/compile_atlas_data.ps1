param(
    [switch]$Check,
    [switch]$SkipBasemap
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$OutDir   = Join-Path $RepoRoot "app\data"

if (-not (Test-Path $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
}

# 1. Generate basemap.geojson first (unless -SkipBasemap is passed)
if (-not $SkipBasemap) {
    & (Join-Path $PSScriptRoot "generate_basemap.ps1") -OutPath (Join-Path $OutDir "basemap.geojson")
}

# 2. Compile locations, routes, timeline, and passages using inline C# for speed and strict typing
$csharpSource = @'
using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Web.Script.Serialization;

namespace OdysseyAtlas {
    public class CexChunk {
        public string Urn;
        public int Book;
        public int StartLine;
        public int EndLine;
        public string Text;
    }

    public class GazRecord {
        public int Id;
        public string Kind;
        public string Label;
        public string SourceWorldRaw;
        public double? Lat;
        public double? Lon;
        public string Confidence;
        public string ModernEquivalent;
        public string SourceMapLayerRaw;
        public int DisplayLevel;
        public double? LegacyLat;
        public double? LegacyLon;
    }

    public class TravelRow {
        public string Character;
        public int Id;
        public string Kind;
        public string Label;
        public string World;
        public string Navigation;
        public string RawCitation;
        public List<string> CitationKeys = new List<string>();
        public string Direction;
        public string WindDirection;
    }

    public static class Compiler {
        public static void Run(string repoRoot, string outDir, bool checkOnly) {
            CultureInfo inv = CultureInfo.InvariantCulture;

            // --- A. Parse Legacy Gazetteer for coordinate comparison ---
            var legacyCoords = new Dictionary<int, double[]>();
            string legacyPath = Path.Combine(repoRoot, "Locations", "Travelers", "Travel_Gazetteer", "Master_Travel_Gazetteer.tsv");
            foreach (var line in File.ReadAllLines(legacyPath, Encoding.UTF8)) {
                string t = line.Trim();
                if (string.IsNullOrEmpty(t) || t.StartsWith("//") || t.StartsWith("ID\t")) continue;
                var parts = line.Split('\t');
                if (parts.Length >= 6) {
                    int id;
                    double lat, lon;
                    if (int.TryParse(parts[0].Trim(), out id) &&
                        double.TryParse(parts[4].Trim(), NumberStyles.Float, inv, out lat) &&
                        double.TryParse(parts[5].Trim(), NumberStyles.Float, inv, out lon)) {
                        legacyCoords[id] = new double[] { lon, lat };
                    }
                }
            }

            // --- B. Parse Primary QGIS Gazetteer (IDs 1..110) ---
            var gaz = new Dictionary<int, GazRecord>();
            string qgisPath = Path.Combine(repoRoot, "Locations", "Travelers", "Travel_Gazetteer", "Master_Travel_Gazetteer_QGIS_v.tsv");
            foreach (var line in File.ReadAllLines(qgisPath, Encoding.UTF8)) {
                string t = line.Trim();
                if (string.IsNullOrEmpty(t) || t.StartsWith("//") || t.StartsWith("ID\t")) continue;
                var parts = line.Split('\t');
                int id = int.Parse(parts[0].Trim(), inv);
                double latVal, lonVal;
                double? lat = double.TryParse(parts[4].Trim(), NumberStyles.Float, inv, out latVal) ? (double?)latVal : null;
                double? lon = double.TryParse(parts[5].Trim(), NumberStyles.Float, inv, out lonVal) ? (double?)lonVal : null;
                int dl = (parts.Length > 9 && !string.IsNullOrWhiteSpace(parts[9])) ? int.Parse(parts[9].Trim(), inv) : 2;
                var rec = new GazRecord {
                    Id = id,
                    Kind = parts[1].Trim(),
                    Label = parts[2].Trim(),
                    SourceWorldRaw = parts[3].Trim(),
                    Lat = lat,
                    Lon = lon,
                    Confidence = parts.Length > 6 ? parts[6].Trim() : "Mythological",
                    ModernEquivalent = (parts.Length > 7 && parts[7].Trim() != "-") ? parts[7].Trim() : null,
                    SourceMapLayerRaw = parts.Length > 8 ? parts[8].Trim() : "Mythological",
                    DisplayLevel = dl
                };
                if (legacyCoords.ContainsKey(id) && lat.HasValue && lon.HasValue) {
                    var lc = legacyCoords[id];
                    if (Math.Abs(lc[0] - lon.Value) > 0.01 || Math.Abs(lc[1] - lat.Value) > 0.01) {
                        rec.LegacyLon = lc[0];
                        rec.LegacyLat = lc[1];
                    }
                }
                gaz[id] = rec;
            }

            // --- C. Parse Travel TSVs (Odysseus, Telemachus, Menelaus) & Normalize Citations ---
            var travelRows = new List<TravelRow>();
            ParseTravelTsv(Path.Combine(repoRoot, "Locations", "Travelers", "Odysseus", "Odysseus_travel.tsv"), "Odysseus", travelRows);
            ParseTravelTsv(Path.Combine(repoRoot, "Locations", "Travelers", "Telemachus", "Telemachus_travel.tsv"), "Telemachus", travelRows);
            ParseTravelTsv(Path.Combine(repoRoot, "Locations", "Travelers", "Menelaus", "Menelaus_travel.tsv"), "Menelaus", travelRows);

            // --- D. Inject Supplemental Travel/Visit Rows for Orphan & Route-Only IDs ---
            InjectSupplementalRows(travelRows, gaz);

            // --- E. Parse CEX Text Files & Slice All Referenced Passages ---
            var butlerChunks = ParseCexFile(Path.Combine(repoRoot, "Texts", "Butler_texts.md"), "butler");
            var murrayChunks = ParseCexFile(Path.Combine(repoRoot, "Texts", "Murray_texts.md"), "murray");
            var greekChunks  = ParseCexFile(Path.Combine(repoRoot, "Texts", "Greek_Texts.md"), "greek");

            var allCitationKeys = new HashSet<string>();
            var citationLocations = new Dictionary<string, HashSet<int>>();
            foreach (var tr in travelRows) {
                foreach (var ck in tr.CitationKeys) {
                    allCitationKeys.Add(ck);
                    if (!citationLocations.ContainsKey(ck)) citationLocations[ck] = new HashSet<int>();
                    citationLocations[ck].Add(tr.Id);
                }
            }
            string[] extraCites = new string[] {
                "1.1-10", "9.80-81", "11.1-22", "11.538-540", "12.426-447", "10.54-76", "24.1-14", "19.560-569", "1.48-57"
            };
            foreach (var ec in extraCites) {
                allCitationKeys.Add(ec);
                if (!citationLocations.ContainsKey(ec)) citationLocations[ec] = new HashSet<int>();
            }
            citationLocations["1.1-10"].Add(16);
            citationLocations["1.1-10"].Add(2);
            citationLocations["9.80-81"].Add(34);
            citationLocations["11.1-22"].Add(40);
            citationLocations["11.538-540"].Add(102);
            citationLocations["12.426-447"].Add(1);
            citationLocations["10.54-76"].Add(107);
            citationLocations["10.54-76"].Add(108);
            citationLocations["24.1-14"].Add(103);
            citationLocations["24.1-14"].Add(104);
            citationLocations["24.1-14"].Add(105);
            citationLocations["24.1-14"].Add(102);
            citationLocations["19.560-569"].Add(105);
            citationLocations["1.48-57"].Add(110);

            var passagesDict = new Dictionary<string, object>();
            foreach (var ck in allCitationKeys.OrderBy(x => x)) {
                passagesDict[ck] = SlicePassage(ck, citationLocations[ck].OrderBy(x => x).ToList(), butlerChunks, murrayChunks, greekChunks);
            }

            // --- F. Build Cluster Groups & Display Coordinates ---
            var clusterGroups = BuildClusterGroups();
            var displayCoords = ComputeDisplayCoordinates(gaz, clusterGroups);

            // --- G. Build Canonical Routes (routes.geojson) ---
            var routeFeatures = BuildRoutes(gaz, displayCoords, travelRows);

            // --- H. Build Timeline (timeline.json) ---
            var timelineObj = BuildTimeline(gaz, routeFeatures, travelRows);

            // --- I. Build Locations (locations.geojson) ---
            var locationFeatures = BuildLocations(gaz, clusterGroups, displayCoords, travelRows, routeFeatures, timelineObj);

            // --- J. Validate Everything ---
            ValidateAll(locationFeatures, routeFeatures, timelineObj, passagesDict);

            // --- K. Write Output Files ---
            var jss = new JavaScriptSerializer();
            jss.MaxJsonLength = int.MaxValue;

            var locFc = new Dictionary<string, object> {
                { "type", "FeatureCollection" },
                { "name", "Odyssey_Locations" },
                { "features", locationFeatures }
            };
            var rteFc = new Dictionary<string, object> {
                { "type", "FeatureCollection" },
                { "name", "Odyssey_Routes" },
                { "features", routeFeatures }
            };

            string locJson = FormatJson(jss.Serialize(locFc));
            string rteJson = FormatJson(jss.Serialize(rteFc));
            string tmlJson = FormatJson(jss.Serialize(timelineObj));
            string psgJson = FormatJson(jss.Serialize(passagesDict));
            string bmpJson = File.ReadAllText(Path.Combine(outDir, "basemap.geojson"), Encoding.UTF8);

            var utf8NoBom = new UTF8Encoding(false);
            File.WriteAllText(Path.Combine(outDir, "locations.geojson"), locJson, utf8NoBom);
            File.WriteAllText(Path.Combine(outDir, "routes.geojson"), rteJson, utf8NoBom);
            File.WriteAllText(Path.Combine(outDir, "timeline.json"), tmlJson, utf8NoBom);
            File.WriteAllText(Path.Combine(outDir, "passages.json"), psgJson, utf8NoBom);

            var bundleSb = new StringBuilder();
            bundleSb.AppendLine("// Auto-generated by scripts/compile_atlas_data.ps1 for zero-CORS local file:// execution");
            bundleSb.AppendLine("window.__ATLAS_DATA__ = {");
            bundleSb.Append("  locations: ").Append(locJson).AppendLine(",");
            bundleSb.Append("  routes: ").Append(rteJson).AppendLine(",");
            bundleSb.Append("  timeline: ").Append(tmlJson).AppendLine(",");
            bundleSb.Append("  passages: ").Append(psgJson).AppendLine(",");
            bundleSb.Append("  basemap: ").Append(bmpJson).AppendLine();
            bundleSb.AppendLine("};");
            File.WriteAllText(Path.Combine(outDir, "atlas-bundle.js"), bundleSb.ToString(), utf8NoBom);

            Console.WriteLine(string.Format(
                "SUCCESS: Compiled {0} locations, {1} route features, 24 books / 7 chrono phases, and {2} trilingual passage slices.",
                locationFeatures.Count, routeFeatures.Count, passagesDict.Count
            ));
        }

        private static void ParseTravelTsv(string path, string character, List<TravelRow> list) {
            foreach (var line in File.ReadAllLines(path, Encoding.UTF8)) {
                string t = line.Trim();
                if (string.IsNullOrEmpty(t) || t.StartsWith("//") || t.StartsWith("ID\t")) continue;
                var parts = line.Split('\t');
                if (parts.Length < 6) continue;
                int id;
                if (!int.TryParse(parts[0].Trim(), out id)) continue;

                string nav = parts[4].Trim();
                string rawCit = parts[5].Trim();
                string dir = parts.Length > 6 && parts[6].Trim() != "-" ? parts[6].Trim() : null;
                string wind = parts.Length > 7 && parts[7].Trim() != "-" ? parts[7].Trim() : null;

                if (id == 53 && rawCit == "world's end") {
                    rawCit = "5.20-25";
                    dir = "world's end";
                }

                var tr = new TravelRow {
                    Character = character,
                    Id = (id == 69 && rawCit == "12.1-35") ? 109 : id,
                    Kind = parts[1].Trim(),
                    Label = parts[2].Trim(),
                    World = parts[3].Trim(),
                    Navigation = nav,
                    RawCitation = rawCit,
                    CitationKeys = ResolveCitationKeys(id, rawCit, character),
                    Direction = dir,
                    WindDirection = wind
                };
                list.Add(tr);
            }
        }

        private static List<string> ResolveCitationKeys(int id, string raw, string character) {
            var res = new List<string>();
            if (id == 53 && raw == "5.20-25") {
                res.Add("1.22-26");
                res.Add("5.282-287");
                return res;
            }
            if (raw == "Book 5") {
                if (id == 47) { res.Add("5.388-464"); return res; }
                if (id == 48) { res.Add("5.441-493"); return res; }
                if (id == 54) { res.Add("5.1-43"); res.Add("1.26-102"); return res; }
                res.Add("5.1-43"); return res;
            }
            if (raw == "Book 6" && id == 50) {
                res.Add("6.291-331"); return res;
            }
            if (raw == "Books 6-7" && id == 46) {
                res.Add("6.255-272"); res.Add("7.14-45"); return res;
            }
            if (raw == "Books 6-8" && id == 49) {
                res.Add("6.262-269"); res.Add("8.50-56"); return res;
            }
            if (raw == "Books 7-8") {
                if (id == 51) { res.Add("7.81-135"); return res; }
                if (id == 16) { res.Add("8.492-520"); return res; }
            }
            if (raw == "11.150+") {
                res.Add("11.150-224"); return res;
            }
            if (raw == "21-24") {
                if (character == "Telemachus") {
                    res.Add("21.101-135"); res.Add("22.1-42"); res.Add("24.502-548");
                } else {
                    res.Add("21.1-43"); res.Add("22.1-42"); res.Add("23.205-246"); res.Add("24.345-360");
                }
                return res;
            }
            res.Add(raw);
            return res;
        }

        private static void InjectSupplementalRows(List<TravelRow> list, Dictionary<int, GazRecord> gaz) {
            list.Add(new TravelRow {
                Character = "Telemachus", Id = 93, Kind = "cities", Label = "Elis", World = "Real",
                Navigation = "Western Peloponnesian region where Ithacan herds graze and past which Telemachus sails returning from Pylos",
                RawCitation = "15.295-300", CitationKeys = new List<string> { "4.630-637", "13.271-278", "15.295-300", "21.344-353" },
                Direction = "northward along Peloponnese", WindDirection = "fair wind sent by Athena"
            });
            list.Add(new TravelRow {
                Character = "Odysseus", Id = 102, Kind = "misc_landmarks", Label = "Meadow of Asphodel", World = "Cosmic",
                Navigation = "Ghostly underworld plain where the shades of Achilles, Patroclus, and Ajax dwell",
                RawCitation = "11.538-540", CitationKeys = new List<string> { "11.538-540", "24.11-14" },
                Direction = "eastward in Erebus/Hades", WindDirection = null
            });
            list.Add(new TravelRow {
                Character = "Odysseus", Id = 103, Kind = "misc_landmarks", Label = "Rock of Leucas", World = "Cosmic",
                Navigation = "Pale boundary cliff by the stream of Oceanus passed by Hermes and the shades of the suitors",
                RawCitation = "24.1-14", CitationKeys = new List<string> { "24.1-14" },
                Direction = "beyond Oceanus stream", WindDirection = null
            });
            list.Add(new TravelRow {
                Character = "Odysseus", Id = 104, Kind = "misc_landmarks", Label = "Gates of the Sun", World = "Cosmic",
                Navigation = "Solar threshold portal along the cosmic stream of Oceanus passed by the departing shades",
                RawCitation = "24.1-14", CitationKeys = new List<string> { "24.1-14" },
                Direction = "along Oceanus toward Asphodel", WindDirection = null
            });
            list.Add(new TravelRow {
                Character = "Odysseus", Id = 105, Kind = "misc_landmarks", Label = "Gates of Dreams", World = "Cosmic",
                Navigation = "Twin cosmic portals of horn and ivory (Book 19) and realm of dreams along Oceanus passed by the shades (Book 24)",
                RawCitation = "24.1-14", CitationKeys = new List<string> { "19.560-569", "24.1-14" },
                Direction = "past the Gates of the Sun", WindDirection = null
            });
            list.Add(new TravelRow {
                Character = "Odysseus", Id = 107, Kind = "islands", Label = "Aeolia (Second Visit)", World = "Myth",
                Navigation = "Driven back to Aeolia after crew opens the bag of winds within sight of Ithaca",
                RawCitation = "10.54-76", CitationKeys = new List<string> { "10.54-76" },
                Direction = "westward from Ithaca coast", WindDirection = "tempestuous gale from wind-bag"
            });
            list.Add(new TravelRow {
                Character = "Odysseus", Id = 108, Kind = "cities", Label = "Home of Aeolus (Second Visit)", World = "Myth",
                Navigation = "Aeolus refuses further aid and expels Odysseus from the island as cursed by the gods",
                RawCitation = "10.54-76", CitationKeys = new List<string> { "10.54-76" },
                Direction = null, WindDirection = null
            });
            list.Add(new TravelRow {
                Character = "Odysseus", Id = 110, Kind = "misc_landmarks", Label = "Mount Atlas", World = "Cosmic",
                Navigation = "Western cosmic mountain of Atlas, father of Calypso, who upholds the pillars separating earth and heaven",
                RawCitation = "1.48-57", CitationKeys = new List<string> { "1.48-57" },
                Direction = "at the western rim of Oceanus", WindDirection = null
            });
        }

        private static Dictionary<int, List<CexChunk>> ParseCexFile(string path, string edition) {
            var byBook = new Dictionary<int, List<CexChunk>>();
            for (int b = 1; b <= 24; b++) byBook[b] = new List<CexChunk>();

            var rx = new Regex(@"^(urn:cts:[^:]+:[^:]+:(\d+)\.(\d+))#(.*)$");
            foreach (var rawLine in File.ReadAllLines(path, Encoding.UTF8)) {
                var m = rx.Match(rawLine);
                if (!m.Success) continue;
                int book = int.Parse(m.Groups[2].Value);
                int lineNum = int.Parse(m.Groups[3].Value);
                if (lineNum == 0 || book < 1 || book > 24) continue;
                string txt = m.Groups[4].Value.Trim();
                byBook[book].Add(new CexChunk {
                    Urn = m.Groups[1].Value,
                    Book = book,
                    StartLine = lineNum,
                    EndLine = lineNum,
                    Text = txt
                });
            }

            for (int b = 1; b <= 24; b++) {
                var list = byBook[b];
                if (edition == "greek") {
                    foreach (var c in list) {
                        c.EndLine = c.StartLine;
                    }
                } else {
                    for (int i = 0; i < list.Count; i++) {
                        if (i > 0 && list[i].StartLine == list[i - 1].StartLine) {
                            list[i].StartLine = list[i - 1].StartLine + 5;
                        }
                        if (i > 0 && i + 1 < list.Count && list[i - 1].StartLine < list[i + 1].StartLine && list[i].StartLine > list[i + 1].StartLine) {
                            list[i].StartLine = (list[i - 1].StartLine + list[i + 1].StartLine) / 2;
                        }
                    }
                    for (int i = 0; i < list.Count; i++) {
                        if (i + 1 < list.Count && list[i + 1].StartLine > list[i].StartLine) {
                            list[i].EndLine = list[i + 1].StartLine - 1;
                        } else {
                            list[i].EndLine = list[i].StartLine + 15;
                        }
                    }
                }
            }
            return byBook;
        }

        private static Dictionary<string, object> SlicePassage(
            string citationKey,
            List<int> locIds,
            Dictionary<int, List<CexChunk>> butler,
            Dictionary<int, List<CexChunk>> murray,
            Dictionary<int, List<CexChunk>> greek
        ) {
            int book = 1;
            int startLine = 1;
            int endLine = 20;
            bool isTruncated = (citationKey == "11.150-224");

            var dotParts = citationKey.Split('.');
            book = int.Parse(dotParts[0]);
            if (dotParts[1].Contains("-")) {
                var rParts = dotParts[1].Split('-');
                startLine = int.Parse(rParts[0]);
                endLine = int.Parse(rParts[1]);
            } else {
                int single = int.Parse(dotParts[1]);
                startLine = Math.Max(1, single - 2);
                endLine = single + 5;
            }

            string dispLabel = "Odyssey " + citationKey.Replace("-", "–");
            int sliceEnd = endLine;
            if (endLine - startLine > 44) {
                sliceEnd = startLine + 44;
                isTruncated = true;
                dispLabel = string.Format("Odyssey {0} (lines {1}.{2}–{3} excerpt)", citationKey.Replace("-", "–"), book, startLine, sliceEnd);
            }

            return new Dictionary<string, object> {
                { "citationKey", citationKey },
                { "displayLabel", dispLabel },
                { "book", book },
                { "startLine", startLine },
                { "endLine", sliceEnd },
                { "fullEndLine", endLine },
                { "isTruncated", isTruncated },
                { "locationIds", locIds },
                { "editions", new Dictionary<string, object> {
                    { "butler", ExtractChunks(butler[book], startLine, sliceEnd, false) },
                    { "murray", ExtractChunks(murray[book], startLine, sliceEnd, false) },
                    { "greek",  ExtractChunks(greek[book],  startLine, sliceEnd, true) }
                }}
            };
        }

        private static List<Dictionary<string, object>> ExtractChunks(List<CexChunk> chunks, int qStart, int qEnd, bool isSingleLineGreek) {
            var matched = new List<CexChunk>();
            foreach (var c in chunks) {
                if (c.StartLine <= qEnd && c.EndLine >= qStart) {
                    matched.Add(c);
                }
            }
            var result = new List<Dictionary<string, object>>();
            if (!isSingleLineGreek) {
                foreach (var c in matched) {
                    string lbl = (c.StartLine == c.EndLine)
                        ? string.Format("{0}.{1}", c.Book, c.StartLine)
                        : string.Format("{0}.{1}–{2}", c.Book, c.StartLine, c.EndLine);
                    result.Add(new Dictionary<string, object> {
                        { "urn", c.Urn },
                        { "lineLabel", lbl },
                        { "text", c.Text }
                    });
                }
            } else {
                // Group 1-line Greek entries into 5-line stanzas matching Murray Loeb granularity
                for (int i = 0; i < matched.Count; i += 5) {
                    var group = matched.Skip(i).Take(5).ToList();
                    var first = group[0];
                    var last  = group[group.Count - 1];
                    string lbl = (first.StartLine == last.StartLine)
                        ? string.Format("{0}.{1}", first.Book, first.StartLine)
                        : string.Format("{0}.{1}–{2}", first.Book, first.StartLine, last.StartLine);
                    string joinedText = string.Join(" / ", group.Select(g => g.Text));
                    result.Add(new Dictionary<string, object> {
                        { "urn", first.Urn },
                        { "lineLabel", lbl },
                        { "text", joinedText }
                    });
                }
            }
            return result;
        }

        private static Dictionary<string, List<int>> BuildClusterGroups() {
            return new Dictionary<string, List<int>> {
                { "ithaca-cluster",  new List<int> { 2, 5, 6, 11, 12, 84, 85, 86, 87, 88, 89, 90, 91, 92, 94, 95, 96, 97, 98, 99, 100, 106 } },
                { "scheria-cluster", new List<int> { 45, 46, 47, 48, 49, 50, 51, 52 } },
                { "pharos-cluster",  new List<int> { 29, 30, 31, 32, 33 } },
                { "sparta-cluster",  new List<int> { 4, 15 } },
                { "asteris-cluster", new List<int> { 41, 42, 43 } },
                { "messina-strait-cluster", new List<int> { 79, 80, 78 } },
                { "aeaea-cluster",   new List<int> { 69, 70 } },
                { "aeolia-cluster",  new List<int> { 64, 65 } },
                { "cyclops-cluster", new List<int> { 60, 61, 62, 63 } },
                { "telepylus-cluster", new List<int> { 66, 67, 68 } },
                { "thrinacia-cluster", new List<int> { 81, 82, 83 } },
                { "crete-cluster",   new List<int> { 35, 36, 37, 38 } },
                { "pylos-cluster",   new List<int> { 3, 13 } }
            };
        }

        private static Dictionary<int, double[]> ComputeDisplayCoordinates(Dictionary<int, GazRecord> gaz, Dictionary<string, List<int>> clusters) {
            var disp = new Dictionary<int, double[]>();
            foreach (var kv in gaz) {
                if (kv.Value.Lat.HasValue && kv.Value.Lon.HasValue) {
                    disp[kv.Key] = new double[] { kv.Value.Lon.Value, kv.Value.Lat.Value };
                }
            }

            // Distribute Ithaca's 22 local landmarks squarely ON LAND inside true z=10 SRTM Ithaca
            // (Northern lobe Lon 20.62..20.69, Lat 38.41..38.49; Isthmus ~20.68, 38.39; Southern lobe Lon 20.69..20.75, Lat 38.31..38.37)
            disp[2]   = new double[] { 20.654, 38.432 }; // Ithaca (Central Town / Acropolis on northern ridge)
            disp[6]   = new double[] { 20.652, 38.458 }; // Mount Neion (Northern peak)
            disp[5]   = new double[] { 20.628, 38.448 }; // Rheithron Harbor (NW cove beneath Neion)
            disp[95]  = new double[] { 20.635, 38.472 }; // Farm of Laertes (Northern upland orchard)
            disp[11]  = new double[] { 20.642, 38.436 }; // Ithaca Harbor (Polis / Town bay)
            disp[12]  = new double[] { 20.678, 38.446 }; // Ithacan Shore (NE coast)
            disp[89]  = new double[] { 20.658, 38.442 }; // Hill of Hermes (Overlooking town & harbor)
            disp[98]  = new double[] { 20.674, 38.414 }; // Assembly Road to Town (Aetos ridge)
            disp[94]  = new double[] { 20.666, 38.426 }; // Fountain of Ithaca
            disp[99]  = new double[] { 20.648, 38.426 }; // Outer Court of Odysseus' House
            disp[96]  = new double[] { 20.656, 38.424 }; // Stone Threshold of Odysseus' Hall
            disp[100] = new double[] { 20.662, 38.434 }; // Cloister Court
            disp[106] = new double[] { 20.646, 38.438 }; // Store Room of Odysseus' House
            disp[84]  = new double[] { 20.708, 38.368 }; // Phorcys Harbor (Dexia / Vathy bay)
            disp[85]  = new double[] { 20.696, 38.362 }; // Cave of the Naiads (Hillside above Phorcys)
            disp[86]  = new double[] { 20.716, 38.374 }; // Olive Tree of Athena (Head of Phorcys Bay)
            disp[97]  = new double[] { 20.680, 38.396 }; // Goatherd's Route (Isthmus ridge)
            disp[92]  = new double[] { 20.742, 38.352 }; // Coast of Ithaca (SE landing shore)
            disp[90]  = new double[] { 20.712, 38.344 }; // Ithacan Countryside (Southern interior plateau)
            disp[87]  = new double[] { 20.742, 38.326 }; // Raven's Crag (SE cliff)
            disp[88]  = new double[] { 20.748, 38.320 }; // Spring of Arethusa (Below Raven's Crag)
            disp[91]  = new double[] { 20.720, 38.326 }; // Eumaeus' Farmstead (Marathia southern plateau)

            disp[15] = new double[] { 22.434, 37.078 };
            disp[30] = new double[] { 29.890, 31.216 };
            disp[42] = new double[] { 20.611, 38.374 };
            disp[65] = new double[] { 14.915, 38.510 };
            disp[108]= new double[] { 14.915, 38.510 };

            return disp;
        }

        private static List<List<double>> MakeBezierArc(double[] fromLonLat, double[] toLonLat, double curvature, int steps) {
            var pts = new List<List<double>>();
            double dx = toLonLat[0] - fromLonLat[0];
            double dy = toLonLat[1] - fromLonLat[1];
            double mx = (fromLonLat[0] + toLonLat[0]) * 0.5 - dy * curvature;
            double my = (fromLonLat[1] + toLonLat[1]) * 0.5 + dx * curvature;
            for (int i = 0; i <= steps; i++) {
                double t = (double)i / steps;
                double u = 1.0 - t;
                double lon = u * u * fromLonLat[0] + 2 * u * t * mx + t * t * toLonLat[0];
                double lat = u * u * fromLonLat[1] + 2 * u * t * my + t * t * toLonLat[1];
                pts.Add(new List<double> { Math.Round(lon, 4), Math.Round(lat, 4) });
            }
            return pts;
        }

        private static List<List<double>> MakeMultiControlArc(List<double[]> controlPts, int stepsPerSeg) {
            var pts = new List<List<double>>();
            for (int s = 0; s < controlPts.Count - 1; s++) {
                var seg = MakeBezierArc(controlPts[s], controlPts[s + 1], 0.10, stepsPerSeg);
                if (s > 0 && seg.Count > 0) seg.RemoveAt(0);
                pts.AddRange(seg);
            }
            return pts;
        }

        private static Dictionary<string, object> CreateRouteFeature(
            string segId, string featureKind, string character, string routeTrack,
            int fromId, int toId, int? seaPassageId,
            int chronoOrder, int chronoPhase, int narrativeOrder, int narrativeBook,
            int? frameLocId, bool isFlashback, bool isProphetic, string routeGroup,
            double curvature, string dir, string wind, string summary, List<string> cites,
            Dictionary<int, GazRecord> gaz, Dictionary<int, double[]> disp,
            List<List<double>> customCoords = null
        ) {
            var coords = customCoords ?? MakeBezierArc(disp[fromId], disp[toId], curvature, 20);
            string wFrom = NormalizeWorld(gaz[fromId]);
            string wTo   = NormalizeWorld(gaz[toId]);
            string wTrans = (wFrom == wTo) ? wFrom : (wFrom + "->" + wTo);

            return new Dictionary<string, object> {
                { "type", "Feature" },
                { "id", segId },
                { "geometry", new Dictionary<string, object> {
                    { "type", "LineString" },
                    { "coordinates", coords }
                }},
                { "properties", new Dictionary<string, object> {
                    { "segmentId", segId },
                    { "featureKind", featureKind },
                    { "character", character },
                    { "routeTrack", routeTrack },
                    { "fromLocationId", fromId },
                    { "fromLabel", gaz[fromId].Label },
                    { "toLocationId", toId },
                    { "toLabel", gaz[toId].Label },
                    { "seaPassageLocationId", seaPassageId },
                    { "chronologicalOrder", chronoOrder },
                    { "chronologicalPhase", chronoPhase },
                    { "narrativeOrder", narrativeOrder },
                    { "narrativeBook", narrativeBook },
                    { "narrativeFrameLocationId", frameLocId },
                    { "isFlashback", isFlashback },
                    { "isProphetic", isProphetic },
                    { "routeGroup", routeGroup },
                    { "worldTransition", wTrans },
                    { "curvature", curvature },
                    { "direction", dir },
                    { "windDirection", wind },
                    { "navigationSummary", summary },
                    { "citationKeys", cites }
                }}
            };
        }

        private static List<Dictionary<string, object>> BuildRoutes(
            Dictionary<int, GazRecord> gaz,
            Dictionary<int, double[]> disp,
            List<TravelRow> travelRows
        ) {
            var features = new List<Dictionary<string, object>>();

            // 1. ODYSSEUS MAIN JOURNEY (Complete with all sub-landmark stops from Odysseus_Route_Chronological.tsv + ID 34 Cape Malea + Monotonic Book 11 + Clockwise Sicily/Messina Loop)
            // Format: { fromId, toId, seaPassageId(0=none), chronoPhase, narrativeBook, isFlashback(1/0), routeGroup, curvature, summary, citeKey }
            var odySteps = new object[][] {
                // Phase 1 & 2: Books 9-10 Wanderings (Flashback told at ID 51 Palace of Alcinous)
                new object[] { 16, 58, 0, 1, 9,  1, "Wanderings",   0.15, "Departure from Troy to Ismarus, city of the Cicones.", "9.39-61" },
                new object[] { 58, 34, 0, 1, 9,  1, "Wanderings",   0.18, "Sailing south through the Aegean to the threshold of Cape Malea.", "9.80-81" },
                new object[] { 34, 59, 0, 2, 9,  1, "Wanderings",  -0.16, "Nine-day north gale blows fleet beyond Cape Malea to the Lotus-Eaters.", "9.82-104" },
                new object[] { 59, 60, 0, 2, 9,  1, "Wanderings",   0.16, "Voyage across the Mythological Sea to the lawless Land of the Cyclopes.", "9.105-115" },
                new object[] { 60, 61, 0, 2, 9,  1, "Wanderings",   0.12, "Approaching the wooded offshore Goat Island opposite the Cyclops coast.", "9.116-141" },
                new object[] { 61, 62, 0, 2, 9,  1, "Wanderings",   0.10, "Beaching the fleet inside the sheltered Goat Island Harbor.", "9.136-141" },
                new object[] { 62, 63, 0, 2, 9,  1, "Wanderings",   0.14, "Crossing with one ship from the harbor to Polyphemus' cave on the headland.", "9.181-245" },
                new object[] { 63, 64, 0, 2, 10, 1, "Wanderings",  -0.18, "Escape from the blinded Cyclops to the floating bronze-walled island of Aeolia.", "10.1-14" },
                new object[] { 64, 65, 0, 2, 10, 1, "Wanderings",   0.10, "Received for a month at the Home of Aeolus, who binds the winds in a leather bag.", "10.1-79" },
                new object[] { 65, 92, 0, 2, 10, 1, "NearHome",     0.18, "Nine days sailing with Zephyrus within sight of the Coast of Ithaca's watchfires.", "10.26-31" },
                new object[] { 92, 107,0, 2, 10, 1, "Wanderings",   0.22, "Crew opens the bag of winds; tempest blasts the ships back to Aeolia.", "10.54-76" },
                new object[] { 107,108,0, 2, 10, 1, "Wanderings",   0.10, "Aeolus expels Odysseus from the Home of Aeolus on his second visit.", "10.54-76" },
                new object[] { 108,68, 0, 2, 10, 1, "Wanderings",   0.16, "Six days of rowing after expulsion from Aeolia to the Land of the Laestrygonians.", "10.80-132" },
                new object[] { 68, 67, 0, 2, 10, 1, "Wanderings",   0.10, "Eleven ships enter the narrow cliff-enclosed Laestrygonian Harbor.", "10.87-94" },
                new object[] { 67, 66, 0, 2, 10, 1, "Wanderings",   0.10, "Scouts climb to Telepylus and encounter giant King Antiphates before the fleet is crushed.", "10.106-132" },
                new object[] { 66, 69, 0, 2, 10, 1, "Circe",       -0.16, "Odysseus' lone surviving ship cuts its cable and escapes to Circe's island of Aeaea.", "10.135-198" },
                new object[] { 69, 70, 0, 2, 10, 1, "Circe",        0.10, "Marching inland through the sacred woods to the stone House of Circe.", "10.210-243" },

                // Phase 3: Book 11 Monotonic West-to-East Katabasis
                new object[] { 70, 40, 0, 3, 11, 1, "Underworld",   0.18, "Sailing southwest from Aeaea with Circe's North Wind to the cosmic stream of Oceanus.", "11.13-22" },
                new object[] { 40, 72, 0, 3, 11, 1, "Underworld",   0.10, "Crossing the stream of Oceanus to beach the ship on the further Shore of Oceanus.", "11.13-22" },
                new object[] { 72, 71, 0, 3, 11, 1, "Underworld",   0.10, "Entering the fog-shrouded realm of Cimmeria where Helios never shines.", "11.13-19" },
                new object[] { 71, 75, 0, 3, 11, 1, "Underworld",   0.10, "Marching along the bank to dig the votive Underworld Trench for the dead.", "11.23-36" },
                new object[] { 75, 74, 0, 3, 11, 1, "Underworld",   0.12, "Shades swarm upward from the dark pit of Erebus.", "11.34-43" },
                new object[] { 74, 102,0, 3, 11, 1, "Underworld",   0.10, "Encountering Tiresias, Antikleia, and the heroes across the Meadow of Asphodel.", "11.538-540" },
                new object[] { 102,73, 0, 3, 11, 1, "Underworld",   0.10, "Gazing deeper into the realm of Hades and the judgments of the dead.", "11.150-224" },
                new object[] { 73, 76, 0, 3, 11, 1, "Underworld",   0.10, "The dread House of Hades and Persephone at the eastern abyss.", "10.561-566" },
                new object[] { 75, 109,0, 3, 12, 1, "Circe",       -0.22, "Sailing back down the stream of Oceanus from the Underworld Trench to Aeaea (Return).", "12.1-35" },

                // Phase 4: Book 12 Southern Mythic Gauntlet (Sirens -> Strait of Scylla & Charybdis -> Thrinacia -> Ogygia)
                new object[] { 109,77, 0, 4, 12, 1, "ReturnVoyage", 0.16, "Departing Aeaea past the flowery meadow of the Island of the Sirens.", "12.39-54" },
                new object[] { 77, 78, 0, 4, 12, 1, "ReturnVoyage", 0.14, "Entering the narrow Passage of Scylla and Charybdis (modeled on the Strait of Messina).", "12.73-110" },
                new object[] { 78, 79, 0, 4, 12, 1, "ReturnVoyage", 0.10, "Steering beneath the sheer cliff of six-headed Scylla on the northern shore.", "12.85-100" },
                new object[] { 79, 80, 0, 4, 12, 1, "ReturnVoyage",-0.10, "Skirting the boiling whirlpool of Charybdis beneath the wild fig tree.", "12.101-110" },
                new object[] { 80, 81, 0, 4, 12, 1, "ReturnVoyage", 0.16, "Emerging eastward from the narrow strait to the sacred island of Thrinacia.", "12.127-141" },
                new object[] { 81, 82, 0, 4, 12, 1, "ReturnVoyage", 0.10, "Mooring inside the hollow Thrinacian Harbor beside a freshwater spring.", "12.305-315" },
                new object[] { 82, 83, 0, 4, 12, 1, "ReturnVoyage", 0.10, "Starving crew slaughters the immortal cattle in the Helios Pastures while Odysseus sleeps.", "12.325-330" },
                new object[] { 83, 1,  0, 4, 12, 1, "Calypso",     -0.24, "Shipwrecked by Zeus' thunderbolt; Odysseus drifts nine days on the keel to Ogygia.", "12.426-447" },

                // Phase 6: Books 5-8 & 13 Liminal Return via Scheria to Ithaca (Present Frame)
                new object[] { 1,  45, 55,6, 5,  0, "ReturnHome",   0.18, "Eighteen-day raft voyage eastward from Ogygia to sight the shadowy mountains of Scheria.", "5.30-35" },
                new object[] { 45, 47, 0, 6, 5,  0, "ReturnHome",   0.10, "Storm-tossed Odysseus struggles toward the rocky Scherian Coast.", "5.30-35" },
                new object[] { 47, 48, 0, 6, 5,  0, "ReturnHome",   0.12, "Swimming along the Scherian cliffs to the sheltered Scherian River Mouth.", "5.441-493" },
                new object[] { 48, 50, 0, 6, 6,  0, "ReturnHome",   0.12, "Following Nausicaa's wagon to the roadside poplar Athena Grove.", "6.291-331" },
                new object[] { 50, 46, 0, 6, 7,  0, "ReturnHome",   0.12, "Entering the walled Phaeacian City wrapped in Athena's protective mist.", "7.14-45" },
                new object[] { 46, 51, 0, 6, 7,  0, "ReturnHome",   0.12, "Crossing the bronze threshold into the Palace of Alcinous.", "7.81-135" },
                new object[] { 51, 52, 0, 6, 8,  0, "ReturnHome",   0.10, "Assembly, athletic games, and hospitality across the Land of the Phaeacians.", "8.50-56" },
                new object[] { 52, 49, 0, 6, 13, 0, "ReturnHome",   0.12, "Embarking at dusk from the Phaeacian Harbor after completing the flashback tale.", "13.1-80" },
                new object[] { 49, 84, 56,6, 13, 0, "ReturnHome",   0.16, "Supernatural overnight voyage aboard the Phaeacian convoy ship to Phorcys Harbor on Ithaca.", "13.80-125" },

                // Phase 7: Books 13-24 Homecoming & Restoration on Ithaca
                new object[] { 84, 85, 0, 7, 13, 0, "Homecoming",   0.10, "Stowing the Phaeacian gifts inside the sacred Cave of the Naiads.", "13.102-112" },
                new object[] { 85, 86, 0, 7, 13, 0, "Homecoming",   0.10, "Sitting with Athena beneath the sacred Olive Tree of Athena to plan the suitors' downfall.", "13.116-125" },
                new object[] { 86, 87, 0, 7, 13, 0, "Homecoming",   0.12, "Climbing the rugged upland path toward Raven's Crag.", "13.344-351" },
                new object[] { 87, 88, 0, 7, 13, 0, "Homecoming",   0.10, "Passing the dark waters of the Spring of Arethusa.", "13.407-408" },
                new object[] { 88, 91, 0, 7, 14, 0, "Homecoming",   0.12, "Arriving in beggar's disguise at Eumaeus' Farmstead.", "14.1-45" },
                new object[] { 91, 98, 0, 7, 17, 0, "Homecoming",   0.12, "Walking down the rugged Assembly Road to Town with Eumaeus.", "17.1-40" },
                new object[] { 98, 94, 0, 7, 17, 0, "Homecoming",   0.12, "Pausing at the stone Fountain of Ithaca outside the town.", "17.204-211" },
                new object[] { 94, 97, 0, 7, 17, 0, "Homecoming",   0.10, "Encountering Melanthius along the Goatherd's Route.", "17.212-260" },
                new object[] { 97, 99, 0, 7, 17, 0, "Palace",       0.12, "Entering the Outer Court of Odysseus' House where old Argos recognizes his master.", "17.260-330" },
                new object[] { 99, 96, 0, 7, 17, 0, "Palace",       0.12, "Taking his seat as a beggar upon the ash-wood Stone Threshold of Odysseus' Hall.", "17.336-360" },
                new object[] { 96, 100,0, 7, 20, 0, "Palace",       0.12, "Moving through the Cloister Court on the eve of the bow contest.", "20.1-392" },
                new object[] { 100,106,0, 7, 21, 0, "Palace",       0.12, "Penelope retrieves Odysseus' bow from the inner Store Room; the reckoning begins.", "21.1-40" },
                new object[] { 106,2,  0, 7, 23, 0, "Homecoming",   0.10, "Reclaiming rule over his house and homeland on Ithaca.", "23.205-246" },
                new object[] { 2,  90, 0, 7, 24, 0, "Restoration",  0.12, "Setting out at dawn across the Ithacan Countryside with Telemachus.", "24.205-340" },
                new object[] { 90, 95, 0, 7, 24, 0, "Restoration",  0.12, "Reuniting with aged Laertes in the orchard at the Farm of Laertes.", "24.205-340" }
            };

            int fbCount    = odySteps.Count(s => ((int)s[5]) == 1);
            int preFbCount = odySteps.Count(s => ((int)s[5]) == 0 && ((int)s[4]) <= 8);

            for (int i = 0; i < odySteps.Length; i++) {
                var s = odySteps[i];
                int fromId = (int)s[0];
                int toId   = (int)s[1];
                int spId   = (int)s[2];
                int cPhase = (int)s[3];
                int nBook  = (int)s[4];
                bool isFb  = ((int)s[5]) == 1;
                string rg  = (string)s[6];
                double cur = Convert.ToDouble(s[7]);
                string sum = (string)s[8];
                string cit = (string)s[9];

                // Exact 1..N narrativeOrder bijection: Books 5-8 (1..preFbCount) -> Books 9-12 flashback (preFbCount+1..preFbCount+fbCount) -> Books 13-24 (preFbCount+fbCount+1..total)
                int cOrder = i + 1;
                int nOrder = isFb ? (cOrder + preFbCount) : (nBook <= 8 ? (cOrder - fbCount) : cOrder);

                features.Add(CreateRouteFeature(
                    "odysseus-leg-" + cOrder, "travel-leg", "Odysseus", "main",
                    fromId, toId, spId > 0 ? (int?)spId : null,
                    cOrder, cPhase, nOrder, nBook,
                    isFb ? (int?)51 : null, isFb, false, rg,
                    cur, null, null, sum, new List<string> { cit },
                    gaz, disp
                ));
            }

            // 2. TELEMACHUS MAIN JOURNEY (Books 2-4 & Books 15-24)
            var telSteps = new object[][] {
                new object[] { 2,  12, 5, 2, "Journey",      0.12, "Telemachus goes down to the Ithacan Shore to pray to Athena.", "2.260-265" },
                new object[] { 12, 11, 5, 2, "Journey",      0.12, "Embarking at night from Ithaca Harbor with Athena disguised as Mentor.", "2.382-434" },
                new object[] { 11, 13, 5, 3, "Journey",      0.16, "Sailing south all night with a fair West Wind to the Pylian Shore.", "3.1-12" },
                new object[] { 13, 3,  5, 3, "Journey",      0.10, "Received by King Nestor at Pylos during the sacrifice to Poseidon.", "1.280-285" },
                new object[] { 3,  14, 5, 3, "Journey",      0.14, "Driving by chariot with Pisistratus to an overnight lodging at Pherae.", "3.477-497" },
                new object[] { 14, 15, 5, 4, "Journey",      0.14, "Driving across the plain from Pherae to Menelaus' palace in Lacedaemon (Sparta).", "4.1-20" },
                new object[] { 15, 14, 6, 15,"Return",      -0.16, "Departing Lacedaemon by chariot and halting again overnight at Pherae.", "15.185-193" },
                new object[] { 14, 3,  6, 15,"Return",      -0.16, "Returning to his ship at Pylos and boarding Theoclymenus.", "15.194-222" },
                new object[] { 3,  93, 6, 15,"Return",      -0.16, "Sailing north past sandy Phea and divine Elis, evading the suitors' ambush.", "15.295-300" },
                new object[] { 93, 92, 6, 15,"Return",      -0.14, "Making landfall on the southern Coast of Ithaca at dawn.", "15.495-500" },
                new object[] { 92, 91, 7, 16,"Homecoming",   0.14, "Walking inland to Eumaeus' Farmstead where he reunites with Odysseus.", "16.1-220" },
                new object[] { 91, 89, 7, 16,"Homecoming",   0.12, "Returning toward the city past the Hill of Hermes overlooking Ithaca Harbor.", "16.470-474" },
                new object[] { 89, 99, 7, 17,"Palace",       0.12, "Entering the Outer Court and palace hall ahead of the disguised Odysseus.", "17.328-355" },
                new object[] { 99, 95, 7, 24,"Restoration",  0.14, "Accompanying Odysseus across the countryside to the Farm of Laertes.", "24.205-340" }
            };

            for (int i = 0; i < telSteps.Length; i++) {
                var s = telSteps[i];
                int cOrder = i + 1;
                features.Add(CreateRouteFeature(
                    "telemachus-leg-" + cOrder, "travel-leg", "Telemachus", "main",
                    (int)s[0], (int)s[1], null,
                    cOrder, (int)s[2], cOrder, (int)s[3],
                    null, false, false, (string)s[4],
                    Convert.ToDouble(s[5]), null, null, (string)s[6], new List<string> { (string)s[7] },
                    gaz, disp
                ));
            }

            // 3. MENELAUS MAIN JOURNEY (Complete with ID 24 Argos and IDs 30-31 Pharos Harbor & Waters)
            var menSteps = new object[][] {
                new object[] { 16, 17, 1, 3, "HomecomingBackstory",  0.12, "Sailing from Troy to Tenedos after the sack of the city.", "3.151-183" },
                new object[] { 17, 18, 1, 3, "HomecomingBackstory",  0.12, "Joining Nestor at Lesbos to debate the Aegean crossing.", "3.151-183" },
                new object[] { 18, 19, 1, 3, "HomecomingBackstory",  0.12, "Sailing past Chios along the eastern Aegean.", "3.151-183" },
                new object[] { 19, 20, 1, 3, "HomecomingBackstory",  0.12, "Passing windward of Psyra island.", "3.151-183" },
                new object[] { 20, 21, 1, 3, "HomecomingBackstory", -0.12, "Navigating past windy Mimas Headland.", "3.151-183" },
                new object[] { 21, 22, 1, 3, "HomecomingBackstory",  0.16, "Crossing the open Aegean westward to Euboea with a fair wind.", "3.151-183" },
                new object[] { 22, 23, 1, 3, "HomecomingBackstory",  0.12, "Landing by night at Geraistos at the southern tip of Euboea.", "3.151-183" },
                new object[] { 23, 24, 1, 3, "HomecomingBackstory",  0.14, "Nestor's companions sail on toward Argos while Menelaus steers south.", "3.151-183" },
                new object[] { 24, 34, 1, 4, "Wanderings",           0.15, "Rounding the treacherous headland of Cape Malea where Zeus sends a mountain-high gale.", "4.276-308" },
                new object[] { 34, 35, 2, 4, "Wanderings",           0.16, "Half of Menelaus' fleet is driven south by the storm to Crete.", "4.276-308" },
                new object[] { 35, 36, 2, 4, "Wanderings",           0.10, "Passing the Cretan landmark of River Iardanos.", "4.276-308" },
                new object[] { 36, 37, 2, 4, "Wanderings",           0.10, "Ships dashed against the sheer cliffs on the border of Gortyn.", "4.276-308" },
                new object[] { 37, 38, 2, 4, "Wanderings",           0.10, "Surviving crews cast ashore near the smooth rock of Phaistos.", "4.276-308" },
                new object[] { 38, 25, 2, 4, "Wanderings",           0.16, "Wandering eastward across the sea to Cyprus.", "4.76-112" },
                new object[] { 25, 26, 2, 4, "Wanderings",           0.14, "Sailing to the maritime ports of Phoenicia.", "4.76-112" },
                new object[] { 26, 27, 2, 4, "Wanderings",          -0.24, "Entering the Nile Delta of Egypt and gathering wealth.", "4.76-112" },
                new object[] { 27, 28, 2, 4, "Wanderings",          -0.22, "Voyaging along the Cyrenaican coast of Libya where lambs are born horned.", "4.76-112" },
                new object[] { 28, 29, 4, 4, "ProteusEpisode",       0.16, "Returning off Egypt to Pharos Island.", "4.351-381" },
                new object[] { 29, 30, 4, 4, "ProteusEpisode",       0.10, "Drawing fresh water and launching ships from Pharos Harbor.", "4.351-381" },
                new object[] { 30, 31, 4, 4, "ProteusEpisode",       0.10, "Detained twenty days without a breeze in Pharos Waters.", "4.351-381" },
                new object[] { 31, 32, 4, 4, "ProteusEpisode",       0.12, "Entering the Sea of Proteus with Eidothea's guidance.", "4.382-570" },
                new object[] { 32, 33, 4, 4, "ProteusEpisode",       0.12, "Ambushing the Old Man of the Sea at Proteus Cave to learn the way home.", "4.398-424" }
            };

            for (int i = 0; i < menSteps.Length; i++) {
                var s = menSteps[i];
                int cOrder = i + 1;
                features.Add(CreateRouteFeature(
                    "menelaus-leg-" + cOrder, "travel-leg", "Menelaus", "main",
                    (int)s[0], (int)s[1], null,
                    cOrder, (int)s[2], cOrder, (int)s[3],
                    15, true, false, (string)s[4],
                    Convert.ToDouble(s[5]), null, null, (string)s[6], new List<string> { (string)s[7] },
                    gaz, disp
                ));
            }

            // 4. MENELAUS PROTEUS PROPHECY VECTOR (Told at Proteus Cave before sailing home)
            features.Add(CreateRouteFeature(
                "menelaus-prophecy-1", "prophetic-leg", "Menelaus", "proteus-prophecy",
                33, 40, null, 23, 4, 23, 4, 15, true, true, "ProteusProphecy",
                0.20, "to the ends of the earth", "ever-blowing West Wind",
                "Prophecy at Proteus Cave: Menelaus will not die in Argos, but be sent by the gods to the cosmic stream of Oceanus.",
                new List<string> { "4.554-566" }, gaz, disp
            ));
            features.Add(CreateRouteFeature(
                "menelaus-prophecy-2", "prophetic-leg", "Menelaus", "proteus-prophecy",
                40, 39, null, 24, 4, 24, 4, 15, true, true, "ProteusProphecy",
                0.16, "at world's end", "cooling Zephyrus from Oceanus",
                "Prophecy at Proteus Cave: Destined afterlife of Menelaus and Helen in the Elysian Plain at world's end.",
                new List<string> { "4.554-566", "24.80-95" }, gaz, disp
            ));

            // Final Homecoming Leg: Proteus Cave -> Sparta (ends Menelaus's journey home in Sparta/Lacedaemon)
            features.Add(CreateRouteFeature(
                "menelaus-leg-23", "travel-leg", "Menelaus", "main",
                33, 4, null, 25, 4, 25, 4, 15, true, false, "ReturnHome",
                0.20, "northwest with a fair wind", "favorable fair wind",
                "After offering hecatombs on the Nile, Menelaus sails home with a fair wind to Sparta (Lacedaemon).",
                new List<string> { "4.351-381" }, gaz, disp
            ));

            // 5. SUITORS AMBUSH SUBPLOT (Books 4-15, complete with IDs 41, 42, 43)
            features.Add(CreateRouteFeature(
                "suitors-ambush-1", "subplot-leg", "Suitors", "ambush-subplot",
                11, 41, null, 1, 5, 1, 4, null, false, false, "AmbushSubplot",
                0.16, "into the strait between Ithaca and Samos", null,
                "Antinous and the suitors man a black ship from Ithaca Harbor to set an ambush at rocky Asteris.",
                new List<string> { "4.842-847" }, gaz, disp
            ));
            features.Add(CreateRouteFeature(
                "suitors-ambush-2", "subplot-leg", "Suitors", "ambush-subplot",
                41, 42, null, 2, 5, 2, 4, null, false, false, "AmbushSubplot",
                0.10, "mooring in the twin coves", null,
                "Suitors station their ambush ship inside the twin-entranced Asteris Harbors.",
                new List<string> { "4.842-847" }, gaz, disp
            ));
            features.Add(CreateRouteFeature(
                "suitors-ambush-3", "subplot-leg", "Suitors", "ambush-subplot",
                42, 43, null, 3, 5, 3, 4, null, false, false, "AmbushSubplot",
                0.14, "patrolling the strait", null,
                "Suitors watch the Strait of Ithaca and Samos awaiting Telemachus' ship.",
                new List<string> { "4.663-673", "4.842-847" }, gaz, disp
            ));

            // 6. BOOK 24 HERMES PSYCHOPOMP COSMIC TRACK (IDs 2 -> 40 -> 103 -> 104 -> 105 -> 102)
            var psychSteps = new object[][] {
                new object[] { 2,   40,  0.22, "Hermes leads the gibbering shades of the slain suitors from Ithaca along the dank ways to the stream of Oceanus." },
                new object[] { 40,  103, 0.16, "Passing beyond Oceanus to the gleaming White Rock of Leucas at the threshold of the dead." },
                new object[] { 103, 104, 0.16, "Passing the cosmic Gates of the Sun along the outer rim." },
                new object[] { 104, 105, 0.12, "Passing the land and twin Gates of Dreams." },
                new object[] { 105, 102, 0.14, "Arriving swiftly at the Meadow of Asphodel where the phantoms of the dead dwell." }
            };
            for (int i = 0; i < psychSteps.Length; i++) {
                var ps = psychSteps[i];
                features.Add(CreateRouteFeature(
                    "psychopomp-leg-" + (i + 1), "cosmic-leg", "Suitors", "psychopomp-book24",
                    (int)ps[0], (int)ps[1], null,
                    i + 1, 7, i + 1, 24, null, false, false, "Psychopomp",
                    Convert.ToDouble(ps[2]), "along the cosmic stream", null, (string)ps[3],
                    new List<string> { "24.1-14" }, gaz, disp
                ));
            }

            // 7. REFERENCED PAST TRIPS (Ephyra ID 10 in Book 1; Messene ID 101 in Book 21)
            features.Add(CreateRouteFeature(
                "odysseus-past-ephyra", "reference-leg", "Odysseus", "referenced-past",
                2, 10, null, 1, 5, 1, 1, null, true, false, "ReferencedPast",
                -0.18, "northward to Ephyra", null,
                "Athena recalls Odysseus' youthful voyage from Ithaca to Ilus of Mermerus at Ephyra seeking arrow-poison.",
                new List<string> { "1.255-260" }, gaz, disp
            ));
            features.Add(CreateRouteFeature(
                "odysseus-past-messene", "reference-leg", "Odysseus", "referenced-past",
                2, 101, null, 2, 7, 2, 21, null, true, false, "ReferencedPast",
                0.18, "to Messene in Lacedaemon", null,
                "Odysseus' youthful embassy to Messene where Iphitus gave him the great bow in the house of Ortilochus.",
                new List<string> { "21.10-15", "21.15-20" }, gaz, disp
            ));

            // 8. STANDALONE NAMED SEA-PASSAGE FEATURES (IDs 55, 56, 57)
            features.Add(CreateRouteFeature(
                "sea-passage-55", "sea-passage", "Odysseus", "sea-passages",
                1, 47, 55, 35, 6, 1, 5, null, false, false, "ReturnHome",
                0.18, "eastward keeping the Bear on the left", "storm winds of Poseidon",
                "ID 55 Ogygia-to-Scheria Route: Odysseus' eighteen-day raft crossing from Calypso's island to the Scherian coast.",
                new List<string> { "5.30-35" }, gaz, disp
            ));
            features.Add(CreateRouteFeature(
                "sea-passage-56", "sea-passage", "Odysseus", "sea-passages",
                49, 84, 56, 43, 6, 9, 13, null, false, false, "ReturnHome",
                0.16, "toward Ithaca", "swifter than a falcon",
                "ID 56 Phaeacian Convoy Route: The supernatural night crossing by the Phaeacian ship from Scheria to Phorcys Harbor.",
                new List<string> { "5.35-40", "13.1-80" }, gaz, disp
            ));

            var fanLines = new List<List<List<double>>> {
                MakeBezierArc(disp[49], new double[] { 19.5, 36.8 },  0.14, 12),
                MakeBezierArc(disp[49], new double[] { 15.8, 37.2 }, -0.14, 12),
                MakeBezierArc(disp[49], new double[] { 18.8, 33.4 },  0.14, 12)
            };
            features.Add(new Dictionary<string, object> {
                { "type", "Feature" },
                { "id", "sea-passage-57" },
                { "geometry", new Dictionary<string, object> {
                    { "type", "MultiLineString" },
                    { "coordinates", fanLines }
                }},
                { "properties", new Dictionary<string, object> {
                    { "segmentId", "sea-passage-57" },
                    { "featureKind", "sea-passage" },
                    { "character", "Odysseus" },
                    { "routeTrack", "sea-passages" },
                    { "fromLocationId", 49 },
                    { "fromLabel", "Phaeacian Harbor" },
                    { "toLocationId", 45 },
                    { "toLabel", "Scheria" },
                    { "seaPassageLocationId", 57 },
                    { "chronologicalOrder", 41 },
                    { "chronologicalPhase", 6 },
                    { "narrativeOrder", 7 },
                    { "narrativeBook", 8 },
                    { "narrativeFrameLocationId", null },
                    { "isFlashback", false },
                    { "isProphetic", false },
                    { "routeGroup", "ReturnHome" },
                    { "worldTransition", "Mythological->Real" },
                    { "curvature", 0.14 },
                    { "direction", "any direction across the sea" },
                    { "windDirection", "shrouded in mist and cloud" },
                    { "navigationSummary", "ID 57 Scherian Sea Lanes: Pilotless sentient Phaeacian ships that know the thoughts of men and every city on earth." },
                    { "citationKeys", new List<string> { "8.548-566" } }
                }}
            });

            return features;
        }

        private static Dictionary<string, object> BuildTimeline(
            Dictionary<int, GazRecord> gaz,
            List<Dictionary<string, object>> routeFeatures,
            List<TravelRow> travelRows
        ) {
            string[] bookTitles = new string[] {
                "",
                "Council on Olympus & Athena Visits Ithaca",
                "Assembly on Ithaca & Telemachus Sets Sail",
                "Telemachus with Nestor at Sandy Pylos",
                "Menelaus & Helen at Sparta; Tales of Pharos & Ambush at Asteris",
                "Hermes on Ogygia & Odysseus' Raft Voyage to Scheria",
                "Nausicaa & the Grove of Athena on Scheria",
                "The Palace & Gardens of King Alcinous",
                "Phaeacian Games & Songs of Troy",
                "Flashback Begins: Ismarus, Malea, Lotus-Eaters & Polyphemus",
                "Aeolia, the Bag of Winds, Telepylus & Circe's Island of Aeaea",
                "Katabasis: Across Oceanus & Cimmeria into the Underworld",
                "Return to Aeaea, Sirens, Scylla & Charybdis, and Thrinacia",
                "Phaeacian Convoy to Phorcys Harbor & Cave of the Naiads",
                "Disguised Odysseus at Eumaeus' Upland Farmstead",
                "Telemachus Returns from Sparta Past Pylos & Elis to Ithaca",
                "Father and Son Reunite at Eumaeus' Farmstead",
                "Along the Assembly Road & Stone Fountain into Odysseus' Palace",
                "Confrontations Upon the Threshold of the Hall",
                "Night Interview with Penelope & the Scar of Odysseus",
                "Omens in the Cloister Court on the Eve of the Feast",
                "The Store Room & the Contest of the Great Bow",
                "Reckoning with the Suitors in the Palace Hall",
                "The Olive-Tree Bed & Recognition of Penelope",
                "Hermes Leads the Shades to Asphodel & Peace at Laertes' Farm"
            };

            string[] bookSummaries = new string[] {
                "",
                "While Poseidon feasts in far Ethiopia, the gods on Olympus decree Odysseus' release from Calypso's island of Ogygia, and Athena descends to Ithaca to inspire Telemachus.",
                "Telemachus confronts the suitors in assembly, prays on the Ithacan Shore, and embarks by night from Ithaca Harbor with Athena.",
                "Telemachus lands on the Pylian Shore, hears Nestor's account of the Aegean return from Troy via Tenedos, Lesbos, Chios, and Geraistos, and rides by chariot to Pherae.",
                "At Lacedaemon, Menelaus recounts his storm-driven wanderings from Cape Malea to Crete, Cyprus, Phoenicia, Egypt, Libya, and Proteus' cave off Pharos, while the suitors set an ambush at Asteris.",
                "Hermes flies from Olympus to Ogygia; Odysseus builds his raft and sails eighteen days across the sea, surviving Poseidon's tempest to reach the Scherian River Mouth.",
                "Nausicaa discovers Odysseus by the river mouth and guides him to the sacred poplar grove of Athena outside the Phaeacian city.",
                "Wrapped in Athena's mist, Odysseus enters the harbor-flanked Phaeacian city and crosses the bronze threshold of Alcinous' palace.",
                "After the Phaeacian games and Demodocus' song of the Trojan Horse, Alcinous describes the pilotless Scherian sea lanes and asks Odysseus to reveal his identity and wanderings.",
                "Seated at Alcinous' court on Scheria, Odysseus narrates his departure from Troy to Ismarus, the nine-day gale off Cape Malea to the Lotus-Eaters, and the blinding of Polyphemus in the Cyclops Cave.",
                "Odysseus sails to Aeolia, comes within sight of the Coast of Ithaca before the wind-bag is opened, is expelled from Aeolia, loses eleven ships at Telepylus, and reaches Circe's island of Aeaea.",
                "From Aeaea, Odysseus sails across the cosmic stream of Oceanus to Cimmeria and the Underworld Trench, conversing with shades from Erebus, the Meadow of Asphodel, and the House of Hades.",
                "Returning to Aeaea, Odysseus sails past the Island of the Sirens, threads the Strait of Messina between Scylla and Charybdis, is stranded on Thrinacia, and drifts alone to Ogygia.",
                "The Phaeacian convoy carries sleeping Odysseus across the threshold back to Phorcys Harbor on Ithaca, where he and Athena hide his treasures in the Cave of the Naiads.",
                "Climbing past Raven's Crag and the Spring of Arethusa, the disguised Odysseus receives loyal hospitality from the swineherd Eumaeus at his farmstead.",
                "Prompted by Athena at Lacedaemon, Telemachus drives back via Pherae to Pylos and sails past Elis to the Coast of Ithaca, evading the suitors' ambush in the strait.",
                "Telemachus walks inland to Eumaeus' farmstead where Odysseus reveals himself to his son, while the suitors' ambush ship returns past the Hill of Hermes into Ithaca Harbor.",
                "Odysseus and Eumaeus walk down the Assembly Road past the Fountain of Ithaca and the Goatherd's Route into the Outer Court and Stone Threshold of the palace.",
                "Inside the palace hall on Ithaca, the disguised Odysseus endures the insults of the suitors and wrestles Irus at the threshold.",
                "By night in the hall, Odysseus speaks with Penelope of Crete and the twin Gates of Dreams while Eurycleia recognizes his scar.",
                "Dawn breaks over the Cloister Court and palace precincts as Zeus sends thunder from Olympus and Theoclymenus prophesies the suitors' doom.",
                "Penelope fetches the great bow of Iphitus (given to Odysseus at Messene) from the Store Room; Odysseus strings the bow from the Stone Threshold.",
                "From the Stone Threshold, Odysseus and Telemachus slay the suitors across the hall and Cloister Court and purify the palace.",
                "Penelope tests Odysseus with the secret of their olive-tree bed, and Odysseus recounts his entire journey from Troy to Ithaca.",
                "Hermes leads the suitors' shades past Oceanus, the Rock of Leucas, and the Gates of the Sun and Dreams to the Meadow of Asphodel, while Odysseus and Telemachus reunite with Laertes at his farm."
            };

            var bookBaseLocs = new Dictionary<int, List<int>> {
                { 1,  new List<int> { 1, 54, 2, 5, 6, 7, 8, 9, 3, 4, 10, 16, 44, 53, 110 } },
                { 2,  new List<int> { 2, 12, 11, 3, 4 } },
                { 3,  new List<int> { 13, 3, 14, 16, 17, 18, 19, 20, 21, 22, 23, 24 } },
                { 4,  new List<int> { 4, 15, 16, 34, 35, 36, 37, 38, 25, 26, 27, 28, 29, 30, 31, 32, 33, 39, 40, 41, 42, 43, 93 } },
                { 5,  new List<int> { 54, 1, 53, 55, 45, 52, 47, 48, 56, 2, 3, 15 } },
                { 6,  new List<int> { 45, 47, 48, 50, 46, 49, 52 } },
                { 7,  new List<int> { 45, 50, 46, 49, 51, 52, 1, 16 } },
                { 8,  new List<int> { 45, 46, 51, 49, 57, 52, 16 } },
                { 9,  new List<int> { 51, 16, 58, 34, 59, 60, 61, 62, 63 } },
                { 10, new List<int> { 51, 64, 65, 92, 2, 107, 108, 66, 67, 68, 69, 70 } },
                { 11, new List<int> { 51, 69, 40, 72, 71, 75, 74, 102, 73, 76 } },
                { 12, new List<int> { 51, 109, 69, 77, 78, 79, 80, 81, 82, 83, 1 } },
                { 13, new List<int> { 45, 49, 56, 2, 84, 85, 86, 87, 88, 90, 93 } },
                { 14, new List<int> { 91, 87, 88, 90, 2 } },
                { 15, new List<int> { 15, 14, 3, 93, 41, 42, 43, 92, 2, 91, 95 } },
                { 16, new List<int> { 91, 89, 11, 2 } },
                { 17, new List<int> { 91, 98, 94, 97, 99, 96, 100, 2 } },
                { 18, new List<int> { 96, 99, 100, 2 } },
                { 19, new List<int> { 100, 96, 2, 35, 105 } },
                { 20, new List<int> { 100, 99, 96, 2, 54 } },
                { 21, new List<int> { 106, 100, 96, 2, 15, 101, 93 } },
                { 22, new List<int> { 96, 100, 99, 106, 2 } },
                { 23, new List<int> { 100, 96, 2 } },
                { 24, new List<int> { 2, 40, 103, 104, 105, 102, 39, 90, 95 } }
            };

            var narrativeBooks = new List<Dictionary<string, object>>();
            for (int b = 1; b <= 24; b++) {
                var locIds = new List<int>(bookBaseLocs[b]);
                var segIds = new List<string>();
                var refSegIds = new List<string>();
                var chars  = new HashSet<string>();
                var rgs    = new HashSet<string>();
                var events = new List<Dictionary<string, object>>();

                foreach (var rf in routeFeatures) {
                    var p = (Dictionary<string, object>)rf["properties"];
                    if ((int)p["narrativeBook"] == b) {
                        string rTrack = (string)p["routeTrack"];
                        string fKind  = (string)p["featureKind"];
                        string segId  = (string)p["segmentId"];
                        if (rTrack == "referenced-past") {
                            refSegIds.Add(segId);
                            continue;
                        }
                        // Avoid duplicate events for sea-passage-55 and sea-passage-56 which share Book 5 and Book 13 with odysseus-leg-*
                        if (fKind == "sea-passage" && segId != "sea-passage-57") {
                            continue;
                        }
                        segIds.Add(segId);
                        chars.Add((string)p["character"]);
                        rgs.Add((string)p["routeGroup"]);
                        int fId = (int)p["fromLocationId"];
                        int tId = (int)p["toLocationId"];
                        if (!locIds.Contains(fId)) locIds.Add(fId);
                        if (!locIds.Contains(tId)) locIds.Add(tId);

                        events.Add(new Dictionary<string, object> {
                            { "eventId", string.Format("b{0}-step-{1}", b, events.Count + 1) },
                            { "character", p["character"] },
                            { "routeGroup", p["routeGroup"] },
                            { "segmentId", segId },
                            { "locationIds", new List<int> { fId, tId } },
                            { "label", string.Format("{0} → {1}", p["fromLabel"], p["toLabel"]) },
                            { "summary", p["navigationSummary"] },
                            { "citationKeys", p["citationKeys"] }
                        });
                    }
                }

                // For stationary/interior books or books with <= 1 active travel segment (e.g. Book 1, Books 18-23), add stationary sub-step events
                if (events.Count <= 1) {
                    foreach (int lid in locIds.Take(4)) {
                        if (events.Any(e => ((List<int>)e["locationIds"]).Contains(lid))) continue;
                        var cks = GetCitationsForLocationAndBook(lid, b, travelRows);
                        events.Add(new Dictionary<string, object> {
                            { "eventId", string.Format("b{0}-loc-{1}", b, lid) },
                            { "character", (b <= 4 && lid != 1 && lid != 44 && lid != 110) ? "Telemachus" : "Odysseus" },
                            { "routeGroup", b >= 18 && b <= 23 ? "Palace" : (b == 1 ? "Calypso" : "Homecoming") },
                            { "segmentId", null },
                            { "locationIds", new List<int> { lid } },
                            { "label", gaz[lid].Label },
                            { "summary", string.Format("{0} in Book {1}: {2}", gaz[lid].Label, b, bookTitles[b]) },
                            { "citationKeys", cks }
                        });
                    }
                }

                if (b <= 4 || b >= 15) chars.Add("Telemachus");
                if (b == 1 || b >= 5)  chars.Add("Odysseus");
                if (b == 3 || b == 4 || b == 15 || b == 24) chars.Add("Menelaus");
                if (rgs.Count == 0) rgs.Add(b >= 18 && b <= 22 ? "Palace" : (b == 1 ? "Calypso" : "Homecoming"));

                Dictionary<string, object> frameCtx = null;
                if (b >= 9 && b <= 12) {
                    frameCtx = new Dictionary<string, object> {
                        { "isFlashback", true },
                        { "speaker", "Odysseus" },
                        { "frameLocationId", 51 },
                        { "frameLocationLabel", "Palace of Alcinous, Scheria" },
                        { "description", "Odysseus is physically seated in Alcinous' hall on Scheria while narrating his flashback wanderings." }
                    };
                } else if (b == 4) {
                    frameCtx = new Dictionary<string, object> {
                        { "isFlashback", true },
                        { "speaker", "Menelaus" },
                        { "frameLocationId", 15 },
                        { "frameLocationLabel", "Palace of Menelaus, Lacedaemon (Sparta)" },
                        { "description", "Telemachus and Menelaus converse in Sparta while Menelaus recounts his eastern wanderings and Proteus' prophecy." }
                    };
                }

                bool isIthacaLocal = (b == 14 || (b >= 16 && b <= 23));
                bool isScheriaLocal = (b >= 6 && b <= 8);

                narrativeBooks.Add(new Dictionary<string, object> {
                    { "book", b },
                    { "title", bookTitles[b] },
                    { "activeCharacters", chars.ToList() },
                    { "routeGroups", rgs.ToList() },
                    { "summary", bookSummaries[b] },
                    { "primaryLocationIds", locIds },
                    { "activeSegmentIds", segIds },
                    { "referencedSegmentIds", refSegIds },
                    { "isInteriorStationary", isIthacaLocal || isScheriaLocal || b == 1 },
                    { "frameContext", frameCtx },
                    { "cameraBounds", ComputeLeafletBounds(locIds, gaz, isIthacaLocal, isScheriaLocal) },
                    { "events", events }
                });
            }

            var phaseDefs = new object[][] {
                new object[] { 1, "Fall of Troy & Aegean Departures (Year 1)", new int[] { 3, 4, 9 },
                    "Odysseus departs Troy for Ismarus and Cape Malea, while Menelaus and Nestor cross the Aegean via Tenedos, Lesbos, Chios, and Geraistos to Cape Malea." },
                new object[] { 2, "Early Mythological-World Wanderings & Eastern Storms (Years 1–2)", new int[] { 4, 9, 10 },
                    "Gales at Cape Malea sweep Odysseus into the Mythological World (Lotus-Eaters, Cyclopes, Aeolia, Telepylus, Aeaea) and Menelaus to Crete, Cyprus, Phoenicia, Egypt, and Libya." },
                new object[] { 3, "Book 11 Katabasis to the Cosmic Underworld (Year 2)", new int[] { 10, 11, 12 },
                    "From Aeaea, Odysseus sails across the cosmic boundary of Oceanus to Cimmeria and the Underworld Trench, progressing through Erebus, Asphodel, and Hades before returning to Aeaea." },
                new object[] { 4, "The Mythic Gauntlet, Strait of Messina & Shipwreck (Years 2–3)", new int[] { 4, 12 },
                    "Odysseus passes the Sirens, threads the Strait of Messina between Scylla and Charybdis, is stranded on Thrinacia, and drifts to Ogygia; Menelaus consults Proteus off Pharos and returns to Sparta." },
                new object[] { 5, "Seven Years on Ogygia & The Telemachy (Years 3–10)", new int[] { 1, 2, 3, 4 },
                    "While Calypso detains Odysseus on Ogygia, Telemachus sails from Ithaca to Pylos, Pherae, and Lacedaemon, and the suitors set their naval ambush at Asteris." },
                new object[] { 6, "Liminal Crossing via Scheria & Parallel Return to Ithaca (Year 10)", new int[] { 5, 6, 7, 8, 13, 15 },
                    "Odysseus crosses by raft from Ogygia to the liminal island of Scheria and returns aboard the Phaeacian convoy to Phorcys Harbor, while Telemachus sails back from Sparta past Pylos and Elis to Ithaca." },
                new object[] { 7, "Reunion, Reckoning in the Palace, Psychopomp & Peace (Year 10)", new int[] { 14, 16, 17, 18, 19, 20, 21, 22, 23, 24 },
                    "Father and son reunite at Eumaeus' farmstead, enter the palace to triumph in the bow contest, Hermes leads the suitors' shades past Oceanus and the Cosmic Gates to Asphodel, and peace is restored at Laertes' farm." }
            };

            var chronoPhases = new List<Dictionary<string, object>>();
            foreach (var pd in phaseDefs) {
                int pNum = (int)pd[0];
                string pTitle = (string)pd[1];
                int[] cBooks = (int[])pd[2];
                string pSum = (string)pd[3];

                var pLocs = new List<int>();
                var pSegs = new List<string>();
                var pChars = new HashSet<string>();
                var pEvents = new List<Dictionary<string, object>>();

                if (pNum == 5) { pLocs.Add(1); pLocs.Add(54); pLocs.Add(44); pLocs.Add(110); pChars.Add("Odysseus"); }

                foreach (var rf in routeFeatures) {
                    var p = (Dictionary<string, object>)rf["properties"];
                    if ((int)p["chronologicalPhase"] == pNum && (string)p["featureKind"] != "sea-passage" && (string)p["routeTrack"] != "referenced-past") {
                        pSegs.Add((string)p["segmentId"]);
                        pChars.Add((string)p["character"]);
                        int fId = (int)p["fromLocationId"];
                        int tId = (int)p["toLocationId"];
                        if (!pLocs.Contains(fId)) pLocs.Add(fId);
                        if (!pLocs.Contains(tId)) pLocs.Add(tId);

                        pEvents.Add(new Dictionary<string, object> {
                            { "eventId", string.Format("p{0}-step-{1}", pNum, pEvents.Count + 1) },
                            { "character", p["character"] },
                            { "narrativeBook", p["narrativeBook"] },
                            { "routeGroup", p["routeGroup"] },
                            { "segmentId", p["segmentId"] },
                            { "locationIds", new List<int> { fId, tId } },
                            { "label", string.Format("{0} → {1} (Book {2})", p["fromLabel"], p["toLabel"], p["narrativeBook"]) },
                            { "summary", p["navigationSummary"] },
                            { "citationKeys", p["citationKeys"] }
                        });
                    }
                }

                chronoPhases.Add(new Dictionary<string, object> {
                    { "phase", pNum },
                    { "title", pTitle },
                    { "correspondingBooks", cBooks },
                    { "activeCharacters", pChars.ToList() },
                    { "summary", pSum },
                    { "locationIds", pLocs },
                    { "segmentIds", pSegs },
                    { "cameraBounds", ComputeLeafletBounds(pLocs, gaz, false, false) },
                    { "events", pEvents }
                });
            }

            return new Dictionary<string, object> {
                { "narrativeBooks", narrativeBooks },
                { "chronologicalPhases", chronoPhases }
            };
        }

        private static List<string> GetCitationsForLocationAndBook(int locId, int book, List<TravelRow> travelRows) {
            var res = new List<string>();
            foreach (var tr in travelRows) {
                if (tr.Id == locId) {
                    foreach (var ck in tr.CitationKeys) {
                        if (ck.StartsWith(book + ".")) res.Add(ck);
                    }
                }
            }
            if (res.Count == 0) {
                foreach (var tr in travelRows) {
                    if (tr.Id == locId && tr.CitationKeys.Count > 0) {
                        res.Add(tr.CitationKeys[0]);
                        break;
                    }
                }
            }
            if (res.Count == 0) res.Add("1.1-10");
            return res.Distinct().ToList();
        }

        private static List<List<double>> ComputeLeafletBounds(List<int> locIds, Dictionary<int, GazRecord> gaz, bool ithacaLocalOnly, bool scheriaLocalOnly) {
            if (ithacaLocalOnly) {
                return new List<List<double>> {
                    new List<double> { 38.31, 20.66 },
                    new List<double> { 38.42, 20.76 }
                };
            }
            if (scheriaLocalOnly) {
                return new List<List<double>> {
                    new List<double> { 34.65, 16.40 },
                    new List<double> { 35.65, 17.50 }
                };
            }
            double minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
            int count = 0;
            foreach (int id in locIds) {
                if (gaz.ContainsKey(id) && gaz[id].Lat.HasValue && gaz[id].Lon.HasValue) {
                    double lat = gaz[id].Lat.Value;
                    double lon = gaz[id].Lon.Value;
                    if (lat < minLat) minLat = lat;
                    if (lat > maxLat) maxLat = lat;
                    if (lon < minLon) minLon = lon;
                    if (lon > maxLon) maxLon = lon;
                    count++;
                }
            }
            if (count == 0) {
                return new List<List<double>> {
                    new List<double> { -6.0, -10.0 },
                    new List<double> { 43.0, 49.0 }
                };
            }
            double padLat = Math.Max(0.45, (maxLat - minLat) * 0.15);
            double padLon = Math.Max(0.60, (maxLon - minLon) * 0.15);
            return new List<List<double>> {
                new List<double> { Math.Round(minLat - padLat, 3), Math.Round(minLon - padLon, 3) },
                new List<double> { Math.Round(maxLat + padLat, 3), Math.Round(maxLon + padLon, 3) }
            };
        }

        private static string NormalizeWorld(GazRecord r) {
            if (r.Id == 54) return "Real";
            if (r.SourceWorldRaw == "Real") return "Real";
            if (r.SourceWorldRaw == "Myth") return "Mythological";
            return "Cosmic";
        }

        private static List<string> BuildLocationAliases(GazRecord r, Dictionary<int, List<int>> parentRevisits, Dictionary<int, GazRecord> gaz) {
            var aliases = new List<string>();
            if (r.ModernEquivalent != null) aliases.Add(r.ModernEquivalent);
            if (parentRevisits.ContainsKey(r.Id)) {
                foreach (int rid in parentRevisits[r.Id]) aliases.Add(gaz[rid].Label);
            }
            if (r.Id == 1)  aliases.Add("Island of Calypso");
            if (r.Id == 2)  aliases.Add("Homeland of Odysseus");
            if (r.Id == 4)  aliases.Add("Lacedaemon");
            if (r.Id == 15) aliases.Add("Sparta");
            if (r.Id == 16) { aliases.Add("Ilium"); aliases.Add("Troia"); }
            if (r.Id == 45) { aliases.Add("Phaeacia"); aliases.Add("Land of the Phaeacians"); }
            if (r.Id == 60) aliases.Add("Polyphemus Country");
            if (r.Id == 64) aliases.Add("Island of Aeolus");
            if (r.Id == 66) aliases.Add("Lamos");
            if (r.Id == 69) aliases.Add("Island of Circe");
            if (r.Id == 73) aliases.Add("Underworld");
            if (r.Id == 81) aliases.Add("Island of Helios");
            return aliases.Distinct().ToList();
        }

        private static List<Dictionary<string, object>> BuildLocations(
            Dictionary<int, GazRecord> gaz,
            Dictionary<string, List<int>> clusters,
            Dictionary<int, double[]> disp,
            List<TravelRow> travelRows,
            List<Dictionary<string, object>> routeFeatures,
            Dictionary<string, object> timelineObj
        ) {
            var revisitParent = new Dictionary<int, int> { { 107, 64 }, { 108, 65 }, { 109, 69 } };
            var parentRevisits = new Dictionary<int, List<int>> {
                { 64, new List<int> { 107 } },
                { 65, new List<int> { 108 } },
                { 69, new List<int> { 109 } }
            };
            var liminalIds  = new HashSet<int> { 45, 46, 47, 48, 49, 50, 51, 52 };
            var boundaryIds = new HashSet<int> { 34, 40, 72, 71, 44, 110, 103, 104, 105 };
            var hubIds      = new HashSet<int> { 2, 69, 70, 109 };

            var narrativeBooks = (List<Dictionary<string, object>>)timelineObj["narrativeBooks"];
            var features = new List<Dictionary<string, object>>();

            foreach (int id in gaz.Keys.OrderBy(x => x)) {
                var r = gaz[id];
                string world = NormalizeWorld(r);
                string secWorld = (id == 54) ? "Cosmic" : (liminalIds.Contains(id) ? "Real" : null);
                string role = liminalIds.Contains(id) ? "liminal" : (boundaryIds.Contains(id) ? "boundary" : (hubIds.Contains(id) ? "hub" : null));
                string roleLabel = role == "liminal" ? "Liminal Bridge Between Mythological & Human Worlds"
                                 : role == "boundary" ? "Threshold Boundary Between Worlds"
                                 : role == "hub" ? (id == 2 ? "Homeland Anchor of the Human World" : "Central Crossroads of the Mythological World")
                                 : null;

                string clusterId = null;
                int? clusterHeadId = null;
                var subIds = new List<int>();
                foreach (var kv in clusters) {
                    if (kv.Value.Contains(id)) {
                        clusterId = kv.Key;
                        int head = kv.Value[0];
                        if (head == id) {
                            subIds = kv.Value.Where(x => x != id).ToList();
                        } else {
                            clusterHeadId = head;
                        }
                        break;
                    }
                }

                var targetIds = new List<int> { id };
                if (parentRevisits.ContainsKey(id)) targetIds.AddRange(parentRevisits[id]);
                if (id == 4)  targetIds.Add(15);
                if (id == 15) targetIds.Add(4);

                var visits = new List<Dictionary<string, object>>();
                var booksSet = new HashSet<int>();
                var charsSet = new HashSet<string>();
                var rgsSet   = new HashSet<string>();
                var relatedSet = new HashSet<int>();

                foreach (var nb in narrativeBooks) {
                    int bNum = (int)nb["book"];
                    var pLocs = (List<int>)nb["primaryLocationIds"];
                    if (targetIds.Any(tid => pLocs.Contains(tid))) {
                        booksSet.Add(bNum);
                    }
                }

                int vIdx = 1;
                foreach (var tr in travelRows) {
                    if (targetIds.Contains(tr.Id)) {
                        charsSet.Add(tr.Character);
                        int vBook = 1;
                        if (tr.CitationKeys.Count > 0) {
                            int.TryParse(tr.CitationKeys[0].Split('.')[0], out vBook);
                        }
                        if (vBook >= 1 && vBook <= 24) booksSet.Add(vBook);

                        // Match corresponding route segment for chronologicalStep, narrativeStep, and routeGroup
                        int? cStep = null;
                        int? nStep = null;
                        string vRg = null;
                        foreach (var rf in routeFeatures) {
                            var rp = (Dictionary<string, object>)rf["properties"];
                            if ((string)rp["character"] == tr.Character &&
                                ((int)rp["toLocationId"] == tr.Id || (int)rp["fromLocationId"] == tr.Id ||
                                 (rp["seaPassageLocationId"] != null && (int)rp["seaPassageLocationId"] == tr.Id))) {
                                cStep = (int)rp["chronologicalOrder"];
                                nStep = (int)rp["narrativeOrder"];
                                vRg   = (string)rp["routeGroup"];
                                if ((int)rp["narrativeBook"] == vBook) break;
                            }
                        }
                        if (vRg != null) rgsSet.Add(vRg);

                        visits.Add(new Dictionary<string, object> {
                            { "visitIndex", vIdx++ },
                            { "locationId", tr.Id },
                            { "character", tr.Character },
                            { "narrativeBook", vBook },
                            { "chronologicalStep", cStep },
                            { "narrativeStep", nStep },
                            { "routeGroup", vRg ?? (vBook >= 9 && vBook <= 12 ? "Wanderings" : "Journey") },
                            { "navigationNote", tr.Navigation },
                            { "directionFromPrev", tr.Direction },
                            { "windDirection", tr.WindDirection },
                            { "citationKeys", tr.CitationKeys }
                        });
                    }
                }

                foreach (var rf in routeFeatures) {
                    var p = (Dictionary<string, object>)rf["properties"];
                    int fId = (int)p["fromLocationId"];
                    int tId = (int)p["toLocationId"];
                    int? spId = (int?)p["seaPassageLocationId"];
                    if (targetIds.Contains(fId) || targetIds.Contains(tId) || (spId.HasValue && targetIds.Contains(spId.Value))) {
                        charsSet.Add((string)p["character"]);
                        rgsSet.Add((string)p["routeGroup"]);
                        booksSet.Add((int)p["narrativeBook"]);
                        if (!targetIds.Contains(fId)) relatedSet.Add(fId);
                        if (!targetIds.Contains(tId)) relatedSet.Add(tId);
                    }
                }
                foreach (var sid in subIds) relatedSet.Add(sid);
                if (clusterHeadId.HasValue) relatedSet.Add(clusterHeadId.Value);

                if (booksSet.Count == 0) booksSet.Add(1);
                if (charsSet.Count == 0) charsSet.Add("Odysseus");
                string summary = visits.Count > 0
                    ? (string)visits[0]["navigationNote"]
                    : string.Format("{0} ({1} in the {2} World).", r.Label, r.Kind, world);

                object geom = null;
                double[] dCoord = null;
                if (r.Lat.HasValue && r.Lon.HasValue) {
                    geom = new Dictionary<string, object> {
                        { "type", "Point" },
                        { "coordinates", new double[] { r.Lon.Value, r.Lat.Value } }
                    };
                    dCoord = disp[id];
                }

                string idNote = BuildEpistemicNote(r, world);

                features.Add(new Dictionary<string, object> {
                    { "type", "Feature" },
                    { "id", id },
                    { "geometry", geom },
                    { "properties", new Dictionary<string, object> {
                        { "id", id },
                        { "label", r.Label },
                        { "aliases", BuildLocationAliases(r, parentRevisits, gaz) },
                        { "revisitIds", parentRevisits.ContainsKey(id) ? parentRevisits[id] : new List<int>() },
                        { "parentLocationId", revisitParent.ContainsKey(id) ? (int?)revisitParent[id] : null },
                        { "isRevisitAlias", revisitParent.ContainsKey(id) },
                        { "linkedRouteFeatureId", (id >= 55 && id <= 57) ? ("sea-passage-" + id) : null },
                        { "kind", r.Kind },
                        { "world", world },
                        { "secondaryWorld", secWorld },
                        { "sourceWorldRaw", r.SourceWorldRaw },
                        { "sourceMapLayerRaw", r.SourceMapLayerRaw },
                        { "narrativeRole", role },
                        { "roleLabel", roleLabel },
                        { "displayLevel", r.DisplayLevel },
                        { "clusterGroupId", clusterId },
                        { "clusterHeadId", clusterHeadId },
                        { "subLandmarkIds", subIds },
                        { "displayCoordinates", dCoord },
                        { "epistemic", new Dictionary<string, object> {
                            { "confidence", r.Confidence },
                            { "modernEquivalent", r.ModernEquivalent },
                            { "legacyCoordinates", (r.LegacyLon.HasValue && r.LegacyLat.HasValue) ? new double[] { r.LegacyLon.Value, r.LegacyLat.Value } : null },
                            { "identificationNote", idNote }
                        }},
                        { "booksAppearing", booksSet.OrderBy(x => x).ToList() },
                        { "characters", charsSet.ToList() },
                        { "routeGroups", rgsSet.ToList() },
                        { "summary", summary },
                        { "visits", visits },
                        { "relatedLocationIds", relatedSet.Where(x => x != id).Take(12).ToList() }
                    }}
                });
            }
            return features;
        }

        private static string BuildEpistemicNote(GazRecord r, string world) {
            var sb = new StringBuilder();
            if (r.ModernEquivalent != null) {
                if (world == "Mythological" || world == "Cosmic") {
                    sb.AppendFormat("Hybrid mythological/cosmic location anchored conceptually to {0}. ", r.ModernEquivalent);
                } else {
                    sb.AppendFormat("Historical/geographic identification: {0} (Confidence: {1}). ", r.ModernEquivalent, r.Confidence);
                }
            } else {
                sb.AppendFormat("Mapped by Homeric narrative/ontological topology in the {0} World rather than confirmed modern physical coordinates. ", world);
            }
            if (r.LegacyLon.HasValue && r.LegacyLat.HasValue) {
                sb.AppendFormat(CultureInfo.InvariantCulture, "Earlier draft table placed this record at ({0:0.###}°N, {1:0.###}°E).", r.LegacyLat.Value, r.LegacyLon.Value);
            }
            return sb.ToString().Trim();
        }

        private static void ValidateAll(
            List<Dictionary<string, object>> locs,
            List<Dictionary<string, object>> routes,
            Dictionary<string, object> timeline,
            Dictionary<string, object> passages
        ) {
            if (locs.Count != 110) throw new Exception("Expected 110 locations, got " + locs.Count);
            int pointCount = 0, nullGeomCount = 0;
            var validIds = new HashSet<int>();
            foreach (var lf in locs) {
                int id = (int)lf["id"];
                validIds.Add(id);
                if (lf["geometry"] != null) pointCount++; else nullGeomCount++;
                var p = (Dictionary<string, object>)lf["properties"];
                var books = (List<int>)p["booksAppearing"];
                if (books.Count == 0) throw new Exception("Location ID " + id + " has empty booksAppearing!");
                var visits = (List<Dictionary<string, object>>)p["visits"];
                if (visits.Count == 0) throw new Exception("Location ID " + id + " has 0 visits!");
                foreach (var v in visits) {
                    foreach (var ck in (List<string>)v["citationKeys"]) {
                        VerifyPassageExists(ck, passages, "Location ID " + id);
                    }
                }
            }
            if (pointCount != 107 || nullGeomCount != 3) {
                throw new Exception(string.Format("Expected 107 point locations and 3 null-geometry routes, got {0} and {1}", pointCount, nullGeomCount));
            }

            // Verify strict 1..N narrativeOrder and chronologicalOrder bijection on Odysseus main track
            var odyMain = routes.Where(r => {
                var p = (Dictionary<string, object>)r["properties"];
                return (string)p["character"] == "Odysseus" && (string)p["routeTrack"] == "main";
            }).ToList();
            var nOrders = odyMain.Select(r => (int)((Dictionary<string, object>)r["properties"])["narrativeOrder"]).OrderBy(x => x).ToList();
            for (int i = 0; i < nOrders.Count; i++) {
                if (nOrders[i] != i + 1) {
                    throw new Exception(string.Format("Odysseus narrativeOrder bijection broken at index {0}: expected {1}, got {2}", i, i + 1, nOrders[i]));
                }
            }

            foreach (var rf in routes) {
                var p = (Dictionary<string, object>)rf["properties"];
                int fId = (int)p["fromLocationId"];
                int tId = (int)p["toLocationId"];
                if (!validIds.Contains(fId) || !validIds.Contains(tId)) {
                    throw new Exception("Invalid endpoint ID in route " + p["segmentId"]);
                }
                foreach (var ck in (List<string>)p["citationKeys"]) {
                    VerifyPassageExists(ck, passages, "Route " + p["segmentId"]);
                }
            }
            var nBooks = (List<Dictionary<string, object>>)timeline["narrativeBooks"];
            if (nBooks.Count != 24) throw new Exception("Expected 24 narrative books!");
            foreach (var nb in nBooks) {
                var cb = (List<List<double>>)nb["cameraBounds"];
                if (cb[0][0] >= cb[1][0] || cb[0][1] >= cb[1][1]) {
                    throw new Exception("Invalid cameraBounds in Book " + nb["book"]);
                }
                foreach (var ev in (List<Dictionary<string, object>>)nb["events"]) {
                    foreach (var ck in (List<string>)ev["citationKeys"]) {
                        VerifyPassageExists(ck, passages, "Timeline Book " + nb["book"]);
                    }
                }
            }
            var cPhases = (List<Dictionary<string, object>>)timeline["chronologicalPhases"];
            if (cPhases.Count != 7) throw new Exception("Expected 7 chronological phases!");
            foreach (var cp in cPhases) {
                foreach (var ev in (List<Dictionary<string, object>>)cp["events"]) {
                    foreach (var ck in (List<string>)ev["citationKeys"]) {
                        VerifyPassageExists(ck, passages, "Timeline Phase " + cp["phase"]);
                    }
                }
            }
            Console.WriteLine("VALIDATION PASSED: 110 IDs (107 points + 3 sea-passages), 0 orphans, strict 1..N narrativeOrder bijection, 100% trilingual citation coverage, valid Leaflet cameraBounds.");
        }

        private static void VerifyPassageExists(string ck, Dictionary<string, object> passages, string ctx) {
            if (!passages.ContainsKey(ck)) throw new Exception("Missing passage key '" + ck + "' referenced in " + ctx);
            var p = (Dictionary<string, object>)passages[ck];
            var eds = (Dictionary<string, object>)p["editions"];
            foreach (string ed in new string[] { "butler", "murray", "greek" }) {
                var arr = (List<Dictionary<string, object>>)eds[ed];
                if (arr.Count == 0) throw new Exception(string.Format("Empty '{0}' edition for citation '{1}' ({2})", ed, ck, ctx));
            }
        }

        private static string FormatJson(string rawJson) {
            var sb = new StringBuilder();
            bool inQuotes = false;
            bool escaped = false;
            int indent = 0;
            foreach (char c in rawJson) {
                if (escaped) {
                    sb.Append(c);
                    escaped = false;
                    continue;
                }
                if (c == '\\' && inQuotes) {
                    sb.Append(c);
                    escaped = true;
                    continue;
                }
                if (c == '"') {
                    inQuotes = !inQuotes;
                    sb.Append(c);
                    continue;
                }
                if (!inQuotes) {
                    if (c == '{' || c == '[') {
                        sb.Append(c);
                        sb.AppendLine();
                        indent++;
                        sb.Append(new string(' ', indent * 2));
                    } else if (c == '}' || c == ']') {
                        sb.AppendLine();
                        indent--;
                        sb.Append(new string(' ', indent * 2));
                        sb.Append(c);
                    } else if (c == ',') {
                        sb.Append(c);
                        sb.AppendLine();
                        sb.Append(new string(' ', indent * 2));
                    } else if (c == ':') {
                        sb.Append(": ");
                    } else if (!char.IsWhiteSpace(c)) {
                        sb.Append(c);
                    }
                } else {
                    sb.Append(c);
                }
            }
            return sb.ToString();
        }
    }
}
'@

Add-Type -TypeDefinition $csharpSource -ReferencedAssemblies "System.Web.Extensions"
[OdysseyAtlas.Compiler]::Run($RepoRoot, $OutDir, $Check.IsPresent)
