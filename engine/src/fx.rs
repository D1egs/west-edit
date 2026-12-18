//! Creative filters (the GIMP-style set). Each one reads a copy of the source and
//! writes `px`; a selection mask blends the result back over the original.

use crate::filters::box_blur;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Fx {
    MotionBlur = 0,
    Emboss = 1,
    Edges = 2,
    Posterize = 3,
    Threshold = 4,
    Pixelate = 5,
    OilPaint = 6,
    Halftone = 7,
    Glow = 8,
    Chromatic = 9,
    Wave = 10,
    Ripple = 11,
    Twirl = 12,
    Noise = 13,
    Invert = 14,
    Solarize = 15,
    Sepia = 16,
    Pinch = 17,
}

impl Fx {
    pub fn from_u32(v: u32) -> Option<Fx> {
        use Fx::*;
        Some(match v {
            0 => MotionBlur,
            1 => Emboss,
            2 => Edges,
            3 => Posterize,
            4 => Threshold,
            5 => Pixelate,
            6 => OilPaint,
            7 => Halftone,
            8 => Glow,
            9 => Chromatic,
            10 => Wave,
            11 => Ripple,
            12 => Twirl,
            13 => Noise,
            14 => Invert,
            15 => Solarize,
            16 => Sepia,
            17 => Pinch,
            _ => return None,
        })
    }
}

#[inline]
fn lum(p: &[u8]) -> f32 {
    0.299 * p[0] as f32 + 0.587 * p[1] as f32 + 0.114 * p[2] as f32
}

/// Bilinear sample with edge clamping.
fn sample(src: &[u8], w: usize, h: usize, x: f32, y: f32, out: &mut [u8]) {
    let x = x.clamp(0.0, (w - 1) as f32);
    let y = y.clamp(0.0, (h - 1) as f32);
    let (x0, y0) = (x as usize, y as usize);
    let (x1, y1) = ((x0 + 1).min(w - 1), (y0 + 1).min(h - 1));
    let (fx, fy) = (x - x0 as f32, y - y0 as f32);
    for c in 0..4 {
        let a = src[(y0 * w + x0) * 4 + c] as f32;
        let b = src[(y0 * w + x1) * 4 + c] as f32;
        let d = src[(y1 * w + x0) * 4 + c] as f32;
        let e = src[(y1 * w + x1) * 4 + c] as f32;
        let top = a + (b - a) * fx;
        let bot = d + (e - d) * fx;
        out[c] = (top + (bot - top) * fy).round() as u8;
    }
}

/// Map every output pixel to a source position (distortions).
fn remap(src: &[u8], px: &mut [u8], w: usize, h: usize, f: impl Fn(f32, f32) -> (f32, f32)) {
    for y in 0..h {
        for x in 0..w {
            let (sx, sy) = f(x as f32, y as f32);
            let i = (y * w + x) * 4;
            sample(src, w, h, sx, sy, &mut px[i..i + 4]);
        }
    }
}

/// Small deterministic hash for noise, so previews are stable.
#[inline]
fn hash(n: u32) -> f32 {
    let mut x = n.wrapping_mul(0x9E37_79B9);
    x ^= x >> 16;
    x = x.wrapping_mul(0x85EB_CA6B);
    x ^= x >> 13;
    (x & 0xFFFF) as f32 / 65535.0
}

