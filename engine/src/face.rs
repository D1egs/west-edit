//! Face reshape: smooth local warps anchored on five guide points the user places
//! (left eye, right eye, nose tip, mouth centre, chin). Every control is an inverse
//! mapping (output pixel -> source position) built from soft radial regions, summed,
//! then resampled once from the untouched source, so moving a slider back to 0
//! restores the original exactly.

#[derive(Clone, Copy)]
struct V(f32, f32);
impl V {
    fn sub(self, o: V) -> V {
        V(self.0 - o.0, self.1 - o.1)
    }
    fn add(self, o: V) -> V {
        V(self.0 + o.0, self.1 + o.1)
    }
    fn mul(self, k: f32) -> V {
        V(self.0 * k, self.1 * k)
    }
    fn dot(self, o: V) -> f32 {
        self.0 * o.0 + self.1 * o.1
    }
    fn len(self) -> f32 {
        self.dot(self).sqrt()
    }
}

/// Smooth weight: 1 at the centre, 0 at radius, zero slope at both ends.
#[inline]
fn w(d: f32, r: f32) -> f32 {
    if d >= r {
        return 0.0;
    }
    let t = 1.0 - (d / r) * (d / r);
    t * t
}

/// Elliptical weight with separate radii along `ax` (across the face) and `up`.
#[inline]
fn we(p: V, c: V, ax: V, up: V, rx: f32, ry: f32) -> f32 {
    let q = p.sub(c);
    let (u, v) = (q.dot(ax) / rx, q.dot(up) / ry);
    let d2 = u * u + v * v;
    if d2 >= 1.0 {
        return 0.0;
    }
    let t = 1.0 - d2;
    t * t
}

/// Guide points and control amounts (each -1..1).
pub struct Face {
    pub le: [f32; 2],
    pub re: [f32; 2],
    pub nose: [f32; 2],
    pub mouth: [f32; 2],
    pub chin: [f32; 2],
    pub eye_size: f32,
    pub eye_distance: f32,
    pub eye_height: f32,
    pub nose_width: f32,
    pub nose_length: f32,
    pub mouth_width: f32,
    pub smile: f32,
    pub lips: f32,
    pub face_width: f32,
    pub jaw_width: f32,
    pub chin_length: f32,
    pub forehead: f32,
}

impl Face {
    /// Source offset for output position p (sample the source at p + offset).
    fn offset(&self, p: V) -> V {
        let le = V(self.le[0], self.le[1]);
        let re = V(self.re[0], self.re[1]);
        let nose = V(self.nose[0], self.nose[1]);
        let mouth = V(self.mouth[0], self.mouth[1]);
        let chin = V(self.chin[0], self.chin[1]);
        let mid = le.add(re).mul(0.5);
        let d = re.sub(le).len().max(4.0);
        let ax = re.sub(le).mul(1.0 / d); // across the face, left -> right
                                          // "down" points from the eyes towards the chin, kept perpendicular to the eye line
        let mut down = V(-ax.1, ax.0);
        if chin.sub(mid).dot(down) < 0.0 {
            down = down.mul(-1.0);
        }
        let up = down.mul(-1.0);
        let face_h = chin.sub(mid).dot(down).max(d * 0.8);

        let mut o = V(0.0, 0.0);

        // eyes: size (radial scale), distance (move apart/together), height
        for (e, side) in [(le, -1.0f32), (re, 1.0f32)] {
            let q = p.sub(e);
            let r = d * 0.42;
            let k = w(q.len(), r);
            if k > 0.0 {
                o = o.add(q.mul(-self.eye_size * 0.32 * k));
            }
            let r2 = d * 0.6;
            let k2 = w(q.len(), r2);
            if k2 > 0.0 {
                o = o.add(ax.mul(-side * self.eye_distance * 0.12 * d * k2));
                o = o.add(down.mul(self.eye_height * 0.08 * d * k2));
            }
        }

        // nose: width (scale across), length (tip up/down)
        {
            let q = p.sub(nose);
            let k = we(p, nose, ax, up, d * 0.42, d * 0.55);
            if k > 0.0 {
                o = o.add(ax.mul(-q.dot(ax) * self.nose_width * 0.35 * k));
                o = o.add(up.mul(self.nose_length * 0.1 * d * k));
            }
        }

        // mouth: width, smile (corners up), lips (fullness, scale vertically)
        {
            let q = p.sub(mouth);
            let k = we(p, mouth, ax, up, d * 0.62, d * 0.38);
            if k > 0.0 {
                o = o.add(ax.mul(-q.dot(ax) * self.mouth_width * 0.3 * k));
                o = o.add(down.mul(-q.dot(down) * self.lips * 0.35 * k));
            }
            for side in [-1.0f32, 1.0] {
                let corner = mouth.add(ax.mul(side * d * 0.36));
                let kc = w(p.sub(corner).len(), d * 0.26);
                if kc > 0.0 {
                    o = o.add(down.mul(self.smile * 0.07 * d * kc));
                }
            }
        }

        // face width: lower face from the cheeks to the jaw, scaled across the centre line
        {
            let c = mid.add(down.mul(face_h * 0.55));
            let k = we(p, c, ax, up, d * 1.45, face_h * 0.75);
            if k > 0.0 {
                let x = p.sub(c).dot(ax);
                o = o.add(ax.mul(x * self.face_width * 0.22 * k));
            }
        }
        // jaw: just the area between mouth and chin
        {
            let c = mouth.add(chin).mul(0.5);
            let k = we(p, c, ax, up, d * 1.25, face_h * 0.42);
            if k > 0.0 {
                let x = p.sub(c).dot(ax);
                o = o.add(ax.mul(x * self.jaw_width * 0.28 * k));
            }
        }
        // chin: lengthen/shorten
        {
            let k = we(p, chin, ax, up, d * 0.8, face_h * 0.4);
            if k > 0.0 {
                o = o.add(up.mul(self.chin_length * 0.14 * d * k));
            }
        }
        // forehead: raise/lower the area above the brows
        {
            let c = mid.add(up.mul(d * 0.95));
            let k = we(p, c, ax, up, d * 1.3, d * 0.85);
            if k > 0.0 {
                o = o.add(down.mul(self.forehead * 0.14 * d * k));
            }
        }
        o
    }

