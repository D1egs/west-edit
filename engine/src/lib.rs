//! West Edit core engine. Pure functions over straight-alpha RGBA8 buffers and
//! 8-bit masks, so the same code runs natively (Tauri) and in the browser (WASM).

// Style lints that do not fit pixel code: kernels take many scalar parameters,
// index-based loops mirror the maths, and `as_chunks` needs a newer MSRV.
#![allow(
    clippy::too_many_arguments,
    clippy::needless_range_loop,
    clippy::chunks_exact_to_as_chunks
)]

pub mod filters;
pub mod fx;
pub mod gifenc;
pub mod liquify;
pub mod mls;
pub mod selection;

#[cfg(target_arch = "wasm32")]
mod wasm;

/// Brush falloff: 1 inside the hard core, cosine ramp to 0 at the edge. `t` = dist / radius.
#[inline]
pub fn falloff(t: f32, hardness: f32) -> f32 {
    if t >= 1.0 {
        return 0.0;
    }
    let h = hardness.clamp(0.0, 0.99);
    if t <= h {
        return 1.0;
    }
    let u = (t - h) / (1.0 - h);
    0.5 + 0.5 * (std::f32::consts::PI * u).cos()
}
