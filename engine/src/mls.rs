//! Moving-least-squares image deformation (Schaefer, McPhail & Warren 2006),
//! similarity variant. Control points move from `p` (where features are) to
//! `q` (where they should go); every pixel follows the locally best rotation
//! plus uniform scale, so shapes bend smoothly instead of bulging like radial
//! warps. Mapped on a coarse grid and interpolated, which keeps it real-time.

const GRID: usize = 6;

/// Where output pixel `v` samples from: MLS map from the destination points
/// back to the source points (backward mapping, so there are no holes).
fn map(v: (f32, f32), from: &[(f32, f32)], to: &[(f32, f32)]) -> (f32, f32) {
    let (mut sw, mut fx, mut fy, mut tx, mut ty) = (0.0f32, 0.0, 0.0, 0.0, 0.0);
    let mut ws = [0.0f32; 128];
    for (i, (f, t)) in from.iter().zip(to).enumerate() {
        let d2 = (f.0 - v.0).powi(2) + (f.1 - v.1).powi(2);
        if d2 < 1e-6 {
            return *t;
        }
        let w = 1.0 / (d2 * d2); // alpha = 2: local influence
        ws[i] = w;
        sw += w;
        fx += w * f.0;
        fy += w * f.1;
        tx += w * t.0;
        ty += w * t.1;
    }
    let (fx, fy, tx, ty) = (fx / sw, fy / sw, tx / sw, ty / sw);
    let (mut mu, mut a, mut b) = (0.0f32, 0.0f32, 0.0f32);
    for (i, (f, t)) in from.iter().zip(to).enumerate() {
        let (hx, hy, px, py) = (f.0 - fx, f.1 - fy, t.0 - tx, t.1 - ty);
        mu += ws[i] * (hx * hx + hy * hy);
        a += ws[i] * (hx * px + hy * py);
        b += ws[i] * (hx * py - hy * px);
    }
    if mu < 1e-12 {
        return (v.0 - fx + tx, v.1 - fy + ty);
    }
    let (dx, dy) = (v.0 - fx, v.1 - fy);
    ((dx * a - dy * b) / mu + tx, (dx * b + dy * a) / mu + ty)
}

fn sample(src: &[u8], w: usize, h: usize, x: f32, y: f32) -> [u8; 4] {
    let x = x.clamp(0.0, (w - 1) as f32);
    let y = y.clamp(0.0, (h - 1) as f32);
    let (x0, y0) = (x as usize, y as usize);
    let (x1, y1) = ((x0 + 1).min(w - 1), (y0 + 1).min(h - 1));
    let (ax, ay) = (x - x0 as f32, y - y0 as f32);
    let mut o = [0u8; 4];
    for (c, oc) in o.iter_mut().enumerate() {
        let g = |xx: usize, yy: usize| src[(yy * w + xx) * 4 + c] as f32;
        let top = g(x0, y0) + (g(x1, y0) - g(x0, y0)) * ax;
        let bot = g(x0, y1) + (g(x1, y1) - g(x0, y1)) * ax;
        *oc = (top + (bot - top) * ay + 0.5) as u8;
    }
    o
}

