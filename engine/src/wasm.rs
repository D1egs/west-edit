//! Raw C-ABI exports for the browser. The JS bridge (src/engine/rust.ts) copies
//! buffers into linear memory via `alloc` and reads results back. No wasm-bindgen
//! needed: the module has no imports.

use crate::{filters, liquify, selection};
use std::slice;

unsafe fn s<'a>(p: *const u8, n: usize) -> &'a [u8] {
    slice::from_raw_parts(p, n)
}
unsafe fn sm<'a>(p: *mut u8, n: usize) -> &'a mut [u8] {
    slice::from_raw_parts_mut(p, n)
}
unsafe fn opt<'a>(p: *const u8, n: usize) -> Option<&'a [u8]> {
    if p.is_null() {
        None
    } else {
        Some(s(p, n))
    }
}

#[no_mangle]
pub extern "C" fn alloc(n: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(n.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// # Safety: `p` must come from `alloc(n)`.
#[no_mangle]
pub unsafe extern "C" fn dealloc(p: *mut u8, n: usize) {
    drop(Vec::from_raw_parts(p, 0, n.max(1)));
}

// ---------------------------------------------------------------- liquify

#[no_mangle]
pub unsafe extern "C" fn liq_new(px: *const u8, w: usize, h: usize) -> *mut liquify::Liquify {
    Box::into_raw(Box::new(liquify::Liquify::new(s(px, w * h * 4), w, h)))
}
#[no_mangle]
pub unsafe extern "C" fn liq_free(l: *mut liquify::Liquify) {
    drop(Box::from_raw(l));
}
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn liq_dab(
    l: *mut liquify::Liquify,
    cx: f32,
    cy: f32,
    vx: f32,
    vy: f32,
    mode: u32,
    size: f32,
    hard: f32,
    strength: f32,
) -> u32 {
    (*l).dab(
        cx,
        cy,
        vx,
        vy,
        liquify::Mode::from_u32(mode),
        size,
        hard,
        strength,
    ) as u32
}
#[no_mangle]
pub unsafe extern "C" fn liq_region(l: *mut liquify::Liquify) -> *const u8 {
    (*l).region.as_ptr()
}
#[no_mangle]
pub unsafe extern "C" fn liq_bbox(l: *mut liquify::Liquify) -> *const u32 {
    (*l).bbox.as_ptr()
}

// ---------------------------------------------------------------- filters

#[no_mangle]
pub unsafe extern "C" fn adjust(
    px: *mut u8,
    w: usize,
    h: usize,
    params: *const f32,
    luts: *const u8,
    mask: *const u8,
) {
    let p = slice::from_raw_parts(params, 13);
    let a = filters::Adjust {
        exposure: p[0],
        brightness: p[1],
        contrast: p[2],
        saturation: p[3],
        vibrance: p[4],
        hue: p[5],
        temperature: p[6],
        tint: p[7],
        vignette: p[8],
        grain: p[9],
        levels_black: p[10],
        levels_white: p[11],
        levels_gamma: p[12],
    };
    filters::adjust(
        sm(px, w * h * 4),
        w,
        h,
        &a,
        opt(luts, 1024),
        opt(mask, w * h),
    );
}
#[no_mangle]
pub unsafe extern "C" fn curve_lut(points: *const f32, n: usize, out: *mut u8) {
    let p = slice::from_raw_parts(points, n * 2);
    let pts: Vec<(f32, f32)> = p.chunks_exact(2).map(|c| (c[0], c[1])).collect();
    sm(out, 256).copy_from_slice(&filters::curve_lut(&pts));
}
#[no_mangle]
pub unsafe extern "C" fn gradient_map(
    px: *mut u8,
    n: usize,
    grad: *const u8,
    amount: f32,
    mask: *const u8,
) {
    filters::gradient_map(sm(px, n * 4), s(grad, 768), amount, opt(mask, n));
}
#[no_mangle]
pub unsafe extern "C" fn gaussian(px: *mut u8, w: usize, h: usize, sigma: f32, mask: *const u8) {
    filters::gaussian_blur(sm(px, w * h * 4), w, h, sigma, opt(mask, w * h));
}
#[no_mangle]
pub unsafe extern "C" fn unsharp(
    px: *mut u8,
    w: usize,
    h: usize,
    radius: f32,
    amount: f32,
    mask: *const u8,
) {
    filters::unsharp(sm(px, w * h * 4), w, h, radius, amount, opt(mask, w * h));
}
#[no_mangle]
pub unsafe extern "C" fn skin_smooth(
    px: *mut u8,
    w: usize,
    h: usize,
    radius: usize,
    amount: f32,
    mask: *const u8,
) {
    filters::skin_smooth(sm(px, w * h * 4), w, h, radius, amount, opt(mask, w * h));
}
#[no_mangle]
pub unsafe extern "C" fn box_blur(px: *mut u8, w: usize, h: usize, radius: usize, passes: usize) {
    filters::box_blur(sm(px, w * h * 4), w, h, radius, passes);
}

#[no_mangle]
pub unsafe extern "C" fn fx(
    px: *mut u8,
    w: usize,
    h: usize,
    kind: u32,
    a: f32,
    b: f32,
    c: f32,
    mask: *const u8,
) {
    if let Some(k) = crate::fx::Fx::from_u32(kind) {
        crate::fx::apply(sm(px, w * h * 4), w, h, k, a, b, c, opt(mask, w * h));
    }
}

// ---------------------------------------------------------------- selection

#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn sel_wand(
    px: *const u8,
    w: usize,
    h: usize,
    x: usize,
    y: usize,
    tol: f32,
    contiguous: u32,
    aa: u32,
    out: *mut u8,
) {
    let m = selection::magic_wand(s(px, w * h * 4), w, h, x, y, tol, contiguous != 0, aa != 0);
    sm(out, w * h).copy_from_slice(&m);
}
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn sel_quick(
    px: *const u8,
    w: usize,
    h: usize,
    cx: f32,
    cy: f32,
    r: f32,
    tol: f32,
    out: *mut u8,
) {
    selection::quick_select(s(px, w * h * 4), w, h, cx, cy, r, tol, sm(out, w * h));
}
#[no_mangle]
pub unsafe extern "C" fn sel_polygon(
    pts: *const f32,
    n: usize,
    w: usize,
    h: usize,
    aa: u32,
    out: *mut u8,
) {
    let m = selection::polygon(slice::from_raw_parts(pts, n * 2), w, h, aa != 0);
    sm(out, w * h).copy_from_slice(&m);
}
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn sel_ellipse(
    x: f32,
    y: f32,
    rw: f32,
    rh: f32,
    w: usize,
    h: usize,
    out: *mut u8,
) {
    sm(out, w * h).copy_from_slice(&selection::ellipse(x, y, rw, rh, w, h));
}
#[no_mangle]
pub unsafe extern "C" fn sel_combine(cur: *mut u8, new: *const u8, n: usize, op: u32) {
    selection::combine(sm(cur, n), s(new, n), selection::Op::from_u32(op));
}
#[no_mangle]
pub unsafe extern "C" fn sel_feather(m: *mut u8, w: usize, h: usize, r: f32) {
    selection::feather(sm(m, w * h), w, h, r);
}
#[no_mangle]
pub unsafe extern "C" fn sel_grow(m: *mut u8, w: usize, h: usize, amount: i32) {
    selection::grow(sm(m, w * h), w, h, amount);
}
#[no_mangle]
pub unsafe extern "C" fn sel_smooth(m: *mut u8, w: usize, h: usize, r: f32) {
    selection::smooth(sm(m, w * h), w, h, r);
}
#[no_mangle]
pub unsafe extern "C" fn sel_invert(m: *mut u8, n: usize) {
    selection::invert(sm(m, n));
}
#[no_mangle]
pub unsafe extern "C" fn sel_bounds(m: *const u8, w: usize, h: usize, out: *mut u32) {
    slice::from_raw_parts_mut(out, 4).copy_from_slice(&selection::bounds(s(m, w * h), w, h));
}
#[no_mangle]
pub unsafe extern "C" fn sel_snap(
    px: *const u8,
    w: usize,
    h: usize,
    x: f32,
    y: f32,
    r: i32,
    out: *mut f32,
) {
    let (a, b) = selection::snap_to_edge(s(px, w * h * 4), w, h, x, y, r);
    let o = slice::from_raw_parts_mut(out, 2);
    o[0] = a;
    o[1] = b;
}

/// Moving-least-squares warp: `pts` = n × (px, py, qx, qy). Writes into `dst`.
#[no_mangle]
pub unsafe extern "C" fn mls_warp(
    src: *const u8,
    dst: *mut u8,
    w: usize,
    h: usize,
    pts: *const f32,
    n: usize,
    reach: f32,
) {
    let len = w * h * 4;
    crate::mls::warp(
        std::slice::from_raw_parts(src, len),
        std::slice::from_raw_parts_mut(dst, len),
        w,
        h,
        std::slice::from_raw_parts(pts, n * 4),
        reach,
    );
}

static mut GIF_OUT: Vec<u8> = Vec::new();

/// Encode `n` RGBA frames to a GIF. Returns a pointer to the bytes; `gif_len` gives the length.
/// The buffer stays valid until the next call.
#[no_mangle]
pub unsafe extern "C" fn gif_encode(
    px: *const u8,
    w: u32,
    h: u32,
    n: usize,
    delay_cs: u32,
    loops: u32,
    speed: i32,
) -> *const u8 {
    let rgba = std::slice::from_raw_parts(px, w as usize * h as usize * 4 * n);
    let out = crate::gifenc::encode(
        rgba,
        w as u16,
        h as u16,
        n,
        delay_cs as u16,
        loops as u16,
        speed,
    );
    let slot = &mut *std::ptr::addr_of_mut!(GIF_OUT);
    *slot = out;
    slot.as_ptr()
}

#[no_mangle]
pub unsafe extern "C" fn gif_len() -> usize {
    (*std::ptr::addr_of!(GIF_OUT)).len()
}
