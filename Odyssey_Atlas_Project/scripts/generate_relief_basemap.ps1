<#
.SYNOPSIS
  Ultra-high-resolution painted shaded-relief basemap generator for The Odyssey Interactive Atlas.
  Uses REAL satellite SRTM/Terrarium DEM elevation data (z=7 Eastern Med, z=10 Ithaca) for the Real World
  and high-resolution rotated-octave fractal relief for Mythological & Cosmic worlds.
  Outputs 6 tightly-framed pixel-aligned PNG plates into app/assets/basemap/:
    - ocean-backdrop.png (3240x2160, Lon -28..53, Lat -9..45)
    - relief-real.png    (2880x2400, Lon 18..42,  Lat 25..45, 120 px/deg, REAL satellite DEM!)
    - relief-ithaca.png  (1400x1400, Lon 20.0..21.4, Lat 37.7..39.1, 1000 px/deg, REAL SRTM z10 DEM!)
    - relief-ethiopia.png(600x600,   Lon 34..44,  Lat 6..15)
    - relief-myth.png    (3200x2000, Lon -12..20, Lat 23..43, 100 px/deg!)
    - relief-cosmic.png  (3240x1240, Lon -28..53, Lat -9..22, 40 px/deg!)
#>
[CmdletBinding()]
param(
    [string]$DemDir = "C:\Users\ander\.gemini\antigravity-cli\brain\d820b273-f0ae-4764-a02b-c36fc5bcdec5\scratch\dem_tiles"
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BasemapJson = Join-Path $ProjectRoot "app\data\basemap.geojson"
$OutDir      = Join-Path $ProjectRoot "app\assets\basemap"

if (-not (Test-Path $BasemapJson)) { throw "Missing basemap.geojson at $BasemapJson" }
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;

public class TerrariumDemSampler
{
    private Dictionary<long, byte[]> _tiles = new Dictionary<long, byte[]>();
    private int _zoom;
    private string _dir;

    public TerrariumDemSampler(string dir, int zoom)
    {
        _dir = dir;
        _zoom = zoom;
    }

    private byte[] GetTile(int tx, int ty)
    {
        long key = ((long)tx << 32) | (uint)ty;
        byte[] buf;
        if (_tiles.TryGetValue(key, out buf)) return buf;

        string path = Path.Combine(_dir, tx + "_" + ty + ".png");
        if (!File.Exists(path))
        {
            _tiles[key] = null;
            return null;
        }
        using (Bitmap bmp = new Bitmap(path))
        {
            Rectangle rect = new Rectangle(0, 0, 256, 256);
            BitmapData data = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            buf = new byte[256 * 256 * 4];
            Marshal.Copy(data.Scan0, buf, 0, buf.Length);
            bmp.UnlockBits(data);
        }
        _tiles[key] = buf;
        return buf;
    }

    // Returns elevation in meters (bilinearly interpolated from Web Mercator Terrarium tiles)
    public float SampleMeters(double lon, double lat)
    {
        double n = Math.Pow(2.0, _zoom);
        double fx = (lon + 180.0) / 360.0 * n;
        double latRad = lat * Math.PI / 180.0;
        double fy = (1.0 - Math.Log(Math.Tan(latRad) + 1.0 / Math.Cos(latRad)) / Math.PI) / 2.0 * n;

        int tx = (int)Math.Floor(fx);
        int ty = (int)Math.Floor(fy);
        double px = (fx - tx) * 256.0;
        double py = (fy - ty) * 256.0;

        int ix = Math.Max(0, Math.Min(255, (int)Math.Floor(px)));
        int iy = Math.Max(0, Math.Min(255, (int)Math.Floor(py)));
        int ix1 = Math.Min(255, ix + 1);
        int iy1 = Math.Min(255, iy + 1);
        float dx = (float)(px - ix);
        float dy = (float)(py - iy);

        byte[] tile = GetTile(tx, ty);
        if (tile == null) return 0f;

        float e00 = Decode(tile, (iy * 256 + ix) * 4);
        float e10 = Decode(tile, (iy * 256 + ix1) * 4);
        float e01 = Decode(tile, (iy1 * 256 + ix) * 4);
        float e11 = Decode(tile, (iy1 * 256 + ix1) * 4);

        float ex0 = e00 + (e10 - e00) * dx;
        float ex1 = e01 + (e11 - e01) * dx;
        return ex0 + (ex1 - ex0) * dy;
    }

    private static float Decode(byte[] bgra, int idx)
    {
        float b = bgra[idx + 0];
        float g = bgra[idx + 1];
        float r = bgra[idx + 2];
        return (r * 256.0f + g + b / 256.0f) - 32768.0f;
    }
}

public class OdysseyHighResReliefRenderer
{
    static float Hash2(int x, int y, int seed)
    {
        int n = x * 374761393 + y * 668265263 + seed * 1442695041;
        n = (n ^ (n >> 13)) * 1274126177;
        n = n ^ (n >> 16);
        return (n & 0x7fffffff) / 2147483647.0f;
    }

    static float SmoothStep(float t) { return t * t * (3.0f - 2.0f * t); }
    static float Clamp01(float v) { return v < 0f ? 0f : (v > 1f ? 1f : v); }
    static byte ClampByte(float v) { return v < 0f ? (byte)0 : (v > 255f ? (byte)255 : (byte)v); }

    static float ValueNoise(float x, float y, int seed)
    {
        int ix = (int)Math.Floor(x);
        int iy = (int)Math.Floor(y);
        float fx = SmoothStep(x - ix);
        float fy = SmoothStep(y - iy);
        float v00 = Hash2(ix, iy, seed);
        float v10 = Hash2(ix + 1, iy, seed);
        float v01 = Hash2(ix, iy + 1, seed);
        float v11 = Hash2(ix + 1, iy + 1, seed);
        return (v00 + (v10 - v00) * fx) * (1f - fy) + (v01 + (v11 - v01) * fx) * fy;
    }

    static float Fbm(float x, float y, int octaves, int seed)
    {
        float sum = 0f, amp = 0.5f, norm = 0f;
        float px = x, py = y;
        for (int o = 0; o < octaves; o++)
        {
            sum += ValueNoise(px, py, seed + o * 31) * amp;
            norm += amp;
            float nx = (px * 0.8f - py * 0.6f) * 2.04f;
            float ny = (px * 0.6f + py * 0.8f) * 2.04f;
            px = nx; py = ny;
            amp *= 0.5f;
        }
        return sum / norm;
    }

    static float RidgedFbm(float x, float y, int octaves, int seed)
    {
        float sum = 0f, amp = 0.55f, norm = 0f;
        float px = x, py = y;
        for (int o = 0; o < octaves; o++)
        {
            float n = ValueNoise(px, py, seed + o * 57);
            float r = 1.0f - Math.Abs(n * 2.0f - 1.0f);
            r = r * r;
            sum += r * amp;
            norm += amp;
            float nx = (px * 0.8f - py * 0.6f) * 2.12f;
            float ny = (px * 0.6f + py * 0.8f) * 2.12f;
            px = nx; py = ny;
            amp *= 0.48f;
        }
        return sum / norm;
    }

    // Real-world basin fade:
    // - West: removes Italy completely (<= 18.6E) while keeping Ithaca (20.66E) & Ionian Islands 100% crisp!
    // - East & North: NO fade — extends crisply all the way to the right (53E) and top (45N) map frame borders!
    // - South: organic smooth fade below Egypt & Ethiopia (27.8N)
    static float RealWorldRegionMask(double lon, double lat)
    {
        float warp = (Fbm((float)(lon * 0.16), (float)(lat * 0.16), 3, 515) - 0.5f) * 1.6f;

        double westEdge = (lat > 39.2) ? (19.3 + (lat - 39.2) * 0.55)
                        : (lat > 35.0) ? 19.25
                        : 18.85;
        double southEdge = 26.2 + warp * 0.65;

        double fw = Clamp01((float)((lon - (westEdge - 0.55)) / 1.15));
        double fs = Clamp01((float)((lat - (southEdge - 1.6)) / 3.2));

        fw = fw * fw * (3.0 - 2.0 * fw);
        fs = fs * fs * (3.0 - 2.0 * fs);
        return (float)(fw * fs);
    }

    static float[] ComputeSignedDistance(byte[] mask, int w, int h, int maxDist)
    {
        int len = w * h;
        float[] distIn  = new float[len];
        float[] distOut = new float[len];
        float INF = maxDist + 2f;

        for (int i = 0; i < len; i++)
        {
            if (mask[i] >= 128) { distIn[i] = INF; distOut[i] = 0f; }
            else                { distIn[i] = 0f;  distOut[i] = INF; }
        }
        for (int y = 1; y < h - 1; y++)
        {
            int row = y * w, prev = row - w;
            for (int x = 1; x < w - 1; x++)
            {
                int i = row + x;
                float a = distIn[i];
                if (a > 0f)
                {
                    float m = Math.Min(Math.Min(distIn[i - 1] + 1f, distIn[prev + x] + 1f),
                                       Math.Min(distIn[prev + x - 1] + 1.414f, distIn[prev + x + 1] + 1.414f));
                    if (m < a) distIn[i] = m;
                }
                float b = distOut[i];
                if (b > 0f)
                {
                    float m = Math.Min(Math.Min(distOut[i - 1] + 1f, distOut[prev + x] + 1f),
                                       Math.Min(distOut[prev + x - 1] + 1.414f, distOut[prev + x + 1] + 1.414f));
                    if (m < b) distOut[i] = m;
                }
            }
        }
        for (int y = h - 2; y >= 1; y--)
        {
            int row = y * w, next = row + w;
            for (int x = w - 2; x >= 1; x--)
            {
                int i = row + x;
                float a = distIn[i];
                if (a > 0f)
                {
                    float m = Math.Min(Math.Min(distIn[i + 1] + 1f, distIn[next + x] + 1f),
                                       Math.Min(distIn[next + x - 1] + 1.414f, distIn[next + x + 1] + 1.414f));
                    if (m < a) distIn[i] = m;
                }
                float b = distOut[i];
                if (b > 0f)
                {
                    float m = Math.Min(Math.Min(distOut[i + 1] + 1f, distOut[next + x] + 1f),
                                       Math.Min(distOut[next + x - 1] + 1.414f, distOut[next + x + 1] + 1.414f));
                    if (m < b) distOut[i] = m;
                }
            }
        }
        float[] signed = new float[len];
        for (int i = 0; i < len; i++) signed[i] = (mask[i] >= 128) ? distIn[i] : -distOut[i];
        return signed;
    }

    static byte[] ExtractAlphaMask(Bitmap bmp)
    {
        int len = bmp.Width * bmp.Height;
        byte[] alpha = new byte[len];
        Rectangle rect = new Rectangle(0, 0, bmp.Width, bmp.Height);
        BitmapData data = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        byte[] raw = new byte[len * 4];
        Marshal.Copy(data.Scan0, raw, 0, raw.Length);
        bmp.UnlockBits(data);
        for (int i = 0; i < len; i++) alpha[i] = raw[i * 4 + 3];
        return alpha;
    }

    static void SavePixelsPng(byte[] bgra, int w, int h, string path)
    {
        using (Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        {
            Rectangle rect = new Rectangle(0, 0, w, h);
            BitmapData data = bmp.LockBits(rect, ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
            Marshal.Copy(bgra, 0, data.Scan0, bgra.Length);
            bmp.UnlockBits(data);
            bmp.Save(path, ImageFormat.Png);
        }
    }

    static void DrawPoly(Graphics g, Brush brush, object coordsObj, double lonMin, double lonMax, double latMin, double latMax, int w, int h)
    {
        var rings = coordsObj as object[];
        if (rings == null || rings.Length == 0) return;
        var ring = rings[0] as object[];
        if (ring == null || ring.Length < 3) return;
        PointF[] pts = new PointF[ring.Length];
        for (int i = 0; i < ring.Length; i++)
        {
            var pair = ring[i] as object[];
            double lon = Convert.ToDouble(pair[0]);
            double lat = Convert.ToDouble(pair[1]);
            pts[i] = new PointF(
                (float)((lon - lonMin) / (lonMax - lonMin) * w),
                (float)((latMax - lat) / (latMax - latMin) * h)
            );
        }
        g.FillPolygon(brush, pts);
    }

    public static void RenderAll(string basemapJsonPath, string demDir, string outDir)
    {
        var ser = new JavaScriptSerializer();
        ser.MaxJsonLength = Int32.MaxValue;
        var root = ser.DeserializeObject(File.ReadAllText(basemapJsonPath)) as Dictionary<string, object>;
        var features = root["features"] as object[];

        var demZ8  = new TerrariumDemSampler(Path.Combine(demDir, "z8"), 8);
        var demZ10 = new TerrariumDemSampler(Path.Combine(demDir, "z10"), 10);
        var demZ12 = new TerrariumDemSampler(Path.Combine(demDir, "z12"), 12);

        // 1. Ocean Backdrop (3240 x 2160, full frame Lon -28..53, Lat -9..45)
        RenderOceanBackdrop(3240, 2160, -28.0, 53.0, -9.0, 45.0, Path.Combine(outDir, "ocean-backdrop.png"));

        // 2. Real World Eastern Med -> All the way to Right Border 53E (4900 x 2940, 140 px/deg, REAL z=8 SRTM DEM!)
        RenderRealDemPlate(features, demZ8, null, 4900, 2940, 18.0, 53.0, 24.0, 45.0, false, Path.Combine(outDir, "relief-real.png"));

        // 3. Dedicated Ultra-High-Res Ithaca & Ionian Detail Plate (1600 x 1600, 1142 px/deg, REAL z=12 30m SRTM + z=10!)
        RenderRealDemPlate(features, demZ10, demZ12, 1600, 1600, 20.0, 21.4, 37.7, 39.1, true, Path.Combine(outDir, "relief-ithaca.png"));

        // 4. Mythological World Real-Island-DEM Plate (4480 x 2800, 140 px/deg, transplanted real Mediterranean island DEMs + real Strait of Messina!)
        RenderMythRealIslandPlate(features, demZ8, demZ10, 4480, 2800, -12.0, 20.0, 23.0, 43.0, Path.Combine(outDir, "relief-myth.png"));

        // 5. Cosmic World Ultra-High-Res Plate (4860 x 1860, 60 px/deg, Lon -28..53, Lat -9..22)
        RenderProceduralPlate(features, 4860, 1860, -28.0, 53.0, -9.0, 22.0, "Cosmic", Path.Combine(outDir, "relief-cosmic.png"));
    }

    static void RenderOceanBackdrop(int w, int h, double lonMin, double lonMax, double latMin, double latMax, string outPath)
    {
        byte[] bgra = new byte[w * h * 4];
        for (int y = 0; y < h; y++)
        {
            float ny = (float)y / h;
            double lat = latMax - ny * (latMax - latMin);
            float cosmicMix = Clamp01((float)((14.5 - lat) / 10.5));
            cosmicMix = cosmicMix * cosmicMix * (3f - 2f * cosmicMix);

            int row = y * w;
            for (int x = 0; x < w; x++)
            {
                float nx = (float)x / w;
                float fx = x * 0.0042f;
                float fy = y * 0.0042f;

                float n1 = Fbm(fx, fy, 4, 101);
                float n2 = ValueNoise(fx * 5.2f + n1 * 2.1f, fy * 5.2f - n1 * 1.7f, 202);
                float grain = Hash2(x, y, 303) * 0.035f - 0.0175f;

                float r = 11f + n1 * 14f + n2 * 8f;
                float g = 46f + n1 * 26f + n2 * 12f;
                float b = 56f + n1 * 26f + n2 * 14f;

                float aegean = Clamp01(1f - (float)Math.Sqrt(Math.Pow((nx - 0.66f) * 2.1f, 2) + Math.Pow((ny - 0.22f) * 2.2f, 2)));
                r += aegean * 5f;
                g += aegean * 14f;
                b += aegean * 15f;

                float cr = 13f + n1 * 10f;
                float cg = 19f + n1 * 14f;
                float cb = 38f + n1 * 20f;
                r = r * (1f - cosmicMix) + cr * cosmicMix;
                g = g * (1f - cosmicMix) + cg * cosmicMix;
                b = b * (1f - cosmicMix) + cb * cosmicMix;

                float dx = Math.Min(nx, 1f - nx);
                float dy = Math.Min(ny, 1f - ny);
                float edgeDist = Math.Min(dx * 1.5f, dy);
                float vig = 0.72f + 0.28f * Clamp01(edgeDist / 0.14f);

                int idx = (row + x) * 4;
                bgra[idx + 0] = ClampByte(b * vig + grain * 255f);
                bgra[idx + 1] = ClampByte(g * vig + grain * 255f);
                bgra[idx + 2] = ClampByte(r * vig + grain * 255f);
                bgra[idx + 3] = 255;
            }
        }
        SavePixelsPng(bgra, w, h, outPath);
    }

    static void RenderRealDemPlate(object[] features, TerrariumDemSampler dem, TerrariumDemSampler demHi, int w, int h,
        double lonMin, double lonMax, double latMin, double latMax, bool isIthacaDetail, string outPath)
    {
        int len = w * h;
        byte[] mask = new byte[len];
        float[] rawDem = new float[len];

        if (isIthacaDetail)
        {
            // TRUE 30m-class satellite coastline directly from z=12 SRTM DEM (with z=10 outer fallback)
            // Sea-level threshold > 2.2m eliminates nearshore bathymetry noise blobs in the Ithaca-Kefalonia strait!
            for (int y = 0; y < h; y++)
            {
                double lat = latMax - (double)y / h * (latMax - latMin);
                int row = y * w;
                for (int x = 0; x < w; x++)
                {
                    double lon = lonMin + (double)x / w * (lonMax - lonMin);
                    int i = row + x;
                    bool inZ12 = (demHi != null && lon >= 20.42 && lon <= 20.92 && lat >= 38.22 && lat <= 38.58);
                    float m = inZ12 ? demHi.SampleMeters(lon, lat) : dem.SampleMeters(lon, lat);
                    if (m <= 0.0f && inZ12) m = dem.SampleMeters(lon, lat);
                    rawDem[i] = m;
                    if (m > 2.4f) mask[i] = 255;
                    else if (m > 1.4f) mask[i] = (byte)(Clamp01((m - 1.4f) / 1.0f) * 255f);
                }
            }
        }
        else
        {
            Bitmap bmpCont = new Bitmap(w, h, PixelFormat.Format32bppArgb);
            using (Graphics gC = Graphics.FromImage(bmpCont))
            using (SolidBrush white = new SolidBrush(Color.White))
            {
                gC.SmoothingMode = SmoothingMode.AntiAlias;
                foreach (var fObj in features)
                {
                    var f = fObj as Dictionary<string, object>;
                    var props = f["properties"] as Dictionary<string, object>;
                    var geom = f["geometry"] as Dictionary<string, object>;
                    if (geom == null || props == null || (geom["type"] as string) != "Polygon") continue;
                    string ftype = props.ContainsKey("featureType") ? (props["featureType"] as string) : "";
                    if (ftype != "real-coastline") continue;
                    DrawPoly(gC, white, geom["coordinates"], lonMin, lonMax, latMin, latMax, w, h);
                }
            }
            mask = ExtractAlphaMask(bmpCont);
            bmpCont.Dispose();
        }

        int glowRadius = isIthacaDetail ? 38 : 34;
        float[] sdist = ComputeSignedDistance(mask, w, h, glowRadius + 20);
        float[] elev  = new float[len];

        for (int y = 0; y < h; y++)
        {
            double lat = latMax - (double)y / h * (latMax - latMin);
            int row = y * w;
            for (int x = 0; x < w; x++)
            {
                int i = row + x;
                if (sdist[i] <= 0f) { elev[i] = 0f; continue; }
                double lon = lonMin + (double)x / w * (lonMax - lonMin);
                float m = isIthacaDetail ? rawDem[i] : dem.SampleMeters(lon, lat);
                if (m < 0f) m = 0f;
                float micro = (ValueNoise(x * 0.12f, y * 0.12f, 613) - 0.5f) * (isIthacaDetail ? 5f : 18f);
                elev[i] = Math.Max(0f, m + micro);
            }
        }

        // For Ithaca z=12 plate, apply 1-pass 3x3 Gaussian smoothing to elevation for silky hillshade (zero coastal blisters!)
        if (isIthacaDetail)
        {
            float[] smooth = new float[len];
            for (int y = 1; y < h - 1; y++)
            {
                int row = y * w;
                for (int x = 1; x < w - 1; x++)
                {
                    int i = row + x;
                    if (sdist[i] <= 0f) continue;
                    smooth[i] = (
                        elev[i] * 4f +
                        (elev[i - 1] + elev[i + 1] + elev[i - w] + elev[i + w]) * 2f +
                        (elev[i - w - 1] + elev[i - w + 1] + elev[i + w - 1] + elev[i + w + 1])
                    ) / 16f;
                }
            }
            elev = smooth;
        }

        byte[] bgra = new byte[len * 4];
        float slopeScale = isIthacaDetail ? 0.0135f : 0.0052f;

        for (int y = 1; y < h - 1; y++)
        {
            double lat = latMax - (double)y / h * (latMax - latMin);
            int row = y * w;
            for (int x = 1; x < w - 1; x++)
            {
                int i = row + x;
                double lon = lonMin + (double)x / w * (lonMax - lonMin);

                float fw = 1f;
                if (isIthacaDetail)
                {
                    float ex = Math.Min((float)x / 90f, (float)(w - 1 - x) / 90f);
                    float ey = Math.Min((float)y / 90f, (float)(h - 1 - y) / 90f);
                    fw = Clamp01(Math.Min(ex, ey));
                    fw = fw * fw * (3f - 2f * fw);
                }
                else
                {
                    fw = RealWorldRegionMask(lon, lat);
                    // Cleanly hand off the Ionian/Ithaca window (Lon 20.08..21.32, Lat 37.78..39.02) to the true z=10 SRTM plate
                    // so blocky 1:10m corners never poke out from behind smooth z=10 satellite coastlines!
                    if (lon > 20.0 && lon < 21.4 && lat > 37.7 && lat < 39.1)
                    {
                        float ix = Math.Min((float)((lon - 20.0) / 0.09), (float)((21.4 - lon) / 0.09));
                        float iy = Math.Min((float)((lat - 37.7) / 0.09), (float)((39.1 - lat) / 0.09));
                        float inBox = Clamp01(Math.Min(ix, iy));
                        inBox = inBox * inBox * (3f - 2f * inBox);
                        fw *= (1f - inBox);
                    }
                }
                if (fw <= 0.004f) continue;

                float d = sdist[i];
                int idx = i * 4;

                if (d <= 0f)
                {
                    float wd = -d;
                    if (wd > glowRadius) continue;
                    float glow = Clamp01(1f - wd / (glowRadius - 2f));
                    glow = glow * glow;
                    float a = glow * 0.66f * fw;
                    if (a < 0.01f) continue;

                    float foam = Clamp01(1f - wd / (isIthacaDetail ? 8f : 5f));
                    float gr = 38f + foam * 55f;
                    float gg = 186f + foam * 52f;
                    float gb = 172f + foam * 42f;
                    bgra[idx + 0] = ClampByte(gb);
                    bgra[idx + 1] = ClampByte(gg);
                    bgra[idx + 2] = ClampByte(gr);
                    bgra[idx + 3] = ClampByte(a * 255f);
                    continue;
                }

                // True 3D directional hillshade from REAL satellite elevation!
                float mC = elev[i];
                float hx = (elev[i + 1] - elev[i - 1]) * slopeScale;
                float hy = (elev[i + w] - elev[i - w]) * slopeScale;
                float invLen = 1f / (float)Math.Sqrt(hx * hx + hy * hy + 1f);
                float nx = -hx * invLen;
                float ny = -hy * invLen;
                float nz =  1f * invLen;
                float dot = nx * (-0.64f) + ny * (-0.64f) + nz * 0.43f;
                float shade = Clamp01(0.42f + dot * 0.96f);

                // Elevation-driven Mediterranean biome coloring (AC Odyssey palette)
                float forestNoise = Fbm((float)(lon * 2.2), (float)(lat * 2.2), 4, 471);
                float canopy      = ValueNoise(x * 0.16f, y * 0.16f, 489);
                float grain       = Hash2(x, y, 497) * 10f - 5f;

                float coastT = Clamp01((d - 1.5f) / (isIthacaDetail ? 14f : 8f));
                float r = 198f + (132f - 198f) * coastT;
                float g = 178f + (138f - 178f) * coastT;
                float b = 124f + (86f  - 124f) * coastT;

                // Lush Mediterranean olive/pine forests in lowlands & mid-slopes (30m..950m)
                float aridSouth = Clamp01((float)((32.2 - lat) / 3.8)); // Egypt/Libya desert transition!
                float nileGreen = (lon > 29.8 && lon < 32.6 && lat < 31.6) ? Clamp01(1f - mC / 55f) : 0f;
                float vegSuitability = Clamp01(1f - aridSouth * 0.85f + nileGreen * 0.9f) * Clamp01(1f - Math.Max(0f, mC - 900f) / 700f);
                float forestMask = Clamp01((forestNoise - 0.34f) * 2.9f) * vegSuitability * coastT;
                float canopyVar = 0.84f + 0.32f * canopy;
                r = r * (1f - forestMask) + (58f * canopyVar) * forestMask;
                g = g * (1f - forestMask) + (94f * canopyVar) * forestMask;
                b = b * (1f - forestMask) + (46f * canopyVar) * forestMask;

                // Warm Sahara / Libyan desert sands south of ~31.8N (except fertile Nile Delta)
                float desertMask = aridSouth * (1f - nileGreen * 0.85f) * coastT;
                r = r * (1f - desertMask) + 196f * desertMask;
                g = g * (1f - desertMask) + 170f * desertMask;
                b = b * (1f - desertMask) + 118f * desertMask;

                // Foothills & golden-ochre highlands (500m..1400m)
                if (mC > 450f)
                {
                    float t1 = Clamp01((mC - 450f) / 900f);
                    r = r + (154f - r) * t1;
                    g = g + (136f - g) * t1;
                    b = b + (102f - b) * t1;
                }
                // High alpine limestone peaks (Olympus, Ida, Taurus, Taygetus > 1400m)
                if (mC > 1350f)
                {
                    float t2 = Clamp01((mC - 1350f) / 1100f);
                    r = r + (192f - r) * t2;
                    g = g + (186f - g) * t2;
                    b = b + (176f - b) * t2;
                }

                r = r * shade + (shade > 0.72f ? (shade - 0.72f) * 80f : 0f) + grain;
                g = g * shade + (shade > 0.72f ? (shade - 0.72f) * 66f : 0f) + grain;
                b = b * shade + (shade < 0.45f ? (0.45f - shade) * 26f : 0f) + grain;

                if (d <= 2.0f)
                {
                    float rim = Clamp01(1f - d / 2.0f) * 0.52f;
                    r *= (1f - rim); g *= (1f - rim); b *= (1f - rim);
                }

                float landA = (mask[i] / 255f) * fw;
                bgra[idx + 0] = ClampByte(b);
                bgra[idx + 1] = ClampByte(g);
                bgra[idx + 2] = ClampByte(r);
                bgra[idx + 3] = ClampByte(landA * 255f);
            }
        }
        SavePixelsPng(bgra, w, h, outPath);
    }

    // Transplant REAL Mediterranean island satellite DEMs (mountains, hills, valleys, coves & detailed shorelines!)
    // onto every Mythological World island so they match the Real World's geographic richness!
    struct IslandTransplant
    {
        public double DestLon, DestLat;
        public double SrcLon, SrcLat;
        public double Scale;       // >1 enlarges real island slightly, <1 shrinks
        public double RotRad;
        public double SrcHalfW, SrcHalfH; // clip box around source real island so neighboring mainlands aren't pulled in
        public float ElevBoost;
    }

    static void RenderMythRealIslandPlate(object[] features, TerrariumDemSampler demZ8, TerrariumDemSampler demZ10, int w, int h,
        double lonMin, double lonMax, double latMin, double latMax, string outPath)
    {
        int len = w * h;
        byte[] mask  = new byte[len];
        float[] elev = new float[len];

        // 1. Keep Hybrid Anchor silhouettes (Aeolia 1:10m, Scylla/Charybdis Strait of Messina, Atlas Pillars & Mount Atlas)
        Bitmap bmpHyb = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (Graphics gH = Graphics.FromImage(bmpHyb))
        using (SolidBrush white = new SolidBrush(Color.White))
        {
            gH.SmoothingMode = SmoothingMode.AntiAlias;
            foreach (var fObj in features)
            {
                var f = fObj as Dictionary<string, object>;
                var props = f["properties"] as Dictionary<string, object>;
                var geom = f["geometry"] as Dictionary<string, object>;
                if (geom == null || props == null || (geom["type"] as string) != "Polygon") continue;
                string ftype = props.ContainsKey("featureType") ? (props["featureType"] as string) : "";
                string id    = props.ContainsKey("id") ? (props["id"] as string) : "";
                if (ftype == "mythic-island" && (id.StartsWith("hybrid-")))
                {
                    DrawPoly(gH, white, geom["coordinates"], lonMin, lonMax, latMin, latMax, w, h);
                }
            }
        }
        byte[] hybMask = ExtractAlphaMask(bmpHyb);
        bmpHyb.Dispose();

        // Fill hybrid anchors with real alpine/volcanic DEM texture sampled from Taurus/Pindus mountains
        for (int y = 0; y < h; y++)
        {
            double lat = latMax - (double)y / h * (latMax - latMin);
            int row = y * w;
            for (int x = 0; x < w; x++)
            {
                int i = row + x;
                if (hybMask[i] > 10)
                {
                    double lon = lonMin + (double)x / w * (lonMax - lonMin);
                    mask[i] = hybMask[i];
                    // Sample continuous real mountain terrain from Pindus/Peloponnese (zero tiling seams!)
                    double sLon = 21.5 + (lon + 10.0) * 0.35;
                    double sLat = 37.0 + (lat - 27.0) * 0.32;
                    float m = Math.Max(45f, demZ8.SampleMeters(sLon, sLat) * 1.15f);
                    elev[i] = m;
                }
            }
        }

        // 2. Transplant 9 REAL Mediterranean island DEMs onto the Mythological World islands!
        var transplants = new IslandTransplant[]
        {
            // Scheria (17.02, 35.17) <- Real Corfu (19.86, 39.61)
            new IslandTransplant { DestLon = 17.02, DestLat = 35.17, SrcLon = 19.86, SrcLat = 39.61, Scale = 2.0,  RotRad =  0.10, SrcHalfW = 0.25, SrcHalfH = 0.24, ElevBoost = 1.4f },
            // Aeaea (10.00, 32.00) <- Real Lesbos (26.25, 39.18)
            new IslandTransplant { DestLon = 10.00, DestLat = 32.00, SrcLon = 26.25, SrcLat = 39.18, Scale = 2.2,  RotRad =  0.22, SrcHalfW = 0.36, SrcHalfH = 0.22, ElevBoost = 1.5f },
            // Ogygia (-2.00, 34.00) <- Real Rhodes (27.97, 36.17)
            new IslandTransplant { DestLon = -2.00, DestLat = 34.00, SrcLon = 27.97, SrcLat = 36.17, Scale = 2.1,  RotRad = -0.35, SrcHalfW = 0.27, SrcHalfH = 0.30, ElevBoost = 1.5f },
            // Land of the Cyclopes (-2.53, 38.18) <- Real Chios (26.05, 38.38)
            new IslandTransplant { DestLon = -2.53, DestLat = 38.18, SrcLon = 26.05, SrcLat = 38.38, Scale = 2.5,  RotRad = -0.20, SrcHalfW = 0.17, SrcHalfH = 0.24, ElevBoost = 1.6f },
            // Goat Island (-1.50, 38.55) <- Real Psara (25.58, 38.56)
            new IslandTransplant { DestLon = -1.50, DestLat = 38.55, SrcLon = 25.58, SrcLat = 38.56, Scale = 2.2,  RotRad =  0.15, SrcHalfW = 0.08, SrcHalfH = 0.08, ElevBoost = 1.3f },
            // Land of the Lotus-Eaters (3.86, 41.20) <- Real Samos (26.82, 37.73)
            new IslandTransplant { DestLon =  3.86, DestLat = 41.20, SrcLon = 26.82, SrcLat = 37.73, Scale = 2.6,  RotRad =  0.18, SrcHalfW = 0.24, SrcHalfH = 0.12, ElevBoost = 1.4f },
            // Telepylus / Laestrygonia (0.05, 36.21) <- Real Thasos (24.65, 40.68)
            new IslandTransplant { DestLon =  0.05, DestLat = 36.21, SrcLon = 24.65, SrcLat = 40.68, Scale = 3.0,  RotRad = -0.40, SrcHalfW = 0.15, SrcHalfH = 0.14, ElevBoost = 1.5f },
            // Island of the Sirens (6.00, 30.00) <- Real Milos volcanic caldera (24.43, 36.70)
            new IslandTransplant { DestLon =  6.00, DestLat = 30.00, SrcLon = 24.43, SrcLat = 36.70, Scale = 2.6,  RotRad =  0.45, SrcHalfW = 0.14, SrcHalfH = 0.10, ElevBoost = 1.7f },
            // Thrinacia (13.09, 29.10) <- Real Cyprus (33.30, 35.05) scaled down cleanly
            new IslandTransplant { DestLon = 13.09, DestLat = 29.10, SrcLon = 33.30, SrcLat = 35.05, Scale = 0.78, RotRad =  0.14, SrcHalfW = 1.15, SrcHalfH = 0.58, ElevBoost = 1.2f }
        };

        foreach (var tr in transplants)
        {
            double cosR = Math.Cos(tr.RotRad);
            double sinR = Math.Sin(tr.RotRad);
            double maxR = Math.Sqrt(tr.SrcHalfW * tr.SrcHalfW + tr.SrcHalfH * tr.SrcHalfH) * tr.Scale;

            int x0 = Math.Max(1, (int)((tr.DestLon - maxR - lonMin) / (lonMax - lonMin) * w));
            int x1 = Math.Min(w - 2, (int)((tr.DestLon + maxR - lonMin) / (lonMax - lonMin) * w));
            int y0 = Math.Max(1, (int)((latMax - (tr.DestLat + maxR)) / (latMax - latMin) * h));
            int y1 = Math.Min(h - 2, (int)((latMax - (tr.DestLat - maxR)) / (latMax - latMin) * h));

            for (int y = y0; y <= y1; y++)
            {
                double lat = latMax - (double)y / h * (latMax - latMin);
                double dLat = (lat - tr.DestLat) / tr.Scale;
                int row = y * w;
                for (int x = x0; x <= x1; x++)
                {
                    double lon = lonMin + (double)x / w * (lonMax - lonMin);
                    double dLon = (lon - tr.DestLon) / tr.Scale;

                    double rLon = dLon * cosR - dLat * sinR;
                    double rLat = dLon * sinR + dLat * cosR;
                    if (Math.Abs(rLon) > tr.SrcHalfW || Math.Abs(rLat) > tr.SrcHalfH) continue;

                    float m = demZ8.SampleMeters(tr.SrcLon + rLon, tr.SrcLat + rLat);
                    if (m > 2.4f)
                    {
                        int i = row + x;
                        mask[i] = 255;
                        elev[i] = Math.Max(elev[i], m * tr.ElevBoost);
                    }
                    else if (m > 1.4f)
                    {
                        int i = row + x;
                        byte a = (byte)(Clamp01((m - 1.4f) / 1.0f) * 255f);
                        if (a > mask[i]) { mask[i] = a; elev[i] = Math.Max(elev[i], m * tr.ElevBoost); }
                    }
                }
            }
        }

        // 3. Real z=10 SRTM Strait of Messina Transplant for Scylla (8.0, 29.2) & Charybdis (8.2, 28.8)
        // Rotated so Calabria/Scilla headland forms the steep northern cliff and Sicily/Capo Peloro forms the southern hook flanking the strait!
        {
            double destLon = 8.08, destLat = 29.00;
            double srcLon  = 15.67, srcLat = 38.23;
            double scale   = 3.4;
            double rotRad  = 1.15; // aligns Calabria (NE) -> North (Scylla) & Sicily (SW) -> South (Charybdis)
            double cosR = Math.Cos(rotRad), sinR = Math.Sin(rotRad);
            double maxRad = 0.22; // circular organic clip in source degrees (~24km radius around the strait)
            double destR = maxRad * scale;

            int x0 = Math.Max(1, (int)((destLon - destR - lonMin) / (lonMax - lonMin) * w));
            int x1 = Math.Min(w - 2, (int)((destLon + destR - lonMin) / (lonMax - lonMin) * w));
            int y0 = Math.Max(1, (int)((latMax - (destLat + destR)) / (latMax - latMin) * h));
            int y1 = Math.Min(h - 2, (int)((latMax - (destLat - destR)) / (latMax - latMin) * h));

            for (int y = y0; y <= y1; y++)
            {
                double lat = latMax - (double)y / h * (latMax - latMin);
                double dLat = (lat - destLat) / scale;
                int row = y * w;
                for (int x = x0; x <= x1; x++)
                {
                    double lon = lonMin + (double)x / w * (lonMax - lonMin);
                    double dLon = (lon - destLon) / scale;

                    // Organic elliptical clip so the two opposing headlands taper into crisp twin sea-cliff islands
                    double rad = Math.Sqrt(dLon * dLon + dLat * dLat);
                    double warp = (Fbm((float)(lon * 2.5), (float)(lat * 2.5), 3, 780) - 0.5) * 0.055;
                    if (rad > maxRad - 0.02 + warp) continue;

                    double rLon = dLon * cosR - dLat * sinR;
                    double rLat = dLon * sinR + dLat * cosR;
                    float m = demZ10.SampleMeters(srcLon + rLon, srcLat + rLat);
                    if (m > 2.4f)
                    {
                        int i = row + x;
                        mask[i] = 255;
                        elev[i] = Math.Max(elev[i], m * 1.45f);
                    }
                    else if (m > 1.4f)
                    {
                        int i = row + x;
                        byte a = (byte)(Clamp01((m - 1.4f) / 1.0f) * 255f);
                        if (a > mask[i]) { mask[i] = a; elev[i] = Math.Max(elev[i], m * 1.45f); }
                    }
                }
            }
        }

        // Smooth elevation 1 pass for silky mountain ridges & valleys
        float[] smooth = new float[len];
        for (int y = 1; y < h - 1; y++)
        {
            int row = y * w;
            for (int x = 1; x < w - 1; x++)
            {
                int i = row + x;
                if (mask[i] < 128) continue;
                smooth[i] = (
                    elev[i] * 4f +
                    (elev[i - 1] + elev[i + 1] + elev[i - w] + elev[i + w]) * 2f +
                    (elev[i - w - 1] + elev[i - w + 1] + elev[i + w - 1] + elev[i + w + 1])
                ) / 16f;
            }
        }
        elev = smooth;

        int glowRadius = 42;
        float[] sdist = ComputeSignedDistance(mask, w, h, glowRadius + 20);
        byte[] bgra = new byte[len * 4];
        float slopeScale = 0.0058f;

        for (int y = 1; y < h - 1; y++)
        {
            int row = y * w;
            for (int x = 1; x < w - 1; x++)
            {
                int i = row + x;
                float d = sdist[i];
                int idx = i * 4;

                if (d <= 0f)
                {
                    float wd = -d;
                    if (wd > glowRadius) continue;
                    float glow = Clamp01(1f - wd / (glowRadius - 2f));
                    glow = glow * glow;
                    float a = glow * 0.68f;
                    if (a < 0.01f) continue;
                    float foam = Clamp01(1f - wd / 7f);
                    bgra[idx + 0] = ClampByte(178f + foam * 44f);
                    bgra[idx + 1] = ClampByte(194f + foam * 50f);
                    bgra[idx + 2] = ClampByte(48f  + foam * 54f);
                    bgra[idx + 3] = ClampByte(a * 255f);
                    continue;
                }

                float mC = elev[i];
                float hx = (elev[i + 1] - elev[i - 1]) * slopeScale;
                float hy = (elev[i + w] - elev[i - w]) * slopeScale;
                float invLen = 1f / (float)Math.Sqrt(hx * hx + hy * hy + 1f);
                float dot = (-hx * invLen) * (-0.64f) + (-hy * invLen) * (-0.64f) + invLen * 0.43f;
                float shade = Clamp01(0.42f + dot * 0.96f);

                float forestNoise = Fbm(x * 0.018f, y * 0.018f, 4, 771);
                float canopy      = ValueNoise(x * 0.14f, y * 0.14f, 789);
                float grain       = Hash2(x, y, 797) * 10f - 5f;

                // Enchanted Mediterranean Mythological palette: golden beaches -> lush emerald valleys -> sunlit ochre hills -> stone mountain peaks
                float coastT = Clamp01((d - 1.5f) / 10f);
                float r = 206f + (142f - 206f) * coastT;
                float g = 184f + (146f - 184f) * coastT;
                float b = 120f + (84f  - 120f) * coastT;

                float forestMask = Clamp01((forestNoise - 0.34f) * 2.9f) * Clamp01(1f - Math.Max(0f, mC - 850f) / 650f) * coastT;
                float canopyVar = 0.84f + 0.32f * canopy;
                r = r * (1f - forestMask) + (60f * canopyVar) * forestMask;
                g = g * (1f - forestMask) + (102f * canopyVar) * forestMask;
                b = b * (1f - forestMask) + (46f * canopyVar) * forestMask;

                if (mC > 420f)
                {
                    float t1 = Clamp01((mC - 420f) / 850f);
                    r += (162f - r) * t1; g += (140f - g) * t1; b += (100f - b) * t1;
                }
                if (mC > 1250f)
                {
                    float t2 = Clamp01((mC - 1250f) / 950f);
                    r += (196f - r) * t2; g += (188f - g) * t2; b += (174f - b) * t2;
                }

                r = r * shade + (shade > 0.72f ? (shade - 0.72f) * 80f : 0f) + grain;
                g = g * shade + (shade > 0.72f ? (shade - 0.72f) * 66f : 0f) + grain;
                b = b * shade + (shade < 0.45f ? (0.45f - shade) * 26f : 0f) + grain;

                if (d <= 2.0f)
                {
                    float rim = Clamp01(1f - d / 2.0f) * 0.52f;
                    r *= (1f - rim); g *= (1f - rim); b *= (1f - rim);
                }

                bgra[idx + 0] = ClampByte(b);
                bgra[idx + 1] = ClampByte(g);
                bgra[idx + 2] = ClampByte(r);
                bgra[idx + 3] = mask[i];
            }
        }
        SavePixelsPng(bgra, w, h, outPath);
    }

    static void RenderProceduralPlate(object[] features, int w, int h,
        double lonMin, double lonMax, double latMin, double latMax, string mode, string outPath)
    {
        Bitmap bmpLand = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        Bitmap bmpEly  = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (Graphics gL = Graphics.FromImage(bmpLand))
        using (Graphics gE = Graphics.FromImage(bmpEly))
        using (SolidBrush white = new SolidBrush(Color.White))
        {
            gL.SmoothingMode = SmoothingMode.AntiAlias;
            gE.SmoothingMode = SmoothingMode.AntiAlias;
            foreach (var fObj in features)
            {
                var f = fObj as Dictionary<string, object>;
                var props = f["properties"] as Dictionary<string, object>;
                var geom = f["geometry"] as Dictionary<string, object>;
                if (geom == null || props == null || (geom["type"] as string) != "Polygon") continue;
                string ftype = props.ContainsKey("featureType") ? (props["featureType"] as string) : "";
                string id    = props.ContainsKey("id") ? (props["id"] as string) : "";
                string role  = props.ContainsKey("role") ? (props["role"] as string) : "";

                if (mode == "Ethiopia" && id == "real-ethiopia-hires")
                    DrawPoly(gL, white, geom["coordinates"], lonMin, lonMax, latMin, latMax, w, h);
                else if (mode == "Mythological" && ftype == "mythic-island")
                    DrawPoly(gL, white, geom["coordinates"], lonMin, lonMax, latMin, latMax, w, h);
                else if (mode == "Cosmic" && ftype == "cosmic-island")
                {
                    DrawPoly(gL, white, geom["coordinates"], lonMin, lonMax, latMin, latMax, w, h);
                    if (role == "elysium") DrawPoly(gE, white, geom["coordinates"], lonMin, lonMax, latMin, latMax, w, h);
                }
            }
        }

        byte[] mask = ExtractAlphaMask(bmpLand);
        byte[] elyMask = ExtractAlphaMask(bmpEly);
        bmpLand.Dispose(); bmpEly.Dispose();

        int len = w * h;
        bool isCosmic = (mode == "Cosmic");
        bool isMyth   = (mode == "Mythological");
        int glowRadius = isMyth ? 46 : 30;
        float[] sdist = ComputeSignedDistance(mask, w, h, glowRadius + 30);
        float[] height = new float[len];
        int seedBase = isMyth ? 700 : (isCosmic ? 950 : 410);
        float pxPerDeg = (float)(w / (lonMax - lonMin));

        for (int y = 0; y < h; y++)
        {
            int row = y * w;
            for (int x = 0; x < w; x++)
            {
                int i = row + x;
                float d = sdist[i];
                if (d <= 0f) { height[i] = 0f; continue; }
                float inland = Clamp01(d / (pxPerDeg * 1.15f));
                inland = (float)Math.Pow(inland, 0.72);
                float fx = x / pxPerDeg * 0.55f;
                float fy = y / pxPerDeg * 0.55f;
                float macro = Fbm(fx * 0.45f, fy * 0.45f, 4, seedBase + 11);
                float ridge = RidgedFbm(fx * 1.15f, fy * 1.15f, 4, seedBase + 23);
                float micro = ValueNoise(fx * 4.5f, fy * 4.5f, seedBase + 37);
                height[i] = Clamp01(inland * (0.34f + 0.36f * macro + 0.48f * ridge) + 0.08f * micro);
            }
        }

        byte[] bgra = new byte[len * 4];
        float slopeBoost = 18.0f * (30.0f / pxPerDeg);

        for (int y = 1; y < h - 1; y++)
        {
            int row = y * w;
            for (int x = 1; x < w - 1; x++)
            {
                int i = row + x;
                float d = sdist[i];
                int idx = i * 4;

                if (d <= 0f)
                {
                    float wd = -d;
                    if (wd > glowRadius) continue;
                    float glow = Clamp01(1f - wd / (glowRadius - 2f));
                    glow = glow * glow;
                    float a = glow * (isCosmic ? 0.44f : 0.68f);
                    if (a < 0.01f) continue;
                    float foam = Clamp01(1f - wd / (glowRadius * 0.18f));
                    float gr = (isCosmic ? 68f : 48f) + foam * (isCosmic ? 24f : 54f);
                    float gg = (isCosmic ? 104f : 192f) + foam * (isCosmic ? 32f : 50f);
                    float gb = (isCosmic ? 158f : 178f) + foam * (isCosmic ? 38f : 42f);
                    bgra[idx + 0] = ClampByte(gb);
                    bgra[idx + 1] = ClampByte(gg);
                    bgra[idx + 2] = ClampByte(gr);
                    bgra[idx + 3] = ClampByte(a * 255f);
                    continue;
                }

                float hC = height[i];
                float hx = (height[i + 1] - height[i - 1]) * slopeBoost;
                float hy = (height[i + w] - height[i - w]) * slopeBoost;
                float invLen = 1f / (float)Math.Sqrt(hx * hx + hy * hy + 1f);
                float dot = (-hx * invLen) * (-0.62f) + (-hy * invLen) * (-0.62f) + invLen * 0.48f;
                float shade = Clamp01(0.46f + dot * 0.88f);

                float fx = x / pxPerDeg;
                float fy = y / pxPerDeg;
                float forestNoise = Fbm(fx * 1.0f, fy * 1.0f, 4, seedBase + 71);
                float treeCanopy  = ValueNoise(fx * 4.5f, fy * 4.5f, seedBase + 89);
                float grain       = Hash2(x, y, seedBase + 97) * 12f - 6f;

                bool isElysium = (isCosmic && elyMask[i] >= 128);
                float r, g, b;

                if (isCosmic && !isElysium)
                {
                    float beach = Clamp01(1f - d / (pxPerDeg * 0.18f));
                    float t = Clamp01(hC * 1.25f);
                    r = 68f + (54f - 68f) * t;
                    g = 64f + (52f - 64f) * t;
                    b = 88f + (72f - 88f) * t;
                    if (hC > 0.52f)
                    {
                        float ht = Clamp01((hC - 0.52f) / 0.42f);
                        r += (96f - r) * ht; g += (92f - g) * ht; b += (118f - b) * ht;
                    }
                    r = r * (1f - beach * 0.35f) + 92f * beach * 0.35f;
                    g = g * (1f - beach * 0.35f) + 96f * beach * 0.35f;
                    b = b * (1f - beach * 0.35f) + 122f * beach * 0.35f;
                }
                else
                {
                    float coastT = Clamp01((d - 1.5f) / (pxPerDeg * 0.28f));
                    r = 204f + (148f - 204f) * coastT;
                    g = 182f + (146f - 182f) * coastT;
                    b = 118f + (84f  - 118f) * coastT;

                    float forestMask = Clamp01((forestNoise - 0.38f) * 3.1f) * Clamp01(1f - Math.Max(0f, hC - 0.58f) * 3.2f) * coastT;
                    float canopyVar = 0.82f + 0.34f * treeCanopy;
                    r = r * (1f - forestMask) + (68f * canopyVar) * forestMask;
                    g = g * (1f - forestMask) + (104f * canopyVar) * forestMask;
                    b = b * (1f - forestMask) + (46f * canopyVar) * forestMask;

                    if (hC > 0.48f)
                    {
                        float rockT = Clamp01((hC - 0.48f) / 0.36f);
                        r += (168f - r) * rockT; g += (142f - g) * rockT; b += (104f - b) * rockT;
                    }
                    if (isElysium) { r += 22f; g += 18f; b -= 8f; }
                }

                r = r * shade + (shade > 0.72f ? (shade - 0.72f) * 75f : 0f) + grain;
                g = g * shade + (shade > 0.72f ? (shade - 0.72f) * 62f : 0f) + grain;
                b = b * shade + (shade < 0.45f ? (0.45f - shade) * 28f : 0f) + grain;

                if (d <= 2.0f)
                {
                    float rim = Clamp01(1f - d / 2.0f) * 0.52f;
                    r *= (1f - rim); g *= (1f - rim); b *= (1f - rim);
                }

                bgra[idx + 0] = ClampByte(b);
                bgra[idx + 1] = ClampByte(g);
                bgra[idx + 2] = ClampByte(r);
                bgra[idx + 3] = mask[i];
            }
        }
        SavePixelsPng(bgra, w, h, outPath);
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies "System.Drawing", "System.Web.Extensions"
Write-Host "Rendering ultra-high-resolution real-DEM & painted relief plates..."
$sw = [System.Diagnostics.Stopwatch]::StartNew()
[OdysseyHighResReliefRenderer]::RenderAll($BasemapJson, $DemDir, $OutDir)
$sw.Stop()
Write-Host ("SUCCESS: Rendered 6 high-res relief PNG plates in {0:F1}s to {1}" -f $sw.Elapsed.TotalSeconds, $OutDir)
Get-ChildItem $OutDir -Filter "*.png" | Select-Object Name, @{n="KB";e={[math]::Round($_.Length/1KB,1)}} | Format-Table -AutoSize
