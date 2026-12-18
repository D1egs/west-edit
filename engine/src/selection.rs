//! Pixel-based selection masks (one byte per pixel, 0 = out, 255 = fully in).

use crate::filters::blur_pass;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Op {
    Replace = 0,
    Add = 1,
    Subtract = 2,
    Intersect = 3,
}

impl Op {
    pub fn from_u32(v: u32) -> Op {
        match v {
            1 => Op::Add,
            2 => Op::Subtract,
            3 => Op::Intersect,
            _ => Op::Replace,
        }
    }
}

/// Combine `new` into `cur` in place.
pub fn combine(cur: &mut [u8], new: &[u8], op: Op) {
    for (c, &n) in cur.iter_mut().zip(new) {
        *c = match op {
            Op::Replace => n,
            Op::Add => (*c).max(n),
            Op::Subtract => ((*c as u16 * (255 - n) as u16) / 255) as u8,
            Op::Intersect => ((*c as u16 * n as u16) / 255) as u8,
        };
    }
}

#[inline]
fn color_dist(px: &[u8], i: usize, seed: [f32; 4]) -> f32 {
    let mut d = 0.0f32;
    for c in 0..3 {
        d = d.max((px[i + c] as f32 - seed[c]).abs());
    }
    d.max((px[i + 3] as f32 - seed[3]).abs())
}

/// Magic wand / Color Range. `tolerance` 0..255. Contiguous uses a scanline flood fill.
pub fn magic_wand(
    px: &[u8],
    w: usize,
    h: usize,
    x: usize,
    y: usize,
    tolerance: f32,
    contiguous: bool,
    anti_alias: bool,
) -> Vec<u8> {
    let mut out = vec![0u8; w * h];
    if x >= w || y >= h {
        return out;
    }
    let si = (y * w + x) * 4;
    let seed = [
        px[si] as f32,
        px[si + 1] as f32,
        px[si + 2] as f32,
        px[si + 3] as f32,
    ];
    let inside = |i: usize| color_dist(px, i * 4, seed) <= tolerance;
    if contiguous {
        let mut stack = vec![(x, y)];
        while let Some((sx, sy)) = stack.pop() {
            let row = sy * w;
            if out[row + sx] != 0 || !inside(row + sx) {
                continue;
            }
            let mut l = sx;
            while l > 0 && out[row + l - 1] == 0 && inside(row + l - 1) {
                l -= 1;
            }
            let mut r = sx;
            while r + 1 < w && out[row + r + 1] == 0 && inside(row + r + 1) {
                r += 1;
            }
            for xx in l..=r {
                out[row + xx] = 255;
                if sy > 0 && out[row - w + xx] == 0 {
                    stack.push((xx, sy - 1));
                }
                if sy + 1 < h && out[row + w + xx] == 0 {
                    stack.push((xx, sy + 1));
                }
            }
        }
    } else {
        for i in 0..w * h {
            if inside(i) {
                out[i] = 255;
            }
        }
    }
    if anti_alias {
        smooth_edges(&mut out, w, h);
    }
    out
}

