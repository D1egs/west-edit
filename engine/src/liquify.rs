//! Liquify by inverse-mapped displacement. Output pixel p samples the untouched
//! source at p + D(p) (premultiplied bilinear). Brushes edit D, so warps never
//! accumulate resampling blur and Reconstruct relaxes D back to zero.

use crate::falloff;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Mode {
    Push = 0,
    Pull = 1,
    Bloat = 2,
    Pinch = 3,
    TwirlCw = 4,
    TwirlCcw = 5,
    Reconstruct = 6,
    Smooth = 7,
}

impl Mode {
    pub fn from_u32(v: u32) -> Mode {
        match v {
            1 => Mode::Pull,
            2 => Mode::Bloat,
            3 => Mode::Pinch,
            4 => Mode::TwirlCw,
            5 => Mode::TwirlCcw,
            6 => Mode::Reconstruct,
            7 => Mode::Smooth,
            _ => Mode::Push,
        }
    }
}

pub struct Liquify {
    pub w: usize,
    pub h: usize,
    src: Vec<u8>,
    field: Vec<f32>,
    /// Scratch output for the last dab's bounding box (bw*bh*4).
    pub region: Vec<u8>,
    /// Last dab bbox: x0, y0, width, height.
    pub bbox: [u32; 4],
    scratch: Vec<f32>,
}