/// Apply filter `kind` with parameters `a`, `b`, `c` (meaning depends on the filter).
pub fn apply(
    px: &mut [u8],
    w: usize,
    h: usize,
    kind: Fx,
    a: f32,
    b: f32,
    c: f32,
    mask: Option<&[u8]>,
) {
    if w == 0 || h == 0 {
        return;
    }
    let src = px.to_vec();
    let (cx, cy) = (w as f32 / 2.0, h as f32 / 2.0);
    match kind {
        Fx::MotionBlur => {
            // a = angle in degrees, b = distance in pixels
            let (s, co) = a.to_radians().sin_cos();
            let n = (b.max(1.0) as usize).min(400);
            let mut acc;
            let mut tmp = [0u8; 4];
            for y in 0..h {
                for x in 0..w {
                    acc = [0.0; 4];
                    for k in 0..=n {
                        let t = k as f32 - n as f32 / 2.0;
                        sample(&src, w, h, x as f32 + co * t, y as f32 + s * t, &mut tmp);
                        for i in 0..4 {
                            acc[i] += tmp[i] as f32;
                        }
                    }
                    let i = (y * w + x) * 4;
                    for j in 0..4 {
                        px[i + j] = (acc[j] / (n + 1) as f32).round() as u8;
                    }
                }
            }
        }
        Fx::Emboss | Fx::Edges => {
            let (s, co) = a.to_radians().sin_cos();
            let strength = if kind == Fx::Emboss {
                b.max(0.1)
            } else {
                a.max(0.1)
            };
            for y in 0..h {
                for x in 0..w {
                    let g = |dx: isize, dy: isize| {
                        let xx = (x as isize + dx).clamp(0, w as isize - 1) as usize;
                        let yy = (y as isize + dy).clamp(0, h as isize - 1) as usize;
                        lum(&src[(yy * w + xx) * 4..])
                    };
                    let gx = (g(1, -1) + 2.0 * g(1, 0) + g(1, 1))
                        - (g(-1, -1) + 2.0 * g(-1, 0) + g(-1, 1));
                    let gy = (g(-1, 1) + 2.0 * g(0, 1) + g(1, 1))
                        - (g(-1, -1) + 2.0 * g(0, -1) + g(1, -1));
                    let i = (y * w + x) * 4;
                    if kind == Fx::Emboss {
                        let v =
                            (128.0 + (gx * co + gy * s) * strength * 0.25).clamp(0.0, 255.0) as u8;
                        px[i] = v;
                        px[i + 1] = v;
                        px[i + 2] = v;
                    } else {
                        let v =
                            ((gx * gx + gy * gy).sqrt() * strength * 0.25).clamp(0.0, 255.0) as u8;
                        px[i] = v;
                        px[i + 1] = v;
                        px[i + 2] = v;
                    }
                }
            }
        }
        Fx::Posterize => {
            let lv = a.clamp(2.0, 64.0);
            let step = 255.0 / (lv - 1.0);
            for p in px.chunks_exact_mut(4) {
                for v in p.iter_mut().take(3) {
                    *v = ((*v as f32 / step).round() * step).clamp(0.0, 255.0) as u8;
                }
            }
        }
        Fx::Threshold => {
            for p in px.chunks_exact_mut(4) {
                let v = if lum(p) >= a { 255 } else { 0 };
                p[0] = v;
                p[1] = v;
                p[2] = v;
            }
        }
        Fx::Pixelate => {
            let s = (a.max(2.0) as usize).min(w.max(h));
            for by in (0..h).step_by(s) {
                for bx in (0..w).step_by(s) {
                    let mut acc = [0u32; 4];
                    let mut n = 0u32;
                    for y in by..(by + s).min(h) {
                        for x in bx..(bx + s).min(w) {
                            let i = (y * w + x) * 4;
                            for c in 0..4 {
                                acc[c] += src[i + c] as u32;
                            }
                            n += 1;
                        }
                    }
                    for y in by..(by + s).min(h) {
                        for x in bx..(bx + s).min(w) {
                            let i = (y * w + x) * 4;
                            for c in 0..4 {
                                px[i + c] = (acc[c] / n) as u8;
                            }
                        }
                    }
                }
            }
        }
        Fx::OilPaint => {
            // a = radius, b = intensity levels: pick the most common brightness bucket's mean colour
            let r = (a.max(1.0) as isize).min(12);
            let lv = b.clamp(4.0, 64.0) as usize;
            let mut cnt = vec![0u32; lv];
            let mut sum = vec![[0u32; 3]; lv];
            for y in 0..h as isize {
                for x in 0..w as isize {
                    cnt.iter_mut().for_each(|v| *v = 0);
                    sum.iter_mut().for_each(|v| *v = [0; 3]);
                    for dy in -r..=r {
                        let yy = (y + dy).clamp(0, h as isize - 1) as usize;
                        for dx in -r..=r {
                            let xx = (x + dx).clamp(0, w as isize - 1) as usize;
                            let i = (yy * w + xx) * 4;
                            let k = ((lum(&src[i..]) / 256.0) * lv as f32) as usize;
                            cnt[k] += 1;
                            for c in 0..3 {
                                sum[k][c] += src[i + c] as u32;
                            }
                        }
                    }
                    let (k, n) = cnt
                        .iter()
                        .enumerate()
                        .max_by_key(|(_, v)| **v)
                        .map(|(k, v)| (k, *v))
                        .unwrap();
                    let i = (y as usize * w + x as usize) * 4;
                    for c in 0..3 {
                        px[i + c] = (sum[k][c] / n.max(1)) as u8;
                    }
                }
            }
        }
        Fx::Halftone => {
            // a = cell size, b = screen angle (degrees): dots sized by darkness, ink on paper
            let cell = a.max(3.0);
            let (s, co) = b.to_radians().sin_cos();
            for y in 0..h {
                for x in 0..w {
                    let (u, v) = (
                        x as f32 * co + y as f32 * s,
                        -(x as f32) * s + y as f32 * co,
                    );
                    let (gu, gv) = (
                        (u / cell).floor() * cell + cell / 2.0,
                        (v / cell).floor() * cell + cell / 2.0,
                    );
                    let (sx, sy) = (gu * co - gv * s, gu * s + gv * co);
                    let mut t = [0u8; 4];
                    sample(&src, w, h, sx, sy, &mut t);
                    let dark = 1.0 - lum(&t) / 255.0;
                    let rad = dark.sqrt() * cell * 0.62;
                    let d = ((u - gu).powi(2) + (v - gv).powi(2)).sqrt();
                    let ink = (rad - d + 0.5).clamp(0.0, 1.0);
                    let i = (y * w + x) * 4;
                    for ch in 0..3 {
                        px[i + ch] = (255.0 * (1.0 - ink) + t[ch] as f32 * 0.15 * ink) as u8;
                    }
                }
            }
        }
        Fx::Glow => {
            // a = radius, b = strength: blurred highlights screened over the image
            let mut hi = src.clone();
            for p in hi.chunks_exact_mut(4) {
                let l = lum(p);
                let k = ((l - 140.0) / 115.0).clamp(0.0, 1.0);
                for v in p.iter_mut().take(3) {
                    *v = (*v as f32 * k) as u8;
                }
            }
            box_blur(&mut hi, w, h, a.max(1.0) as usize, 3);
            let st = b.clamp(0.0, 3.0);
            for (p, g) in px.chunks_exact_mut(4).zip(hi.chunks_exact(4)) {
                for c in 0..3 {
                    let (x, y) = (p[c] as f32 / 255.0, (g[c] as f32 / 255.0 * st).min(1.0));
                    p[c] = ((1.0 - (1.0 - x) * (1.0 - y)) * 255.0) as u8;
                }
            }
        }
        Fx::Chromatic => {
            // a = shift in pixels, radial from the centre
            let k = a / cx.max(cy).max(1.0);
            let mut t = [0u8; 4];
            for y in 0..h {
                for x in 0..w {
                    let (dx, dy) = (x as f32 - cx, y as f32 - cy);
                    let i = (y * w + x) * 4;
                    sample(&src, w, h, cx + dx * (1.0 + k), cy + dy * (1.0 + k), &mut t);
                    px[i] = t[0];
                    sample(&src, w, h, cx + dx * (1.0 - k), cy + dy * (1.0 - k), &mut t);
                    px[i + 2] = t[2];
                }
            }
        }
        Fx::Wave => {
            let (amp, len) = (a, b.max(2.0));
            let tau = std::f32::consts::TAU;
            remap(&src, px, w, h, |x, y| {
                (
                    x + amp * (tau * y / len).sin(),
                    y + amp * (tau * x / len).sin(),
                )
            });
        }
        Fx::Ripple => {
            let (amp, len) = (a, b.max(2.0));
            let tau = std::f32::consts::TAU;
            remap(&src, px, w, h, |x, y| {
                let (dx, dy) = (x - cx, y - cy);
                let d = (dx * dx + dy * dy).sqrt().max(1e-3);
                let o = amp * (tau * d / len).sin();
                (x + dx / d * o, y + dy / d * o)
            });
        }
        Fx::Twirl | Fx::Pinch => {
            let rad = cx.min(cy) * b.clamp(0.05, 1.5);
            let ang = a.to_radians();
            remap(&src, px, w, h, |x, y| {
                let (dx, dy) = (x - cx, y - cy);
                let d = (dx * dx + dy * dy).sqrt();
                if d >= rad {
                    return (x, y);
                }
                let t = 1.0 - d / rad;
                if kind == Fx::Twirl {
                    let th = ang * t * t;
                    let (s, co) = th.sin_cos();
                    (cx + dx * co - dy * s, cy + dx * s + dy * co)
                } else {
                    // c = amount, -1 bulge … +1 pinch
                    let k = (1.0 + c.clamp(-1.0, 1.0) * t * t).max(0.05);
                    (cx + dx * k, cy + dy * k)
                }
            });
        }
        Fx::Noise => {
            let amt = a.clamp(0.0, 255.0);
            let mono = b > 0.5;
            for (n, p) in px.chunks_exact_mut(4).enumerate() {
                let base = hash(n as u32 * 3 + c as u32);
                for ch in 0..3 {
                    let r = if mono {
                        base
                    } else {
                        hash(n as u32 * 3 + ch as u32 + 1 + c as u32)
                    };
                    p[ch] = (p[ch] as f32 + (r - 0.5) * 2.0 * amt).clamp(0.0, 255.0) as u8;
                }
            }
        }
        Fx::Invert => {
            for p in px.chunks_exact_mut(4) {
                for v in p.iter_mut().take(3) {
                    *v = 255 - *v;
                }
            }
        }
        Fx::Solarize => {
            for p in px.chunks_exact_mut(4) {
                for v in p.iter_mut().take(3) {
                    if *v as f32 > a {
                        *v = 255 - *v;
                    }
                }
            }
        }
        Fx::Sepia => {
            let k = a.clamp(0.0, 1.0);
            for p in px.chunks_exact_mut(4) {
                let (r, g, bl) = (p[0] as f32, p[1] as f32, p[2] as f32);
                let sr = (0.393 * r + 0.769 * g + 0.189 * bl).min(255.0);
                let sg = (0.349 * r + 0.686 * g + 0.168 * bl).min(255.0);
                let sb = (0.272 * r + 0.534 * g + 0.131 * bl).min(255.0);
                p[0] = (r + (sr - r) * k) as u8;
                p[1] = (g + (sg - g) * k) as u8;
                p[2] = (bl + (sb - bl) * k) as u8;
            }
        }
    }
    if let Some(m) = mask {
        for (i, &mv) in m.iter().enumerate().take(w * h) {
            let t = mv as u32;
            for c in 0..4 {
                let j = i * 4 + c;
                px[j] = ((px[j] as u32 * t + src[j] as u32 * (255 - t)) / 255) as u8;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn img(w: usize, h: usize) -> Vec<u8> {
        (0..w * h)
            .flat_map(|i| {
                [
                    (i * 7 % 256) as u8,
                    (i * 13 % 256) as u8,
                    (i * 29 % 256) as u8,
                    255,
                ]
            })
            .collect()
    }

    #[test]
    fn every_filter_runs_and_keeps_alpha() {
        for k in 0..=17 {
            let mut p = img(24, 16);
            apply(
                &mut p,
                24,
                16,
                Fx::from_u32(k).unwrap(),
                4.0,
                8.0,
                0.5,
                None,
            );
            assert!(
                p.chunks_exact(4).all(|q| q[3] == 255),
                "filter {k} changed alpha"
            );
        }
    }

    #[test]
    fn invert_twice_is_identity_and_mask_limits_effect() {
        let orig = img(8, 8);
        let mut p = orig.clone();
        apply(&mut p, 8, 8, Fx::Invert, 0.0, 0.0, 0.0, None);
        apply(&mut p, 8, 8, Fx::Invert, 0.0, 0.0, 0.0, None);
        assert_eq!(p, orig);
        let mask = vec![0u8; 64];
        apply(&mut p, 8, 8, Fx::Invert, 0.0, 0.0, 0.0, Some(&mask));
        assert_eq!(p, orig);
    }

    #[test]
    fn threshold_is_binary_and_posterize_quantizes() {
        let mut p = img(10, 10);
        apply(&mut p, 10, 10, Fx::Threshold, 128.0, 0.0, 0.0, None);
        assert!(p.chunks_exact(4).all(|q| q[0] == 0 || q[0] == 255));
        let mut p = img(10, 10);
        apply(&mut p, 10, 10, Fx::Posterize, 2.0, 0.0, 0.0, None);
        assert!(p
            .chunks_exact(4)
            .all(|q| q[..3].iter().all(|&v| v == 0 || v == 255)));
    }
}