/// `pts` holds n entries of (px, py, qx, qy). At most 128 points.
/// Only pixels inside the bounding box of moved points, grown by `reach`, are recomputed.
pub fn warp(src: &[u8], dst: &mut [u8], w: usize, h: usize, pts: &[f32], reach: f32) {
    dst.copy_from_slice(src);
    let n = (pts.len() / 4).min(128);
    if n == 0 || w < 2 || h < 2 {
        return;
    }
    let p: Vec<(f32, f32)> = (0..n).map(|i| (pts[i * 4], pts[i * 4 + 1])).collect();
    let q: Vec<(f32, f32)> = (0..n).map(|i| (pts[i * 4 + 2], pts[i * 4 + 3])).collect();
    let moved: Vec<usize> = (0..n)
        .filter(|&i| (p[i].0 - q[i].0).abs() + (p[i].1 - q[i].1).abs() > 0.01)
        .collect();
    if moved.is_empty() {
        return;
    }
    let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
    for &i in &moved {
        for pt in [p[i], q[i]] {
            x0 = x0.min(pt.0);
            y0 = y0.min(pt.1);
            x1 = x1.max(pt.0);
            y1 = y1.max(pt.1);
        }
    }
    let bx0 = ((x0 - reach).max(0.0) as usize / GRID) * GRID;
    let by0 = ((y0 - reach).max(0.0) as usize / GRID) * GRID;
    let bx1 = ((x1 + reach).min((w - 1) as f32)) as usize;
    let by1 = ((y1 + reach).min((h - 1) as f32)) as usize;
    let gw = (bx1 - bx0) / GRID + 2;
    let gh = (by1 - by0) / GRID + 2;
    let mut grid = vec![(0.0f32, 0.0f32); gw * gh];
    for gy in 0..gh {
        for gx in 0..gw {
            let v = ((bx0 + gx * GRID) as f32, (by0 + gy * GRID) as f32);
            grid[gy * gw + gx] = map(v, &q, &p);
        }
    }
    for y in by0..=by1 {
        let gy = (y - by0) / GRID;
        let fy = ((y - by0) % GRID) as f32 / GRID as f32;
        for x in bx0..=bx1 {
            let gx = (x - bx0) / GRID;
            let fx = ((x - bx0) % GRID) as f32 / GRID as f32;
            let g = |a: usize, b: usize| grid[(gy + b).min(gh - 1) * gw + (gx + a).min(gw - 1)];
            let (a, b, c, d) = (g(0, 0), g(1, 0), g(0, 1), g(1, 1));
            let sx = (a.0 + (b.0 - a.0) * fx) * (1.0 - fy) + (c.0 + (d.0 - c.0) * fx) * fy;
            let sy = (a.1 + (b.1 - a.1) * fx) * (1.0 - fy) + (c.1 + (d.1 - c.1) * fx) * fy;
            let o = (y * w + x) * 4;
            dst[o..o + 4].copy_from_slice(&sample(src, w, h, sx, sy));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn img(w: usize, h: usize) -> Vec<u8> {
        (0..w * h * 4).map(|i| ((i * 37) % 251) as u8).collect()
    }

    #[test]
    fn unmoved_points_leave_image_unchanged() {
        let (w, h) = (40, 30);
        let src = img(w, h);
        let mut dst = vec![0; src.len()];
        warp(
            &src,
            &mut dst,
            w,
            h,
            &[5.0, 5.0, 5.0, 5.0, 30.0, 20.0, 30.0, 20.0],
            50.0,
        );
        assert_eq!(src, dst);
    }

    #[test]
    fn control_points_map_exactly() {
        let from = [(10.0, 10.0), (30.0, 10.0), (20.0, 30.0)];
        let to = [(12.0, 9.0), (33.0, 12.0), (20.0, 35.0)];
        for (f, t) in from.iter().zip(&to) {
            assert_eq!(map(*f, &from, &to), *t);
        }
    }

    #[test]
    fn pure_translation_is_reproduced() {
        let from = [(0.0, 0.0), (10.0, 0.0), (0.0, 10.0)];
        let to: Vec<(f32, f32)> = from.iter().map(|p| (p.0 + 3.0, p.1 - 2.0)).collect();
        let m = map((4.0, 6.0), &from, &to);
        assert!((m.0 - 7.0).abs() < 1e-3 && (m.1 - 4.0).abs() < 1e-3);
    }

    #[test]
    fn far_pixels_outside_reach_stay_put() {
        let (w, h) = (100, 100);
        let src = img(w, h);
        let mut dst = vec![0; src.len()];
        warp(&src, &mut dst, w, h, &[80.0, 80.0, 84.0, 80.0], 10.0);
        assert_eq!(src[..4 * w * 50], dst[..4 * w * 50]);
    }
}
