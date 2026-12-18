//! Animated GIF encoder. Each frame gets its own 256-colour palette from
//! NeuQuant (`speed` 1 = best, 30 = fastest). GIF delays are in 1/100 s, so
//! frame rates that do not divide 100 are rounded (15 fps plays at ~14.3).

use gif::{Encoder, Frame, Repeat};

/// `rgba` holds `n` frames of `w*h*4` bytes. `delay_cs` is per frame in 1/100 s.
/// `loops` = 0 repeats forever.
pub fn encode(
    rgba: &[u8],
    w: u16,
    h: u16,
    n: usize,
    delay_cs: u16,
    loops: u16,
    speed: i32,
) -> Vec<u8> {
    let size = w as usize * h as usize * 4;
    let mut out = Vec::new();
    {
        let mut enc = Encoder::new(&mut out, w, h, &[]).expect("gif header");
        enc.set_repeat(if loops == 0 {
            Repeat::Infinite
        } else {
            Repeat::Finite(loops)
        })
        .expect("gif loop");
        for i in 0..n {
            let mut px = rgba[i * size..(i + 1) * size].to_vec();
            let mut f = Frame::from_rgba_speed(w, h, &mut px, speed.clamp(1, 30));
            f.delay = delay_cs;
            f.dispose = gif::DisposalMethod::Background;
            enc.write_frame(&f).expect("gif frame");
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_a_decodable_animation() {
        let (w, h, n) = (8u16, 6u16, 3usize);
        let mut rgba = vec![0u8; w as usize * h as usize * 4 * n];
        for (i, p) in rgba.chunks_mut(4).enumerate() {
            p.copy_from_slice(&[(i * 7) as u8, (i * 3) as u8, 200, 255]);
        }
        let bytes = encode(&rgba, w, h, n, 8, 0, 10);
        assert_eq!(&bytes[..6], b"GIF89a");
        let mut opts = gif::DecodeOptions::new();
        opts.set_color_output(gif::ColorOutput::RGBA);
        let mut dec = opts.read_info(&bytes[..]).unwrap();
        let mut frames = 0;
        while let Some(f) = dec.read_next_frame().unwrap() {
            assert_eq!(f.delay, 8);
            frames += 1;
        }
        assert_eq!(frames, n);
    }
}