/// Quick Selection: grow from every pixel under a brush dab, accepting neighbours
/// whose colour is close to the dab's mean colour, constrained to a window around the dab.
pub fn quick_select(
    px: &[u8],
    w: usize,
    h: usize,
    cx: f32,
    cy: f32,
    radius: f32,
    tolerance: f32,
    out: &mut [u8],
) {
    let r = radius.max(1.0);
    let win = r * 4.0;
    let (x0, x1) = (
        (cx - win).max(0.0) as usize,
        ((cx + win) as usize).min(w - 1),
    );
    let (y0, y1) = (
        (cy - win).max(0.0) as usize,
        ((cy + win) as usize).min(h - 1),
    );
    let mut mean = [0.0f32; 4];
    let mut n = 0.0;
    let mut stack = Vec::new();
    let (bx0, bx1) = ((cx - r).max(0.0) as usize, ((cx + r) as usize).min(w - 1));
    let (by0, by1) = ((cy - r).max(0.0) as usize, ((cy + r) as usize).min(h - 1));
    for y in by0..=by1 {
        for x in bx0..=bx1 {
            if (x as f32 - cx).hypot(y as f32 - cy) <= r {
                let i = (y * w + x) * 4;
                for c in 0..4 {
                    mean[c] += px[i + c] as f32;
                }
                n += 1.0;
                stack.push((x, y));
            }
        }
    }
    if n == 0.0 {
        return;
    }
    for v in mean.iter_mut() {
        *v /= n;
    }
    let mut seen = vec![false; (x1 - x0 + 1) * (y1 - y0 + 1)];
    let sw = x1 - x0 + 1;
    while let Some((x, y)) = stack.pop() {
        let k = (y - y0) * sw + (x - x0);
        if seen[k] {
            continue;
        }
        seen[k] = true;
        let i = y * w + x;
        let under_brush = (x as f32 - cx).hypot(y as f32 - cy) <= r;
        if !under_brush && color_dist(px, i * 4, mean) > tolerance {
            continue;
        }
        out[i] = 255;
        if x > x0 {
            stack.push((x - 1, y));
        }
        if x < x1 {
            stack.push((x + 1, y));
        }
        if y > y0 {
            stack.push((x, y - 1));
        }
        if y < y1 {
            stack.push((x, y + 1));
        }
    }
}

/// Rasterise a closed polygon (even-odd) with 4×4 supersampled anti-aliasing.
pub fn polygon(points: &[f32], w: usize, h: usize, anti_alias: bool) -> Vec<u8> {
    let mut out = vec![0u8; w * h];
    let n = points.len() / 2;
    if n < 3 {
        return out;
    }
    let ss = if anti_alias { 4 } else { 1 };
    let step = 1.0 / ss as f32;
    let (mut miny, mut maxy) = (f32::MAX, f32::MIN);
    for k in 0..n {
        miny = miny.min(points[k * 2 + 1]);
        maxy = maxy.max(points[k * 2 + 1]);
    }
    let y_start = miny.floor().max(0.0) as usize;
    let y_end = (maxy.ceil() as usize).min(h);
    let mut acc = vec![0u16; w];
    let mut xs: Vec<f32> = Vec::new();
    for y in y_start..y_end {
        acc.iter_mut().for_each(|v| *v = 0);
        for sy in 0..ss {
            let fy = y as f32 + (sy as f32 + 0.5) * step;
            xs.clear();
            for k in 0..n {
                let (ax, ay) = (points[k * 2], points[k * 2 + 1]);
                let j = (k + 1) % n;
                let (bx, by) = (points[j * 2], points[j * 2 + 1]);
                if (ay <= fy && by > fy) || (by <= fy && ay > fy) {
                    xs.push(ax + (fy - ay) / (by - ay) * (bx - ax));
                }
            }
            xs.sort_by(|a, b| a.partial_cmp(b).unwrap());
            for pair in xs.chunks_exact(2) {
                for sx in 0..ss {
                    let off = (sx as f32 + 0.5) * step;
                    let a = ((pair[0] - off).ceil().max(0.0)) as usize;
                    let b = (((pair[1] - off).ceil()).max(0.0) as usize).min(w);
                    for v in acc.iter_mut().take(b).skip(a) {
                        *v += 1;
                    }
                }
            }
        }
        let full = (ss * ss) as u16;
        for x in 0..w {
            out[y * w + x] = ((acc[x].min(full) as u32 * 255) / full as u32) as u8;
        }
    }
    out
}

/// Ellipse inscribed in the rect, anti-aliased by edge distance.
pub fn ellipse(x: f32, y: f32, rw: f32, rh: f32, w: usize, h: usize) -> Vec<u8> {
    let mut out = vec![0u8; w * h];
    let (cx, cy, a, b) = (
        x + rw / 2.0,
        y + rh / 2.0,
        (rw / 2.0).max(0.5),
        (rh / 2.0).max(0.5),
    );
    let y0 = y.floor().max(0.0) as usize;
    let y1 = ((y + rh).ceil() as usize).min(h);
    let x0 = x.floor().max(0.0) as usize;
    let x1 = ((x + rw).ceil() as usize).min(w);
    for py in y0..y1 {
        for px in x0..x1 {
            let dx = (px as f32 + 0.5 - cx) / a;
            let dy = (py as f32 + 0.5 - cy) / b;
            let d = (dx * dx + dy * dy).sqrt();
            // signed distance in pixels (approx.)
            let edge = (1.0 - d) * a.min(b);
            out[py * w + px] = ((edge + 0.5).clamp(0.0, 1.0) * 255.0) as u8;
        }
    }
    out
}