impl Liquify {
    pub fn new(src: &[u8], w: usize, h: usize) -> Self {
        Liquify {
            w,
            h,
            src: src.to_vec(),
            field: vec![0.0; w * h * 2],
            region: Vec::new(),
            bbox: [0; 4],
            scratch: Vec::new(),
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn dab(
        &mut self,
        cx: f32,
        cy: f32,
        vx: f32,
        vy: f32,
        mode: Mode,
        size: f32,
        hardness: f32,
        strength: f32,
    ) -> bool {
        let (w, h) = (self.w as i32, self.h as i32);
        let r = (size * 0.5).max(2.0);
        let x0 = ((cx - r).floor() as i32).max(0);
        let x1 = ((cx + r).ceil() as i32).min(w - 1);
        let y0 = ((cy - r).floor() as i32).max(0);
        let y1 = ((cy + r).ceil() as i32).min(h - 1);
        if x0 > x1 || y0 > y1 {
            self.bbox = [0; 4];
            return false;
        }

        // Smooth reads neighbours from a snapshot of the region plus a 3px apron.
        let (ax0, ay0) = ((x0 - 3).max(0), (y0 - 3).max(0));
        let (ax1, ay1) = ((x1 + 3).min(w - 1), (y1 + 3).min(h - 1));
        let aw = (ax1 - ax0 + 1) as usize;
        if mode == Mode::Smooth {
            self.scratch.clear();
            for y in ay0..=ay1 {
                let s = ((y * w + ax0) * 2) as usize;
                let e = ((y * w + ax1 + 1) * 2) as usize;
                self.scratch.extend_from_slice(&self.field[s..e]);
            }
        }

        let field = &mut self.field;
        for y in y0..=y1 {
            for x in x0..=x1 {
                let dx = x as f32 - cx;
                let dy = y as f32 - cy;
                let d = (dx * dx + dy * dy).sqrt();
                if d >= r {
                    continue;
                }
                let wg = falloff(d / r, hardness) * strength;
                if wg <= 0.0 {
                    continue;
                }
                let i = ((y * w + x) * 2) as usize;
                match mode {
                    Mode::Push => {
                        field[i] -= vx * wg;
                        field[i + 1] -= vy * wg;
                    }
                    Mode::Pull => {
                        field[i] += vx * wg;
                        field[i + 1] += vy * wg;
                    }
                    Mode::Bloat => {
                        field[i] -= dx * wg * 0.06;
                        field[i + 1] -= dy * wg * 0.06;
                    }
                    Mode::Pinch => {
                        field[i] += dx * wg * 0.06;
                        field[i + 1] += dy * wg * 0.06;
                    }
                    Mode::TwirlCw => {
                        field[i] += dy * wg * 0.05;
                        field[i + 1] -= dx * wg * 0.05;
                    }
                    Mode::TwirlCcw => {
                        field[i] -= dy * wg * 0.05;
                        field[i + 1] += dx * wg * 0.05;
                    }
                    Mode::Reconstruct => {
                        let f = 1.0 - (wg * 0.25).min(1.0);
                        field[i] *= f;
                        field[i + 1] *= f;
                    }
                    Mode::Smooth => {
                        let (mut sx, mut sy, mut n) = (0.0f32, 0.0f32, 0.0f32);
                        for yy in (y - 3).max(ay0)..=(y + 3).min(ay1) {
                            for xx in (x - 3).max(ax0)..=(x + 3).min(ax1) {
                                let j = (((yy - ay0) as usize) * aw + (xx - ax0) as usize) * 2;
                                sx += self.scratch[j];
                                sy += self.scratch[j + 1];
                                n += 1.0;
                            }
                        }
                        let t = (wg * 0.5).min(1.0);
                        field[i] += (sx / n - field[i]) * t;
                        field[i + 1] += (sy / n - field[i + 1]) * t;
                    }
                }
            }
        }
        self.resample(x0 as usize, y0 as usize, x1 as usize, y1 as usize);
        true
    }

    /// Magnitude of the largest displacement, useful for tests and UI.
    pub fn max_displacement(&self) -> f32 {
        self.field
            .chunks_exact(2)
            .map(|v| (v[0] * v[0] + v[1] * v[1]).sqrt())
            .fold(0.0, f32::max)
    }

    fn resample(&mut self, x0: usize, y0: usize, x1: usize, y1: usize) {
        let (w, h) = (self.w, self.h);
        let (bw, bh) = (x1 - x0 + 1, y1 - y0 + 1);
        self.region.resize(bw * bh * 4, 0);
        self.bbox = [x0 as u32, y0 as u32, bw as u32, bh as u32];
        let src = &self.src;
        for y in y0..=y1 {
            for x in x0..=x1 {
                let i = (y * w + x) * 2;
                let sx = (x as f32 + self.field[i]).clamp(0.0, (w - 1) as f32);
                let sy = (y as f32 + self.field[i + 1]).clamp(0.0, (h - 1) as f32);
                let (ix, iy) = (sx.floor() as usize, sy.floor() as usize);
                let (fx, fy) = (sx - ix as f32, sy - iy as f32);
                let (ix1, iy1) = ((ix + 1).min(w - 1), (iy + 1).min(h - 1));
                let idx = [
                    (iy * w + ix) * 4,
                    (iy * w + ix1) * 4,
                    (iy1 * w + ix) * 4,
                    (iy1 * w + ix1) * 4,
                ];
                let wts = [
                    (1.0 - fx) * (1.0 - fy),
                    fx * (1.0 - fy),
                    (1.0 - fx) * fy,
                    fx * fy,
                ];
                let mut a = 0.0f32;
                let mut c = [0.0f32; 3];
                for k in 0..4 {
                    let aw = src[idx[k] + 3] as f32 * wts[k];
                    a += aw;
                    for ch in 0..3 {
                        c[ch] += src[idx[k] + ch] as f32 * aw;
                    }
                }
                let o = ((y - y0) * bw + (x - x0)) * 4;
                if a > 0.0 {
                    for ch in 0..3 {
                        self.region[o + ch] = (c[ch] / a + 0.5) as u8;
                    }
                } else {
                    self.region[o..o + 3].fill(0);
                }
                self.region[o + 3] = (a + 0.5).min(255.0) as u8;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn checker(w: usize, h: usize) -> Vec<u8> {
        let mut v = vec![0u8; w * h * 4];
        for y in 0..h {
            for x in 0..w {
                let c = if (x / 8 + y / 8) % 2 == 0 { 255 } else { 0 };
                let i = (y * w + x) * 4;
                v[i..i + 4].copy_from_slice(&[c, c, c, 255]);
            }
        }
        v
    }

    #[test]
    fn push_then_reconstruct_restores() {
        let src = checker(64, 64);
        let mut l = Liquify::new(&src, 64, 64);
        for i in 0..10 {
            l.dab(
                20.0 + i as f32 * 2.0,
                32.0,
                2.0,
                0.0,
                Mode::Push,
                30.0,
                0.3,
                0.8,
            );
        }
        assert!(l.max_displacement() > 1.0);
        for _ in 0..400 {
            l.dab(32.0, 32.0, 0.0, 0.0, Mode::Reconstruct, 80.0, 0.9, 1.0);
        }
        assert!(l.max_displacement() < 0.01);
        // the reconstructed region equals the source exactly
        let [x0, y0, bw, bh] = l.bbox;
        for y in 0..bh as usize {
            for x in 0..bw as usize {
                let s = ((y + y0 as usize) * 64 + x + x0 as usize) * 4;
                let o = (y * bw as usize + x) * 4;
                assert_eq!(&l.region[o..o + 4], &src[s..s + 4]);
            }
        }
    }
}
