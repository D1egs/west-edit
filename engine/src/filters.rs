//! Pixel filters over straight-alpha RGBA8. Every filter optionally respects a
//! selection mask (0..255) so edits only land inside the selection.

/// Parameters for the full colour pipeline (matches the GPU preview shader).
#[derive(Clone, Copy, Debug, Default)]
#[repr(C)]
pub struct Adjust {
    pub exposure: f32,     // stops
    pub brightness: f32,   // -100..100
    pub contrast: f32,     // -100..100
    pub saturation: f32,   // -100..100
    pub vibrance: f32,     // -100..100
    pub hue: f32,          // degrees
    pub temperature: f32,  // -100..100
    pub tint: f32,         // -100..100
    pub vignette: f32,     // -100..100 (negative darkens edges)
    pub grain: f32,        // 0..100
    pub levels_black: f32, // 0..255
    pub levels_white: f32, // 0..255
    pub levels_gamma: f32, // 0.1..10 (1 = neutral)
}

#[inline]
fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

/// Deterministic per-pixel hash noise in -1..1 (stable across runs and platforms).
#[inline]
fn noise(x: u32, y: u32, seed: u32) -> f32 {
    let mut h = x.wrapping_mul(374_761_393)
        ^ y.wrapping_mul(668_265_263)
        ^ seed.wrapping_mul(2_246_822_519);
    h = (h ^ (h >> 13)).wrapping_mul(1_274_126_177);
    h ^= h >> 16;
    (h & 0xffff) as f32 / 32767.5 - 1.0
}

fn hue_rotate(c: [f32; 3], deg: f32) -> [f32; 3] {
    let (s, co) = deg.to_radians().sin_cos();
    let y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    let i = 0.596 * c[0] - 0.274 * c[1] - 0.322 * c[2];
    let q = 0.211 * c[0] - 0.523 * c[1] + 0.312 * c[2];
    let (i2, q2) = (i * co - q * s, i * s + q * co);
    [
        y + 0.956 * i2 + 0.621 * q2,
        y - 0.272 * i2 - 0.647 * q2,
        y - 1.106 * i2 + 1.703 * q2,
    ]
}

/// Build a 256-entry LUT from curve control points (x,y in 0..255), monotone cubic.
pub fn curve_lut(points: &[(f32, f32)]) -> [u8; 256] {
    let mut pts: Vec<(f32, f32)> = points.to_vec();
    pts.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
    if pts.is_empty() || pts[0].0 > 0.0 {
        pts.insert(0, (0.0, pts.first().map_or(0.0, |p| p.1)));
    }
    if pts.last().unwrap().0 < 255.0 {
        let y = pts.last().unwrap().1;
        pts.push((255.0, y));
    }
    let n = pts.len();
    // Fritsch–Carlson tangents
    let mut d = vec![0.0f32; n - 1];
    for k in 0..n - 1 {
        let dx = (pts[k + 1].0 - pts[k].0).max(1e-3);
        d[k] = (pts[k + 1].1 - pts[k].1) / dx;
    }
    let mut m = vec![0.0f32; n];
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for k in 1..n - 1 {
        m[k] = if d[k - 1] * d[k] <= 0.0 {
            0.0
        } else {
            (d[k - 1] + d[k]) / 2.0
        };
    }
    let mut lut = [0u8; 256];
    let mut seg = 0;
    for (x, out) in lut.iter_mut().enumerate() {
        let xf = x as f32;
        while seg < n - 2 && xf > pts[seg + 1].0 {
            seg += 1;
        }
        let (x0, y0) = pts[seg];
        let (x1, y1) = pts[seg + 1];
        let h = (x1 - x0).max(1e-3);
        let t = ((xf - x0) / h).clamp(0.0, 1.0);
        let (t2, t3) = (t * t, t * t * t);
        let y = (2.0 * t3 - 3.0 * t2 + 1.0) * y0
            + (t3 - 2.0 * t2 + t) * h * m[seg]
            + (-2.0 * t3 + 3.0 * t2) * y1
            + (t3 - t2) * h * m[seg + 1];
        *out = y.round().clamp(0.0, 255.0) as u8;
    }
    lut
}