/// Feather: Gaussian-like blur of the mask (3 box passes).
pub fn feather(mask: &mut [u8], w: usize, h: usize, radius: f32) {
    if radius < 0.5 {
        return;
    }
    let r = ((radius / 1.7).round() as usize).max(1);
    let mut a: Vec<f32> = mask
        .iter()
        .flat_map(|&m| [m as f32, 0.0, 0.0, 0.0])
        .collect();
    let mut b = vec![0.0f32; a.len()];
    for _ in 0..3 {
        blur_pass(&a, &mut b, w, h, r, true);
        blur_pass(&b, &mut a, w, h, r, false);
    }
    for (m, v) in mask.iter_mut().zip(a.chunks_exact(4)) {
        *m = v[0].round().clamp(0.0, 255.0) as u8;
    }
}

/// Expand (positive) or contract (negative) by `amount` pixels using a separable
/// max/min filter (square structuring element, repeated in 1px steps for a rounder shape).
pub fn grow(mask: &mut [u8], w: usize, h: usize, amount: i32) {
    let dilate = amount > 0;
    let steps = amount.unsigned_abs() as usize;
    let mut tmp = mask.to_vec();
    for s in 0..steps {
        // alternate cross / square steps → octagonal growth, close to a disc
        let diag = s % 2 == 1;
        tmp.copy_from_slice(mask);
        for y in 0..h {
            for x in 0..w {
                let mut v = tmp[y * w + x];
                let mut take = |xx: isize, yy: isize| {
                    if xx < 0 || yy < 0 || xx >= w as isize || yy >= h as isize {
                        if !dilate {
                            v = 0;
                        }
                        return;
                    }
                    let n = tmp[yy as usize * w + xx as usize];
                    v = if dilate { v.max(n) } else { v.min(n) };
                };
                let (xi, yi) = (x as isize, y as isize);
                take(xi - 1, yi);
                take(xi + 1, yi);
                take(xi, yi - 1);
                take(xi, yi + 1);
                if diag {
                    take(xi - 1, yi - 1);
                    take(xi + 1, yi - 1);
                    take(xi - 1, yi + 1);
                    take(xi + 1, yi + 1);
                }
                mask[y * w + x] = v;
            }
        }
    }
}

/// Smooth: blur then re-threshold with a soft ramp — rounds jagged corners.
pub fn smooth(mask: &mut [u8], w: usize, h: usize, radius: f32) {
    feather(mask, w, h, radius);
    for m in mask.iter_mut() {
        let t = (*m as f32 - 96.0) / 64.0;
        *m = (t.clamp(0.0, 1.0) * 255.0) as u8;
    }
}

/// 1px anti-aliasing of a hard mask (3x3 average on edge pixels only).
pub fn smooth_edges(mask: &mut [u8], w: usize, h: usize) {
    let src = mask.to_vec();
    for y in 1..h.saturating_sub(1) {
        for x in 1..w.saturating_sub(1) {
            let i = y * w + x;
            let c = src[i];
            if src[i - 1] == c && src[i + 1] == c && src[i - w] == c && src[i + w] == c {
                continue;
            }
            let mut s = 0u32;
            for dy in 0..3 {
                for dx in 0..3 {
                    s += src[(y + dy - 1) * w + x + dx - 1] as u32;
                }
            }
            mask[i] = ((s / 9) as u8).max(c / 2);
        }
    }
}

pub fn invert(mask: &mut [u8]) {
    mask.iter_mut().for_each(|m| *m = 255 - *m);
}