    /// Bounding box of the area any control can touch.
    fn bounds(&self, w: usize, h: usize) -> (usize, usize, usize, usize) {
        let pts = [self.le, self.re, self.nose, self.mouth, self.chin];
        let d = ((self.re[0] - self.le[0]).powi(2) + (self.re[1] - self.le[1]).powi(2))
            .sqrt()
            .max(4.0);
        let m = d * 2.2;
        let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, f32::MIN, f32::MIN);
        for p in pts {
            x0 = x0.min(p[0]);
            y0 = y0.min(p[1]);
            x1 = x1.max(p[0]);
            y1 = y1.max(p[1]);
        }
        let cl = |v: f32, hi: usize| v.clamp(0.0, (hi - 1) as f32) as usize;
        (cl(x0 - m, w), cl(y0 - m, h), cl(x1 + m, w), cl(y1 + m, h))
    }

    /// Warp `src` (straight RGBA8) into `dst`. Pixels outside the face area are copied.
    pub fn apply(&self, src: &[u8], dst: &mut [u8], w: usize, h: usize) {
        dst.copy_from_slice(src);
        if w < 2 || h < 2 {
            return;
        }
        let (x0, y0, x1, y1) = self.bounds(w, h);
        for y in y0..=y1 {
            for x in x0..=x1 {
                let off = self.offset(V(x as f32, y as f32));
                if off.0.abs() < 1e-3 && off.1.abs() < 1e-3 {
                    continue;
                }
                let sx = (x as f32 + off.0).clamp(0.0, (w - 1) as f32);
                let sy = (y as f32 + off.1).clamp(0.0, (h - 1) as f32);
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
                let (mut a, mut c) = (0.0f32, [0.0f32; 3]);
                for k in 0..4 {
                    let aw = src[idx[k] + 3] as f32 * wts[k];
                    a += aw;
                    for ch in 0..3 {
                        c[ch] += src[idx[k] + ch] as f32 * aw;
                    }
                }
                let o = (y * w + x) * 4;
                if a > 0.0 {
                    for ch in 0..3 {
                        dst[o + ch] = (c[ch] / a + 0.5) as u8;
                    }
                } else {
                    dst[o..o + 3].fill(0);
                }
                dst[o + 3] = (a + 0.5).min(255.0) as u8;
            }
        }
    }

    /// Build from the flat parameter list used across the WASM boundary:
    /// 10 point coordinates then 12 amounts in -1..1.
    pub fn from_params(p: &[f32]) -> Face {
        Face {
            le: [p[0], p[1]],
            re: [p[2], p[3]],
            nose: [p[4], p[5]],
            mouth: [p[6], p[7]],
            chin: [p[8], p[9]],
            eye_size: p[10],
            eye_distance: p[11],
            eye_height: p[12],
            nose_width: p[13],
            nose_length: p[14],
            mouth_width: p[15],
            smile: p[16],
            lips: p[17],
            face_width: p[18],
            jaw_width: p[19],
            chin_length: p[20],
            forehead: p[21],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn img(w: usize, h: usize) -> Vec<u8> {
        let mut v = vec![0u8; w * h * 4];
        for y in 0..h {
            for x in 0..w {
                let i = (y * w + x) * 4;
                v[i] = (x * 255 / w) as u8;
                v[i + 1] = (y * 255 / h) as u8;
                v[i + 2] = ((x / 8 + y / 8) % 2 * 255) as u8;
                v[i + 3] = 255;
            }
        }
        v
    }
    fn params(amounts: [f32; 12]) -> Vec<f32> {
        let mut p = vec![
            80.0, 90.0, 120.0, 90.0, 100.0, 115.0, 100.0, 140.0, 100.0, 170.0,
        ];
        p.extend_from_slice(&amounts);
        p
    }

    #[test]
    fn zero_amounts_is_identity() {
        let (w, h) = (200, 220);
        let src = img(w, h);
        let mut dst = vec![0; src.len()];
        Face::from_params(&params([0.0; 12])).apply(&src, &mut dst, w, h);
        assert_eq!(src, dst);
    }

    #[test]
    fn each_control_changes_pixels_locally() {
        let (w, h) = (200, 220);
        let src = img(w, h);
        for i in 0..12 {
            let mut a = [0.0; 12];
            a[i] = 1.0;
            let mut dst = vec![0; src.len()];
            Face::from_params(&params(a)).apply(&src, &mut dst, w, h);
            let changed = src
                .chunks(4)
                .zip(dst.chunks(4))
                .filter(|(a, b)| a != b)
                .count();
            assert!(changed > 50, "control {i} changed only {changed} px");
            // far corner untouched
            assert_eq!(&src[0..4], &dst[0..4]);
        }
    }

    #[test]
    fn bigger_eyes_magnify_around_the_eye() {
        // a pixel just off the eye centre should now sample closer to the centre
        let f = Face::from_params(&params([1.0, 0., 0., 0., 0., 0., 0., 0., 0., 0., 0., 0.]));
        let o = f.offset(V(90.0, 90.0)); // 10px right of the left eye
        assert!(
            o.0 < -1.0,
            "expected sample pulled towards the eye centre, got {}",
            o.0
        );
    }
}