/// Apply adjustments and per-channel LUTs (`luts` = master, r, g, b; 1024 bytes) in place.
pub fn adjust(
    px: &mut [u8],
    w: usize,
    h: usize,
    a: &Adjust,
    luts: Option<&[u8]>,
    mask: Option<&[u8]>,
) {
    let con = a.contrast / 100.0;
    let contrast = if con >= 0.0 {
        1.0 / (1.0 - con * 0.95)
    } else {
        1.0 + con
    };
    let expo = 2f32.powf(a.exposure);
    let bright = a.brightness / 100.0 * 0.35;
    let temp = a.temperature / 100.0 * 0.12;
    let tint = a.tint / 100.0 * 0.10;
    let sat = 1.0 + a.saturation / 100.0;
    let vib = a.vibrance / 100.0;
    let (lb, lw) = (
        a.levels_black / 255.0,
        (a.levels_white / 255.0).max(a.levels_black / 255.0 + 1e-3),
    );
    let gamma = if a.levels_gamma > 0.0 {
        1.0 / a.levels_gamma
    } else {
        1.0
    };
    let levels = lb != 0.0 || lw != 1.0 || gamma != 1.0;
    let (cx, cy) = (w as f32 / 2.0, h as f32 / 2.0);
    let maxd = (cx * cx + cy * cy).sqrt();
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) * 4;
            let m = mask.map_or(1.0, |m| m[y * w + x] as f32 / 255.0);
            if m <= 0.0 {
                continue;
            }
            let orig = [
                px[i] as f32 / 255.0,
                px[i + 1] as f32 / 255.0,
                px[i + 2] as f32 / 255.0,
            ];
            let mut c = orig;
            if levels {
                for v in c.iter_mut() {
                    *v = ((*v - lb) / (lw - lb)).clamp(0.0, 1.0).powf(gamma);
                }
            }
            for v in c.iter_mut() {
                *v = *v * expo + bright;
            }
            c[0] += temp + tint * 0.5;
            c[1] -= tint;
            c[2] += -temp + tint * 0.5;
            for v in c.iter_mut() {
                *v = (*v - 0.5) * contrast + 0.5;
            }
            let l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
            let mx = c[0].max(c[1]).max(c[2]);
            let mn = c[0].min(c[1]).min(c[2]);
            let vib_k = 1.0 + vib * (1.0 - (mx - mn).clamp(0.0, 1.0));
            for v in c.iter_mut() {
                *v = l + (*v - l) * sat * vib_k;
            }
            if a.hue != 0.0 {
                c = hue_rotate(c, a.hue);
            }
            if a.vignette != 0.0 {
                let dx = x as f32 - cx;
                let dy = y as f32 - cy;
                let t = ((dx * dx + dy * dy).sqrt() / maxd).powf(2.0);
                let k = 1.0 + a.vignette / 100.0 * t;
                for v in c.iter_mut() {
                    *v *= k;
                }
            }
            if a.grain > 0.0 {
                let n = noise(x as u32, y as u32, 7) * a.grain / 100.0 * 0.18;
                for v in c.iter_mut() {
                    *v += n;
                }
            }
            for ch in 0..3 {
                let mut v = (c[ch].clamp(0.0, 1.0) * 255.0).round() as usize;
                if let Some(l) = luts {
                    v = l[v] as usize; // master
                    v = l[256 * (ch + 1) + v] as usize;
                }
                px[i + ch] = (lerp(orig[ch] * 255.0, v as f32, m)).round() as u8;
            }
        }
    }
}

/// Map luminance onto a 256-entry RGB gradient (768 bytes), blended by `amount` 0..1.
pub fn gradient_map(px: &mut [u8], grad: &[u8], amount: f32, mask: Option<&[u8]>) {
    for (k, p) in px.chunks_exact_mut(4).enumerate() {
        let m = amount * mask.map_or(1.0, |m| m[k] as f32 / 255.0);
        if m <= 0.0 {
            continue;
        }
        let l =
            (0.2126 * p[0] as f32 + 0.7152 * p[1] as f32 + 0.0722 * p[2] as f32).round() as usize;
        for ch in 0..3 {
            p[ch] = lerp(p[ch] as f32, grad[l.min(255) * 3 + ch] as f32, m).round() as u8;
        }
    }
}

/// Separable box blur, `passes` times (3 ≈ Gaussian), premultiplied to avoid dark fringes.
pub fn box_blur(px: &mut [u8], w: usize, h: usize, radius: usize, passes: usize) {
    if radius == 0 || w == 0 || h == 0 {
        return;
    }
    let mut a: Vec<f32> = px
        .chunks_exact(4)
        .flat_map(|p| {
            let al = p[3] as f32 / 255.0;
            [
                p[0] as f32 * al,
                p[1] as f32 * al,
                p[2] as f32 * al,
                p[3] as f32,
            ]
        })
        .collect();
    let mut b = vec![0.0f32; a.len()];
    for _ in 0..passes {
        blur_pass(&a, &mut b, w, h, radius, true);
        blur_pass(&b, &mut a, w, h, radius, false);
    }
    for (p, q) in px.chunks_exact_mut(4).zip(a.chunks_exact(4)) {
        let al = q[3] / 255.0;
        if al > 0.0 {
            for ch in 0..3 {
                p[ch] = (q[ch] / al).round().clamp(0.0, 255.0) as u8;
            }
        }
        p[3] = q[3].round().clamp(0.0, 255.0) as u8;
    }
}