/// Bounding box of non-zero mask pixels: [x, y, w, h] or all zeros if empty.
pub fn bounds(mask: &[u8], w: usize, h: usize) -> [u32; 4] {
    let (mut x0, mut y0, mut x1, mut y1) = (w, h, 0, 0);
    for y in 0..h {
        for x in 0..w {
            if mask[y * w + x] > 0 {
                x0 = x0.min(x);
                x1 = x1.max(x);
                y0 = y0.min(y);
                y1 = y1.max(y);
            }
        }
    }
    if x1 < x0 {
        [0; 4]
    } else {
        [
            x0 as u32,
            y0 as u32,
            (x1 - x0 + 1) as u32,
            (y1 - y0 + 1) as u32,
        ]
    }
}

/// Magnetic lasso helper: snap a point to the strongest luminance edge within `radius`.
pub fn snap_to_edge(px: &[u8], w: usize, h: usize, x: f32, y: f32, radius: i32) -> (f32, f32) {
    let lum = |xx: usize, yy: usize| {
        let i = (yy * w + xx) * 4;
        0.299 * px[i] as f32 + 0.587 * px[i + 1] as f32 + 0.114 * px[i + 2] as f32
    };
    let (mut best, mut bx, mut by) = (-1.0f32, x, y);
    for dy in -radius..=radius {
        for dx in -radius..=radius {
            let xx = x as i32 + dx;
            let yy = y as i32 + dy;
            if xx < 1 || yy < 1 || xx >= w as i32 - 1 || yy >= h as i32 - 1 {
                continue;
            }
            let (xu, yu) = (xx as usize, yy as usize);
            let gx = lum(xu + 1, yu) - lum(xu - 1, yu);
            let gy = lum(xu, yu + 1) - lum(xu, yu - 1);
            // prefer strong gradients, mildly penalise distance
            let score = (gx * gx + gy * gy).sqrt() - ((dx * dx + dy * dy) as f32).sqrt() * 2.0;
            if score > best {
                best = score;
                bx = xx as f32;
                by = yy as f32;
            }
        }
    }
    (bx, by)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wand_contiguous_vs_global() {
        // two red squares separated by blue
        let (w, h) = (20, 10);
        let mut px = vec![0u8; w * h * 4];
        for y in 0..h {
            for x in 0..w {
                let red = !(5..15).contains(&x);
                let i = (y * w + x) * 4;
                px[i..i + 4].copy_from_slice(if red {
                    &[255, 0, 0, 255]
                } else {
                    &[0, 0, 255, 255]
                });
            }
        }
        let c = magic_wand(&px, w, h, 1, 1, 10.0, true, false);
        assert_eq!(c.iter().filter(|&&v| v == 255).count(), 50);
        let g = magic_wand(&px, w, h, 1, 1, 10.0, false, false);
        assert_eq!(g.iter().filter(|&&v| v == 255).count(), 100);
    }

    #[test]
    fn polygon_square_area() {
        let m = polygon(&[2.0, 2.0, 12.0, 2.0, 12.0, 12.0, 2.0, 12.0], 16, 16, true);
        let area: u32 = m.iter().map(|&v| v as u32).sum::<u32>() / 255;
        assert!((area as i32 - 100).abs() <= 2, "area {area}");
    }

    #[test]
    fn grow_and_shrink() {
        let mut m = polygon(&[5.0, 5.0, 15.0, 5.0, 15.0, 15.0, 5.0, 15.0], 20, 20, false);
        grow(&mut m, 20, 20, 2);
        assert_eq!(bounds(&m, 20, 20), [3, 3, 14, 14]);
        grow(&mut m, 20, 20, -2);
        assert_eq!(bounds(&m, 20, 20), [5, 5, 10, 10]);
    }

    #[test]
    fn combine_ops() {
        let mut a = vec![255u8, 255, 0, 0];
        combine(&mut a, &[255, 0, 255, 0], Op::Intersect);
        assert_eq!(a, vec![255, 0, 0, 0]);
        let mut b = vec![255u8, 255, 0, 0];
        combine(&mut b, &[255, 0, 255, 0], Op::Subtract);
        assert_eq!(b, vec![0, 255, 0, 0]);
    }
}