pub(crate) fn blur_pass(src: &[f32], dst: &mut [f32], w: usize, h: usize, r: usize, horiz: bool) {
    let (n, m) = if horiz { (w, h) } else { (h, w) };
    let idx = |j: usize, i: usize| {
        if horiz {
            (j * w + i) * 4
        } else {
            (i * w + j) * 4
        }
    };
    let ri = r as isize;
    let span = (2 * r + 1) as f32;
    for j in 0..m {
        let mut sum = [0.0f32; 4];
        // edge-clamped window
        for k in -ri..=ri {
            let s = idx(j, k.clamp(0, n as isize - 1) as usize);
            for c in 0..4 {
                sum[c] += src[s + c];
            }
        }
        for i in 0..n {
            let d = idx(j, i);
            for c in 0..4 {
                dst[d + c] = sum[c] / span;
            }
            let add = idx(j, (i as isize + ri + 1).min(n as isize - 1) as usize);
            let rem = idx(j, (i as isize - ri).max(0) as usize);
            for c in 0..4 {
                sum[c] += src[add + c] - src[rem + c];
            }
        }
    }
}

/// Gaussian blur approximated by three box passes, limited to the mask.
pub fn gaussian_blur(px: &mut [u8], w: usize, h: usize, sigma: f32, mask: Option<&[u8]>) {
    let r = ((sigma * (12.0f32 / 3.0 + 1.0).sqrt() - 1.0) / 2.0)
        .round()
        .max(1.0) as usize;
    let orig = mask.map(|_| px.to_vec());
    box_blur(px, w, h, r, 3);
    if let (Some(m), Some(o)) = (mask, orig) {
        blend_masked(px, &o, m);
    }
}

/// Unsharp mask: px + (px - blur(px)) * amount.
pub fn unsharp(px: &mut [u8], w: usize, h: usize, radius: f32, amount: f32, mask: Option<&[u8]>) {
    let mut soft = px.to_vec();
    box_blur(&mut soft, w, h, radius.round().max(1.0) as usize, 2);
    for (k, (p, s)) in px.chunks_exact_mut(4).zip(soft.chunks_exact(4)).enumerate() {
        let m = mask.map_or(1.0, |m| m[k] as f32 / 255.0) * amount;
        for ch in 0..3 {
            p[ch] = (p[ch] as f32 + (p[ch] as f32 - s[ch] as f32) * m)
                .round()
                .clamp(0.0, 255.0) as u8;
        }
    }
}

/// Edge-preserving skin smoothing: blur only where local contrast is low
/// (keeps eyes, hair and edges sharp), mixed by `amount`.
pub fn skin_smooth(
    px: &mut [u8],
    w: usize,
    h: usize,
    radius: usize,
    amount: f32,
    mask: Option<&[u8]>,
) {
    let mut soft = px.to_vec();
    box_blur(&mut soft, w, h, radius.max(1), 3);
    for (k, (p, s)) in px.chunks_exact_mut(4).zip(soft.chunks_exact(4)).enumerate() {
        let diff = (0..3)
            .map(|c| (p[c] as f32 - s[c] as f32).abs())
            .fold(0.0, f32::max);
        let edge = (1.0 - (diff / 40.0)).clamp(0.0, 1.0);
        let m = mask.map_or(1.0, |m| m[k] as f32 / 255.0) * amount * edge;
        for ch in 0..3 {
            p[ch] = lerp(p[ch] as f32, s[ch] as f32, m).round() as u8;
        }
    }
}

/// out = lerp(orig, out, mask)
pub fn blend_masked(out: &mut [u8], orig: &[u8], mask: &[u8]) {
    for (k, (p, o)) in out
        .chunks_exact_mut(4)
        .zip(orig.chunks_exact(4))
        .enumerate()
    {
        let m = mask[k] as f32 / 255.0;
        for ch in 0..4 {
            p[ch] = lerp(o[ch] as f32, p[ch] as f32, m).round() as u8;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identity_adjust_is_lossless() {
        let mut px: Vec<u8> = (0..64u32)
            .flat_map(|i| [(i * 4) as u8, (255 - i * 3) as u8, (i * 2) as u8, 255])
            .collect();
        let orig = px.clone();
        let a = Adjust {
            levels_white: 255.0,
            levels_gamma: 1.0,
            ..Default::default()
        };
        adjust(&mut px, 8, 8, &a, None, None);
        assert_eq!(px, orig);
    }

    #[test]
    fn identity_curve() {
        let lut = curve_lut(&[(0.0, 0.0), (255.0, 255.0)]);
        assert!(lut.iter().enumerate().all(|(i, &v)| v as usize == i));
    }

    #[test]
    fn blur_keeps_flat_color() {
        let mut px = vec![100u8; 16 * 16 * 4];
        box_blur(&mut px, 16, 16, 3, 3);
        assert!(px.iter().all(|&v| v == 100));
    }
}
